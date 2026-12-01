import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";

/**
 * Backend-for-Frontend pass-through to the Django/DRF API (RBAC-018, §6.3).
 *
 * When BACKEND_API_URL is set, requests to /api/v1/* that aren't handled by a
 * more specific local Route Handler are forwarded to DRF with:
 *   - the server-held access JWT (never exposed to browser JS),
 *   - X-Active-Role-Id for DSD (RBAC-007),
 *   - Idempotency-Key passthrough (INT-API-002),
 *   - inbound x-middleware-subrequest stripped (RBAC-020 / CVE-2025-29927).
 * DRF stays the authoritative enforcement point. Without BACKEND_API_URL this
 * returns 501 so the standalone demo never silently fakes an endpoint.
 */

const PASS_HEADERS = ["content-type", "idempotency-key", "accept", "if-match"];

async function forward(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const base = process.env.BACKEND_API_URL;
  const problem = (status: number, title: string, detail: string) =>
    NextResponse.json({ type: "about:blank", title, status, detail }, { status, headers: { "Content-Type": "application/problem+json" } });

  if (!base) return problem(501, "Backend not configured", "Set BACKEND_API_URL to proxy /api/v1 to Django REST Framework.");
  const user = await getCurrentUser();
  if (!user) return problem(401, "Unauthorized", "Sign in required.");

  const { path } = await ctx.params;
  if (path.some((seg) => seg === ".." || seg.includes("/"))) return problem(400, "Bad path", "Invalid path segment.");
  const target = new URL(`/api/v1/${path.map(encodeURIComponent).join("/")}/${req.nextUrl.search}`, base);

  const headers = new Headers();
  for (const h of PASS_HEADERS) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  // Production: exchange the session's refresh-token family for a ≤15-min RS256 access JWT held server-side.
  const accessToken = process.env.BACKEND_DEV_TOKEN;
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  headers.set("X-Active-Role-Id", user.activeRole);

  const res = await fetch(target, {
    method: req.method,
    headers,
    body: ["GET", "HEAD"].includes(req.method) ? undefined : await req.arrayBuffer(),
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const out = new Headers();
  for (const h of ["content-type", "etag", "retry-after"]) {
    const v = res.headers.get(h);
    if (v) out.set(h, v);
  }
  return new NextResponse(res.body, { status: res.status, headers: out });
}

export { forward as GET, forward as POST, forward as PATCH, forward as PUT, forward as DELETE };
