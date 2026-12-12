package main

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

type App struct {
	cfg      Config
	db       *sql.DB
	notifier Notifier
	http     *http.Client
}

func main() {
	loadDotEnv(".env")
	cfg := loadConfig()

	db, err := openDB(cfg)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer db.Close()
	if cfg.SeedSampleData {
		if err := seed(db); err != nil {
			log.Fatalf("seed: %v", err)
		}
	}
	if cfg.SeedSampleData {
		if err := installSampleCovers(db); err != nil {
			log.Printf("warning: sample covers: %v", err)
		}
	}

	client := &http.Client{Timeout: 20 * time.Second}
	app := &App{cfg: cfg, db: db, http: client, notifier: newNotifier(cfg, client)}

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           app.routes(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		log.Printf("%s API listening on http://localhost:%s (whatsapp alerts: %s)", cfg.BrandName, cfg.Port, app.notifier.Name())
		if cfg.StaticDir != "" {
			log.Printf("serving the store from %s: open http://localhost:%s", cfg.StaticDir, cfg.Port)
		}
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	<-ctx.Done()
	log.Println("shutting down...")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}

func (a *App) routes() http.Handler {
	mux := http.NewServeMux()
	admin := a.requireAdmin

	// Render's health check and the keep-awake pinger call this. The tiny query also keeps
	// the database connection warm.
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		dbStatus := "ok"
		var one int
		if err := a.db.QueryRowContext(ctx, `SELECT 1`).Scan(&one); err != nil {
			log.Printf("health: database: %v", err)
			dbStatus = "error"
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "db": dbStatus})
	})
	mux.HandleFunc("GET /api/config", a.handleConfig)
	mux.HandleFunc("GET /api/categories", a.handleListCategories)
	mux.HandleFunc("GET /api/books", a.handleListBooks)
	mux.HandleFunc("GET /api/books/{id}", a.handleGetBook)
	mux.HandleFunc("POST /api/orders", a.handleCreateOrder)
	mux.HandleFunc("GET /api/orders/{ref}", a.handleGetOrder)
	mux.HandleFunc("POST /api/orders/{ref}/verify", a.handlePaystackVerify)
	mux.HandleFunc("POST /api/orders/{ref}/transfer-confirm", a.handleTransferConfirm)
	mux.HandleFunc("POST /api/paystack/webhook", a.handlePaystackWebhook)

	mux.HandleFunc("POST /api/admin/login", a.handleAdminLogin)
	mux.Handle("GET /api/admin/books", admin(a.handleAdminListBooks))
	mux.Handle("POST /api/admin/books", admin(a.handleAdminCreateBook))
	mux.Handle("PUT /api/admin/books/{id}", admin(a.handleAdminUpdateBook))
	mux.Handle("DELETE /api/admin/books/{id}", admin(a.handleAdminDeleteBook))
	mux.Handle("POST /api/admin/categories", admin(a.handleAdminCreateCategory))
	mux.Handle("DELETE /api/admin/categories/{id}", admin(a.handleAdminDeleteCategory))
	mux.Handle("GET /api/admin/orders", admin(a.handleAdminListOrders))
	mux.Handle("PATCH /api/admin/orders/{id}", admin(a.handleAdminUpdateOrder))
	mux.Handle("POST /api/admin/upload", admin(a.handleAdminUpload))
	mux.Handle("GET /api/admin/history", admin(a.handleAdminHistory))

	mux.HandleFunc("GET /uploads/{name...}", a.handleImage)

	if a.cfg.StaticDir != "" {
		mux.Handle("GET /", staticSite(a.cfg.StaticDir))
	}

	return a.logRequests(a.cors(mux))
}

// GET /uploads/{name} serves a cover from the images table. Covers uploaded before images
// moved into the database are still served from the old uploads folder.
func (a *App) handleImage(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	if name == "" || strings.HasSuffix(name, "/") {
		http.NotFound(w, r)
		return
	}
	var contentType string
	var data []byte
	err := a.db.QueryRowContext(r.Context(), `SELECT content_type, data FROM images WHERE name = ?`, name).Scan(&contentType, &data)
	if errors.Is(err, sql.ErrNoRows) {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		http.StripPrefix("/uploads/", http.FileServer(http.Dir(a.cfg.UploadDir))).ServeHTTP(w, r)
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	// Image names never change content, so browsers may keep them for a year.
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	w.Header().Set("ETag", `"`+name+`"`)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
}

// staticSite serves the built store pages (frontend/out): "/cart/" -> cart/index.html.
// Unknown paths get the store's 404 page; folders without an index.html are never listed.
func staticSite(dir string) http.Handler {
	files := http.FileServer(http.Dir(dir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := filepath.Join(dir, filepath.FromSlash(path.Clean("/"+r.URL.Path)))
		info, err := os.Stat(p)
		if err == nil && info.IsDir() {
			_, err = os.Stat(filepath.Join(p, "index.html"))
		}
		if err != nil {
			page, readErr := os.ReadFile(filepath.Join(dir, "404.html"))
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.WriteHeader(http.StatusNotFound)
			if readErr == nil {
				_, _ = w.Write(page)
			}
			return
		}
		if strings.HasPrefix(r.URL.Path, "/_next/static/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		files.ServeHTTP(w, r)
	})
}

// allowedOrigin says which websites may call this API from a browser (CORS).
func (a *App) allowedOrigin(origin string) bool {
	if origin == a.cfg.FrontendURL {
		return true
	}
	// Locally the store may run on another port ("npm run dev" on :3000).
	return isLocalhost(a.cfg.FrontendURL) && isLocalhost(origin)
}

func isLocalhost(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil {
		return false
	}
	h := u.Hostname()
	return h == "localhost" || h == "127.0.0.1" || h == "::1"
}

func (a *App) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if origin := r.Header.Get("Origin"); origin != "" && a.allowedOrigin(origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(code int) {
	s.status = code
	s.ResponseWriter.WriteHeader(code)
}

func (a *App) logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		log.Printf("%s %s %d %s", r.Method, r.URL.Path, rec.status, time.Since(start).Round(time.Millisecond))
	})
}
