import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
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

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET (>= 32 chars) must be set in production");
  }
  return "dev-only-insecure-session-secret-change-me-0123456789";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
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

export async function readSession(): Promise<SessionClaims | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  // Expiry validation reads the clock, so it must run at request time.
  await connection();
  return decodeSession(token);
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
