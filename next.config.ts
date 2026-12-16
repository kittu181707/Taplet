import type { NextConfig } from "next";

export default {
  devIndicators: false,
  poweredByHeader: false,
  // Session files belong to the local runtime only.
  outputFileTracingExcludes: { "/*": ["./.burn-runs/**/*"] },
  turbopack: { root: process.cwd() },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
} satisfies NextConfig;
