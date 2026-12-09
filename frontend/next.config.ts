import type { NextConfig } from "next";

// The Go API. The browser only talks to Next.js; these rewrites proxy to Go,
// so there are no CORS issues and the API URL never appears in client code.
const backend = process.env.BACKEND_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${backend}/api/:path*` },
      { source: "/uploads/:path*", destination: `${backend}/uploads/:path*` },
    ];
  },
};

export default nextConfig;
