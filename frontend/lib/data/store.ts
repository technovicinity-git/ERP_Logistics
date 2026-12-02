import "server-only";
import { buildSeed, DEMO_NOW, type Db } from "./seed";
import { hashPassword } from "@/lib/customer/password";
import { createBooking, type BookingInput } from "@/lib/customer/bookings";
import { DEMO_CUSTOMER } from "./demo-customer";
import demoData from "@/data/demo-data.json";

/**
 * In-memory demo store, persisted on globalThis so it survives HMR in dev.
 * Stands in for PostgreSQL behind the Django API; mutations here model the
 * server-side behaviour (state machines, ledgers, idempotency) the UI expects.
 */
const g = globalThis as unknown as { __nexuslogixDb?: Db; __nexuslogixDbVersion?: number };

/** Bump when the seed's shape or reference data changes, so a hot-reloaded dev server rebuilds it. */
const STORE_VERSION = 3; // 3: loaded from data/demo-data.json


/**
 * The demo dataset is loaded from data/demo-data.json, so every server instance
 * (e.g. each Vercel function) starts from exactly the same records. Changes
 * made in the app live in memory only and reset on restart.
 */
export function db(): Db {
  // Load when absent, or when a hot-reloaded store is from an older version.
  if (!g.__nexuslogixDb || g.__nexuslogixDbVersion !== STORE_VERSION) {
    g.__nexuslogixDb = { ...(structuredClone(demoData) as unknown as Omit<Db, "idempotency">), idempotency: new Map() };
    g.__nexuslogixDbVersion = STORE_VERSION;
  }
  return g.__nexuslogixDb;
}

/** Generator for data/demo-data.json (see app/api/dev/demo-data). Not used at runtime. */
export function buildDemoDataset(): Db {
  const d = buildSeed();
  seedCustomers(d);
  return d;
}

export function resetDb(): void {
  g.__nexuslogixDb = undefined;
  db();
}

/** One demo portal customer with parcels at different stages of the journey. */
function seedCustomers(d: Db) {
  const customer = { id: "cus_demo", name: "Asha Menon", email: DEMO_CUSTOMER.email, phone: "+91 98201 45566" };
  d.customers.push({ ...customer, passwordHash: hashPassword(DEMO_CUSTOMER.password), createdAt: "2026-11-02T10:00:00.000Z" });

  const today = DEMO_NOW.slice(0, 10);
  const home = { name: "Asha Menon", phone: customer.phone, line1: "12, Carter Rd, Bandra West", city: "Mumbai", postcode: "400050" };
  const base = (n: number, over: Partial<BookingInput>): BookingInput => ({
    idempotencyKey: `00000000-0000-4000-8000-00000000000${n}`,
    pickup: { ...home, date: today, slot: "MORNING" },
    recipient: { name: "Rohan Iyer", phone: "+91 98670 11223", line1: "7, FC Rd, Shivajinagar", city: "Pune", postcode: "411038" },
    parcel: { lengthCm: "30", widthCm: "20", heightCm: "15", weightKg: "2.4", pieces: 1, contents: "Books", declaredValue: "1500", fragile: false },
    service: "STANDARD",
    payment: "PAY_AT_PICKUP",
    codAmount: "0",
    prohibitedConfirmed: true,
    ...over,
  });

  const delivered = createBooking(customer, base(1, { parcel: { lengthCm: "40", widthCm: "30", heightCm: "20", weightKg: "5.5", pieces: 1, contents: "Ceramic dinner set", declaredValue: "6500", fragile: true }, service: "EXPRESS", pickup: { ...home, date: "2026-11-27", slot: "AFTERNOON" } }), d);
  const inTransit = createBooking(customer, base(2, { recipient: { name: "Meera Nair", phone: "+91 99300 44556", line1: "Flat 4B, Ghodbunder Rd", city: "Thane", postcode: "400601" }, payment: "COD", codAmount: "2499", pickup: { ...home, date: "2026-11-30", slot: "MORNING" } }), d);
  createBooking(customer, base(3, {}), d);

  const ago = (h: number) => new Date(Date.parse(DEMO_NOW) - h * 3_600_000).toISOString();
  const s1 = d.shipments.find((s) => s.id === delivered.shipmentId)!;
  s1.status = "DELIVERED";
  s1.milestones = [
    { at: ago(96), code: "PICKED_UP", carrierCode: "AF", location: "Mumbai" },
    { at: ago(80), code: "IN_TRANSIT", carrierCode: "X6", location: "Pune hub" },
    { at: ago(70), code: "DELIVERED", carrierCode: "D1", location: "Pune" },
  ];
  s1.legs.forEach((l) => (l.status = "COMPLETED"));
  const o1 = d.orders.find((o) => o.id === delivered.orderId)!;
  o1.status = "DELIVERED";

  const s2 = d.shipments.find((s) => s.id === inTransit.shipmentId)!;
  s2.status = "IN_TRANSIT";
  s2.milestones = [
    { at: ago(20), code: "PICKED_UP", carrierCode: "AF", location: "Mumbai" },
    { at: ago(6), code: "IN_TRANSIT", carrierCode: "X6", location: "Thane hub" },
  ];
  s2.legs[0].status = "COMPLETED";
  s2.legs[1].status = "IN_TRANSIT";
  d.orders.find((o) => o.id === inTransit.orderId)!.status = "DISPATCHED";
}
