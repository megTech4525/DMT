package main

import (
	"context"
	"database/sql"
	"embed"
	"fmt"
	"io/fs"
	"log"
	"path/filepath"
	"strings"
	"time"

	"github.com/tursodatabase/libsql-client-go/libsql"
	_ "modernc.org/sqlite"
)

const nowSQL = `(strftime('%Y-%m-%dT%H:%M:%SZ','now'))`

const schema = `
CREATE TABLE IF NOT EXISTS categories (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	name       TEXT NOT NULL,
	slug       TEXT NOT NULL UNIQUE,
	created_at TEXT NOT NULL DEFAULT ` + nowSQL + `
);

CREATE TABLE IF NOT EXISTS books (
	id          INTEGER PRIMARY KEY AUTOINCREMENT,
	title       TEXT NOT NULL,
	author      TEXT NOT NULL DEFAULT '',
	description TEXT NOT NULL DEFAULT '',
	price       INTEGER NOT NULL,            -- in kobo
	stock       INTEGER NOT NULL DEFAULT 0,
	cover_url   TEXT NOT NULL DEFAULT '',
	category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
	featured    INTEGER NOT NULL DEFAULT 0,
	active      INTEGER NOT NULL DEFAULT 1,
	created_at  TEXT NOT NULL DEFAULT ` + nowSQL + `
);
CREATE INDEX IF NOT EXISTS idx_books_category ON books(category_id);

CREATE TABLE IF NOT EXISTS orders (
	id               INTEGER PRIMARY KEY AUTOINCREMENT,
	reference        TEXT NOT NULL UNIQUE,
	customer_name    TEXT NOT NULL,
	customer_email   TEXT NOT NULL,
	customer_phone   TEXT NOT NULL,
	delivery_address TEXT NOT NULL,
	note             TEXT NOT NULL DEFAULT '',
	payment_method   TEXT NOT NULL,          -- paystack | transfer | whatsapp
	status           TEXT NOT NULL,
	total            INTEGER NOT NULL,       -- in kobo
	transfer_sender  TEXT NOT NULL DEFAULT '',
	paid_at          TEXT,
	created_at       TEXT NOT NULL DEFAULT ` + nowSQL + `
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS order_items (
	id       INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
	book_id  INTEGER,                         -- no FK: books may be deleted later
	title    TEXT NOT NULL,
	price    INTEGER NOT NULL,
	quantity INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

-- Book covers. Kept in the database (not in a folder) so they survive servers whose disk is wiped.
CREATE TABLE IF NOT EXISTS images (
	name         TEXT PRIMARY KEY,           -- e.g. "3f9a....jpg" or "samples/atomic-habits.jpg"
	content_type TEXT NOT NULL,
	data         BLOB NOT NULL,
	created_at   TEXT NOT NULL DEFAULT ` + nowSQL + `
);

-- Everything that changed in the store, newest last (shown in the admin "History" tab).
CREATE TABLE IF NOT EXISTS history (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	created_at TEXT NOT NULL,                -- UTC, e.g. 2026-12-12T09:30:00Z
	actor      TEXT NOT NULL,                -- admin | customer | system
	kind       TEXT NOT NULL,                -- book | section | order | image | login
	action     TEXT NOT NULL,                -- created | updated | deleted | status | ...
	ref        TEXT NOT NULL DEFAULT '',
	summary    TEXT NOT NULL,
	details    TEXT NOT NULL DEFAULT '[]'    -- JSON list of {field, from, to}
);
CREATE INDEX IF NOT EXISTS idx_history_created ON history(created_at);
`

