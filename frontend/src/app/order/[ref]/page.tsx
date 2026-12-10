"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { WhatsAppChatButton } from "@/components/WhatsAppChat";
import { api, formatDate, formatNaira, orderSummaryText, statusLabels, statusStyles, type Order } from "@/lib/api";
import { useStoreConfig } from "@/lib/store-config";

export default function OrderPage() {
  const { ref } = useParams<{ ref: string }>();
  const { config } = useStoreConfig();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    // Paystack sends the buyer back here; ask the server to verify the payment.
    // The server checks with Paystack directly (and idempotently), so this can't be faked from the browser.
    async function load() {
      try {
        let o = await api<Order>(`/api/orders/${ref}`);
        if (o.payment_method === "paystack" && o.status === "pending_payment") {
          o = await api<Order>(`/api/orders/${ref}/verify`, { method: "POST" });
        }
        if (!cancelled) setOrder(o);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [ref]);

  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <p className="text-lg">{error}</p>
        <Link href="/" className="btn-primary mt-6">Back to the shop</Link>
      </div>
    );
  }
  if (!order) return <div className="py-20 text-center text-ink-500">Loading your order…</div>;

  const chatMessage =
    `Hello ${config.brand_name}, I'm contacting you about my order ${order.reference}.\n\n` +
    orderSummaryText(order);

  // Full order sent from the buyer's own WhatsApp, so the seller has every detail and can reply in that chat.
  const paymentLine =
    order.payment_method === "paystack"
      ? `Paystack (${statusLabels[order.status]})`
      : order.status === "pending_payment"
        ? "Bank transfer (I'll send the transfer)"
        : `Bank transfer (${statusLabels[order.status]})`;
  const orderMessage =
    `Hello ${config.brand_name}, I just placed an order.\n\n` +
    `Order: ${order.reference}\n` +
    `Name: ${order.customer_name}\n` +
    `Phone: ${order.customer_phone}\n` +
    `Delivery address: ${order.delivery_address}\n` +
    `Payment: ${paymentLine}\n\n` +
    orderSummaryText(order) +
    `\n\nOrder page: ${window.location.origin}/order/${order.reference}`;

  return (
    <div className="container-x max-w-3xl py-10 sm:py-14">
      <Headline order={order} />

      {order.payment_method === "transfer" && order.status === "pending_payment" && (
        <TransferInstructions order={order} onConfirmed={setOrder} />
      )}

      {config.whatsapp_number && order.status !== "cancelled" && (
        <section className="mt-6 rounded-2xl border border-whatsapp/30 bg-whatsapp/5 p-5 sm:p-6">
          <h2 className="font-semibold">Send your order to us on WhatsApp</h2>
          <p className="mt-1 text-sm text-ink-600">
            Tap the button and press send. Your order details are already written for you, and we&apos;ll reply in the
            same chat to arrange delivery.
          </p>
          <WhatsAppChatButton
            message={orderMessage}
            label={`Send my order to ${config.brand_name}`}
            className="mt-4 w-full sm:w-auto"
          />
        </section>
      )}

      <section className="card mt-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm text-ink-500">Order reference</p>
            <p className="font-mono text-lg font-bold">{order.reference}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyles[order.status]}`}>
            {statusLabels[order.status]}
          </span>
        </div>
        <ul className="mt-5 divide-y divide-ink-100 border-y border-ink-100 text-sm">
          {order.items.map((it, i) => (
            <li key={i} className="flex justify-between py-2.5">
              <span>{it.quantity} × {it.title}</span>
              <span className="font-medium">{formatNaira(it.price * it.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex justify-between font-bold">
          <span>Total</span>
          <span>{formatNaira(order.total)}</span>
        </div>
        <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-ink-500">Name</dt><dd>{order.customer_name}</dd></div>
          <div><dt className="text-ink-500">Phone</dt><dd>{order.customer_phone}</dd></div>
          <div className="sm:col-span-2"><dt className="text-ink-500">Delivery address</dt><dd className="whitespace-pre-line">{order.delivery_address}</dd></div>
          <div><dt className="text-ink-500">Placed</dt><dd>{formatDate(order.created_at)}</dd></div>
          <div><dt className="text-ink-500">Payment</dt><dd>{order.payment_method === "paystack" ? "Paystack" : "Bank transfer"}</dd></div>
        </dl>
      </section>

      <div className="mt-6 flex flex-wrap gap-3">
        <WhatsAppChatButton message={chatMessage} label="Ask a question about this order" />
        <Link href="/" className="btn-outline">Continue shopping</Link>
      </div>
      <p className="mt-4 text-xs text-ink-500">Bookmark this page to check your order status later.</p>
    </div>
  );
}

function Headline({ order }: { order: Order }) {
  const map: Record<string, { title: string; text: string }> = {
    paid: { title: "Thank you! Your order is confirmed.", text: "Payment received. We've been notified and will contact you about delivery." },
    awaiting_confirmation: { title: "Thanks! We're confirming your transfer.", text: "We've been notified and will confirm as soon as the money arrives in our account." },
    shipped: { title: "Your books are on the way.", text: "Your order has been dispatched." },
    delivered: { title: "Delivered. Happy reading!", text: "Thank you for shopping with us." },
    cancelled: { title: "This order was cancelled.", text: "If you think this is a mistake, chat with us on WhatsApp." },
  };
  let h = map[order.status];
  if (!h && order.payment_method === "paystack") {
    h = { title: "Payment not completed", text: "We couldn't confirm your payment yet. If you were charged, chat with us on WhatsApp with your order reference." };
  }
  if (!h) {
    h = { title: "Order placed — complete your payment", text: "Transfer the total to the account below, then let us know." };
  }
  return (
    <div>
      <h1 className="font-serif text-3xl font-bold sm:text-4xl">{h.title}</h1>
      <p className="mt-2 text-ink-500">{h.text}</p>
    </div>
  );
}

function TransferInstructions({ order, onConfirmed }: { order: Order; onConfirmed: (o: Order) => void }) {
  const { config } = useStoreConfig();
  const [sender, setSender] = useState(order.customer_name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  function copy(value: string, key: string) {
    navigator.clipboard?.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(""), 1500);
    });
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onConfirmed(
        await api<Order>(`/api/orders/${order.reference}/transfer-confirm`, {
          method: "POST",
          body: { sender_name: sender },
        }),
      );
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const rows = [
    { key: "amount", label: "Amount", value: formatNaira(order.total), copy: String(order.total / 100) },
    { key: "bank", label: "Bank", value: config.bank.bank_name },
    { key: "acct", label: "Account number", value: config.bank.account_number, copy: config.bank.account_number },
    { key: "name", label: "Account name", value: config.bank.account_name },
    { key: "ref", label: "Narration / description", value: order.reference, copy: order.reference },
  ];

  return (
    <section className="mt-6 rounded-2xl border-2 border-brand-500 bg-brand-50 p-6">
      <h2 className="text-lg font-semibold">1. Transfer to this account</h2>
      <dl className="mt-4 space-y-2">
        {rows.map((r) => (
          <div key={r.key} className="flex items-center justify-between gap-3 rounded-lg bg-white px-4 py-3">
            <dt className="text-sm text-ink-500">{r.label}</dt>
            <dd className="flex items-center gap-3 text-right font-semibold">
              <span className={r.key === "acct" ? "font-mono text-lg tracking-wider" : ""}>{r.value}</span>
              {r.copy && (
                <button type="button" onClick={() => copy(r.copy!, r.key)} className="text-xs font-medium text-brand-700 hover:underline">
                  {copied === r.key ? "Copied" : "Copy"}
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <form onSubmit={confirm} className="mt-6">
        <h2 className="text-lg font-semibold">2. Tell us you&apos;ve paid</h2>
        <label className="label mt-3" htmlFor="sender">Name on the account you paid from</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input id="sender" className="input" required value={sender} onChange={(e) => setSender(e.target.value)} />
          <button className="btn-accent shrink-0" disabled={busy}>
            {busy ? "Sending…" : "I've made the transfer"}
          </button>
        </div>
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      </form>
    </section>
  );
}
