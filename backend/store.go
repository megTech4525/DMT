package main

import (
	"context"
	"database/sql"
	"errors"
	"strings"
)

type Category struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	Slug      string `json:"slug"`
	BookCount int    `json:"book_count"`
}

type Book struct {
	ID           int64  `json:"id"`
	Title        string `json:"title"`
	Author       string `json:"author"`
	Description  string `json:"description"`
	Price        int64  `json:"price"` // kobo
	Stock        int    `json:"stock"`
	CoverURL     string `json:"cover_url"`
	CategoryID   *int64 `json:"category_id"`
	CategoryName string `json:"category_name"`
	CategorySlug string `json:"category_slug"`
	Featured     bool   `json:"featured"`
	Active       bool   `json:"active"`
	CreatedAt    string `json:"created_at"`
}

type OrderItem struct {
	BookID   *int64 `json:"book_id"`
	Title    string `json:"title"`
	Price    int64  `json:"price"`
	Quantity int    `json:"quantity"`
}

type Order struct {
	ID              int64       `json:"id"`
	Reference       string      `json:"reference"`
	CustomerName    string      `json:"customer_name"`
	CustomerEmail   string      `json:"customer_email"`
	CustomerPhone   string      `json:"customer_phone"`
	DeliveryAddress string      `json:"delivery_address"`
	Note            string      `json:"note"`
	PaymentMethod   string      `json:"payment_method"`
	Status          string      `json:"status"`
	Total           int64       `json:"total"`
	TransferSender  string      `json:"transfer_sender"`
	PaidAt          *string     `json:"paid_at"`
	CreatedAt       string      `json:"created_at"`
	Items           []OrderItem `json:"items"`
}

const (
	StatusPendingPayment       = "pending_payment"
	StatusAwaitingConfirmation = "awaiting_confirmation"
	StatusPaid                 = "paid"
	StatusShipped              = "shipped"
	StatusDelivered            = "delivered"
	StatusCancelled            = "cancelled"
)

var validStatuses = map[string]bool{
	StatusPendingPayment: true, StatusAwaitingConfirmation: true, StatusPaid: true,
	StatusShipped: true, StatusDelivered: true, StatusCancelled: true,
}

var errNotFound = errors.New("not found")

type scanner interface{ Scan(dest ...any) error }

const bookSelect = `SELECT b.id, b.title, b.author, b.description, b.price, b.stock, b.cover_url,
	b.category_id, COALESCE(c.name, ''), COALESCE(c.slug, ''), b.featured, b.active, b.created_at
	FROM books b LEFT JOIN categories c ON c.id = b.category_id`

func scanBook(s scanner) (Book, error) {
	var b Book
	var cat sql.NullInt64
	err := s.Scan(&b.ID, &b.Title, &b.Author, &b.Description, &b.Price, &b.Stock, &b.CoverURL,
		&cat, &b.CategoryName, &b.CategorySlug, &b.Featured, &b.Active, &b.CreatedAt)
	if cat.Valid {
		b.CategoryID = &cat.Int64
	}
	return b, err
}

type BookFilter struct {
	CategorySlug    string
	Query           string
	FeaturedOnly    bool
	IncludeInactive bool
	Sort            string // "", "newest", "price_asc", "price_desc", "title"
	Limit           int
}

var bookSorts = map[string]string{
	"":           "b.featured DESC, b.created_at DESC, b.id DESC",
	"newest":     "b.created_at DESC, b.id DESC",
	"price_asc":  "b.price ASC, b.id DESC",
	"price_desc": "b.price DESC, b.id DESC",
	"title":      "b.title COLLATE NOCASE ASC",
}

func (a *App) listBooks(ctx context.Context, f BookFilter) ([]Book, error) {
	var where []string
	var args []any
	if !f.IncludeInactive {
		where = append(where, "b.active = 1")
	}
	if f.CategorySlug != "" {
		where = append(where, "c.slug = ?")
		args = append(args, f.CategorySlug)
	}
	if f.FeaturedOnly {
		where = append(where, "b.featured = 1")
	}
	if q := strings.TrimSpace(f.Query); q != "" {
		where = append(where, "(b.title LIKE ? OR b.author LIKE ?)")
		like := "%" + q + "%"
		args = append(args, like, like)
	}
	query := bookSelect
	if len(where) > 0 {
		query += " WHERE " + strings.Join(where, " AND ")
	}
	order, ok := bookSorts[f.Sort]
	if !ok {
		order = bookSorts[""]
	}
	query += " ORDER BY " + order
	if f.Limit > 0 {
		query += " LIMIT ?"
		args = append(args, f.Limit)
	}

	rows, err := a.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	books := make([]Book, 0)
	for rows.Next() {
		b, err := scanBook(rows)
		if err != nil {
			return nil, err
		}
		books = append(books, b)
	}
	return books, rows.Err()
}