// openDB connects to Turso when TURSO_DATABASE_URL is set, otherwise to a local SQLite file.
// Both speak the same SQL, so the rest of the code doesn't care which one it gets.
func openDB(cfg Config) (*sql.DB, error) {
	var db *sql.DB
	if cfg.TursoURL != "" {
		var opts []libsql.Option
		if cfg.TursoToken != "" {
			opts = append(opts, libsql.WithAuthToken(cfg.TursoToken))
		}
		connector, err := libsql.NewConnector(cfg.TursoURL, opts...)
		if err != nil {
			return nil, fmt.Errorf("turso: %w", err)
		}
		db = sql.OpenDB(connector)
		log.Printf("database: Turso (%s)", redactURL(cfg.TursoURL))
	} else {
		// file: URIs need forward slashes, also on Windows (C:\data\x.db -> C:/data/x.db).
		dsn := fmt.Sprintf("file:%s?_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)", filepath.ToSlash(cfg.DBPath))
		var err error
		if db, err = sql.Open("sqlite", dsn); err != nil {
			return nil, err
		}
		log.Printf("database: local file %s", cfg.DBPath)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if _, err := db.ExecContext(ctx, schema); err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}

// redactURL drops anything after "?" so a token pasted into the URL never reaches the logs.
func redactURL(u string) string {
	u, _, _ = strings.Cut(u, "?")
	return u
}

//go:embed samplecovers/*.jpg
var sampleCovers embed.FS

// installSampleCovers stores the bundled covers of the sample books in the images table
// and attaches them to sample books that have no cover yet.
func installSampleCovers(db *sql.DB) error {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	entries, err := fs.ReadDir(sampleCovers, "samplecovers")
	if err != nil {
		return err
	}
	have := map[string]bool{}
	rows, err := db.QueryContext(ctx, `SELECT name FROM images WHERE name LIKE 'samples/%'`)
	if err != nil {
		return err
	}
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			rows.Close()
			return err
		}
		have[name] = true
	}
	rows.Close()

	slugToURL := map[string]string{}
	for _, e := range entries {
		name := "samples/" + e.Name()
		slugToURL[strings.TrimSuffix(e.Name(), filepath.Ext(e.Name()))] = "/uploads/" + name
		if have[name] {
			continue // stored on an earlier start
		}
		data, err := sampleCovers.ReadFile("samplecovers/" + e.Name())
		if err != nil {
			return err
		}
		if _, err := db.ExecContext(ctx, `INSERT OR IGNORE INTO images (name, content_type, data) VALUES (?, 'image/jpeg', ?)`, name, data); err != nil {
			return err
		}
	}

	type book struct {
		id    int64
		title string
	}
	var bare []book
	rows, err = db.QueryContext(ctx, `SELECT id, title FROM books WHERE cover_url = ''`)
	if err != nil {
		return err
	}
	for rows.Next() {
		var b book
		if err := rows.Scan(&b.id, &b.title); err != nil {
			rows.Close()
			return err
		}
		bare = append(bare, b)
	}
	rows.Close()
	for _, b := range bare {
		if url, ok := slugToURL[slugify(b.title)]; ok {
			if _, err := db.ExecContext(ctx, `UPDATE books SET cover_url = ? WHERE id = ?`, url, b.id); err != nil {
				return err
			}
		}
	}
	return nil
}

func seed(db *sql.DB) error {
	var n int
	if err := db.QueryRow(`SELECT COUNT(*) FROM categories`).Scan(&n); err != nil || n > 0 {
		return err
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	sections := []string{"Fiction", "Non-Fiction", "Business & Finance", "Self-Help", "Religion & Spirituality", "Children", "Academic & Textbooks"}
	ids := map[string]int64{}
	for _, name := range sections {
		res, err := tx.Exec(`INSERT INTO categories (name, slug) VALUES (?, ?)`, name, slugify(name))
		if err != nil {
			return err
		}
		ids[name], _ = res.LastInsertId()
	}

	books := []struct {
		title, author, desc, section string
		naira                        int64
		stock                        int
		featured                     bool
	}{
		{"Things Fall Apart", "Chinua Achebe", "The story of Okonkwo, a proud Igbo leader, and the collision between his world and colonial rule.", "Fiction", 6500, 12, true},
		{"Half of a Yellow Sun", "Chimamanda Ngozi Adichie", "Three lives swept up in the Nigerian Civil War, told with warmth and devastating clarity.", "Fiction", 9000, 8, true},
		{"Purple Hibiscus", "Chimamanda Ngozi Adichie", "A teenage girl's coming of age in a household ruled by a devout and violent father.", "Fiction", 7500, 10, false},
		{"Born a Crime", "Trevor Noah", "A memoir of growing up mixed-race in apartheid and post-apartheid South Africa.", "Non-Fiction", 9500, 6, false},
		{"Rich Dad Poor Dad", "Robert T. Kiyosaki", "Lessons on money, assets and financial independence through the contrast of two father figures.", "Business & Finance", 8000, 15, true},
		{"The Psychology of Money", "Morgan Housel", "Short stories on how people think about wealth, greed and happiness.", "Business & Finance", 10500, 9, false},
		{"Atomic Habits", "James Clear", "A practical framework for building good habits and breaking bad ones, one small change at a time.", "Self-Help", 12000, 20, true},
		{"The Purpose Driven Life", "Rick Warren", "A 40-day devotional journey exploring the question: what on earth am I here for?", "Religion & Spirituality", 7000, 7, false},
		{"Eze Goes to School", "Onuora Nzekwu & Michael Crowder", "A beloved children's classic about a village boy's determination to get an education.", "Children", 3500, 25, false},
		{"Introduction to Algorithms", "Cormen, Leiserson, Rivest & Stein", "The standard reference on algorithms and data structures for students and engineers.", "Academic & Textbooks", 45000, 3, false},
	}
	for _, b := range books {
		_, err := tx.Exec(`INSERT INTO books (title, author, description, price, stock, category_id, featured) VALUES (?, ?, ?, ?, ?, ?, ?)`,
			b.title, b.author, b.desc, b.naira*100, b.stock, ids[b.section], b2i(b.featured))
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}
