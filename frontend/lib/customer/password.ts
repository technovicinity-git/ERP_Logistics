import "server-only";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/**
 * SEC-002 password storage for portal customers: scrypt (memory-hard KDF) with
 * a per-user random salt; verification in constant time. Plaintext passwords
 * are never stored or logged.
 */
const KEYLEN = 64;
const PARAMS = { N: 16384, r: 8, p: 1 };

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("base64url");
  const hash = scryptSync(password.normalize("NFKC"), salt, KEYLEN, PARAMS).toString("base64url");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = scryptSync(password.normalize("NFKC"), salt, KEYLEN, PARAMS);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** A precomputed hash to verify against when the email is unknown, so timing doesn't reveal which emails exist. */
let dummy: string | null = null;
export function dummyHash(): string {
  dummy ??= hashPassword(randomBytes(12).toString("hex"));
  return dummy;
}
