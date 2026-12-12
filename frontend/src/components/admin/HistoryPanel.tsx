"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

type Props = { token: string; onError: (e: unknown) => string };

type Change = { field: string; from: string; to: string };
type Entry = {
  id: number;
  created_at: string;
  actor: "admin" | "customer" | "system";
  kind: "book" | "section" | "order" | "image" | "login";
  action: string;
  summary: string;
  ref: string;
  changes: Change[];
};
type HistoryResponse = { entries: Entry[]; has_more: boolean; months: { month: string; count: number }[] };

type Mode = "all" | "month" | "day";

// Days and months are counted in Nigerian time, the same as the server does.
const ZONE = "Africa/Lagos";

function todayInLagos() {
  // en-CA formats dates as YYYY-MM-DD
  return new Date().toLocaleDateString("en-CA", { timeZone: ZONE });
}

function monthLabel(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-NG", { month: "long", year: "numeric", timeZone: "UTC" });
}

function dayKey(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: ZONE });
}

function dayLabel(key: string) {
  const today = todayInLagos();
  const yesterday = new Date(Date.now() - 864e5).toLocaleDateString("en-CA", { timeZone: ZONE });
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-NG", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: ZONE });
}

const kinds: { id: Entry["kind"] | ""; label: string }[] = [
  { id: "", label: "Everything" },
  { id: "order", label: "Orders" },
  { id: "book", label: "Books" },
  { id: "section", label: "Sections" },
  { id: "login", label: "Sign-ins" },
];

const kindStyle: Record<Entry["kind"], { label: string; className: string }> = {
  order: { label: "Order", className: "bg-blue-50 text-blue-700" },
  book: { label: "Book", className: "bg-brand-50 text-brand-700" },
  section: { label: "Section", className: "bg-purple-50 text-purple-700" },
  image: { label: "Image", className: "bg-ink-100 text-ink-700" },
  login: { label: "Sign-in", className: "bg-ink-100 text-ink-700" },
};

const actorLabel: Record<Entry["actor"], string> = {
  admin: "by admin",
  customer: "by customer",
  system: "automatic",
};

function dotColor(e: Entry) {
  if (e.action === "deleted" || (e.kind === "login" && e.action === "failed")) return "bg-red-500";
  if (e.action === "created" || e.action === "placed") return "bg-emerald-500";
  if (e.kind === "login") return "bg-ink-300";
  return "bg-brand-500";
}

