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
