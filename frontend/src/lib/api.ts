export type Category = {
  id: number;
  name: string;
  slug: string;
  book_count: number;
};

export type Book = {
  id: number;
  title: string;
  author: string;
  description: string;
  price: number; // kobo
  stock: number;
  cover_url: string;
  category_id: number | null;
  category_name: string;
  category_slug: string;
  featured: boolean;
  active: boolean;
  created_at: string;
};

export type OrderStatus =
  | "pending_payment"
  | "awaiting_confirmation"
  | "paid"
  | "shipped"
  | "delivered"
  | "cancelled";

export type OrderItem = {
  book_id: number | null;
  title: string;
  price: number;
  quantity: number;
};

export type Order = {
  id: number;
  reference: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  delivery_address: string;
  note: string;
  payment_method: PaymentMethod;
  status: OrderStatus;
  total: number;
  transfer_sender: string;
  paid_at: string | null;
  created_at: string;
  items: OrderItem[];
};

export type PaymentMethod = "paystack" | "transfer" | "whatsapp";

export const paymentLabels: Record<PaymentMethod, string> = {
  paystack: "Paystack",
  transfer: "Bank transfer",
  whatsapp: "Arranged on WhatsApp",
};

export type BankDetails = {
  bank_name: string;
  account_number: string;
  account_name: string;
};

export type StoreConfig = {
  brand_name: string;
  whatsapp_number: string;
  currency: string;
  paystack_enabled: boolean;
  transfer_enabled: boolean;
  whatsapp_order_enabled: boolean;
  bank: BankDetails;
};

// Where the Go API lives. Baked into the pages at build time (NEXT_PUBLIC_ variables are).
// - Render: NEXT_PUBLIC_API_URL = the API's public address, e.g. https://dmt-api.onrender.com
// - Built and served by the Go API locally: empty, so requests go to the same address.
// - `npm run dev`: the API on http://localhost:8080.
const rawApiUrl =
  process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "development" ? "http://localhost:8080" : "");
export const API_BASE = (rawApiUrl && !rawApiUrl.includes("://") ? `https://${rawApiUrl}` : rawApiUrl).replace(/\/+$/, "");

// Covers are stored as "/uploads/<name>" on the API; outside links are used as they are.
export function assetUrl(url: string): string {
  return url.startsWith("/") ? API_BASE + url : url;
}

// Book and order pages read their id from the address (?id=, ?ref=), because a static site
// can't have one ready-made page per book: books are added after the site is built.
export const bookHref = (id: number | string) => `/books/?id=${id}`;
export const orderHref = (ref: string) => `/order/?ref=${encodeURIComponent(ref)}`;

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

type ApiInit = Omit<RequestInit, "body"> & { body?: unknown; token?: string | null };

export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { body, token, ...rest } = init;
  const headers = new Headers(rest.headers);
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    payload = JSON.stringify(body);
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(API_BASE + path, { ...rest, headers, body: payload, cache: "no-store" });
  } catch {
    throw new ApiError("Can't reach the store right now. Check your connection.", 0);
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(data?.error ?? `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export function formatNaira(kobo: number): string {
  return (
    "₦" +
    (kobo / 100).toLocaleString("en-NG", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })
  );
}

export function whatsappLink(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

// "Books ordered:\n- 2 x Title (₦13,000)\n...\nTotal: ₦..." for WhatsApp messages.
export function orderSummaryText(order: Pick<Order, "items" | "total">): string {
  const lines = order.items.map(
    (it) => `- ${it.quantity} x ${it.title} (${formatNaira(it.price * it.quantity)})`,
  );
  return `Books ordered:\n${lines.join("\n")}\nTotal: ${formatNaira(order.total)}`;
}

// The full order, written for the buyer to send to the store from their own WhatsApp.
export function orderWhatsAppMessage(order: Order, brandName: string, origin: string): string {
  const payment =
    order.payment_method === "whatsapp"
      ? "To be agreed on WhatsApp"
      : order.payment_method === "transfer" && order.status === "pending_payment"
        ? "Bank transfer (I'll send the transfer)"
        : `${paymentLabels[order.payment_method]} (${statusLabels[order.status]})`;
  const lines = [
    `Hello ${brandName}, I just placed an order.`,
    "",
    `Order: ${order.reference}`,
    `Name: ${order.customer_name}`,
    `Phone: ${order.customer_phone}`,
    `Delivery address: ${order.delivery_address}`,
    ...(order.note ? [`Note: ${order.note}`] : []),
    `Payment: ${payment}`,
    "",
    orderSummaryText(order),
    "",
    `Order page: ${origin}${orderHref(order.reference)}`,
  ];
  return lines.join("\n");
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const statusLabels: Record<OrderStatus, string> = {
  pending_payment: "Awaiting payment",
  awaiting_confirmation: "Confirming transfer",
  paid: "Paid",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export const statusStyles: Record<OrderStatus, string> = {
  pending_payment: "bg-ink-100 text-ink-700",
  awaiting_confirmation: "bg-amber-100 text-amber-800",
  paid: "bg-emerald-100 text-emerald-800",
  shipped: "bg-sky-100 text-sky-800",
  delivered: "bg-emerald-600 text-white",
  cancelled: "bg-red-100 text-red-700",
};
