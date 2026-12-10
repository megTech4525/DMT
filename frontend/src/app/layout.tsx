import type { Metadata, Viewport } from "next";
import "./globals.css";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { WhatsAppFloatingButton } from "@/components/WhatsAppChat";
import { CartProvider } from "@/lib/cart";
import { StoreConfigProvider } from "@/lib/store-config";

export const metadata: Metadata = {
  title: "DMT Book Hub | Books for every reader",
  description:
    "Shop fiction, business, self-help, faith, children's books and textbooks at DMT Book Hub. Order online with delivery nationwide.",
};

export const viewport: Viewport = {
  themeColor: "#161512",
  width: "device-width",
  initialScale: 1,
  // Use the whole iPhone screen; fixed bars add the home-indicator space themselves (env(safe-area-inset-*)).
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="preconnect" href="https://images.unsplash.com" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:wght@600;700&display=swap"
        />
      </head>
      <body className="flex min-h-screen flex-col">
        <StoreConfigProvider>
          <CartProvider>
            <Header />
            <main className="flex-1">{children}</main>
            <Footer />
            <WhatsAppFloatingButton />
          </CartProvider>
        </StoreConfigProvider>
      </body>
    </html>
  );
}
