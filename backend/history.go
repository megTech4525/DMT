package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// History: a log of every change made to the store (books, sections, orders, images,
// admin sign-ins), shown in the admin page and filterable by day or month.

// Nigeria is on West Africa Time all year (UTC+1, no daylight saving), so days and
// months in the history are counted in that time, not in the server's UTC.
var storeZone = time.FixedZone("WAT", 60*60)

const historyTZOffset = "+1 hour" // the same offset, for SQLite's date functions

const (
	actorAdmin    = "admin"
	actorCustomer = "customer"
	actorSystem   = "system" // e.g. Paystack confirming a payment
)

type Change struct {
	Field string `json:"field"`
	From  string `json:"from"`
	To    string `json:"to"`
}

type HistoryEntry struct {
	ID        int64    `json:"id"`
	CreatedAt string   `json:"created_at"`
	Actor     string   `json:"actor"`
	Kind      string   `json:"kind"` // book | section | order | image | login
	Action    string   `json:"action"`
	Summary   string   `json:"summary"`
	Ref       string   `json:"ref"` // book id, order reference...
	Changes   []Change `json:"changes"`
}

// logHistory records one event. A failure is only logged: it must never break the change itself.
func (a *App) logHistory(ctx context.Context, actor, kind, action, ref, summary string, changes []Change) {
	details := "[]"
	if len(changes) > 0 {
		if b, err := json.Marshal(changes); err == nil {
			details = string(b)
		}
	}
	// Our own short timeout: the request may already be finishing.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
	defer cancel()
	_, err := a.db.ExecContext(ctx, `INSERT INTO history (created_at, actor, kind, action, ref, summary, details)
		VALUES (?, ?, ?, ?, ?, ?, ?)`, nowUTC(), actor, kind, action, ref, summary, details)
	if err != nil {
		log.Printf("history: %v", err)
	}
}

// Failed sign-ins are written at most once a minute, so password guessing can't flood the table.
var failedLogins struct {
	sync.Mutex
	count  int
	logged time.Time
}

func (a *App) logFailedLogin(ctx context.Context) {
	failedLogins.Lock()
	failedLogins.count++
	if time.Since(failedLogins.logged) < time.Minute {
		failedLogins.Unlock()
		return
	}
	n := failedLogins.count
	failedLogins.count, failedLogins.logged = 0, time.Now()
	failedLogins.Unlock()
	summary := "Failed admin sign-in (wrong password)"
	if n > 1 {
		summary = fmt.Sprintf("%d failed admin sign-ins (wrong password)", n)
	}
	a.logHistory(ctx, actorAdmin, "login", "failed", "", summary, nil)
}

// bookChanges lists what an edit changed, in words the shop owner understands.
func (a *App) bookChanges(ctx context.Context, old Book, in bookInput) []Change {
	var c []Change
	add := func(field, from, to string) {
		if from != to {
			c = append(c, Change{field, from, to})
		}
	}
	yesNo := func(b bool) string {
		if b {
			return "Yes"
		}
		return "No"
	}
	add("Title", old.Title, in.Title)
	add("Author", old.Author, in.Author)
	add("Price", formatNaira(old.Price), formatNaira(in.Price))
	add("Stock", strconv.Itoa(old.Stock), strconv.Itoa(in.Stock))
	if old.Description != in.Description {
		c = append(c, Change{"Description", shorten(old.Description, 80), shorten(in.Description, 80)})
	}
	if old.CoverURL != in.CoverURL {
		c = append(c, Change{"Cover", coverWord(old.CoverURL), coverWord(in.CoverURL)})
	}
	add("Section", sectionWord(old.CategoryName), sectionWord(a.categoryName(ctx, in.CategoryID)))
	add("Bestseller", yesNo(old.Featured), yesNo(in.Featured))
	add("Visible in store", yesNo(old.Active), yesNo(in.Active))
	return c
}

func (a *App) categoryName(ctx context.Context, id *int64) string {
	if id == nil {
		return ""
	}
	var name string
	_ = a.db.QueryRowContext(ctx, `SELECT name FROM categories WHERE id = ?`, *id).Scan(&name)
	return name
}

func sectionWord(name string) string {
	if name == "" {
		return "None"
	}
	return name
}

func coverWord(url string) string {
	if url == "" {
		return "No cover"
	}
	return "Picture"
}

