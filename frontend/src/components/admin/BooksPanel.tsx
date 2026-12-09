"use client";

import { useCallback, useEffect, useState } from "react";
import BookCover from "@/components/BookCover";
import { api, formatNaira, type Book, type Category } from "@/lib/api";
import BookForm from "./BookForm";

type Props = { token: string; onError: (e: unknown) => string };

export default function BooksPanel({ token, onError }: Props) {
  const [books, setBooks] = useState<Book[] | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [editing, setEditing] = useState<Book | "new" | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<Book[]>("/api/admin/books", { token }).then(setBooks).catch((e) => setError(onError(e)));
    api<Category[]>("/api/categories").then(setCats).catch(() => {});
  }, [token, onError]);

  useEffect(load, [load]);

  async function remove(id: number) {
    try {
      await api(`/api/admin/books/${id}`, { method: "DELETE", token });
      setConfirmId(null);
      setBooks((list) => list?.filter((b) => b.id !== id) ?? null);
    } catch (e) {
      setError(onError(e));
    }
  }

  const q = query.trim().toLowerCase();
  const shown = (books ?? []).filter(
    (b) => !q || b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q),
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="input sm:max-w-xs" placeholder="Search books" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn-accent w-full sm:ml-auto sm:w-auto" onClick={() => setEditing("new")}>+ Add book</button>
      </div>
      {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!books && !error && <p className="text-ink-500">Loading books…</p>}

      {books && (
        <ul className="space-y-3 md:hidden">
          {shown.map((b) => (
            <li key={b.id} className={`card flex gap-3 p-3 ${b.active ? "" : "opacity-60"}`}>
              <div className="w-14 shrink-0">
                <BookCover id={b.id} title={b.title} author={b.author} coverUrl={b.cover_url} compact />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{b.title}</p>
                <p className="truncate text-sm text-ink-500">{b.author}</p>
                <p className="mt-1 text-sm">
                  <span className="font-semibold">{formatNaira(b.price)}</span>
                  <span className={b.stock === 0 ? "ml-2 font-semibold text-red-600" : "ml-2 text-ink-500"}>{b.stock} in stock</span>
                  {!b.active && <span className="ml-2 text-ink-500">· Hidden</span>}
                </p>
                <div className="mt-2 flex gap-4 text-sm">
                  {confirmId === b.id ? (
                    <>
                      <button className="font-semibold text-red-600" onClick={() => remove(b.id)}>Confirm delete</button>
                      <button className="text-ink-500" onClick={() => setConfirmId(null)}>Cancel</button>
                    </>
                  ) : (
                    <>
                      <button className="font-medium text-ink-900" onClick={() => setEditing(b)}>Edit</button>
                      <button className="text-ink-500" onClick={() => setConfirmId(b.id)}>Remove</button>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
          {shown.length === 0 && <li className="card p-8 text-center text-ink-500">No books found.</li>}
        </ul>
      )}

      {books && (
        <div className="card hidden overflow-x-auto md:block">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-ink-100 text-left text-ink-500">
              <tr>
                <th className="px-4 py-3 font-medium">Book</th>
                <th className="px-4 py-3 font-medium">Section</th>
                <th className="px-4 py-3 font-medium">Price</th>
                <th className="px-4 py-3 font-medium">Stock</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {shown.map((b) => (
                <tr key={b.id} className={b.active ? "" : "opacity-60"}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 shrink-0">
                        <BookCover id={b.id} title={b.title} author={b.author} coverUrl={b.cover_url} compact />
                      </div>
                      <div>
                        <p className="font-semibold">{b.title}</p>
                        <p className="text-ink-500">{b.author}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">{b.category_name || <span className="text-ink-400">—</span>}</td>
                  <td className="px-4 py-3 font-medium">{formatNaira(b.price)}</td>
                  <td className={`px-4 py-3 ${b.stock === 0 ? "font-semibold text-red-600" : ""}`}>{b.stock}</td>
                  <td className="px-4 py-3">
                    {b.active ? "Visible" : "Hidden"}
                    {b.featured && <span className="ml-2 rounded bg-brand-100 px-1.5 py-0.5 text-xs text-brand-700">Featured</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {confirmId === b.id ? (
                      <>
                        <button className="font-semibold text-red-600 hover:underline" onClick={() => remove(b.id)}>Delete</button>
                        <button className="ml-3 text-ink-500 hover:underline" onClick={() => setConfirmId(null)}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button className="font-medium hover:underline" onClick={() => setEditing(b)}>Edit</button>
                        <button className="ml-3 text-ink-500 hover:text-red-600" onClick={() => setConfirmId(b.id)}>Remove</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-ink-500">No books found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <BookForm
          book={editing === "new" ? null : editing}
          categories={cats}
          token={token}
          onError={onError}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            setBooks((list) => {
              if (!list) return [saved];
              return list.some((b) => b.id === saved.id)
                ? list.map((b) => (b.id === saved.id ? saved : b))
                : [saved, ...list];
            });
          }}
        />
      )}
    </div>
  );
}
