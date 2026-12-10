"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { whatsappLink } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { useCategories } from "@/lib/categories";
import { paymentInfo, useStoreConfig } from "@/lib/store-config";
import { BookIcon, CartIcon, ChevronRightIcon, CloseIcon, MenuIcon, SearchIcon, WhatsAppIcon } from "./icons";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className={`grid h-9 w-9 place-items-center rounded-xl ${light ? "bg-white/10 text-brand-400" : "bg-ink-900 text-brand-400"}`}>
        <BookIcon className="h-5 w-5" />
      </span>
      <span className={`font-serif text-[19px] font-bold leading-none tracking-tight ${light ? "text-white" : "text-ink-900"}`}>
        DMT <span className="text-brand-500">Book Hub</span>
      </span>
    </span>
  );
}

function SearchBox({ onDone, className = "", inputId }: { onDone?: () => void; className?: string; inputId?: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form
      role="search"
      className={`relative ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim();
        router.push(term ? `/?q=${encodeURIComponent(term)}#catalog` : "/#catalog");
        onDone?.();
      }}
    >
      <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-ink-400" />
      <input
        id={inputId}
        type="search"
        enterKeyHint="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search titles or authors"
        aria-label="Search books"
        className="h-11 w-full appearance-none rounded-full border border-ink-200 bg-ink-50 pl-10 pr-4 text-base outline-none md:text-sm transition placeholder:text-ink-400 focus:border-brand-500 focus:bg-white focus:ring-4 focus:ring-brand-100"
      />
    </form>
  );
}

export default function Header() {
  const { count, ready } = useCart();
  const { config } = useStoreConfig();
  const categories = useCategories();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const pay = paymentInfo(config);

  useEffect(() => setOpen(false), [pathname]);
  // A soft shadow under the pinned header once the page scrolls.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  if (pathname.startsWith("/admin")) {
    return (
      <header className="border-b border-ink-100 bg-white">
        <div className="container-x flex h-16 items-center justify-between">
          <Link href="/"><Logo /></Link>
          <Link href="/" className="text-sm font-medium text-ink-500 hover:text-ink-900">View store →</Link>
        </div>
      </header>
    );
  }

  return (
    <>
      <div className="bg-forest-800 text-[13px] text-white/85">
        <div className="container-x flex h-9 items-center justify-center gap-6 sm:justify-between">
          <p className="truncate">
            <span className="sm:hidden">Nationwide delivery · {pay.short}</span>
            <span className="hidden sm:inline">Delivery nationwide · {pay.long}</span>
          </p>
          {config.whatsapp_number && (
            <a
              href={whatsappLink(config.whatsapp_number, `Hello ${config.brand_name}, I have a question.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center gap-1.5 font-medium text-white hover:text-brand-200 sm:flex"
            >
              <WhatsAppIcon className="h-4 w-4" /> Chat with us on WhatsApp
            </a>
          )}
        </div>
      </div>

      <header
        className={`sticky top-0 z-40 border-b bg-white/95 backdrop-blur transition-shadow supports-[backdrop-filter]:bg-white/85 ${
          scrolled ? "border-ink-100 shadow-[0_4px_16px_-8px_rgb(0_0_0/0.15)]" : "border-transparent md:border-ink-100"
        }`}
      >
        <div className="container-x flex h-16 items-center gap-4 lg:h-[72px] lg:gap-8">
          <button
            className="-ml-2 grid h-10 w-10 place-items-center rounded-full text-ink-700 hover:bg-ink-100 lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <MenuIcon className="h-6 w-6" />
          </button>

          <Link href="/" aria-label="DMT Book Hub home" className="shrink-0">
            <Logo />
          </Link>

          <nav className="hidden shrink-0 items-center gap-0.5 whitespace-nowrap lg:flex" aria-label="Main">
            <Link href="/#sections" className="rounded-full px-3.5 py-2 text-sm font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900">Sections</Link>
            <Link href="/?sort=newest#catalog" className="hidden rounded-full xl:block px-3.5 py-2 text-sm font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900">New arrivals</Link>
            <Link href="/#featured" className="rounded-full px-3.5 py-2 text-sm font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900">Bestsellers</Link>
          </nav>

          <SearchBox className="ml-auto hidden w-full min-w-0 max-w-sm md:block" />

          <button
            className="ml-auto grid h-11 w-11 place-items-center rounded-full text-ink-700 hover:bg-ink-100 md:hidden"
            aria-label="Search books"
            onClick={() => {
              window.scrollTo({ top: 0, behavior: "smooth" });
              document.getElementById("mobile-search")?.focus({ preventScroll: true });
            }}
          >
            <SearchIcon className="h-[22px] w-[22px]" />
          </button>

          <Link
            href="/cart"
            className="relative -mr-2 flex h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-ink-800 hover:bg-ink-100 md:mr-0"
            aria-label={`Cart, ${count} items`}
          >
            <CartIcon className="h-6 w-6" />
            <span className="hidden sm:inline">Cart</span>
            {ready && count > 0 && (
              <span className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-brand-500 px-1 text-[11px] font-bold text-white ring-2 ring-white sm:static sm:ring-0">
                {count}
              </span>
            )}
          </Link>
        </div>
      </header>
      <div className="border-b border-ink-100 bg-white md:hidden">
        <div className="container-x pb-3 pt-1">
          <SearchBox inputId="mobile-search" />
        </div>
      </div>

      {/* Mobile menu */}
      <div className={`fixed inset-0 z-50 lg:hidden ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
        <div
          className={`absolute inset-0 bg-ink-900/50 transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`}
          onClick={() => setOpen(false)}
        />
        <aside
          className={`absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col bg-white shadow-2xl transition-transform duration-300 ${
            open ? "translate-x-0" : "-translate-x-full"
          }`}
          role="dialog"
          aria-label="Menu"
        >
          <div className="flex h-16 items-center justify-between border-b border-ink-100 px-5">
            <Logo />
            <button className="grid h-10 w-10 place-items-center rounded-full hover:bg-ink-100" onClick={() => setOpen(false)} aria-label="Close menu">
              <CloseIcon className="h-6 w-6" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-5">
            <SearchBox onDone={() => setOpen(false)} />
            <p className="eyebrow mt-7">Shop by section</p>
            <ul className="mt-2 divide-y divide-ink-100">
              <li>
                <Link href="/#catalog" onClick={() => setOpen(false)} className="flex items-center justify-between py-3.5 font-medium">
                  All books <ChevronRightIcon className="h-4 w-4 text-ink-400" />
                </Link>
              </li>
              {categories.map((c) => (
                <li key={c.id}>
                  <Link href={`/?section=${c.slug}#catalog`} onClick={() => setOpen(false)} className="flex items-center justify-between py-3.5 font-medium">
                    {c.name}
                    <span className="flex items-center gap-2 text-sm text-ink-400">
                      {c.book_count} <ChevronRightIcon className="h-4 w-4" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {config.whatsapp_number && (
            <div className="border-t border-ink-100 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <a
                href={whatsappLink(config.whatsapp_number, `Hello ${config.brand_name}, I have a question.`)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-whatsapp w-full"
              >
                <WhatsAppIcon /> Chat with us on WhatsApp
              </a>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
