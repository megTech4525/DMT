"use client";

import { useState } from "react";
import BookCover from "@/components/BookCover";
import { api, type Book, type Category } from "@/lib/api";

type Props = {
  book: Book | null; // null = new book
  categories: Category[];
  token: string;
  onError: (e: unknown) => string;
  onClose: () => void;
  onSaved: (b: Book) => void;
};

export default function BookForm({ book, categories, token, onError, onClose, onSaved }: Props) {
  const [form, setForm] = useState({
    title: book?.title ?? "",
    author: book?.author ?? "",
    description: book?.description ?? "",
    price: book ? String(book.price / 100) : "",
    stock: book ? String(book.stock) : "1",
    cover_url: book?.cover_url ?? "",
    category_id: book?.category_id ? String(book.category_id) : "",
    featured: book?.featured ?? false,
    active: book?.active ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api<{ url: string }>("/api/admin/upload", { method: "POST", body: fd, token });
      setForm((f) => ({ ...f, cover_url: res.url }));
    } catch (err) {
      setError(onError(err));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const price = Math.round(parseFloat(form.price) * 100);
    if (!(price > 0)) {
      setError("Enter a price in naira");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const body = {
        title: form.title,
        author: form.author,
        description: form.description,
        price,
        stock: parseInt(form.stock || "0", 10),
        cover_url: form.cover_url,
        category_id: form.category_id ? Number(form.category_id) : null,
        featured: form.featured,
        active: form.active,
      };
      const saved = book
        ? await api<Book>(`/api/admin/books/${book.id}`, { method: "PUT", body, token })
        : await api<Book>("/api/admin/books", { method: "POST", body, token });
      onSaved(saved);
    } catch (err) {
      setError(onError(err));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:items-center" onClick={onClose}>
      <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="card w-full max-w-2xl p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">{book ? "Edit book" : "Add a book"}</h2>
          <button type="button" onClick={onClose} className="text-2xl leading-none text-ink-400 hover:text-ink-900" aria-label="Close">×</button>
        </div>

        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 sm:grid-cols-[140px_minmax(0,1fr)]">
          <div>
            <BookCover id={book?.id ?? 0} title={form.title || "Title"} author={form.author || "Author"} coverUrl={form.cover_url} />
            <label className="btn-outline mt-3 w-full cursor-pointer text-xs">
              {uploading ? "Uploading…" : form.cover_url ? "Change cover" : "Upload cover"}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={upload} disabled={uploading} />
            </label>
            {form.cover_url && (
              <button type="button" className="mt-2 w-full text-xs text-ink-500 hover:text-red-600" onClick={() => setForm((f) => ({ ...f, cover_url: "" }))}>
                Remove cover
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="bf-title">Title</label>
              <input id="bf-title" className="input" required value={form.title} onChange={set("title")} />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="bf-author">Author</label>
              <input id="bf-author" className="input" value={form.author} onChange={set("author")} />
            </div>
            <div>
              <label className="label" htmlFor="bf-price">Price (₦)</label>
              <input id="bf-price" className="input" required type="number" min="0" step="0.01" value={form.price} onChange={set("price")} />
            </div>
            <div>
              <label className="label" htmlFor="bf-stock">Copies in stock</label>
              <input id="bf-stock" className="input" required type="number" min="0" step="1" value={form.stock} onChange={set("stock")} />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="bf-cat">Section</label>
              <select id="bf-cat" className="input" value={form.category_id} onChange={set("category_id")}>
                <option value="">No section</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="bf-desc">Description</label>
              <textarea id="bf-desc" className="input min-h-24" value={form.description} onChange={set("description")} />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.active} onChange={set("active")} className="accent-brand-600" />
              Visible in the store
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.featured} onChange={set("featured")} className="accent-brand-600" />
              Featured (shown first)
            </label>
          </div>
        </div>

        {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" className="btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || uploading}>{busy ? "Saving…" : book ? "Save changes" : "Add book"}</button>
        </div>
      </form>
    </div>
  );
}
