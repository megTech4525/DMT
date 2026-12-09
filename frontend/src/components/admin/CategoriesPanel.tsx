"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Category } from "@/lib/api";

type Props = { token: string; onError: (e: unknown) => string };

export default function CategoriesPanel({ token, onError }: Props) {
  const [cats, setCats] = useState<Category[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [confirmId, setConfirmId] = useState<number | null>(null);

  const load = useCallback(() => {
    api<Category[]>("/api/categories").then(setCats).catch((e) => setError(onError(e)));
  }, [onError]);

  useEffect(load, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/api/admin/categories", { method: "POST", body: { name }, token });
      setName("");
      load();
    } catch (err) {
      setError(onError(err));
    }
  }

  async function remove(id: number) {
    try {
      await api(`/api/admin/categories/${id}`, { method: "DELETE", token });
      setConfirmId(null);
      load();
    } catch (err) {
      setError(onError(err));
    }
  }

  return (
    <div className="max-w-2xl">
      <p className="text-sm text-ink-500">Sections are the filters customers use to browse the store.</p>
      <form onSubmit={add} className="mt-4 flex gap-3">
        <input className="input" placeholder="New section, e.g. Poetry" value={name} onChange={(e) => setName(e.target.value)} required />
        <button className="btn-primary shrink-0">Add section</button>
      </form>
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      <ul className="card mt-6 divide-y divide-ink-100">
        {cats.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3">
            <div>
              <p className="font-medium">{c.name}</p>
              <p className="text-xs text-ink-500">{c.book_count} books</p>
            </div>
            {confirmId === c.id ? (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-ink-500">Books stay in the store, unsectioned.</span>
                <button className="font-semibold text-red-600 hover:underline" onClick={() => remove(c.id)}>Delete</button>
                <button className="text-ink-500 hover:underline" onClick={() => setConfirmId(null)}>Cancel</button>
              </div>
            ) : (
              <button className="text-sm text-ink-500 hover:text-red-600" onClick={() => setConfirmId(c.id)}>Remove</button>
            )}
          </li>
        ))}
        {cats.length === 0 && <li className="px-5 py-8 text-center text-ink-500">No sections yet.</li>}
      </ul>
    </div>
  );
}
