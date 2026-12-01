import type { NextConfig } from "next";

/**
 * NexusLogix frontend (SRS-LOG-2026-001).
 *
 * - cacheComponents + partialPrefetching: dynamic-by-default rendering (SRS 2.3),
 *   so per-user RBAC-scoped data is never accidentally shared via a cache.
 * - authInterrupts: enables forbidden()/unauthorized() for server-side RBAC gates.
 * - useOffline: connectivity detection + automatic retry of navigations and
 *   Server Actions for the warehouse / driver PWAs (UI-004, NFR-REL-004).
 */
const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
    authInterrupts: true,
    useOffline: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // SEC-007: baseline hardening headers. A strict CSP should be added at the
  // edge / via proxy nonce once the production script inventory is final.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), geolocation=(self), usb=(self), microphone=()",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
