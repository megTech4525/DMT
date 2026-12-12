package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
)

// Until Paystack or bank details are set up, orders are placed and settled on WhatsApp.
func (a *App) whatsAppOrdersEnabled() bool {
	return a.cfg.PaystackSecretKey == "" && a.cfg.Bank.AccountNumber == "" && a.cfg.StoreWhatsApp != ""
}

// GET /api/config — public store settings the frontend needs.
func (a *App) handleConfig(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"brand_name":             a.cfg.BrandName,
		"whatsapp_number":        a.cfg.StoreWhatsApp,
		"currency":               "NGN",
		"paystack_enabled":       a.cfg.PaystackSecretKey != "",
		"transfer_enabled":       a.cfg.Bank.AccountNumber != "",
		"whatsapp_order_enabled": a.whatsAppOrdersEnabled(),
		"bank":                   a.cfg.Bank,
	})
}

func (a *App) handleListCategories(w http.ResponseWriter, r *http.Request) {
	cats, err := a.listCategories(r.Context())
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, cats)
}

// GET /api/books?section=fiction&q=achebe&featured=1
func (a *App) handleListBooks(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit < 0 || limit > 200 {
		limit = 0
	}
	books, err := a.listBooks(r.Context(), BookFilter{
		CategorySlug: q.Get("section"),
		Query:        q.Get("q"),
		FeaturedOnly: q.Get("featured") == "1",
		Sort:         q.Get("sort"),
		Limit:        limit,
	})
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, books)
}

func (a *App) handleGetBook(w http.ResponseWriter, r *http.Request) {
	id, err := pathID(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "Book not found")
		return
	}
	b, err := a.getBook(r.Context(), id)
	if errors.Is(err, errNotFound) || (err == nil && !b.Active) {
		writeError(w, http.StatusNotFound, "Book not found")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, b)
}

type createOrderRequest struct {
	CustomerName    string `json:"customer_name"`
	CustomerEmail   string `json:"customer_email"`
	CustomerPhone   string `json:"customer_phone"`
	DeliveryAddress string `json:"delivery_address"`
	Note            string `json:"note"`
	PaymentMethod   string `json:"payment_method"`
	Items           []struct {
		BookID   int64 `json:"book_id"`
		Quantity int   `json:"quantity"`
	} `json:"items"`
}

type clientError struct{ msg string }

func (e clientError) Error() string { return e.msg }

