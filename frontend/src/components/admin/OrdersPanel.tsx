"use client";

import { useCallback, useEffect, useState } from "react";
import { WhatsAppIcon } from "@/components/icons";
import {
  api,
  formatDate,
  formatNaira,
  orderSummaryText,
  statusLabels,
  statusStyles,
  whatsappLink,
  type Order,
  type OrderStatus,
} from "@/lib/api";

type Props = { token: string; onError: (e: unknown) => string };

const statuses = Object.keys(statusLabels) as OrderStatus[];

// Turns a local number like 080XXXXXXXX into 23480XXXXXXXX for wa.me links.
function toWhatsAppNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0") && digits.length === 11) return "234" + digits.slice(1);
  return digits;
}

export default function OrdersPanel({ token, onError }: Props) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [filter, setFilter] = useState<OrderStatus | "">("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(() => {
    api<Order[]>(`/api/admin/orders${filter ? `?status=${filter}` : ""}`, { token })
      .then((o) => {
        setOrders(o);
        setError("");
      })
      .catch((e) => setError(onError(e)));
  }, [token, filter, onError]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000); // keep the list fresh while the page is open
    return () => clearInterval(t);
  }, [load]);

  async function setStatus(o: Order, status: OrderStatus) {
    try {
      const updated = await api<Order>(`/api/admin/orders/${o.id}`, { method: "PATCH", body: { status }, token });
      setOrders((list) => list?.map((x) => (x.id === o.id ? updated : x)) ?? null);
    } catch (e) {
      setError(onError(e));
    }
  }

  const all = orders ?? [];
  const toConfirm = all.filter((o) => o.status === "awaiting_confirmation").length;
  const toShip = all.filter((o) => o.status === "paid").length;
  const revenue = all
    .filter((o) => ["paid", "shipped", "delivered"].includes(o.status))
    .reduce((n, o) => n + o.total, 0);

  return (
    <div>
      {!filter && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <Stat label="Transfers to confirm" value={String(toConfirm)} highlight={toConfirm > 0} />
          <Stat label="Paid, ready to ship" value={String(toShip)} highlight={toShip > 0} />
          <Stat label="Revenue (paid orders)" value={formatNaira(revenue)} />
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value as OrderStatus | "")}>
          <option value="">All orders</option>
          {statuses.map((s) => (
            <option key={s} value={s}>{statusLabels[s]}</option>
          ))}
        </select>
        <button className="btn-outline" onClick={load}>Refresh</button>
      </div>

      {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!orders && !error && <p className="text-ink-500">Loading orders…</p>}
      {orders && orders.length === 0 && <div className="card p-10 text-center text-ink-500">No orders yet.</div>}

      <div className="space-y-3">
        {all.map((o) => (
          <div key={o.id} className="card overflow-hidden">
            <button
              className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 p-4 text-left hover:bg-ink-50"
              onClick={() => setOpen(open === o.id ? null : o.id)}
            >
              <span className="font-mono text-sm font-bold">{o.reference}</span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyles[o.status]}`}>
                {statusLabels[o.status]}
              </span>
              <span className="text-sm text-ink-700">{o.customer_name}</span>
              <span className="ml-auto text-sm text-ink-500">{formatDate(o.created_at)}</span>
              <span className="font-semibold">{formatNaira(o.total)}</span>
            </button>

            {open === o.id && (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-6 border-t border-ink-100 p-5 md:grid-cols-2">
                <div className="space-y-3 text-sm">
                  <Detail label="Customer">{o.customer_name}</Detail>
                  <Detail label="Phone">
                    {o.customer_phone}{" "}
                    <a
                      href={whatsappLink(toWhatsAppNumber(o.customer_phone), `Hello ${o.customer_name}, this is DMT BOOK HUB about your order ${o.reference}.\n\n${orderSummaryText(o)}`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-1 inline-flex items-center gap-1 font-medium text-whatsapp-dark hover:underline"
                    >
                      <WhatsAppIcon className="h-4 w-4" /> Message
                    </a>
                  </Detail>
                  <Detail label="Email">{o.customer_email}</Detail>
                  <Detail label="Delivery address"><span className="whitespace-pre-line">{o.delivery_address}</span></Detail>
                  {o.note && <Detail label="Note">{o.note}</Detail>}
                  <Detail label="Payment">
                    {o.payment_method === "paystack" ? "Paystack" : "Bank transfer"}
                    {o.transfer_sender && <> · paid from <b>{o.transfer_sender}</b></>}
                    {o.paid_at && <> · confirmed {formatDate(o.paid_at)}</>}
                  </Detail>
                </div>
                <div>
                  <ul className="divide-y divide-ink-100 rounded-lg border border-ink-100 text-sm">
                    {o.items.map((it, i) => (
                      <li key={i} className="flex justify-between px-3 py-2">
                        <span>{it.quantity} × {it.title}</span>
                        <span>{formatNaira(it.price * it.quantity)}</span>
                      </li>
                    ))}
                    <li className="flex justify-between px-3 py-2 font-bold">
                      <span>Total</span>
                      <span>{formatNaira(o.total)}</span>
                    </li>
                  </ul>
                  {o.status === "awaiting_confirmation" && (
                    <button className="btn-accent mt-4 w-full" onClick={() => setStatus(o, "paid")}>
                      I received {formatNaira(o.total)} — confirm payment
                    </button>
                  )}
                  <label className="label mt-4" htmlFor={`st-${o.id}`}>Change status</label>
                  <select id={`st-${o.id}`} className="input" value={o.status} onChange={(e) => setStatus(o, e.target.value as OrderStatus)}>
                    {statuses.map((s) => (
                      <option key={s} value={s}>{statusLabels[s]}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`card p-5 ${highlight ? "ring-2 ring-brand-500" : ""}`}>
      <p className="text-sm text-ink-500">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-ink-500">{label}</p>
      <p>{children}</p>
    </div>
  );
}
