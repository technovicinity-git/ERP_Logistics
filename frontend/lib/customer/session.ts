import "server-only";
import { cookies } from "next/headers";
import { cacheLife, cacheTag } from "next/cache";
import { sealToken, unsealToken } from "@/lib/auth/session";

/**
 * Customer portal session: a separate HttpOnly cookie, so a customer account
 * can never reach staff pages (which only trust nx_session) and vice versa.
 */
export const CUSTOMER_COOKIE = "nx_customer";
export const CUSTOMER_TAG = "customer-session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 14;

type CustomerClaims = { cid: string; exp: number };

export async function readCustomerSession(): Promise<CustomerClaims | null> {
  "use cache: private";
  cacheTag(CUSTOMER_TAG);
  cacheLife({ stale: 300 });
  const jar = await cookies();
  return unsealToken<CustomerClaims>(jar.get(CUSTOMER_COOKIE)?.value);
}

export async function writeCustomerSession(cid: string): Promise<void> {
  const jar = await cookies();
  jar.set(CUSTOMER_COOKIE, sealToken({ cid, exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function clearCustomerSession(): Promise<void> {
  (await cookies()).delete(CUSTOMER_COOKIE);
}
