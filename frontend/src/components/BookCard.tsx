"use client";

import Link from "next/link";
import { useState } from "react";
import { bookHref, formatNaira, type Book } from "@/lib/api";
import { useCart } from "@/lib/cart";
import BookCover from "./BookCover";
import { CartIcon, CheckIcon } from "./icons";

export default function BookCard({ book, priority = false }: { book: Book; priority?: boolean }) {
  const { add } = useCart();
  const [added, setAdded] = useState(false);
  const soldOut = book.stock <= 0;
  const lowStock = !soldOut && book.stock <= 3;

  function handleAdd() {
    add(book);
    setAdded(true);
    setTimeout(() => setAdded(false), 1600);
  }

  return (
    <article className="group relative flex flex-col">
      <Link
        href={bookHref(book.id)}
        className="relative block rounded-xl bg-ink-100/70 px-[14%] pb-[10%] pt-[12%] transition duration-300 group-hover:bg-brand-50"
      >
        <div className="transition duration-300 group-hover:-translate-y-1.5">
          <BookCover id={book.id} title={book.title} author={book.author} coverUrl={book.cover_url} priority={priority} />
        </div>
        <div className="absolute left-2.5 top-2.5 flex flex-col items-start gap-1">
          {book.featured && (
            <span className="rounded-full bg-ink-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">Bestseller</span>
          )}
          {lowStock && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">Only {book.stock} left</span>
          )}
          {soldOut && (
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-ink-600 ring-1 ring-ink-200">Sold out</span>
          )}
        </div>
      </Link>

      <div className="mt-3 flex flex-1 flex-col px-0.5">
        {book.category_name && <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-600">{book.category_name}</p>}
        <h3 className="mt-1 text-[15px] font-semibold leading-snug text-ink-900 line-clamp-2">
          <Link href={bookHref(book.id)} className="after:absolute after:inset-0 after:content-[''] focus:outline-none">
            {book.title}
          </Link>
        </h3>
        <p className="mt-0.5 text-sm text-ink-500 line-clamp-1">{book.author}</p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="text-base font-bold text-ink-900">{formatNaira(book.price)}</span>
          <button
            onClick={handleAdd}
            disabled={soldOut}
            aria-label={soldOut ? "Sold out" : `Add ${book.title} to cart`}
            className={`relative z-10 inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 rounded-full transition sm:h-9 sm:w-auto sm:px-3.5 ${
              added ? "bg-emerald-600 text-white" : "bg-ink-900 text-white hover:bg-brand-500"
            } disabled:bg-ink-200 disabled:text-ink-400`}
          >
            {added ? <CheckIcon className="h-4.5 w-4.5" /> : <CartIcon className="h-4.5 w-4.5" />}
            <span className="hidden text-xs font-semibold sm:inline">{added ? "Added" : "Add"}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
