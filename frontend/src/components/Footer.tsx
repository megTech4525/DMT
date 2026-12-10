"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { whatsappLink } from "@/lib/api";
import { useCategories } from "@/lib/categories";
import { paymentInfo, useStoreConfig } from "@/lib/store-config";
import { Logo } from "./Header";
import { WhatsAppIcon } from "./icons";

export default function Footer() {
  const { config } = useStoreConfig();
  const pay = paymentInfo(config);
  const categories = useCategories();
  const pathname = usePathname();
  if (pathname.startsWith("/admin")) return null;
  // Pages with a sticky action bar at the bottom on phones: leave room so the bar never covers the footer.
  const page = pathname.replace(/\/+$/, "");
  const barSpace =
    page === "/books"
      ? "pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-0"
      : page === "/cart" || page === "/checkout"
        ? "pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-0"
        : "";

  return (
    <footer className={`mt-20 bg-ink-900 text-ink-300 ${barSpace}`}>
      <div className="container-x grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-400">
            Your home for great books: African classics, business, faith, children&apos;s books and textbooks, delivered to your door.
          </p>
          {config.whatsapp_number && (
            <a
              href={whatsappLink(config.whatsapp_number, `Hello ${config.brand_name}, I have a question.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-whatsapp mt-6"
            >
              <WhatsAppIcon /> Chat on WhatsApp
            </a>
          )}
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white">Shop</h3>
          <ul className="mt-4 space-y-2.5 text-sm">
            {categories.slice(0, 7).map((c) => (
              <li key={c.id}>
                <Link href={`/?section=${c.slug}#catalog`} className="hover:text-white">{c.name}</Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white">Help</h3>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link href="/cart" className="hover:text-white">Your cart</Link></li>
            <li><Link href="/checkout" className="hover:text-white">Checkout</Link></li>
            {config.whatsapp_number && (
              <li>
                <a href={whatsappLink(config.whatsapp_number, "Hello, I need help with an order.")} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                  Order support
                </a>
              </li>
            )}
            {config.whatsapp_number && (
              <li>
                <a href={whatsappLink(config.whatsapp_number, "Hello, I'm looking for a book you don't list.")} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                  Request a book
                </a>
              </li>
            )}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white">{pay.online ? "We accept" : "How to order"}</h3>
          <div className="mt-4 flex flex-wrap gap-2">
            {[
              ...(config.paystack_enabled ? ["Paystack", "Visa", "Mastercard", "Verve"] : []),
              ...(config.transfer_enabled ? ["Bank transfer"] : []),
              ...(pay.online ? [] : ["WhatsApp"]),
            ].map((m) => (
              <span key={m} className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-ink-200">{m}</span>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-ink-400">
            {config.paystack_enabled
              ? "Card payments are processed securely by Paystack. We never see your card details."
              : pay.online
                ? "Pay into our account and we dispatch as soon as the money arrives."
                : "Place your order on the site, send it to us on WhatsApp, and we'll agree payment and delivery with you."}
          </p>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-x flex flex-col gap-2 py-6 text-xs text-ink-400 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} DMT Book Hub. All rights reserved.</p>
          <p>
            Photography from{" "}
            <a href="https://unsplash.com" target="_blank" rel="noopener noreferrer" className="underline hover:text-white">Unsplash</a>
          </p>
        </div>
      </div>
    </footer>
  );
}
