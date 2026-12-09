import type { NextConfig } from "next";

// The Go API. The browser only talks to Next.js; these rewrites proxy to Go,
// so there are no CORS issues and the API URL never appears in client code.
// On Render this is the API's private "host:port", so add the scheme when it's missing.
const rawBackend = process.env.BACKEND_URL || "http://localhost:8080";
const backend = (rawBackend.includes("://") ? rawBackend : `http://${rawBackend}`).replace(/\/$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${backend}/api/:path*` },
      { source: "/uploads/:path*", destination: `${backend}/uploads/:path*` },
    ];
  },
};

export default nextConfig;
