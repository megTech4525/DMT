import type { NextConfig } from "next";

// The store is exported as plain files (HTML, CSS, JS) into the "out" folder by `npm run build`.
// Any static host can serve them (Render Static Site, or the Go API itself when run locally),
// and a static site never sleeps. The pages talk to the Go API from the browser;
// its address is NEXT_PUBLIC_API_URL (see src/lib/api.ts).
const nextConfig: NextConfig = {
  output: "export",
  // Write "cart/index.html" instead of "cart.html", so every static host finds /cart/.
  trailingSlash: true,
};

export default nextConfig;
