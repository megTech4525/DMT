package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

func TestHistoryFilters(t *testing.T) {
	db, err := openDB(Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	a := &App{db: db}
	ctx := context.Background()

	// UTC times. Nigeria is UTC+1, so 23:30 UTC on 31 Dec is already 1 Jan there.
	for _, row := range []struct{ at, kind, summary string }{
		{"2026-11-30T10:00:00Z", "book", "november"},
		{"2026-12-01T09:00:00Z", "order", "december 1"},
		{"2026-12-12T22:59:00Z", "book", "december 12, late"},
		{"2026-12-12T23:30:00Z", "book", "december 13, just after midnight in Lagos"},
		{"2026-12-31T23:30:00Z", "section", "january 1 in Lagos"},
	} {
		if _, err := db.ExecContext(ctx, `INSERT INTO history (created_at, actor, kind, action, summary) VALUES (?, 'admin', ?, 'updated', ?)`,
			row.at, row.kind, row.summary); err != nil {
			t.Fatal(err)
		}
	}

	get := func(query string) (resp struct {
		Entries []HistoryEntry `json:"entries"`
		Months  []struct {
			Month string `json:"month"`
			Count int    `json:"count"`
		} `json:"months"`
	}, code int) {
		w := httptest.NewRecorder()
		a.handleAdminHistory(w, httptest.NewRequest(http.MethodGet, "/api/admin/history?"+query, nil))
		if w.Code == http.StatusOK {
			_ = json.Unmarshal(w.Body.Bytes(), &resp)
		}
		return resp, w.Code
	}
	summaries := func(es []HistoryEntry) []string {
		var s []string
		for _, e := range es {
			s = append(s, e.Summary)
		}
		return s
	}

	cases := map[string][]string{
		"month=2026-12":           {"december 13, just after midnight in Lagos", "december 12, late", "december 1"},
		"month=2027-01":           {"january 1 in Lagos"},
		"date=2026-12-12":         {"december 12, late"},
		"date=2026-12-13":         {"december 13, just after midnight in Lagos"},
		"month=2026-12&kind=book": {"december 13, just after midnight in Lagos", "december 12, late"},
		"":                        {"january 1 in Lagos", "december 13, just after midnight in Lagos", "december 12, late", "december 1", "november"},
	}
	for q, want := range cases {
		resp, code := get(q)
		got := summaries(resp.Entries)
		if code != http.StatusOK || len(got) != len(want) {
			t.Errorf("%q: code %d, got %v, want %v", q, code, got, want)
			continue
		}
		for i := range want {
			if got[i] != want[i] {
				t.Errorf("%q: got %v, want %v", q, got, want)
				break
			}
		}
	}

	resp, _ := get("")
	wantMonths := map[string]int{"2027-01": 1, "2026-12": 3, "2026-11": 1}
	if len(resp.Months) != len(wantMonths) {
		t.Errorf("months: got %+v", resp.Months)
	}
	for _, m := range resp.Months {
		if wantMonths[m.Month] != m.Count {
			t.Errorf("month %s: got %d, want %d", m.Month, m.Count, wantMonths[m.Month])
		}
	}

	for _, bad := range []string{"month=2026-13", "date=2026-02-30", "date=yesterday", "month=26-12"} {
		if _, code := get(bad); code != http.StatusBadRequest {
			t.Errorf("%q: code %d, want 400", bad, code)
		}
	}
}
