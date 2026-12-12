"use client";

import { useCallback, useEffect, useState } from "react";
import BooksPanel from "@/components/admin/BooksPanel";
import CategoriesPanel from "@/components/admin/CategoriesPanel";
import HistoryPanel from "@/components/admin/HistoryPanel";
import OrdersPanel from "@/components/admin/OrdersPanel";
import Photo from "@/components/Photo";
import { photos } from "@/lib/images";
import { api, ApiError } from "@/lib/api";

const TOKEN_KEY = "dmt-admin-token";
type Tab = "orders" | "books" | "sections" | "history";

export default function AdminPage() {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("orders");

  useEffect(() => {
    setToken(localStorage.getItem(TOKEN_KEY));
    setReady(true);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
  }, []);

  // Any 401 from an admin call means the session expired.
  const onError = useCallback(
    (e: unknown): string => {
      if (e instanceof ApiError && e.status === 401) logout();
      return (e as Error).message;
    },
    [logout],
  );

  if (!ready) return null;
  if (!token) {
    return (
      <Login
        onLogin={(t) => {
          localStorage.setItem(TOKEN_KEY, t);
          setToken(t);
        }}
      />
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "orders", label: "Orders" },
    { id: "books", label: "Books" },
    { id: "sections", label: "Sections" },
    { id: "history", label: "History" },
  ];

  return (
    <div className="container-x py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif text-3xl font-bold">Store admin</h1>
        <button onClick={logout} className="btn-outline">Log out</button>
      </div>
      <div className="no-scrollbar mt-6 flex gap-1 overflow-x-auto border-b border-ink-200">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              tab === t.id ? "border-brand-500 text-ink-900" : "border-transparent text-ink-500 hover:text-ink-900"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-6">
        {tab === "orders" && <OrdersPanel token={token} onError={onError} />}
        {tab === "books" && <BooksPanel token={token} onError={onError} />}
        {tab === "sections" && <CategoriesPanel token={token} onError={onError} />}
        {tab === "history" && <HistoryPanel token={token} onError={onError} />}
      </div>
    </div>
  );
}

function Login({ onLogin }: { onLogin: (token: string) => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api<{ token: string }>("/api/admin/login", { method: "POST", body: { password } });
      onLogin(res.token);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-2">
      <div className="relative hidden lg:block">
        <Photo id={photos.library} alt="" priority sizes="50vw" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-900/80 to-ink-900/10" />
        <div className="absolute bottom-0 p-12 text-white">
          <p className="font-serif text-3xl font-bold">Manage your bookstore</p>
          <p className="mt-2 text-white/75">Orders, books and sections, all in one place.</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-4 py-16">
      <form onSubmit={submit} className="card w-full max-w-sm p-8">
        <h1 className="font-serif text-3xl font-bold">Admin login</h1>
        <p className="mt-1 text-sm text-ink-500">DMT Book Hub store management</p>
        <label className="label mt-6" htmlFor="pw">Password</label>
        <input id="pw" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
        <button className="btn-primary mt-6 h-12 w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      </div>
    </div>
  );
}
