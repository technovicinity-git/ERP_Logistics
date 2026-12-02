import "server-only";
import { cookies } from "next/headers";
import { cacheLife, cacheTag } from "next/cache";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { RoleSlug } from "@/lib/rbac/model";

/**
 * BFF session cookie (RBAC-018).
 *
 * In production this cookie holds only an opaque reference to the Django
 * refresh-token family; the RS256 access JWT (≤15 min) lives in server memory
 * and is never exposed to browser JavaScript or localStorage. In this
 * standalone frontend build the cookie is an HMAC-signed claim set so the UI can
 * run without the backend. Swap `createSession` / `readSession` for the DRF
 * /api/v1/auth/ login + cookie-refresh calls when the backend is available.
 */

export const SESSION_COOKIE = "nx_session";
const MAX_AGE_SECONDS = 60 * 60 * 8; // one shift

export type SessionClaims = {
  uid: string;
  /** Active role for DSD (RBAC-007), mirrors X-Active-Role-Id. */
  role: RoleSlug;
  /** 256-bit token family id (RBAC-018). */
  fam: string;
  /** Permission version (RBAC-019); bumped on any role/policy change. */
  pv: number;
  mfa: boolean;
  exp: number;
};

/**
 * Signing key. Uses SESSION_SECRET (>= 32 chars) when provided; otherwise falls
 * back to a built-in DEMO key so the demo runs anywhere (e.g. Vercel) with no
 * configuration. The demo key is public in the source code, so anyone could
 * forge a session with it — set SESSION_SECRET before using real data.
 */
const DEMO_KEY = "dev-only-insecure-session-secret-change-me-0123456789";
let warned = false;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (!warned && process.env.NODE_ENV === "production") {
    warned = true;
    console.warn("[auth] SESSION_SECRET not set: using the built-in demo signing key. Do not use with real data.");
  }
  return DEMO_KEY;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

/** Signs any JSON claim set with the session key (used by staff and customer cookies). */
export function sealToken(claims: object): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** Verifies the signature (constant time) and `exp`; returns null when invalid or expired. */
export function unsealToken<T extends { exp: number }>(token: string | undefined): T | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as T;
    return claims.exp * 1000 < Date.now() ? null : claims;
  } catch {
    return null;
  }
}

export function encodeSession(claims: SessionClaims): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function decodeSession(token: string | undefined): SessionClaims | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  // Constant-time comparison.
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as SessionClaims;
    if (claims.exp * 1000 < Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

/** Tag invalidated (updateTag) whenever the session changes: login, logout, role switch. */
export const SESSION_TAG = "session";

/**
 * Private cache: keyed by the request's cookies, never stored in a shared
 * server cache. This lets the router prefetch session-dependent shells so
 * navigations are instant; Server Actions that change the session call
 * updateTag(SESSION_TAG) for read-your-writes (RBAC-019).
 */
export async function readSession(): Promise<SessionClaims | null> {
  "use cache: private";
  cacheTag(SESSION_TAG);
  cacheLife({ stale: 300 });
  const jar = await cookies();
  return decodeSession(jar.get(SESSION_COOKIE)?.value);
}

export async function writeSession(
  claims: Omit<SessionClaims, "exp" | "fam"> & { fam?: string },
): Promise<void> {
  const jar = await cookies();
  const full: SessionClaims = {
    ...claims,
    fam: claims.fam ?? randomBytes(32).toString("hex"),
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS,
  };
  jar.set(SESSION_COOKIE, encodeSession(full), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}
