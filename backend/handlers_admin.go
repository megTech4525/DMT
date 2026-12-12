package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const adminTokenTTL = 7 * 24 * time.Hour

func (a *App) signToken(exp int64) string {
	mac := hmac.New(sha256.New, []byte(a.cfg.AdminSecret))
	mac.Write([]byte("admin." + strconv.FormatInt(exp, 10)))
	return strconv.FormatInt(exp, 10) + "." + hex.EncodeToString(mac.Sum(nil))
}

func (a *App) validToken(token string) bool {
	expStr, _, ok := strings.Cut(token, ".")
	if !ok {
		return false
	}
	exp, err := strconv.ParseInt(expStr, 10, 64)
	if err != nil || time.Now().Unix() > exp {
		return false
	}
	return hmac.Equal([]byte(a.signToken(exp)), []byte(token))
}

func (a *App) requireAdmin(next http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !a.validToken(token) {
			writeError(w, http.StatusUnauthorized, "Please log in again")
			return
		}
		next(w, r)
	})
}

// POST /api/admin/login
func (a *App) handleAdminLogin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Password string `json:"password"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if a.cfg.AdminPassword == "" {
		writeError(w, http.StatusServiceUnavailable, "Admin login is disabled: set ADMIN_PASSWORD on the server")
		return
	}
	if subtle.ConstantTimeCompare([]byte(req.Password), []byte(a.cfg.AdminPassword)) != 1 {
		a.logFailedLogin(r.Context())
		time.Sleep(500 * time.Millisecond) // slow down guessing
		writeError(w, http.StatusUnauthorized, "Wrong password")
		return
	}
	a.logHistory(r.Context(), actorAdmin, "login", "signed_in", "", "Admin signed in", nil)
	writeJSON(w, http.StatusOK, map[string]string{"token": a.signToken(time.Now().Add(adminTokenTTL).Unix())})
}

// ---------- books ----------

func (a *App) handleAdminListBooks(w http.ResponseWriter, r *http.Request) {
	books, err := a.listBooks(r.Context(), BookFilter{IncludeInactive: true, Query: r.URL.Query().Get("q")})
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, books)
}

type bookInput struct {
	Title       string `json:"title"`
	Author      string `json:"author"`
	Description string `json:"description"`
	Price       int64  `json:"price"` // kobo
	Stock       int    `json:"stock"`
	CoverURL    string `json:"cover_url"`
	CategoryID  *int64 `json:"category_id"`
	Featured    bool   `json:"featured"`
	Active      bool   `json:"active"`
}

func (in *bookInput) validate() string {
	in.Title = strings.TrimSpace(in.Title)
	in.Author = strings.TrimSpace(in.Author)
	in.Description = strings.TrimSpace(in.Description)
	in.CoverURL = strings.TrimSpace(in.CoverURL)
	switch {
	case in.Title == "":
		return "Title is required"
	case in.Price <= 0:
		return "Price must be more than zero"
	case in.Stock < 0:
		return "Stock cannot be negative"
	case len(in.Title) > 300 || len(in.Author) > 300 || len(in.Description) > 5000 || len(in.CoverURL) > 1000:
		return "One of the fields is too long"
	}
	if in.CategoryID != nil && *in.CategoryID <= 0 {
		in.CategoryID = nil
	}
	return ""
}

func (a *App) categoryExists(r *http.Request, id *int64) bool {
	if id == nil {
		return true
	}
	var n int
	_ = a.db.QueryRowContext(r.Context(), `SELECT COUNT(*) FROM categories WHERE id = ?`, *id).Scan(&n)
	return n == 1
}

func (a *App) handleAdminCreateBook(w http.ResponseWriter, r *http.Request) {
	var in bookInput
	if !decodeJSON(w, r, &in) {
		return
	}
	if msg := in.validate(); msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}
	if !a.categoryExists(r, in.CategoryID) {
		writeError(w, http.StatusBadRequest, "That section no longer exists")
		return
	}
	res, err := a.db.ExecContext(r.Context(), `INSERT INTO books (title, author, description, price, stock, cover_url, category_id, featured, active)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		in.Title, in.Author, in.Description, in.Price, in.Stock, in.CoverURL, in.CategoryID, b2i(in.Featured), b2i(in.Active))
	if err != nil {
		serverError(w, err)
		return
	}
	id, _ := res.LastInsertId()
	b, err := a.getBook(r.Context(), id)
	if err != nil {
		serverError(w, err)
		return
	}
	a.logHistory(r.Context(), actorAdmin, "book", "created", strconv.FormatInt(id, 10),
		fmt.Sprintf("Added book \"%s\" (%s, %d in stock)", b.Title, formatNaira(b.Price), b.Stock), nil)
	writeJSON(w, http.StatusCreated, b)
}

