"use client";

import Link from "next/link";
import BookCover from "@/components/BookCover";
import { ArrowRightIcon, CartIcon, LockIcon, TrashIcon, WhatsAppIcon } from "@/components/icons";
import { bookHref, formatNaira } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { paymentInfo, useStoreConfig } from "@/lib/store-config";

export default function CartPage() {
  const { config, loaded } = useStoreConfig();
  const pay = paymentInfo(config);
  const { lines, ready, total, count, setQuantity, remove } = useCart();

  if (!ready) return <div className="min-h-[50vh]" />;

  if (lines.length === 0) {
    return (
      <div className="container-x flex flex-col items-center py-24 text-center">
        <span className="grid h-20 w-20 place-items-center rounded-full bg-brand-50 text-brand-600">
          <CartIcon className="h-9 w-9" />
        </span>
        <h1 className="mt-6 font-serif text-3xl font-bold sm:text-4xl">Your cart is empty</h1>
        <p className="mt-2 max-w-sm text-ink-500">Explore the collection and add the books you&apos;d love to read.</p>
        <Link href="/#catalog" className="btn-primary mt-8 px-7 py-3">Browse books <ArrowRightIcon className="h-4 w-4" /></Link>
      </div>
    );
  }

  return (
    <div className="container-x pb-32 pt-8 sm:pt-12 lg:pb-0">
      <h1 className="font-serif text-3xl font-bold sm:text-4xl">Your cart</h1>
      <p className="mt-1 text-ink-500">{count} {count === 1 ? "item" : "items"}</p>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <ul className="card divide-y divide-ink-100">
          {lines.map(({ book, quantity }) => (
            <li key={book.id} className="flex gap-4 p-4 sm:gap-6 sm:p-6">
              <Link href={bookHref(book.id)} className="w-20 shrink-0 sm:w-24">
                <BookCover id={book.id} title={book.title} author={book.author} coverUrl={book.cover_url} compact />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={bookHref(book.id)} className="font-semibold leading-snug hover:text-brand-600 line-clamp-2">{book.title}</Link>
                    <p className="mt-0.5 truncate text-sm text-ink-500">{book.author}</p>
                  </div>
                  <p className="shrink-0 font-bold">{formatNaira(book.price * quantity)}</p>
                </div>
                <p className="mt-1 text-xs text-ink-400">{formatNaira(book.price)} each</p>
                <div className="mt-auto flex items-center justify-between pt-3">
                  <div className="flex h-10 items-center rounded-full border border-ink-200">
                    <button className="h-full px-3.5 text-ink-600 hover:text-ink-900" onClick={() => setQuantity(book.id, quantity - 1)} aria-label="Fewer">−</button>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums">{quantity}</span>
                    <button className="h-full px-3.5 text-ink-600 hover:text-ink-900" onClick={() => setQuantity(book.id, quantity + 1)} aria-label="More">+</button>
                  </div>
                  <button className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm text-ink-500 hover:bg-red-50 hover:text-red-600" onClick={() => remove(book.id)}>
                    <TrashIcon className="h-4 w-4" /> <span className="hidden sm:inline">Remove</span>
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <aside className="card hidden p-6 lg:sticky lg:top-28 lg:block">
          <h2 className="text-lg font-semibold">Order summary</h2>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-ink-500">Subtotal</dt><dd className="font-medium">{formatNaira(total)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-500">Delivery</dt><dd className="text-ink-500">Arranged after order</dd></div>
          </dl>
          <div className="mt-5 flex justify-between border-t border-ink-100 pt-5 text-lg font-bold">
            <span>Total</span><span>{formatNaira(total)}</span>
          </div>
          <Link href="/checkout" className="btn-accent mt-6 h-12 w-full text-[15px]">Proceed to checkout <ArrowRightIcon className="h-4 w-4" /></Link>
          {loaded && (
            <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-ink-500">
              {pay.online ? <LockIcon className="h-3.5 w-3.5" /> : <WhatsAppIcon className="h-3.5 w-3.5" />} {pay.long}
            </p>
          )}
          <Link href="/#catalog" className="mt-4 block text-center text-sm font-medium text-ink-600 hover:text-ink-900">Continue shopping</Link>
        </aside>
      </div>

      {/* Sticky checkout bar on phones and tablets */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-100 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.2)] backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-3xl items-center gap-4">
          <div>
            <p className="text-xs text-ink-500">Total</p>
            <p className="text-lg font-bold leading-tight">{formatNaira(total)}</p>
          </div>
          <Link href="/checkout" className="btn-accent h-12 flex-1 text-[15px]">Checkout <ArrowRightIcon className="h-4 w-4" /></Link>
        </div>
      </div>
    </div>
  );
}
