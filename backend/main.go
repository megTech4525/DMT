package main

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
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

	db, err := openDB(cfg.DBPath)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer db.Close()
	if cfg.SeedSampleData {
		if err := seed(db); err != nil {
			log.Fatalf("seed: %v", err)
		}
	}
	if err := os.MkdirAll(cfg.UploadDir, 0o755); err != nil {
		log.Fatalf("uploads dir: %v", err)
	}
	if cfg.SeedSampleData {
		if err := installSampleCovers(db, cfg.UploadDir); err != nil {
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

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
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

	files := http.StripPrefix("/uploads/", http.FileServer(http.Dir(a.cfg.UploadDir)))
	mux.Handle("GET /uploads/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/") { // no directory listings
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		files.ServeHTTP(w, r)
	}))

	return a.logRequests(a.cors(mux))
}

func (a *App) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if origin := r.Header.Get("Origin"); origin != "" && origin == a.cfg.FrontendURL {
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