func (a *App) getBook(ctx context.Context, id int64) (Book, error) {
	b, err := scanBook(a.db.QueryRowContext(ctx, bookSelect+" WHERE b.id = ?", id))
	if errors.Is(err, sql.ErrNoRows) {
		return b, errNotFound
	}
	return b, err
}

func (a *App) listCategories(ctx context.Context) ([]Category, error) {
	rows, err := a.db.QueryContext(ctx, `SELECT c.id, c.name, c.slug, COUNT(b.id)
		FROM categories c LEFT JOIN books b ON b.category_id = c.id AND b.active = 1
		GROUP BY c.id ORDER BY c.name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	cats := make([]Category, 0)
	for rows.Next() {
		var c Category
		if err := rows.Scan(&c.ID, &c.Name, &c.Slug, &c.BookCount); err != nil {
			return nil, err
		}
		cats = append(cats, c)
	}
	return cats, rows.Err()
}

const orderSelect = `SELECT id, reference, customer_name, customer_email, customer_phone, delivery_address,
	note, payment_method, status, total, transfer_sender, paid_at, created_at FROM orders`

func scanOrder(s scanner) (Order, error) {
	var o Order
	var paid sql.NullString
	err := s.Scan(&o.ID, &o.Reference, &o.CustomerName, &o.CustomerEmail, &o.CustomerPhone, &o.DeliveryAddress,
		&o.Note, &o.PaymentMethod, &o.Status, &o.Total, &o.TransferSender, &paid, &o.CreatedAt)
	if paid.Valid {
		o.PaidAt = &paid.String
	}
	o.Items = make([]OrderItem, 0)
	return o, err
}

func (a *App) loadItems(ctx context.Context, orders []*Order) error {
	if len(orders) == 0 {
		return nil
	}
	byID := map[int64]*Order{}
	placeholders := make([]string, len(orders))
	args := make([]any, len(orders))
	for i, o := range orders {
		byID[o.ID] = o
		placeholders[i] = "?"
		args[i] = o.ID
	}
	rows, err := a.db.QueryContext(ctx, `SELECT order_id, book_id, title, price, quantity FROM order_items
		WHERE order_id IN (`+strings.Join(placeholders, ",")+`) ORDER BY id`, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var orderID int64
		var bookID sql.NullInt64
		var it OrderItem
		if err := rows.Scan(&orderID, &bookID, &it.Title, &it.Price, &it.Quantity); err != nil {
			return err
		}
		if bookID.Valid {
			it.BookID = &bookID.Int64
		}
		byID[orderID].Items = append(byID[orderID].Items, it)
	}
	return rows.Err()
}

func (a *App) getOrder(ctx context.Context, where string, arg any) (Order, error) {
	o, err := scanOrder(a.db.QueryRowContext(ctx, orderSelect+" WHERE "+where, arg))
	if errors.Is(err, sql.ErrNoRows) {
		return o, errNotFound
	}
	if err != nil {
		return o, err
	}
	err = a.loadItems(ctx, []*Order{&o})
	return o, err
}

func (a *App) getOrderByRef(ctx context.Context, ref string) (Order, error) {
	return a.getOrder(ctx, "reference = ?", ref)
}

func (a *App) listOrders(ctx context.Context, status string) ([]Order, error) {
	query := orderSelect
	var args []any
	if status != "" {
		query += " WHERE status = ?"
		args = append(args, status)
	}
	query += " ORDER BY id DESC LIMIT 500"
	rows, err := a.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	orders := make([]Order, 0)
	for rows.Next() {
		o, err := scanOrder(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		orders = append(orders, o)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	ptrs := make([]*Order, len(orders))
	for i := range orders {
		ptrs[i] = &orders[i]
	}
	return orders, a.loadItems(ctx, ptrs)
}

// markPaid moves an unpaid order to "paid" and takes the copies out of stock.
// It is idempotent: it returns false if the order was already paid (or cancelled).
func (a *App) markPaid(ctx context.Context, ref string) (bool, error) {
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	res, err := tx.ExecContext(ctx, `UPDATE orders SET status = ?, paid_at = ?
		WHERE reference = ? AND status IN (?, ?)`,
		StatusPaid, nowUTC(), ref, StatusPendingPayment, StatusAwaitingConfirmation)
	if err != nil {
		return false, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return false, nil
	}
	_, err = tx.ExecContext(ctx, `UPDATE books SET stock = MAX(0, stock - (
			SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
			WHERE o.reference = ? AND oi.book_id = books.id))
		WHERE id IN (SELECT oi.book_id FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.reference = ?)`,
		ref, ref)
	if err != nil {
		return false, err
	}
	return true, tx.Commit()
}
