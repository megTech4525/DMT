"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Book } from "./api";

export type CartBook = Pick<Book, "id" | "title" | "author" | "price" | "cover_url" | "stock">;
export type CartLine = { book: CartBook; quantity: number };

type CartContextValue = {
  lines: CartLine[];
  ready: boolean;
  count: number;
  total: number;
  add: (book: CartBook, quantity?: number) => void;
  setQuantity: (bookId: number, quantity: number) => void;
  remove: (bookId: number) => void;
  clear: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);
const STORAGE_KEY = "dmt-cart";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setLines(JSON.parse(saved));
    } catch {
      /* ignore broken storage */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  }, [lines, ready]);

  const add = useCallback((book: CartBook, quantity = 1) => {
    setLines((prev) => {
      const existing = prev.find((l) => l.book.id === book.id);
      if (existing) {
        return prev.map((l) =>
          l.book.id === book.id
            ? { book, quantity: Math.min(l.quantity + quantity, Math.max(book.stock, 1)) }
            : l,
        );
      }
      return [...prev, { book, quantity: Math.min(quantity, Math.max(book.stock, 1)) }];
    });
  }, []);

  const setQuantity = useCallback((bookId: number, quantity: number) => {
    setLines((prev) =>
      prev.map((l) =>
        l.book.id === bookId
          ? { ...l, quantity: Math.max(1, Math.min(quantity, Math.max(l.book.stock, 1))) }
          : l,
      ),
    );
  }, []);

  const remove = useCallback((bookId: number) => {
    setLines((prev) => prev.filter((l) => l.book.id !== bookId));
  }, []);

  const clear = useCallback(() => setLines([]), []);

  const value = useMemo<CartContextValue>(
    () => ({
      lines,
      ready,
      count: lines.reduce((n, l) => n + l.quantity, 0),
      total: lines.reduce((n, l) => n + l.quantity * l.book.price, 0),
      add,
      setQuantity,
      remove,
      clear,
    }),
    [lines, ready, add, setQuantity, remove, clear],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
