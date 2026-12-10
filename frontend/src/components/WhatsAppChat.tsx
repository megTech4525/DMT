"use client";

import { usePathname } from "next/navigation";
import { whatsappLink } from "@/lib/api";
import { useStoreConfig } from "@/lib/store-config";
import { WhatsAppIcon } from "./icons";

// Floating "chat with the seller" button shown on every store page.
export function WhatsAppFloatingButton() {
  const { config } = useStoreConfig();
  const pathname = usePathname();
  if (!config.whatsapp_number || pathname.startsWith("/admin")) return null;
  // These pages have their own WhatsApp button or a sticky action bar on phones and tablets,
  // where a floating bubble would only cover content: show it there on desktops only.
  const page = pathname.replace(/\/+$/, ""); // "/cart/" and "/cart" are the same page
  const busyOnSmallScreens = ["/books", "/cart", "/checkout", "/order"].includes(page);

  return (
    <a
      href={whatsappLink(config.whatsapp_number, `Hello ${config.brand_name}, I have a question about a book.`)}
      target="_blank"
      rel="noopener noreferrer"
      className={`fixed right-4 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-40 items-center gap-2 rounded-full bg-whatsapp p-3 text-sm font-semibold text-white shadow-lg shadow-black/20 transition hover:scale-105 hover:bg-whatsapp-dark active:scale-95 sm:right-6 sm:pr-4 md:bottom-6 ${
        busyOnSmallScreens ? "hidden lg:flex" : "flex"
      }`}
      aria-label="Chat with the seller on WhatsApp"
    >
      <WhatsAppIcon className="h-6 w-6" />
      <span className="hidden sm:inline">Chat with us</span>
    </a>
  );
}

// Inline button for a specific question (a book, an order...).
export function WhatsAppChatButton({ message, label, className = "" }: { message: string; label: string; className?: string }) {
  const { config } = useStoreConfig();
  if (!config.whatsapp_number) return null;
  return (
    <a
      href={whatsappLink(config.whatsapp_number, message)}
      target="_blank"
      rel="noopener noreferrer"
      className={`btn-whatsapp ${className}`}
    >
      <WhatsAppIcon />
      {label}
    </a>
  );
}
