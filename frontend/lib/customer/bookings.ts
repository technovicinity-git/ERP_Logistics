import "server-only";
import { z } from "zod";
import { db } from "@/lib/data/store";
import { appendAudit } from "@/lib/data/repo";
import { buildSscc } from "@/lib/domain/gs1";
import { geocode } from "@/lib/domain/geo";
import { fMul, fixedToString, toFixed } from "@/lib/domain/rating";
import { PARCEL_LIMITS, PARCEL_SERVICES, quoteParcel, type ParcelService } from "@/lib/domain/retail-tariff";
import type { Booking, Order, Shipment } from "@/lib/data/types";
import type { Db } from "@/lib/data/seed";
import type { CurrentCustomer } from "./dal";

const decimal = (max: number, label: string) =>
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, `${label}: enter a number`)
    .refine((v) => Number(v) > 0 && Number(v) <= max, `${label}: must be between 0 and ${max}`);

const address = z.object({
  name: z.string().trim().min(2, "Name is required").max(120),
  phone: z.string().trim().regex(/^\+?[\d\s-]{8,18}$/, "Enter a valid phone number"),
  line1: z.string().trim().min(6, "Enter the full street address").max(200),
  city: z.string().trim().min(2, "City is required").max(80),
  postcode: z.string().trim().regex(/^\d{6}$/, "6-digit PIN code"),
});

export const bookingSchema = z
  .object({
    idempotencyKey: z.string().uuid(),
    pickup: address.extend({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a pickup date"),
      slot: z.enum(["MORNING", "AFTERNOON"]),
    }),
    recipient: address,
    parcel: z.object({
      lengthCm: decimal(PARCEL_LIMITS.maxSideCm, "Length"),
      widthCm: decimal(PARCEL_LIMITS.maxSideCm, "Width"),
      heightCm: decimal(PARCEL_LIMITS.maxSideCm, "Height"),
      weightKg: decimal(PARCEL_LIMITS.maxKg, "Weight"),
      pieces: z.coerce.number().int().min(1).max(PARCEL_LIMITS.maxPieces),
      contents: z.string().trim().min(3, "Describe the contents").max(200),
      declaredValue: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Declared value: enter a number").refine((v) => Number(v) <= PARCEL_LIMITS.maxDeclared, `Declared value can't exceed ৳${PARCEL_LIMITS.maxDeclared.toLocaleString("en-GB")}`),
      fragile: z.boolean(),
    }),
    service: z.enum(["STANDARD", "EXPRESS", "SAME_DAY"]),
    payment: z.enum(["PAY_AT_PICKUP", "COD"]),
    codAmount: z.string().trim().default("0"),
    prohibitedConfirmed: z.literal(true, { message: "Confirm the parcel has no prohibited items" }),
  })
  .superRefine((v, ctx) => {
    if (v.service === "SAME_DAY" && v.pickup.city.toLowerCase() !== v.recipient.city.toLowerCase()) {
      ctx.addIssue({ code: "custom", path: ["service"], message: "Same-day delivery is only available within the same city." });
    }
    if (v.payment === "COD") {
      const ok = /^\d+(\.\d{1,2})?$/.test(v.codAmount) && Number(v.codAmount) > 0 && Number(v.codAmount) <= PARCEL_LIMITS.maxCod;
      if (!ok) ctx.addIssue({ code: "custom", path: ["codAmount"], message: `Cash to collect must be between ৳1 and ৳${PARCEL_LIMITS.maxCod.toLocaleString("en-GB")}` });
    }
  });

export type BookingInput = z.infer<typeof bookingSchema>;

/** Customer-facing journey derived from the operational shipment (single source of truth). */
export const JOURNEY = ["BOOKED", "PICKED_UP", "IN_TRANSIT", "DELIVERED"] as const;
export type CustomerStatus = (typeof JOURNEY)[number] | "CANCELLED" | "DELAYED";

