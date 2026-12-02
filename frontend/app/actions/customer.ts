"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/data/store";
import { appendAudit } from "@/lib/data/repo";
import { dummyHash, hashPassword, verifyPassword } from "@/lib/customer/password";
import { CUSTOMER_TAG, clearCustomerSession, writeCustomerSession } from "@/lib/customer/session";
import { getCurrentCustomer } from "@/lib/customer/dal";
import { bookingSchema, cancelCustomerBooking, createBooking } from "@/lib/customer/bookings";
import { sessionConfigured } from "@/lib/auth/session";

export type AuthFormState = { error?: string; fieldErrors?: Record<string, string[]>; email?: string; saved?: boolean } | null;

// SEC-002 / SEC-004: per-IP + per-email throttling (in-memory stand-in for Redis).
const attempts = new Map<string, { n: number; reset: number }>();
async function throttled(key: string, limit: number, windowMs: number): Promise<boolean> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const k = `${key}:${ip}`;
  const now = Date.now();
  const a = attempts.get(k);
  if (!a || a.reset < now) {
    attempts.set(k, { n: 1, reset: now + windowMs });
    return false;
  }
  a.n += 1;
  return a.n > limit;
}

function safeNext(raw: FormDataEntryValue | null): string {
  const n = String(raw ?? "");
  // Only same-site portal paths; blocks open redirects like //evil.example.
  return /^\/customer(\/[\w\-/]*)?$/.test(n) ? n : "/customer";
}

const signupSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name").max(120),
    email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200),
    phone: z.string().trim().regex(/^\+?[\d\s-]{8,18}$/, "Enter a valid mobile number"),
    password: z.string().min(12, "Use at least 12 characters").max(128, "Use at most 128 characters"),
    confirm: z.string(),
    terms: z.literal("on", { message: "Accept the terms to continue" }),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

export async function signUpAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  if (!sessionConfigured()) return { error: "Sign-up is unavailable: the server is missing its SESSION_SECRET setting." };
  if (await throttled("signup", 10, 60 * 60_000)) return { error: "Too many sign-up attempts. Try again later." };
  const parsed = signupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>, email: String(form.get("email") ?? "") };
  const v = parsed.data;
  const d = db();
  if (d.customers.some((c) => c.email === v.email)) {
    return { error: "An account with this email already exists. Sign in instead.", email: v.email };
  }
  const customer = { id: `cus_${Date.now().toString(36)}${d.customers.length}`, name: v.name, email: v.email, phone: v.phone, passwordHash: hashPassword(v.password), createdAt: new Date().toISOString() };
  d.customers.push(customer);
  appendAudit({ name: v.name, activeRole: "customer" }, { tier: 2, table: "customers", action: "INSERT", objectId: customer.id, summary: "Customer account created via portal" });
  await writeCustomerSession(customer.id);
  updateTag(CUSTOMER_TAG);
  redirect(safeNext(form.get("next")));
}

export async function signInAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  if (!sessionConfigured()) return { error: "Sign-in is unavailable: the server is missing its SESSION_SECRET setting." };
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (await throttled(`signin:${email}`, 5, 5 * 60_000)) return { error: "Too many attempts. Try again in 5 minutes.", email };
  const c = db().customers.find((x) => x.email === email);
  // Always run the KDF so response time doesn't reveal whether the email exists.
  const ok = verifyPassword(password, c?.passwordHash ?? dummyHash()) && !!c;
  if (!ok || !c) return { error: "Incorrect email or password.", email };
  await writeCustomerSession(c.id);
  updateTag(CUSTOMER_TAG);
  appendAudit({ name: c.name, activeRole: "customer" }, { tier: 2, table: "customers", action: "LOGIN", objectId: c.id, summary: "Customer signed in" });
  redirect(safeNext(form.get("next")));
}

export async function signOutAction(): Promise<void> {
  await clearCustomerSession();
  updateTag(CUSTOMER_TAG);
  redirect("/customer/login");
}

export type BookingState = { error?: string; fieldErrors?: Record<string, string> } | null;

export async function createBookingAction(payload: unknown): Promise<BookingState> {
  const customer = await getCurrentCustomer();
  if (!customer) return { error: "Your session has expired. Please sign in again." };
  if (await throttled(`book:${customer.id}`, 30, 60 * 60_000)) return { error: "Too many bookings in a short time. Please try again later." };
  const parsed = bookingSchema.safeParse(payload);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { error: "Some details need fixing.", fieldErrors };
  }
  const v = parsed.data;
  const today = new Date().toISOString().slice(0, 10);
  const max = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  if (v.pickup.date < today || v.pickup.date > max) return { error: "Choose a pickup date within the next 7 days.", fieldErrors: { "pickup.date": "Pick a date within the next 7 days" } };

  // Idempotency: a retried submit returns the booking already created.
  const d = db();
  const prior = d.idempotency.get(`booking:${customer.id}:${v.idempotencyKey}`);
  if (prior) redirect(`/customer/parcels/${(prior.result as { id: string }).id}?booked=1`);

  const booking = createBooking(customer, v);
  d.idempotency.set(`booking:${customer.id}:${v.idempotencyKey}`, { at: new Date().toISOString(), result: { id: booking.id } });
  redirect(`/customer/parcels/${booking.id}?booked=1`);
}

export async function cancelBookingAction(bookingId: string): Promise<{ ok: boolean; error?: string }> {
  const customer = await getCurrentCustomer();
  if (!customer) return { ok: false, error: "Your session has expired. Please sign in again." };
  const r = cancelCustomerBooking(customer, bookingId);
  if (r.ok) refresh();
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(120),
  phone: z.string().trim().regex(/^\+?[\d\s-]{8,18}$/, "Enter a valid mobile number"),
});

export async function updateProfileAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const me = await getCurrentCustomer();
  if (!me) return { error: "Your session has expired. Please sign in again." };
  const parsed = profileSchema.safeParse({ name: form.get("name"), phone: form.get("phone") });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>, error: "Please fix the highlighted fields." };
  const c = db().customers.find((x) => x.id === me.id)!;
  c.name = parsed.data.name;
  c.phone = parsed.data.phone;
  updateTag(CUSTOMER_TAG);
  refresh();
  return { saved: true };
}

const passwordSchema = z
  .object({ current: z.string().min(1, "Enter your current password"), password: z.string().min(12, "Use at least 12 characters").max(128), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

export async function changePasswordAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const me = await getCurrentCustomer();
  if (!me) return { error: "Your session has expired. Please sign in again." };
  const parsed = passwordSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>, error: "Please fix the highlighted fields." };
  const c = db().customers.find((x) => x.id === me.id)!;
  if (!verifyPassword(parsed.data.current, c.passwordHash)) return { fieldErrors: { current: ["Current password is incorrect"] }, error: "Please fix the highlighted fields." };
  c.passwordHash = hashPassword(parsed.data.password);
  appendAudit({ name: c.name, activeRole: "customer" }, { tier: 2, table: "customers", action: "UPDATE", objectId: c.id, summary: "Customer changed password" });
  return { saved: true };
}