export default function HistoryPanel({ token, onError }: Props) {
  const [mode, setMode] = useState<Mode>("month");
  const [month, setMonth] = useState(() => todayInLagos().slice(0, 7));
  const [day, setDay] = useState(todayInLagos);
  const [kind, setKind] = useState<Entry["kind"] | "">("");

  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [months, setMonths] = useState<HistoryResponse["months"]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const query = useCallback(
    (before?: number) => {
      const p = new URLSearchParams();
      if (mode === "month") p.set("month", month);
      if (mode === "day") p.set("date", day);
      if (kind) p.set("kind", kind);
      if (before) p.set("before", String(before));
      return api<HistoryResponse>(`/api/admin/history?${p}`, { token });
    },
    [mode, month, day, kind, token],
  );

  const load = useCallback(() => {
    query()
      .then((r) => {
        setEntries(r.entries);
        setHasMore(r.has_more);
        setMonths(r.months);
        setError("");
      })
      .catch((e) => setError(onError(e)));
  }, [query, onError]);

  useEffect(() => {
    setEntries(null);
    load();
  }, [load]);

  async function loadMore() {
    if (!entries?.length) return;
    setLoadingMore(true);
    try {
      const r = await query(entries[entries.length - 1].id);
      setEntries((list) => [...(list ?? []), ...r.entries]);
      setHasMore(r.has_more);
    } catch (e) {
      setError(onError(e));
    } finally {
      setLoadingMore(false);
    }
  }

  // The current month is always offered, even before anything has happened in it.
  const thisMonth = todayInLagos().slice(0, 7);
  const monthOptions = months.some((m) => m.month === thisMonth) ? [...months] : [{ month: thisMonth, count: 0 }, ...months];
  if (!monthOptions.some((m) => m.month === month)) monthOptions.push({ month, count: 0 });
  monthOptions.sort((a, b) => b.month.localeCompare(a.month));

  // Group entries under a heading per day.
  const groups: { key: string; items: Entry[] }[] = [];
  for (const e of entries ?? []) {
    const key = dayKey(e.created_at);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(e);
    else groups.push({ key, items: [e] });
  }

  const periodText =
    mode === "all" ? "since the store started" : mode === "month" ? `in ${monthLabel(month)}` : `on ${dayLabel(day).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase())}`;

  return (
    <div>
      <div className="card mb-5 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex rounded-full border border-ink-200 bg-ink-50 p-1 text-sm font-semibold">
            {(
              [
                ["day", "Day"],
                ["month", "Month"],
                ["all", "All time"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setMode(id)}
                className={`rounded-full px-4 py-1.5 transition ${mode === id ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-900"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === "month" && (
            <label className="min-w-0">
              <span className="sr-only">Month</span>
              <select className="input h-10 w-auto py-0" value={month} onChange={(e) => setMonth(e.target.value)}>
                {monthOptions.map((m) => (
                  <option key={m.month} value={m.month}>
                    {monthLabel(m.month)} ({m.count})
                  </option>
                ))}
              </select>
            </label>
          )}

          {mode === "day" && (
            <label className="min-w-0">
              <span className="sr-only">Date</span>
              <input
                type="date"
                className="input h-10 w-auto py-0"
                value={day}
                max={todayInLagos()}
                onChange={(e) => e.target.value && setDay(e.target.value)}
              />
            </label>
          )}

          <label className="min-w-0">
            <span className="sr-only">Type of change</span>
            <select className="input h-10 w-auto py-0" value={kind} onChange={(e) => setKind(e.target.value as Entry["kind"] | "")}>
              {kinds.map((k) => (
                <option key={k.id} value={k.id}>{k.label}</option>
              ))}
            </select>
          </label>

          <button className="btn-outline h-10 sm:ml-auto" onClick={load}>Refresh</button>
        </div>
      </div>

      {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!entries && !error && <p className="text-ink-500">Loading history…</p>}

      {entries && (
        <p className="mb-4 text-sm text-ink-500">
          {entries.length === 0 ? "No changes" : `${entries.length}${hasMore ? "+" : ""} change${entries.length === 1 ? "" : "s"}`} {periodText}
          {kind && ` · ${kinds.find((k) => k.id === kind)?.label.toLowerCase()} only`}
        </p>
      )}

      {entries && entries.length === 0 && (
        <div className="card p-10 text-center text-ink-500">
          Nothing was changed {periodText}.
          <br />
          <span className="text-sm">Changes made from now on appear here: books, sections, orders and sign-ins.</span>
        </div>
      )}

      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.key}>
            <h3 className="mb-2 text-sm font-semibold text-ink-700">{dayLabel(g.key)}</h3>
            <ol className="card divide-y divide-ink-100">
              {g.items.map((e) => (
                <li key={e.id} className="flex gap-3 p-4">
                  <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${dotColor(e)}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="min-w-0 break-words font-medium text-ink-900">{e.summary}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-500">
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${kindStyle[e.kind]?.className ?? "bg-ink-100"}`}>
                        {kindStyle[e.kind]?.label ?? e.kind}
                      </span>
                      <span>{timeLabel(e.created_at)}</span>
                      <span aria-hidden>·</span>
                      <span>{actorLabel[e.actor] ?? e.actor}</span>
                    </div>
                    {e.changes.length > 0 && (
                      <ul className="mt-2.5 space-y-1 rounded-lg bg-ink-50 p-3 text-sm">
                        {e.changes.map((c, i) => (
                          <li key={i} className="grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)] sm:grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-2">
                            <span className="text-ink-500">{c.field}</span>
                            <span className="min-w-0 break-words">
                              <span className="text-ink-500 line-through decoration-ink-300">{c.from}</span>
                              <span className="mx-1.5 text-ink-400">→</span>
                              <span className="font-medium text-ink-900">{c.to}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>

      {hasMore && (
        <div className="mt-6 text-center">
          <button className="btn-outline" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? "Loading…" : "Show older changes"}
          </button>
        </div>
      )}
    </div>
  );
}