func shorten(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	if r := []rune(s); len(r) > n {
		return string(r[:n-1]) + "…"
	}
	if s == "" {
		return "(empty)"
	}
	return s
}

func statusWord(s string) string {
	switch s {
	case StatusPendingPayment:
		return "Awaiting payment"
	case StatusAwaitingConfirmation:
		return "Transfer to confirm"
	case StatusPaid:
		return "Paid"
	case StatusShipped:
		return "Shipped"
	case StatusDelivered:
		return "Delivered"
	case StatusCancelled:
		return "Cancelled"
	}
	return s
}

func methodWord(m string) string {
	switch m {
	case "paystack":
		return "Paystack"
	case "transfer":
		return "bank transfer"
	case "whatsapp":
		return "WhatsApp"
	}
	return m
}

var (
	monthRe = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])$`)
	dayRe   = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
)

// GET /api/admin/history?date=2026-12-12 | ?month=2026-12, optional &kind=book&before=<id>
// Returns the newest entries first, 100 at a time, plus how many entries each month has.
func (a *App) handleAdminHistory(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	where := []string{"1=1"}
	var args []any

	// Turn the chosen day or month (in Nigerian time) into a UTC range for the stored times.
	var from, to time.Time
	switch date, month := q.Get("date"), q.Get("month"); {
	case date != "":
		d, err := time.ParseInLocation("2006-01-02", date, storeZone)
		if !dayRe.MatchString(date) || err != nil {
			writeError(w, http.StatusBadRequest, "Pick a valid date")
			return
		}
		from, to = d, d.AddDate(0, 0, 1)
	case month != "":
		m, err := time.ParseInLocation("2006-01", month, storeZone)
		if !monthRe.MatchString(month) || err != nil {
			writeError(w, http.StatusBadRequest, "Pick a valid month")
			return
		}
		from, to = m, m.AddDate(0, 1, 0)
	}
	if !from.IsZero() {
		const layout = "2006-01-02T15:04:05Z"
		where = append(where, "created_at >= ? AND created_at < ?")
		args = append(args, from.UTC().Format(layout), to.UTC().Format(layout))
	}
	if kind := q.Get("kind"); kind != "" {
		where = append(where, "kind = ?")
		args = append(args, kind)
	}
	if before, err := strconv.ParseInt(q.Get("before"), 10, 64); err == nil && before > 0 {
		where = append(where, "id < ?")
		args = append(args, before)
	}

	const pageSize = 100
	rows, err := a.db.QueryContext(r.Context(), `SELECT id, created_at, actor, kind, action, ref, summary, details
		FROM history WHERE `+strings.Join(where, " AND ")+` ORDER BY id DESC LIMIT ?`, append(args, pageSize+1)...)
	if err != nil {
		serverError(w, err)
		return
	}
	defer rows.Close()
	entries := []HistoryEntry{}
	for rows.Next() {
		var e HistoryEntry
		var details string
		if err := rows.Scan(&e.ID, &e.CreatedAt, &e.Actor, &e.Kind, &e.Action, &e.Ref, &e.Summary, &details); err != nil {
			serverError(w, err)
			return
		}
		_ = json.Unmarshal([]byte(details), &e.Changes)
		if e.Changes == nil {
			e.Changes = []Change{}
		}
		entries = append(entries, e)
	}
	if err := rows.Err(); err != nil {
		serverError(w, err)
		return
	}
	hasMore := len(entries) > pageSize
	if hasMore {
		entries = entries[:pageSize]
	}

	type monthCount struct {
		Month string `json:"month"`
		Count int    `json:"count"`
	}
	months := []monthCount{}
	mrows, err := a.db.QueryContext(r.Context(), `SELECT strftime('%Y-%m', created_at, '`+historyTZOffset+`') AS m, COUNT(*)
		FROM history GROUP BY m ORDER BY m DESC`)
	if err != nil {
		serverError(w, err)
		return
	}
	defer mrows.Close()
	for mrows.Next() {
		var mc monthCount
		if err := mrows.Scan(&mc.Month, &mc.Count); err != nil {
			serverError(w, err)
			return
		}
		months = append(months, mc)
	}
	if err := mrows.Err(); err != nil {
		serverError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{"entries": entries, "has_more": hasMore, "months": months})
}
