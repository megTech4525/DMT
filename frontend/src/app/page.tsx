"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import BookCard from "@/components/BookCard";
import Photo from "@/components/Photo";
import { ArrowRightIcon, ChatIcon, CloseIcon, ShieldIcon, SparkleIcon, TruckIcon, WhatsAppIcon } from "@/components/icons";
import BookCover from "@/components/BookCover";
import { api, bookHref, whatsappLink, type Book } from "@/lib/api";
import { useCategories } from "@/lib/categories";
import { photos, sectionPhoto } from "@/lib/images";
import { paymentInfo, useStoreConfig } from "@/lib/store-config";

export default function HomePage() {
  return (
    <Suspense>
      <Home />
    </Suspense>
  );
}

const sorts = [
  { value: "", label: "Recommended" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "title", label: "Title A–Z" },
];

function Home() {
  const params = useSearchParams();
  const browsing = Boolean(params.get("section") || params.get("q"));

  return (
    <>
      {!browsing && (
        <>
          <Hero />
          <TrustStrip />
          <SectionGrid />
          <Featured />
        </>
      )}
      <Catalog />
      <RequestBanner />
    </>
  );
}

function Hero() {
  const [covers, setCovers] = useState<Book[]>([]);
  useEffect(() => {
    api<Book[]>("/api/books?featured=1&limit=10")
      .then((b) => setCovers(b.filter((x) => x.cover_url).slice(0, 3)))
      .catch(() => {});
  }, []);

  return (
    <section className="relative isolate overflow-hidden bg-ink-900">
      {/* Soft photographic texture behind everything */}
      <Photo id={photos.hero} alt="" priority className="absolute inset-0 -z-20 h-full w-full object-cover opacity-25" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-ink-900 via-ink-900/95 to-forest-800/90" />

      <div className="container-x grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:py-24 xl:py-28">
        <div className="text-center lg:text-left">
          <p className="eyebrow text-brand-400">DMT Book Hub</p>
          <h1 className="mx-auto mt-4 max-w-xl font-serif text-[2.35rem] font-bold leading-[1.08] text-white sm:text-5xl lg:mx-0 lg:text-6xl xl:text-[4.25rem]">
            Stories that stay <span className="italic text-brand-400">with&nbsp;you.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-lg text-base leading-relaxed text-ink-300 sm:text-lg lg:mx-0">
            Hand-picked novels, business classics, faith, children&apos;s favourites and textbooks. Order in minutes,
            pay securely, and we&apos;ll deliver to your door.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
            <Link href="#catalog" className="btn-accent px-7 py-3.5 text-[15px]">
              Shop all books <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <Link href="#sections" className="btn border border-white/25 px-7 py-3.5 text-[15px] text-white hover:bg-white/10">
              Browse sections
            </Link>
          </div>
        </div>

        {/* Visual: a photo framed with three real covers fanned in front */}
        <div className="relative mx-auto w-full max-w-md sm:max-w-lg lg:max-w-none">
          <div className="relative aspect-[5/4] overflow-hidden rounded-[2rem] ring-1 ring-white/10">
            <Photo
              id={photos.library}
              alt="Warmly lit library shelves"
              priority
              sizes="(min-width: 1024px) 45vw, (min-width: 640px) 512px, 90vw"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-ink-900/85 via-ink-900/20 to-transparent" />
          </div>
          {covers.length > 0 && (
            <div className="absolute inset-x-0 -bottom-6 flex items-end justify-center sm:-bottom-8">
              {covers.map((b, i) => {
                const pose = [
                  "-rotate-[8deg] translate-x-[14%] translate-y-2",
                  "z-10 -translate-y-3 scale-110",
                  "rotate-[8deg] -translate-x-[14%] translate-y-2",
                ][covers.length === 1 ? 1 : i];
                return (
                  <Link
                    key={b.id}
                    href={bookHref(b.id)}
                    className={`w-[27%] transition duration-300 hover:-translate-y-5 ${pose}`}
                    aria-label={b.title}
                  >
                    <BookCover id={b.id} title={b.title} author={b.author} coverUrl={b.cover_url} priority className="shadow-2xl ring-1 ring-black/20" />
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <div className="h-8 sm:h-10 lg:hidden" />
    </section>
  );
}

function TrustStrip() {
  const { config } = useStoreConfig();
  const pay = paymentInfo(config);
  const items = [
    { icon: TruckIcon, title: "Nationwide delivery", text: "Fast dispatch to any state" },
    { icon: ShieldIcon, title: pay.title, text: pay.detail },
    { icon: SparkleIcon, title: "Original books", text: "Quality copies, well packed" },
    { icon: ChatIcon, title: "WhatsApp support", text: "Real people, quick replies" },
  ];
  return (
    <section className="border-b border-ink-100 bg-white">
      <div className="container-x grid grid-cols-2 gap-x-4 gap-y-6 py-7 lg:grid-cols-4">
        {items.map(({ icon: Icon, title, text }) => (
          <div key={title} className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600">
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold">{title}</p>
              <p className="text-xs text-ink-500 sm:text-sm">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function SectionHeading({ eyebrow, title, action }: { eyebrow: string; title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2 className="mt-2 font-serif text-3xl font-bold sm:text-4xl">{title}</h2>
      </div>
      {action}
    </div>
  );
}

function SectionGrid() {
  const categories = useCategories();
  if (categories.length === 0) return null;

  return (
    <section id="sections" className="container-x scroll-mt-28 pt-16 sm:pt-20">
      <SectionHeading eyebrow="Explore" title="Shop by section" />
      <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {categories.map((c) => (
          <Link
            key={c.id}
            href={`/?section=${c.slug}#catalog`}
            className="group relative isolate flex aspect-[4/3] min-w-0 flex-col justify-end overflow-hidden rounded-2xl p-3.5 last:odd:col-span-2 last:odd:aspect-[8/3] sm:aspect-[3/2] sm:p-5 sm:last:odd:aspect-[3.2/1] md:last:odd:col-span-1 md:last:odd:aspect-[3/2]"
          >
            <Photo
              id={sectionPhoto(c.slug, c.id)}
              alt=""
              sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
              className="absolute inset-0 -z-10 h-full w-full object-cover transition duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink-900/90 via-ink-900/40 to-ink-900/5" />
            <p className="break-words font-serif text-base font-bold leading-tight text-white [hyphens:auto] sm:text-lg lg:text-xl">{c.name}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-white/80 sm:text-sm">
              {c.book_count} {c.book_count === 1 ? "book" : "books"}
              <ArrowRightIcon className="h-3.5 w-3.5 transition group-hover:translate-x-1" />
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Featured() {
  const [books, setBooks] = useState<Book[]>([]);
  useEffect(() => {
    api<Book[]>("/api/books?featured=1&limit=8").then(setBooks).catch(() => {});
  }, []);
  if (books.length === 0) return null;

  return (
    <section id="featured" className="container-x scroll-mt-28 pt-16 sm:pt-20">
      <SectionHeading
        eyebrow="Readers love these"
        title="Bestsellers"
        action={
          <Link href="#catalog" className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-ink-700 hover:text-brand-600">
            View all <ArrowRightIcon className="h-4 w-4" />
          </Link>
        }
      />
      <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-4 sm:gap-x-5 lg:gap-x-6">
        {books.slice(0, 4).map((b) => (
          <BookCard key={b.id} book={b} priority />
        ))}
      </div>
    </section>
  );
}

function Catalog() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const section = params.get("section") ?? "";
  const q = params.get("q") ?? "";
  const sort = params.get("sort") ?? "";
  const categories = useCategories();

  const [books, setBooks] = useState<Book[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const qs = new URLSearchParams();
    if (section) qs.set("section", section);
    if (q) qs.set("q", q);
    if (sort) qs.set("sort", sort);
    let alive = true;
    setBooks(null);
    setError("");
    api<Book[]>(`/api/books?${qs}`)
      .then((b) => alive && setBooks(b))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [section, q, sort]);

  function update(next: Record<string, string>) {
    const qs = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) qs.set(k, v);
      else qs.delete(k);
    }
    const s = qs.toString();
    router.replace(`${pathname}${s ? `?${s}` : ""}#catalog`, { scroll: false });
  }

  const active = categories.find((c) => c.slug === section);
  const title = active?.name ?? (q ? "Search results" : "All books");

  return (
    <section id="catalog" className="scroll-mt-24 pt-14 sm:pt-20">
      {active && (
        <div className="container-x mb-8">
          <div className="relative isolate overflow-hidden rounded-3xl px-6 py-10 sm:px-10 sm:py-14">
            <Photo id={sectionPhoto(active.slug, active.id)} alt="" priority className="absolute inset-0 -z-10 h-full w-full object-cover" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ink-900/90 to-ink-900/30" />
            <p className="eyebrow text-brand-400">Section</p>
            <h1 className="mt-2 font-serif text-4xl font-bold text-white sm:text-5xl">{active.name}</h1>
            <p className="mt-2 text-sm text-white/80">{active.book_count} books available</p>
          </div>
        </div>
      )}

      <div className="container-x">
        {!active && <SectionHeading eyebrow={q ? `Results for “${q}”` : "The collection"} title={title} />}

        {/* Filters. Phones: two dropdowns. Tablet/desktop: wrapping chips + sort. Nothing is ever cut off. */}
        <div className="mt-6 border-b border-ink-100 pb-5">
          <div className="grid grid-cols-2 gap-3 md:hidden">
            <label className="min-w-0">
              <span className="mb-1 block text-xs font-medium text-ink-500">Section</span>
              <select
                value={section}
                onChange={(e) => update({ section: e.target.value })}
                className="h-11 w-full truncate rounded-xl border border-ink-200 bg-white pl-3 pr-8 text-base font-medium text-ink-800 outline-none focus:border-brand-500"
              >
                <option value="">All books</option>
                {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
              </select>
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-xs font-medium text-ink-500">Sort by</span>
              <select
                value={sort}
                onChange={(e) => update({ sort: e.target.value })}
                className="h-11 w-full truncate rounded-xl border border-ink-200 bg-white pl-3 pr-8 text-base font-medium text-ink-800 outline-none focus:border-brand-500"
              >
                {sorts.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </label>
          </div>

          <div className="hidden items-start gap-6 md:flex">
            <div className="flex min-w-0 flex-1 flex-wrap gap-2">
              <Chip active={!section} onClick={() => update({ section: "" })}>All</Chip>
              {categories.map((c) => (
                <Chip key={c.id} active={section === c.slug} onClick={() => update({ section: c.slug })}>
                  {c.name}
                </Chip>
              ))}
            </div>
            <label className="flex shrink-0 items-center gap-2 text-sm text-ink-500">
              Sort
              <select
                value={sort}
                onChange={(e) => update({ sort: e.target.value })}
                className="h-9 rounded-full border border-ink-200 bg-white pl-3 pr-8 text-sm font-medium text-ink-800 outline-none focus:border-brand-500"
              >
                {sorts.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </label>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2 text-sm text-ink-500">
          {books && <span>{books.length} {books.length === 1 ? "book" : "books"}</span>}
          {q && (
            <button onClick={() => update({ q: "" })} className="inline-flex max-w-full items-center gap-1 rounded-full bg-ink-900 px-3 py-1 text-xs font-medium text-white">
              <span className="truncate">“{q}”</span> <CloseIcon className="h-3.5 w-3.5 shrink-0" />
            </button>
          )}
        </div>

        {error && <p className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}

        <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4 xl:grid-cols-5">
          {!books && !error &&
            Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="animate-pulse">
                <div className="aspect-[3/4] rounded-xl bg-ink-100" />
                <div className="mt-3 h-3 w-1/3 rounded bg-ink-100" />
                <div className="mt-2 h-4 w-4/5 rounded bg-ink-100" />
                <div className="mt-2 h-3 w-1/2 rounded bg-ink-100" />
              </div>
            ))}
          {books?.map((b) => <BookCard key={b.id} book={b} />)}
        </div>

        {books && books.length === 0 && (
          <div className="card mt-2 flex flex-col items-center px-6 py-14 text-center">
            <p className="font-serif text-2xl font-bold">No books found</p>
            <p className="mt-2 max-w-sm text-ink-500">
              {q ? `We couldn't find anything for “${q}”.` : "This section is empty right now."} Ask us on WhatsApp and we&apos;ll source it for you.
            </p>
            <button onClick={() => update({ q: "", section: "" })} className="btn-outline mt-6">See all books</button>
          </div>
        )}
      </div>
    </section>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-medium transition ${
        active ? "bg-ink-900 text-white" : "bg-white text-ink-700 ring-1 ring-ink-200 hover:ring-ink-400"
      }`}
    >
      {children}
    </button>
  );
}

function RequestBanner() {
  const { config } = useStoreConfig();
  if (!config.whatsapp_number) return null;
  return (
    <section className="container-x pt-20">
      <div className="relative isolate overflow-hidden rounded-3xl bg-forest-700">
        <div className="grid items-center md:grid-cols-2">
          <div className="px-6 py-12 sm:px-12 sm:py-16">
            <p className="eyebrow text-brand-400">Can&apos;t find it?</p>
            <h2 className="mt-3 font-serif text-3xl font-bold leading-tight text-white sm:text-4xl">
              Tell us the book. We&apos;ll find it for you.
            </h2>
            <p className="mt-4 max-w-md text-white/75">
              Rare titles, bulk orders for schools and churches, or gift ideas: send us a message and we&apos;ll reply fast.
            </p>
            <a
              href={whatsappLink(config.whatsapp_number, `Hello ${config.brand_name}, I'm looking for a book: `)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-whatsapp mt-8 px-6 py-3"
            >
              <WhatsAppIcon /> Request on WhatsApp
            </a>
          </div>
          <div className="relative h-56 md:h-full md:min-h-[380px]">
            <Photo
              id={photos.reachingForBook}
              alt="A reader choosing a book from a shelf"
              sizes="(min-width: 768px) 50vw, 100vw"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-forest-700 via-transparent to-transparent md:bg-gradient-to-r" />
          </div>
        </div>
      </div>
    </section>
  );
}