func (a *App) handleAdminUpdateBook(w http.ResponseWriter, r *http.Request) {
	id, err := pathID(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "Book not found")
		return
	}
	var in bookInput
	if !decodeJSON(w, r, &in) {
		return
	}
	if msg := in.validate(); msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}
	if !a.categoryExists(r, in.CategoryID) {
		writeError(w, http.StatusBadRequest, "That section no longer exists")
		return
	}
	old, err := a.getBook(r.Context(), id)
	if errors.Is(err, errNotFound) {
		writeError(w, http.StatusNotFound, "Book not found")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	changes := a.bookChanges(r.Context(), old, in)
	res, err := a.db.ExecContext(r.Context(), `UPDATE books SET title = ?, author = ?, description = ?, price = ?, stock = ?,
		cover_url = ?, category_id = ?, featured = ?, active = ? WHERE id = ?`,
		in.Title, in.Author, in.Description, in.Price, in.Stock, in.CoverURL, in.CategoryID, b2i(in.Featured), b2i(in.Active), id)
	if err != nil {
		serverError(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeError(w, http.StatusNotFound, "Book not found")
		return
	}
	b, err := a.getBook(r.Context(), id)
	if err != nil {
		serverError(w, err)
		return
	}
	if len(changes) > 0 {
		a.logHistory(r.Context(), actorAdmin, "book", "updated", strconv.FormatInt(id, 10),
			fmt.Sprintf("Edited book \"%s\"", b.Title), changes)
	}
	writeJSON(w, http.StatusOK, b)
}

func (a *App) handleAdminDeleteBook(w http.ResponseWriter, r *http.Request) {
	id, err := pathID(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "Book not found")
		return
	}
	old, _ := a.getBook(r.Context(), id)
	res, err := a.db.ExecContext(r.Context(), `DELETE FROM books WHERE id = ?`, id)
	if err != nil {
		serverError(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeError(w, http.StatusNotFound, "Book not found")
		return
	}
	a.logHistory(r.Context(), actorAdmin, "book", "deleted", strconv.FormatInt(id, 10),
		fmt.Sprintf("Removed book \"%s\"", old.Title), nil)
	w.WriteHeader(http.StatusNoContent)
}

// ---------- sections (categories) ----------

func (a *App) handleAdminCreateCategory(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	slug := slugify(req.Name)
	if slug == "" || len(req.Name) > 100 {
		writeError(w, http.StatusBadRequest, "Enter a section name")
		return
	}
	var exists int
	_ = a.db.QueryRowContext(r.Context(), `SELECT COUNT(*) FROM categories WHERE slug = ?`, slug).Scan(&exists)
	if exists > 0 {
		writeError(w, http.StatusConflict, "A section with that name already exists")
		return
	}
	res, err := a.db.ExecContext(r.Context(), `INSERT INTO categories (name, slug) VALUES (?, ?)`, req.Name, slug)
	if err != nil {
		serverError(w, err)
		return
	}
	id, _ := res.LastInsertId()
	a.logHistory(r.Context(), actorAdmin, "section", "created", strconv.FormatInt(id, 10),
		fmt.Sprintf("Added section \"%s\"", req.Name), nil)
	writeJSON(w, http.StatusCreated, Category{ID: id, Name: req.Name, Slug: slug})
}

func (a *App) handleAdminDeleteCategory(w http.ResponseWriter, r *http.Request) {
	id, err := pathID(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "Section not found")
		return
	}
	// Books in this section stay in the store, just without a section. Done explicitly
	// rather than relying on the foreign-key rule, which not every database connection enables.
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		serverError(w, err)
		return
	}
	defer tx.Rollback()
	var name string
	_ = tx.QueryRowContext(r.Context(), `SELECT name FROM categories WHERE id = ?`, id).Scan(&name)
	moved, err := tx.ExecContext(r.Context(), `UPDATE books SET category_id = NULL WHERE category_id = ?`, id)
	if err != nil {
		serverError(w, err)
		return
	}
	if _, err := tx.ExecContext(r.Context(), `DELETE FROM categories WHERE id = ?`, id); err != nil {
		serverError(w, err)
		return
	}
	if err := tx.Commit(); err != nil {
		serverError(w, err)
		return
	}
	if name != "" {
		summary := fmt.Sprintf("Removed section \"%s\"", name)
		if n, _ := moved.RowsAffected(); n > 0 {
			summary += fmt.Sprintf(" (%d book(s) now without a section)", n)
		}
		a.logHistory(r.Context(), actorAdmin, "section", "deleted", strconv.FormatInt(id, 10), summary, nil)
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------- orders ----------

func (a *App) handleAdminListOrders(w http.ResponseWriter, r *http.Request) {
	orders, err := a.listOrders(r.Context(), r.URL.Query().Get("status"))
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, orders)
}

