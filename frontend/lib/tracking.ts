import "server-only";
import { db } from "@/lib/data/store";
import type { Order } from "@/lib/data/types";

/**
 * Public tracking lookup. Accepts any reference a customer is likely to have:
 * order number (SO-…), booking number (NXP-…), tracking code (NX…IN) or
 * shipment number (SHP-…). Results expose status, cities and dates only —
 * never names, phone numbers or street addresses.
 */

export type TrackingResult =
  | { kind: "shipment"; trackingCode: string }
  | { kind: "order"; order: PublicOrderStatus }
  | { kind: "not_found" };

export type PublicOrderStatus = {
  number: string;
  stage: "RECEIVED" | "PROCESSING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED" | "ATTEMPTED";
  headline: string;
  detail: string;
  city: string;
  updatedAt: string;
  steps: { label: string; done: boolean }[];
};

/** Accepts only reference-like strings, so arbitrary input never reaches the lookup. */
export function normaliseReference(raw: string): string | null {
  const v = raw.trim().toUpperCase().replace(/\s+/g, "");
  return /^[A-Z0-9-]{4,24}$/.test(v) ? v : null;
}

export function resolveTracking(ref: string): TrackingResult {
  const d = db();
  const shipmentBy = (pred: (s: (typeof d.shipments)[number]) => boolean) => d.shipments.find(pred);

  const direct = shipmentBy((s) => s.trackingCode.toUpperCase() === ref || s.number.toUpperCase() === ref);
  if (direct) return { kind: "shipment", trackingCode: direct.trackingCode };

  const booking = d.bookings.find((b) => b.number.toUpperCase() === ref);
  if (booking) {
    const s = shipmentBy((x) => x.id === booking.shipmentId);
    if (s) return { kind: "shipment", trackingCode: s.trackingCode };
  }

  const order = d.orders.find((o) => o.number.toUpperCase() === ref);
  if (order) {
    const s = order.shipmentId ? shipmentBy((x) => x.id === order.shipmentId) : undefined;
    // Shipped orders get the full carrier timeline; others get their order stage.
    if (s && !["PLANNED", "CANCELLED"].includes(s.status)) return { kind: "shipment", trackingCode: s.trackingCode };
    return { kind: "order", order: orderStatus(order) };
  }
  return { kind: "not_found" };
}

function orderStatus(o: Order): PublicOrderStatus {
  const d = db();
  const stop = d.stops.find((s) => s.orderId === o.id);
  const ndrOpen = stop && ["NDR_OPEN", "RESCHEDULED"].includes(stop.status);
  const stageOf = (): PublicOrderStatus["stage"] => {
    if (o.status === "CANCELLED") return "CANCELLED";
    if (o.status === "DELIVERED" || stop?.status === "DELIVERED" || stop?.status === "PARTIAL") return "DELIVERED";
    if (ndrOpen) return "ATTEMPTED";
    if (o.status === "DISPATCHED") return "OUT_FOR_DELIVERY";
    if (["CONFIRMED", "ALLOCATED", "PICKING", "PACKED"].includes(o.status)) return "PROCESSING";
    return "RECEIVED";
  };
  const stage = stageOf();
  const copy: Record<PublicOrderStatus["stage"], [string, string]> = {
    RECEIVED: ["Order received", "We have your order and are confirming the details."],
    PROCESSING: ["Being prepared", o.status === "PACKED" ? "Your order is packed and waiting for the courier." : "Our warehouse is picking and packing your order."],
    OUT_FOR_DELIVERY: ["Out for delivery", "Your order is on its way and should arrive soon."],
    ATTEMPTED: ["Delivery attempted", stop?.status === "RESCHEDULED" ? "We missed you, and a new delivery has been scheduled." : "We couldn't deliver. Use the link we sent by SMS to reschedule."],
    DELIVERED: ["Delivered", "Your order has been delivered."],
    CANCELLED: ["Cancelled", "This order was cancelled."],
  };
  const order = ["RECEIVED", "PROCESSING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
  const reached = stage === "ATTEMPTED" ? 2 : stage === "CANCELLED" ? -1 : order.indexOf(stage as (typeof order)[number]);
  return {
    number: o.number,
    stage,
    headline: copy[stage][0],
    detail: copy[stage][1],
    city: o.consignee.city,
    updatedAt: o.history.at(-1)?.at ?? o.updatedAt,
    steps: [
      { label: "Order received", done: reached >= 0 },
      { label: "Being prepared", done: reached >= 1 },
      { label: "Out for delivery", done: reached >= 2 },
      { label: "Delivered", done: reached >= 3 },
    ],
  };
}