export function customerStatus(b: Booking, s: Shipment | undefined): CustomerStatus {
  if (b.cancelledAt || s?.status === "CANCELLED") return "CANCELLED";
  if (!s) return "BOOKED";
  if (s.status === "DELIVERED") return "DELIVERED";
  if (s.status === "EXCEPTION") return "DELAYED";
  if (s.status === "IN_TRANSIT") return s.milestones.every((m) => m.code === "PICKED_UP" || m.code === "DEPARTED_ORIGIN") ? "PICKED_UP" : "IN_TRANSIT";
  return "BOOKED";
}

export const STATUS_LABEL: Record<CustomerStatus, string> = {
  BOOKED: "Booked, awaiting pickup",
  PICKED_UP: "Picked up",
  IN_TRANSIT: "In transit",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  DELAYED: "Delayed",
};

function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T18:00:00.000Z`) + days * 86_400_000).toISOString();
}

/** Creates booking + linked OMS order + TMS shipment atomically (in-memory transaction). */
export function createBooking(customer: CurrentCustomer, v: BookingInput, d: Db = db()): Booking {
  const now = new Date().toISOString();
  const quote = quoteParcel({ service: v.service as ParcelService, ...v.parcel, payment: v.payment, codAmount: v.codAmount });
  const svc = PARCEL_SERVICES[v.service as ParcelService];
  const seq = d.bookings.length + 1;
  const bookingId = `bk_${Date.now().toString(36)}${seq}`;
  const geo = geocode(v.recipient.line1, v.recipient.postcode);
  const cod = v.payment === "COD" ? v.codAmount : "0";

  const order: Order = {
    id: `ord_${bookingId}`,
    number: `SO-26${(48100 + d.orders.length).toString()}`,
    merchantId: "mer_retail",
    channel: "PORTAL",
    status: "CONFIRMED",
    createdAt: now,
    updatedAt: now,
    consignee: { ...v.recipient, lat: geo.lat, lng: geo.lng, geocodeConfidence: geo.confidence },
    warehouseId: null,
    lines: [{ skuId: "sku_parcel", qty: v.parcel.pieces, unitPrice: v.parcel.declaredValue }],
    total: quote.total,
    prepaid: v.payment === "PAY_AT_PICKUP" ? quote.total : "0.00",
    paymentMode: v.payment === "COD" ? "COD" : "PREPAID",
    codAmountExpected: v.payment === "COD" ? fixedToString(toFixed(cod)) : "0.00",
    codLocked: true,
    serviceTier: v.service,
    riskScore: 10,
    riskFlags: [],
    addressException: geo.confidence < 0.8,
    idempotencyKey: v.idempotencyKey,
    history: [
      { at: now, status: "DRAFT", actor: customer.name, note: "Booked via customer portal" },
      { at: now, status: "CONFIRMED", actor: "system:oms", note: "Retail parcel booking auto-confirmed" },
    ],
  };

  const plannedEta = addDays(v.pickup.date, svc.days);
  const shipment: Shipment = {
    id: `shp_${bookingId}`,
    number: `SHP-${(78000 + seq).toString()}`,
    trackingCode: `NX${(8_100_000 + d.shipments.length * 7 + seq).toString()}IN`,
    orderIds: [order.id],
    merchantId: "mer_retail",
    status: "PLANNED",
    mode: "PARCEL",
    carrierId: "car_metro",
    vehicleId: null,
    incoterm: "DAP",
    origin: `${v.pickup.city} ${v.pickup.postcode}`,
    destination: `${v.recipient.city} ${v.recipient.postcode}`,
    plannedEta,
    predictedEta: plannedEta,
    weightKg: Number(quote.chargeableKg),
    hazmat: false,
    legs: [
      { seq: 1, type: "PICKUP", carrierId: "car_metro", mode: "ROAD", reference: `PRO ${8_000_000 + seq}`, from: v.pickup.city, to: "Hub", plannedEta: `${v.pickup.date}T${v.pickup.slot === "MORNING" ? "07" : "12"}:30:00.000Z`, actualEta: null, status: "PLANNED" },
      { seq: 2, type: "LAST_MILE", carrierId: "car_metro", mode: "ROAD", reference: `PRO ${8_500_000 + seq}`, from: "Hub", to: v.recipient.city, plannedEta, actualEta: null, status: "PLANNED" },
    ],
    milestones: [],
    // Internal carrier cost estimate (72% of sell, pre-GST) — fixed-point, no floats.
    buyCost: fixedToString(fMul(toFixed(quote.subtotal), toFixed("0.72"))),
    sellPrice: quote.total,
  };
  order.shipmentId = shipment.id;

  const booking: Booking = {
    id: bookingId,
    number: `NXP-${(260000 + seq).toString()}`,
    customerId: customer.id,
    orderId: order.id,
    shipmentId: shipment.id,
    sscc: buildSscc(0, d.gs1CompanyPrefix, d.ssccNextSerial++),
    createdAt: now,
    pickup: v.pickup,
    recipient: v.recipient,
    parcel: v.parcel,
    service: v.service,
    payment: v.payment,
    codAmount: order.codAmountExpected,
    quote: { chargeableKg: quote.chargeableKg, lines: quote.lines, subtotal: quote.subtotal, gst: quote.gst, total: quote.total },
    cancelledAt: null,
  };

  d.orders.push(order);
  d.shipments.push(shipment);
  d.handlingUnits.unshift({ sscc: booking.sscc, type: "CARTON", parentSscc: null, orderId: order.id, warehouseId: "wh_mum", createdAt: now, weightKg: Number(v.parcel.weightKg), dims: { l: Number(v.parcel.lengthCm), w: Number(v.parcel.widthCm), h: Number(v.parcel.heightCm) } });
  d.bookings.unshift(booking);
  d.notifications.unshift({ id: `nt_${Date.now()}`, channel: "SMS", template: "parcel_booking_confirmed", templateVersion: 1, recipient: v.pickup.phone.replace(/\d(?=\d{3})/g, "•"), at: now, status: "SENT" });
  appendAudit({ name: customer.name, activeRole: "customer" }, { tier: 2, table: "parcel_bookings", action: "INSERT", objectId: booking.id, summary: `${booking.number} booked (${v.service}, ${quote.total}) → ${order.number} / ${shipment.number}` });
  return booking;
}

export function listCustomerBookings(customerId: string) {
  const d = db();
  return d.bookings
    .filter((b) => b.customerId === customerId)
    .map((b) => {
      const s = d.shipments.find((x) => x.id === b.shipmentId);
      return { booking: b, shipment: s, status: customerStatus(b, s) };
    });
}

/** Ownership check: another customer's booking is indistinguishable from a missing one (BOLA). */
export function getCustomerBooking(customerId: string, id: string) {
  return listCustomerBookings(customerId).find((x) => x.booking.id === id);
}

export function cancelCustomerBooking(customer: CurrentCustomer, id: string): { ok: true } | { ok: false; error: string } {
  const found = getCustomerBooking(customer.id, id);
  if (!found) return { ok: false, error: "Booking not found." };
  const { booking, shipment } = found;
  if (found.status !== "BOOKED" || (shipment && !["PLANNED", "TENDERED", "ACCEPTED"].includes(shipment.status))) {
    return { ok: false, error: "This parcel has already been picked up and can no longer be cancelled." };
  }
  const now = new Date().toISOString();
  booking.cancelledAt = now;
  if (shipment) shipment.status = "CANCELLED";
  const order = db().orders.find((o) => o.id === booking.orderId);
  if (order) {
    order.status = "CANCELLED";
    order.history.push({ at: now, status: "CANCELLED", actor: customer.name, note: "Cancelled by customer before pickup" });
  }
  appendAudit({ name: customer.name, activeRole: "customer" }, { tier: 2, table: "parcel_bookings", action: "UPDATE", objectId: booking.id, summary: `${booking.number} cancelled by customer` });
  return { ok: true };
}