// POST /api/orders — creates an order with prices taken from the database, never the client.
func (a *App) handleCreateOrder(w http.ResponseWriter, r *http.Request) {
	var req createOrderRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	req.CustomerName = strings.TrimSpace(req.CustomerName)
	req.CustomerEmail = strings.TrimSpace(req.CustomerEmail)
	req.CustomerPhone = strings.TrimSpace(req.CustomerPhone)
	req.DeliveryAddress = strings.TrimSpace(req.DeliveryAddress)
	req.Note = strings.TrimSpace(req.Note)

	switch {
	case req.CustomerName == "" || req.CustomerPhone == "" || req.DeliveryAddress == "":
		writeError(w, http.StatusBadRequest, "Name, phone number and delivery address are required")
		return
	case !strings.Contains(req.CustomerEmail, "@") || len(req.CustomerEmail) > 200:
		writeError(w, http.StatusBadRequest, "Please enter a valid email address")
		return
	case len(req.CustomerName) > 200 || len(req.CustomerPhone) > 40 || len(req.DeliveryAddress) > 1000 || len(req.Note) > 1000:
		writeError(w, http.StatusBadRequest, "One of the fields is too long")
		return
	case len(req.Items) == 0 || len(req.Items) > 50:
		writeError(w, http.StatusBadRequest, "Your cart is empty")
		return
	}
	switch req.PaymentMethod {
	case "paystack":
		if a.cfg.PaystackSecretKey == "" {
			writeError(w, http.StatusBadRequest, "Card payment is not available right now, please pay by bank transfer")
			return
		}
	case "transfer":
		if a.cfg.Bank.AccountNumber == "" {
			writeError(w, http.StatusBadRequest, "Bank transfer is not available right now")
			return
		}
	case "whatsapp":
		if !a.whatsAppOrdersEnabled() {
			writeError(w, http.StatusBadRequest, "Please choose Paystack or bank transfer")
			return
		}
	default:
		writeError(w, http.StatusBadRequest, "Choose a payment method")
		return
	}

	// Merge duplicate lines, keeping the cart's order.
	qty := map[int64]int{}
	var ids []int64
	for _, it := range req.Items {
		if it.Quantity < 1 || it.Quantity > 100 {
			writeError(w, http.StatusBadRequest, "Invalid quantity")
			return
		}
		if _, seen := qty[it.BookID]; !seen {
			ids = append(ids, it.BookID)
		}
		qty[it.BookID] += it.Quantity
	}

	ref, err := a.insertOrder(r.Context(), req, ids, qty)
	if ce, ok := errors.AsType[clientError](err); ok {
		writeError(w, http.StatusBadRequest, ce.msg)
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	o, err := a.getOrderByRef(r.Context(), ref)
	if err != nil {
		serverError(w, err)
		return
	}

	a.logHistory(r.Context(), actorCustomer, "order", "placed", o.Reference,
		fmt.Sprintf("New order %s from %s: %s, %s", o.Reference, o.CustomerName, formatNaira(o.Total), methodWord(o.PaymentMethod)), nil)

	resp := map[string]any{"order": o}
	if o.PaymentMethod == "paystack" {
		authURL, err := a.paystackInitialize(r.Context(), o)
		if err != nil {
			log.Printf("paystack initialize %s: %v", ref, err)
			_, _ = a.db.ExecContext(r.Context(), `UPDATE orders SET status = ? WHERE reference = ?`, StatusCancelled, ref)
			a.logHistory(r.Context(), actorSystem, "order", "status", ref,
				fmt.Sprintf("Order %s cancelled: Paystack could not start the payment", ref),
				[]Change{{"Status", statusWord(StatusPendingPayment), statusWord(StatusCancelled)}})
			writeError(w, http.StatusBadGateway, "Could not start card payment. Please try again or pay by bank transfer.")
			return
		}
		resp["authorization_url"] = authURL
	} else if o.PaymentMethod == "transfer" {
		resp["bank"] = a.cfg.Bank
	} else {
		a.notifyOwner(ref, "NEW ORDER - WHATSAPP (agree payment with the customer)")
	}
	writeJSON(w, http.StatusCreated, resp)
}

func (a *App) insertOrder(ctx context.Context, req createOrderRequest, ids []int64, qty map[int64]int) (string, error) {
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()

	type line struct {
		id    int64
		title string
		price int64
		qty   int
	}
	var lines []line
	var total int64
	for _, id := range ids {
		var l line
		var stock int
		var active bool
		err := tx.QueryRowContext(ctx, `SELECT title, price, stock, active FROM books WHERE id = ?`, id).
			Scan(&l.title, &l.price, &stock, &active)
		if errors.Is(err, sql.ErrNoRows) || (err == nil && !active) {
			return "", clientError{"One of the books in your cart is no longer available. Please refresh your cart."}
		}
		if err != nil {
			return "", err
		}
		if stock < qty[id] {
			if stock == 0 {
				return "", clientError{fmt.Sprintf("%q is out of stock", l.title)}
			}
			return "", clientError{fmt.Sprintf("Only %d copies of %q are left", stock, l.title)}
		}
		l.id, l.qty = id, qty[id]
		total += l.price * int64(l.qty)
		lines = append(lines, l)
	}

	ref := newReference()
	res, err := tx.ExecContext(ctx, `INSERT INTO orders (reference, customer_name, customer_email, customer_phone,
		delivery_address, note, payment_method, status, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		ref, req.CustomerName, req.CustomerEmail, req.CustomerPhone, req.DeliveryAddress, req.Note,
		req.PaymentMethod, StatusPendingPayment, total)
	if err != nil {
		return "", err
	}
	orderID, _ := res.LastInsertId()
	for _, l := range lines {
		if _, err := tx.ExecContext(ctx, `INSERT INTO order_items (order_id, book_id, title, price, quantity) VALUES (?, ?, ?, ?, ?)`,
			orderID, l.id, l.title, l.price, l.qty); err != nil {
			return "", err
		}
	}
	return ref, tx.Commit()
}

// GET /api/orders/{ref}
func (a *App) handleGetOrder(w http.ResponseWriter, r *http.Request) {
	o, err := a.getOrderByRef(r.Context(), r.PathValue("ref"))
	if errors.Is(err, errNotFound) {
		writeError(w, http.StatusNotFound, "Order not found")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, o)
}

// POST /api/orders/{ref}/transfer-confirm — the buyer says they have sent the bank transfer.
func (a *App) handleTransferConfirm(w http.ResponseWriter, r *http.Request) {
	var req struct {
		SenderName string `json:"sender_name"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.SenderName = strings.TrimSpace(req.SenderName)
	if req.SenderName == "" || len(req.SenderName) > 200 {
		writeError(w, http.StatusBadRequest, "Enter the name on the account you paid from")
		return
	}
	ref := r.PathValue("ref")
	res, err := a.db.ExecContext(r.Context(), `UPDATE orders SET status = ?, transfer_sender = ?
		WHERE reference = ? AND payment_method = 'transfer' AND status = ?`,
		StatusAwaitingConfirmation, req.SenderName, ref, StatusPendingPayment)
	if err != nil {
		serverError(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 1 {
		a.notifyOwner(ref, "NEW ORDER - BANK TRANSFER (please confirm you received the money)")
		a.logHistory(r.Context(), actorCustomer, "order", "status", ref,
			fmt.Sprintf("Order %s: customer says the transfer was sent (from %s)", ref, req.SenderName),
			[]Change{{"Status", statusWord(StatusPendingPayment), statusWord(StatusAwaitingConfirmation)}})
	}
	o, err := a.getOrderByRef(r.Context(), ref)
	if errors.Is(err, errNotFound) {
		writeError(w, http.StatusNotFound, "Order not found")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, o)
}
