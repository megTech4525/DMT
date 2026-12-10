"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { api, type StoreConfig } from "./api";

const fallback: StoreConfig = {
  brand_name: "DMT BOOK HUB",
  whatsapp_number: "",
  currency: "NGN",
  paystack_enabled: false,
  transfer_enabled: false,
  whatsapp_order_enabled: false,
  bank: { bank_name: "", account_number: "", account_name: "" },
};

const ConfigContext = createContext<{ config: StoreConfig; loaded: boolean }>({
  config: fallback,
  loaded: false,
});

export function StoreConfigProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState({ config: fallback, loaded: false });

  useEffect(() => {
    api<StoreConfig>("/api/config")
      .then((config) => setState({ config, loaded: true }))
      .catch(() => setState((s) => ({ ...s, loaded: true })));
  }, []);

  return <ConfigContext.Provider value={state}>{children}</ConfigContext.Provider>;
}

export function useStoreConfig() {
  return useContext(ConfigContext);
}

// What to tell customers about paying, based on what is switched on in the API settings.
// Keeps the banner, home page, cart and footer honest when e.g. only WhatsApp ordering is on.
export function paymentInfo(c: StoreConfig) {
  if (c.paystack_enabled && c.transfer_enabled) {
    return { long: "Pay securely with Paystack or bank transfer", short: "Secure payment", title: "Secure payment", detail: "Paystack or bank transfer", online: true };
  }
  if (c.paystack_enabled) {
    return { long: "Pay securely online with Paystack", short: "Secure payment", title: "Secure payment", detail: "Card, transfer or USSD", online: true };
  }
  if (c.transfer_enabled) {
    return { long: "Pay easily by bank transfer", short: "Bank transfer", title: "Easy payment", detail: "Direct bank transfer", online: true };
  }
  return { long: "Order easily on WhatsApp", short: "Order on WhatsApp", title: "Easy ordering", detail: "Order and pay on WhatsApp", online: false };
}
