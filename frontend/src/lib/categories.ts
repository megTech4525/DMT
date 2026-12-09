"use client";

import { useEffect, useState } from "react";
import { api, type Category } from "./api";

let cache: Promise<Category[]> | null = null;

/** Sections list, fetched once per page load and shared by every component. */
export function useCategories(): Category[] {
  const [cats, setCats] = useState<Category[]>([]);
  useEffect(() => {
    cache ??= api<Category[]>("/api/categories").catch((e) => {
      cache = null;
      throw e;
    });
    let alive = true;
    cache.then((c) => alive && setCats(c)).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return cats;
}
