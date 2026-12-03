import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const indexable = process.env.VERCEL_ENV === "production" && process.env.DWELLUNE_INDEXING_ENABLED === "true";

const nextConfig: NextConfig = {
  agentRules: false,
  poweredByHeader: false,
  turbopack: { root: fileURLToPath(new URL("..", import.meta.url)) },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        ...(!indexable ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : []),
      ],
    }, ...["/cart", "/checkout/:path*", "/owner/:path*", "/api/:path*", "/ui-preview/:path*"].map((source) => ({
      source,
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    }))];
  },
};

export default nextConfig;
