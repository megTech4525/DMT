"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import BookCard from "@/components/BookCard";
import BookCover from "@/components/BookCover";
import { ChevronRightIcon, LockIcon, ShieldIcon, TruckIcon } from "@/components/icons";
import { WhatsAppChatButton } from "@/components/WhatsAppChat";
import { api, formatNaira, type Book } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { useStoreConfig } from "@/lib/store-config";

// /books/?id=5 — the id comes from the address, so books added later need no rebuild.
export default function BookPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh]" />}>
      <BookDetails />
    </Suspense>
  );
}

function BookDetails() {
  const id = useSearchParams().get("id") ?? "";
  const router = useRouter();
  const { add } = useCart();
  const { config } = useStoreConfig();
  const [book, setBook] = useState<Book | null>(null);
  const [related, setRelated] = useState<Book[]>([]);
  const [error, setError] = useState("");
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    let alive = true;
    setBook(null);
    setQty(1);
    if (!/^\d+$/.test(id)) {
      setError("Book not found");
      return;
    }
    setError("");
    api<Book>(`/api/books/${id}`)
      .then((b) => {
        if (!alive) return;
        setBook(b);
        const qs = b.category_slug ? `section=${b.category_slug}&limit=6` : "featured=1&limit=6";
        api<Book[]>(`/api/books?${qs}`)
          .then((list) => alive && setRelated(list.filter((x) => x.id !== b.id).slice(0, 5)))
          .catch(() => {});
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [id]);

  if (error) {
    return (
      <div className="container-x py-24 text-center">
        <p className="font-serif text-3xl font-bold">Book not found</p>
        <p className="mt-2 text-ink-500">{error}</p>
        <Link href="/" className="btn-primary mt-8">Back to the shop</Link>
      </div>
    );
  }

  if (!book) {
    return (
      <div className="container-x grid animate-pulse gap-10 py-12 md:grid-cols-[minmax(0,420px)_1fr]">
        <div className="aspect-[4/5] rounded-3xl bg-ink-100" />
        <div className="space-y-4 pt-4">
          <div className="h-4 w-24 rounded bg-ink-100" />
          <div className="h-10 w-3/4 rounded bg-ink-100" />
          <div className="h-5 w-1/3 rounded bg-ink-100" />
          <div className="h-9 w-32 rounded bg-ink-100" />
        </div>
      </div>
    );
  }

  const soldOut = book.stock <= 0;
  const addToCart = () => {
    add(book, qty);
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
  };
  const buyNow = () => {
    add(book, qty);
    router.push("/checkout");
  };

  return (
    <>
      <div className="container-x pt-6 sm:pt-8">
        <nav className="flex items-center gap-1.5 overflow-hidden text-sm text-ink-500" aria-label="Breadcrumb">
          <Link href="/" className="shrink-0 hover:text-ink-900">Home</Link>
          <ChevronRightIcon className="h-3.5 w-3.5 shrink-0" />
          {book.category_slug && (
            <>
              <Link href={`/?section=${book.category_slug}#catalog`} className="shrink-0 hover:text-ink-900">{book.category_name}</Link>
              <ChevronRightIcon className="h-3.5 w-3.5 shrink-0" />
            </>
          )}
          <span className="truncate text-ink-800">{book.title}</span>
        </nav>

        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
          {/* Cover on a soft stage */}
          <div className="md:sticky md:top-28 md:self-start">
            <div className="rounded-3xl bg-gradient-to-br from-brand-50 via-ink-100 to-ink-200/60 px-[27%] py-7 sm:px-[18%] sm:py-[12%]">
              <BookCover id={book.id} title={book.title} author={book.author} coverUrl={book.cover_url} priority className="shadow-2xl" />
            </div>
          </div>

          <div className="md:py-4">
            {book.category_name && <p className="eyebrow">{book.category_name}</p>}
            <h1 className="mt-2 font-serif text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{book.title}</h1>
            <p className="mt-3 text-lg text-ink-500">
              by <span className="font-medium text-ink-800">{book.author || "Unknown author"}</span>
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <p className="text-3xl font-bold sm:text-4xl">{formatNaira(book.price)}</p>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  soldOut ? "bg-red-50 text-red-700" : book.stock <= 3 ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {soldOut ? "Out of stock" : book.stock <= 3 ? `Only ${book.stock} left` : "In stock"}
              </span>
            </div>

            {!soldOut && (
              <div className="mt-8 hidden flex-wrap items-center gap-3 md:flex">
                <QtyPicker qty={qty} setQty={setQty} max={book.stock} />
                <button className="btn-outline h-12 px-6" onClick={addToCart}>
                  {added ? "Added to cart ✓" : "Add to cart"}
                </button>
                <button className="btn-accent h-12 px-8" onClick={buyNow}>Buy now</button>
              </div>
            )}

            <ul className="mt-8 grid gap-3 rounded-2xl border border-ink-100 bg-white p-5 text-sm sm:grid-cols-3">
              <li className="flex items-center gap-2.5"><TruckIcon className="h-5 w-5 text-brand-600" /> Nationwide delivery</li>
              <li className="flex items-center gap-2.5"><LockIcon className="h-5 w-5 text-brand-600" /> Secure checkout</li>
              <li className="flex items-center gap-2.5"><ShieldIcon className="h-5 w-5 text-brand-600" /> Quality guaranteed</li>
            </ul>

            {book.description && (
              <div className="mt-10">
                <h2 className="font-serif text-2xl font-bold">About this book</h2>
                <p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-ink-700">{book.description}</p>
              </div>
            )}

            <div className="mt-10 flex flex-col gap-4 rounded-2xl bg-forest-700 p-6 text-white sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold">Questions about this book?</p>
                <p className="text-sm text-white/70">Bulk orders, delivery times, other editions: just ask.</p>
              </div>
              <WhatsAppChatButton
                className="shrink-0"
                label="Ask on WhatsApp"
                message={`Hello ${config.brand_name}, I'm interested in "${book.title}" by ${book.author} (${formatNaira(book.price)}).`}
              />
            </div>
          </div>
        </div>

        {related.length > 0 && (
          <section className="mt-20 border-t border-ink-100 pt-14">
            <div className="flex items-end justify-between">
              <div>
                <p className="eyebrow">Keep browsing</p>
                <h2 className="mt-2 font-serif text-3xl font-bold">You may also like</h2>
              </div>
              {book.category_slug && (
                <Link href={`/?section=${book.category_slug}#catalog`} className="hidden text-sm font-semibold text-ink-700 hover:text-brand-600 sm:block">
                  More in {book.category_name} →
                </Link>
              )}
            </div>
            <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-5">
              {related.map((b) => <BookCard key={b.id} book={b} />)}
            </div>
          </section>
        )}
      </div>

      {/* Sticky purchase bar on phones */}
      {!soldOut && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-100 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.2)] backdrop-blur md:hidden">
          <div className="flex items-center gap-2">
            <QtyPicker qty={qty} setQty={setQty} max={book.stock} compact />
            <button className="btn-outline h-11 flex-1 px-3" onClick={addToCart}>{added ? "Added ✓" : "Add to cart"}</button>
            <button className="btn-accent h-11 flex-1 px-3" onClick={buyNow}>Buy now</button>
          </div>
        </div>
      )}
    </>
  );
}

function QtyPicker({ qty, setQty, max, compact = false }: { qty: number; setQty: (n: number) => void; max: number; compact?: boolean }) {
  return (
    <div className={`flex shrink-0 items-center rounded-full border border-ink-200 bg-white ${compact ? "h-11" : "h-12"}`}>
      <button className="h-full px-3.5 text-lg text-ink-600 hover:text-ink-900" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Fewer copies">−</button>
      <span className="w-6 text-center font-semibold tabular-nums">{qty}</span>
      <button className="h-full px-3.5 text-lg text-ink-600 hover:text-ink-900" onClick={() => setQty(Math.min(max, qty + 1))} aria-label="More copies">+</button>
    </div>
  );
}
