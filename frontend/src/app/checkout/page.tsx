"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import BookCover from "@/components/BookCover";
import { LockIcon, WhatsAppIcon } from "@/components/icons";
import { api, formatNaira, orderHref, orderWhatsAppMessage, whatsappLink, type BankDetails, type Order, type PaymentMethod } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { useStoreConfig } from "@/lib/store-config";

type CreateOrderResponse = { order: Order; authorization_url?: string; bank?: BankDetails };
type Method = PaymentMethod;

// What the buyer has typed is kept in this browser until the order is placed, so a refresh doesn't wipe it.
const FORM_KEY = "dmt-checkout-form";
const emptyForm = {
  customer_name: "",
  customer_phone: "",
  customer_email: "",
  delivery_address: "",
  note: "",
};
type CheckoutForm = typeof emptyForm;

function loadSavedForm(): Partial<CheckoutForm> {
  try {
    const saved = JSON.parse(localStorage.getItem(FORM_KEY) ?? "{}");
    const out: Partial<CheckoutForm> = {};
    for (const k of Object.keys(emptyForm) as (keyof CheckoutForm)[]) {
      if (typeof saved?.[k] === "string") out[k] = saved[k].slice(0, 1000);
    }
    return out;
  } catch {
    return {};
  }
}

export default function CheckoutPage() {
  const router = useRouter();
  const { lines, ready, total, clear } = useCart();
  const { config, loaded } = useStoreConfig();
  const [form, setForm] = useState<CheckoutForm>(emptyForm);
  const [restored, setRestored] = useState(false);
  const [method, setMethod] = useState<Method | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setForm((f) => ({ ...f, ...loadSavedForm() }));
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try {
      localStorage.setItem(FORM_KEY, JSON.stringify(form));
    } catch {
      // Storage full or blocked (private mode): the form still works, it just isn't remembered.
    }
  }, [form, restored]);

  const chosen: Method | null =
    method ??
    (config.paystack_enabled
      ? "paystack"
      : config.transfer_enabled
        ? "transfer"
        : config.whatsapp_order_enabled
          ? "whatsapp"
          : null);

  if (!ready) return <div className="min-h-[50vh]" />;
  if (lines.length === 0) {
    return (
      <div className="container-x py-24 text-center">
        <h1 className="font-serif text-3xl font-bold">Nothing to check out</h1>
        <p className="mt-2 text-ink-500">Your cart is empty.</p>
        <Link href="/#catalog" className="btn-primary mt-8">Browse books</Link>
      </div>
    );
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!chosen) return;
    setSubmitting(true);
    setError("");
    // Open the WhatsApp tab now, while the click still counts as the buyer's action, so it isn't blocked as a pop-up.
    const waTab = chosen === "whatsapp" ? window.open("", "_blank") : null;
    if (waTab) waTab.opener = null;
    try {
      const res = await api<CreateOrderResponse>("/api/orders", {
        method: "POST",
        body: {
          ...form,
          payment_method: chosen,
          items: lines.map((l) => ({ book_id: l.book.id, quantity: l.quantity })),
        },
      });
      clear();
      localStorage.removeItem(FORM_KEY);
      if (chosen === "whatsapp") {
        const link = whatsappLink(
          config.whatsapp_number,
          orderWhatsAppMessage(res.order, config.brand_name, window.location.origin),
        );
        if (waTab) {
          waTab.location.href = link;
          router.push(orderHref(res.order.reference));
        } else {
          window.location.href = link;
        }
      } else if (res.authorization_url) {
        window.location.href = res.authorization_url; // Paystack checkout
      } else {
        router.push(orderHref(res.order.reference));
      }
    } catch (err) {
      waTab?.close();
      setError((err as Error).message);
      setSubmitting(false);
    }
  }

  const viaWhatsApp = chosen === "whatsapp";
  const submitLabel = submitting
    ? "Placing order…"
    : chosen === "paystack"
      ? `Pay ${formatNaira(total)}`
      : viaWhatsApp
        ? "Place order on WhatsApp"
        : "Place order";
  const submitClass = viaWhatsApp ? "btn-whatsapp" : "btn-accent";
  const submitIcon = viaWhatsApp ? <WhatsAppIcon className="h-5 w-5" /> : <LockIcon className="h-4 w-4" />;

  return (
    <div className="container-x pb-32 pt-8 sm:pt-12 lg:pb-0">
      <Link href="/cart" className="text-sm font-medium text-ink-500 hover:text-ink-900">← Back to cart</Link>
      <h1 className="mt-3 font-serif text-3xl font-bold sm:text-4xl">Checkout</h1>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <form id="checkout-form" onSubmit={submit} className="order-2 space-y-6 lg:order-1">
          <section className="card p-5 sm:p-7">
            <div className="flex items-center gap-3">
              <Step n={1} />
              <h2 className="text-lg font-semibold">Delivery details</h2>
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <Field id="name" label="Full name" className="sm:col-span-2">
                <input id="name" className="input" required value={form.customer_name} onChange={set("customer_name")} autoComplete="name" />
              </Field>
              <Field id="phone" label="Phone (WhatsApp)">
                <input id="phone" className="input" required type="tel" inputMode="tel" placeholder="080X XXX XXXX" value={form.customer_phone} onChange={set("customer_phone")} autoComplete="tel" />
              </Field>
              <Field id="email" label="Email">
                <input id="email" className="input" required type="email" inputMode="email" placeholder="you@example.com" value={form.customer_email} onChange={set("customer_email")} autoComplete="email" />
              </Field>
              <Field id="address" label="Delivery address" className="sm:col-span-2">
                <textarea id="address" className="input min-h-24 resize-y" required placeholder="House number, street, area, city, state" value={form.delivery_address} onChange={set("delivery_address")} autoComplete="street-address" />
              </Field>
              <Field id="note" label="Note for the seller" optional className="sm:col-span-2">
                <input id="note" className="input" placeholder="e.g. gift wrap, preferred delivery time" value={form.note} onChange={set("note")} />
              </Field>
            </div>
          </section>

          <section className="card p-5 sm:p-7">
            <div className="flex items-center gap-3">
              <Step n={2} />
              <h2 className="text-lg font-semibold">Payment</h2>
            </div>
            {loaded && !config.paystack_enabled && !config.transfer_enabled && !config.whatsapp_order_enabled && (
              <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
                Online payment isn&apos;t set up yet. Please chat with us on WhatsApp to place your order.
              </p>
            )}
            <div className="mt-5 grid gap-3">
              {config.whatsapp_order_enabled && (
                <PaymentOption
                  checked={chosen === "whatsapp"}
                  onChange={() => setMethod("whatsapp")}
                  title="Order on WhatsApp"
                  detail="We'll open WhatsApp with your order written out. Press send, and we'll agree payment and delivery with you there."
                />
              )}
              {config.paystack_enabled && (
                <PaymentOption
                  checked={chosen === "paystack"}
                  onChange={() => setMethod("paystack")}
                  title="Pay online with Paystack"
                  detail="Card, bank transfer or USSD, confirmed instantly."
                  badges={["Visa", "Mastercard", "Verve"]}
                />
              )}
              {config.transfer_enabled && (
                <PaymentOption
                  checked={chosen === "transfer"}
                  onChange={() => setMethod("transfer")}
                  title="Direct bank transfer"
                  detail={`Pay into our ${config.bank.bank_name || "bank"} account. We dispatch once the money arrives.`}
                />
              )}
            </div>
          </section>

          {error && <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700 lg:hidden">{error}</p>}
        </form>

        <aside className="card order-1 p-5 sm:p-7 lg:sticky lg:top-28 lg:order-2">
          <h2 className="text-lg font-semibold">Order summary</h2>
          <ul className="mt-5 space-y-4">
            {lines.map((l) => (
              <li key={l.book.id} className="flex items-center gap-3">
                <div className="relative w-12 shrink-0">
                  <BookCover id={l.book.id} title={l.book.title} author={l.book.author} coverUrl={l.book.cover_url} compact />
                  <span className="absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center rounded-full bg-ink-900 px-1 text-[11px] font-bold text-white">{l.quantity}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.book.title}</p>
                  <p className="truncate text-xs text-ink-500">{l.book.author}</p>
                </div>
                <span className="shrink-0 text-sm font-semibold">{formatNaira(l.book.price * l.quantity)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-6 space-y-2.5 border-t border-ink-100 pt-5 text-sm">
            <div className="flex justify-between"><dt className="text-ink-500">Subtotal</dt><dd>{formatNaira(total)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-500">Delivery</dt><dd className="text-ink-500">Arranged with you</dd></div>
          </dl>
          <div className="mt-4 flex justify-between border-t border-ink-100 pt-4 text-lg font-bold">
            <span>Total</span>
            <span>{formatNaira(total)}</span>
          </div>
          {error && <p className="mt-4 hidden rounded-xl bg-red-50 p-3 text-sm text-red-700 lg:block">{error}</p>}
          <button type="submit" form="checkout-form" className={`${submitClass} mt-6 hidden h-12 w-full text-[15px] lg:inline-flex`} disabled={submitting || !chosen}>
            {submitIcon} {submitLabel}
          </button>
          <p className="mt-4 hidden text-center text-xs text-ink-500 lg:block">Prices are confirmed by the store when you order.</p>
        </aside>
      </div>

      {/* Sticky pay bar on phones and tablets */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-100 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.2)] backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-3xl items-center gap-4">
          <div>
            <p className="text-xs text-ink-500">Total</p>
            <p className="text-lg font-bold leading-tight">{formatNaira(total)}</p>
          </div>
          <button type="submit" form="checkout-form" className={`${submitClass} h-12 flex-1 text-[15px]`} disabled={submitting || !chosen}>
            {submitIcon} {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function Step({ n }: { n: number }) {
  return <span className="grid h-7 w-7 place-items-center rounded-full bg-ink-900 text-xs font-bold text-white">{n}</span>;
}

function Field(props: { id: string; label: string; optional?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={props.className}>
      <label className="label" htmlFor={props.id}>
        {props.label} {props.optional && <span className="font-normal text-ink-400">(optional)</span>}
      </label>
      {props.children}
    </div>
  );
}

function PaymentOption(props: { checked: boolean; onChange: () => void; title: string; detail: string; badges?: string[] }) {
  return (
    <label
      className={`flex cursor-pointer gap-3.5 rounded-xl border p-4 transition sm:p-5 ${
        props.checked ? "border-brand-500 bg-brand-50/60 ring-1 ring-brand-500" : "border-ink-200 hover:border-ink-300"
      }`}
    >
      <input type="radio" name="method" checked={props.checked} onChange={props.onChange} className="mt-1 h-4 w-4 accent-brand-600" />
      <span className="flex-1">
        <span className="block font-semibold">{props.title}</span>
        <span className="mt-0.5 block text-sm text-ink-500">{props.detail}</span>
        {props.badges && (
          <span className="mt-2.5 flex flex-wrap gap-1.5">
            {props.badges.map((b) => (
              <span key={b} className="rounded border border-ink-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-ink-600">{b}</span>
            ))}
          </span>
        )}
      </span>
    </label>
  );
}