func (a *App) handleAdminUpdateOrder(w http.ResponseWriter, r *http.Request) {
	id, err := pathID(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "Order not found")
		return
	}
	var req struct {
		Status string `json:"status"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validStatuses[req.Status] {
		writeError(w, http.StatusBadRequest, "Unknown status")
		return
	}
	o, err := a.getOrder(r.Context(), "id = ?", id)
	if errors.Is(err, errNotFound) {
		writeError(w, http.StatusNotFound, "Order not found")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	if req.Status == StatusPaid && (o.Status == StatusPendingPayment || o.Status == StatusAwaitingConfirmation) {
		// Confirming payment (e.g. a bank transfer arrived) also takes the books out of stock.
		_, err = a.markPaid(r.Context(), o.Reference)
	} else {
		_, err = a.db.ExecContext(r.Context(), `UPDATE orders SET status = ? WHERE id = ?`, req.Status, id)
	}
	if err != nil {
		serverError(w, err)
		return
	}
	before := o.Status
	o, err = a.getOrder(r.Context(), "id = ?", id)
	if err != nil {
		serverError(w, err)
		return
	}
	if o.Status != before {
		a.logHistory(r.Context(), actorAdmin, "order", "status", o.Reference,
			fmt.Sprintf("Order %s (%s): marked %s", o.Reference, o.CustomerName, statusWord(o.Status)),
			[]Change{{"Status", statusWord(before), statusWord(o.Status)}})
	}
	writeJSON(w, http.StatusOK, o)
}

// ---------- uploads ----------

var imageExt = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/webp": ".webp",
	"image/gif":  ".gif",
}

// POST /api/admin/upload (multipart field "file") — stores the image in the database and
// returns {"url": "/uploads/<name>"}.
func (a *App) handleAdminUpload(w http.ResponseWriter, r *http.Request) {
	const maxImage = 5 << 20
	r.Body = http.MaxBytesReader(w, r.Body, maxImage+64<<10) // room for the multipart wrapping
	file, _, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "Choose an image under 5 MB")
		return
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxImage+1))
	if err != nil || len(data) > maxImage {
		writeError(w, http.StatusBadRequest, "Image is too large (max 5 MB)")
		return
	}
	contentType := http.DetectContentType(data)
	ext, ok := imageExt[contentType]
	if !ok {
		writeError(w, http.StatusBadRequest, "Only JPG, PNG, WebP or GIF images are allowed")
		return
	}
	nameBytes := make([]byte, 16)
	_, _ = rand.Read(nameBytes)
	name := hex.EncodeToString(nameBytes) + ext
	if _, err := a.db.ExecContext(r.Context(), `INSERT INTO images (name, content_type, data) VALUES (?, ?, ?)`, name, contentType, data); err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"url": "/uploads/" + name})
}
