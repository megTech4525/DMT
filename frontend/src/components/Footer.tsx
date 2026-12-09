"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { whatsappLink } from "@/lib/api";
import { useCategories } from "@/lib/categories";
import { useStoreConfig } from "@/lib/store-config";
import { Logo } from "./Header";
import { WhatsAppIcon } from "./icons";

export default function Footer() {
  const { config } = useStoreConfig();
  const categories = useCategories();
  const pathname = usePathname();
  if (pathname.startsWith("/admin")) return null;

  return (
    <footer className="mt-20 bg-ink-900 text-ink-300">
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
          <h3 className="text-sm font-semibold text-white">We accept</h3>
          <div className="mt-4 flex flex-wrap gap-2">
            {["Paystack", "Visa", "Mastercard", "Verve", "Bank transfer"].map((m) => (
              <span key={m} className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-ink-200">{m}</span>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-ink-400">Card payments are processed securely by Paystack. We never see your card details.</p>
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
