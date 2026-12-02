import type { Capability } from "@/lib/rbac/model";

/**
 * Authoritative domain lifecycle state machines — SRS §8.1.
 * The backend is authoritative; the UI uses these to only offer legal
 * transitions and to explain guards. Illegal jumps → HTTP 409.
 */

export type Transition<S extends string> = {
  from: S;
  to: S;
  action: string;
  capability: Capability;
  guard: string;
};

export const ORDER_STATES = [
  "DRAFT",
  "CONFIRMED",
  "ALLOCATED",
  "PICKING",
  "PACKED",
  "DISPATCHED",
  "DELIVERED",
  "CANCELLED",
  "ON_HOLD",
] as const;
export type OrderStatus = (typeof ORDER_STATES)[number];

export const ORDER_TRANSITIONS: Transition<OrderStatus>[] = [
  { from: "DRAFT", to: "CONFIRMED", action: "Confirm", capability: "oms.confirm", guard: "Address geocoded; credit/COD risk cleared; cod_amount_expected locked" },
  { from: "ON_HOLD", to: "CONFIRMED", action: "Override credit hold", capability: "oms.override_credit_hold", guard: "Regional override with reason code" },
  { from: "CONFIRMED", to: "ALLOCATED", action: "Release to wave", capability: "wms.release_wave", guard: "Non-quarantined ATP locked canonically" },
  { from: "ALLOCATED", to: "PICKING", action: "Start picking", capability: "wms.pick", guard: "FIFO/FEFO lot valid" },
  { from: "PICKING", to: "PACKED", action: "Confirm pack", capability: "wms.pack", guard: "Item-to-carton verified; SSCC-18 assigned" },
  { from: "DRAFT", to: "CANCELLED", action: "Cancel", capability: "oms.cancel", guard: "Allowed before PACKED (FR-OMS-007)" },
  { from: "CONFIRMED", to: "CANCELLED", action: "Cancel", capability: "oms.cancel", guard: "Allowed before PACKED (FR-OMS-007)" },
];

export const SHIPMENT_STATES = ["PLANNED", "TENDERED", "ACCEPTED", "IN_TRANSIT", "DELIVERED", "EXCEPTION", "CANCELLED"] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATES)[number];

export const SHIPMENT_TRANSITIONS: Transition<ShipmentStatus>[] = [
  { from: "PLANNED", to: "TENDERED", action: "Tender to carrier", capability: "tms.tender", guard: "Routing guide ranked carrier selected (EDI 204)" },
  { from: "TENDERED", to: "ACCEPTED", action: "Accept tender", capability: "tms.respond_tender", guard: "EDI 990 acceptance" },
  { from: "TENDERED", to: "PLANNED", action: "Reject tender", capability: "tms.respond_tender", guard: "Cascade to next ranked carrier" },
  { from: "ACCEPTED", to: "IN_TRANSIT", action: "Dispatch", capability: "tms.tender", guard: "Vehicle cleared Pre-Trip DVIR (zero open critical defects)" },
];

export const STOP_STATES = ["PENDING", "OUT_FOR_DELIVERY", "ARRIVED", "DELIVERED", "PARTIAL", "NDR_OPEN", "RESCHEDULED", "RTO_INITIATED"] as const;
export type StopStatus = (typeof STOP_STATES)[number];

export const NDR_REASONS = [
  "CUSTOMER_UNAVAILABLE",
  "INCORRECT_ADDRESS",
  "PREMISES_CLOSED",
  "COD_REFUSED",
  "PHONE_UNREACHABLE",
  "RESCHEDULE_REQUESTED",
] as const;
export type NdrReason = (typeof NDR_REASONS)[number];

export const RMA_STATES = ["REQUESTED", "APPROVED", "RECEIVED_QUARANTINE", "INSPECTED", "DISPOSITIONED", "REJECTED"] as const;
export type RmaStatus = (typeof RMA_STATES)[number];

export const RMA_TRANSITIONS: Transition<RmaStatus>[] = [
  { from: "REQUESTED", to: "APPROVED", action: "Approve RMA", capability: "rma.approve", guard: "Order reference, return window and eligible qty verified" },
  { from: "REQUESTED", to: "REJECTED", action: "Reject RMA", capability: "rma.approve", guard: "Outside return window or ineligible" },
  { from: "APPROVED", to: "RECEIVED_QUARANTINE", action: "Receive into quarantine", capability: "rma.receive", guard: "Mandatory quarantine location (FR-RMA-002)" },
  { from: "RECEIVED_QUARANTINE", to: "INSPECTED", action: "Record inspection", capability: "rma.inspect", guard: "GTIN/serial scan + mandatory photo evidence" },
  { from: "INSPECTED", to: "DISPOSITIONED", action: "Dispose", capability: "rma.dispose", guard: "Cold-chain breach blocks Restock; Scrap needs witness" },
];

export const RMA_GRADES = {
  A: "Sealed / new",
  B: "Open box / minor wear",
  C: "Repairable / refurbishable",
  D: "Defective / expired / unidentified",
} as const;
export type RmaGrade = keyof typeof RMA_GRADES;

export const DISPOSITIONS = ["RESTOCK", "REFURBISH", "LIQUIDATE", "RTV", "SCRAP"] as const;
export type Disposition = (typeof DISPOSITIONS)[number];

export const COD_STATES = ["CAPTURED", "ROUTE_CLOSED", "HUB_HANDED_OVER", "BANK_DEPOSITED", "BANK_MATCHED", "SETTLED"] as const;
export type CodStatus = (typeof COD_STATES)[number];

export const COD_TRANSITIONS: Transition<CodStatus>[] = [
  { from: "CAPTURED", to: "ROUTE_CLOSED", action: "Close route wallet", capability: "fin.cod_capture", guard: "Every delta categorised" },
  { from: "ROUTE_CLOSED", to: "HUB_HANDED_OVER", action: "Verify handover", capability: "fin.cod_handover", guard: "Denomination count; discrepancy photo if short" },
  { from: "HUB_HANDED_OVER", to: "BANK_DEPOSITED", action: "Generate deposit slip", capability: "fin.bank_deposit_slip", guard: "Bundled bank deposit slip" },
  { from: "BANK_DEPOSITED", to: "BANK_MATCHED", action: "Match bank statement", capability: "fin.bank_reconcile", guard: "SSD: reconciler ≠ hub cashier" },
  { from: "BANK_MATCHED", to: "SETTLED", action: "Settle to merchant", capability: "fin.settle", guard: "T+1 / T+2 settlement batch" },
];

export function nextTransitions<S extends string>(
  table: Transition<S>[],
  from: S,
  caps: readonly Capability[],
): (Transition<S> & { allowed: boolean })[] {
  return table
    .filter((t) => t.from === from)
    .map((t) => ({ ...t, allowed: caps.includes(t.capability) }));
}

export function isLegal<S extends string>(table: Transition<S>[], from: S, to: S): Transition<S> | undefined {
  return table.find((t) => t.from === from && t.to === to);
}

/** FR-OMS-007: no direct cancel / line edits once PACKED or later. */
export function orderIsLocked(status: OrderStatus): boolean {
  return ["PACKED", "DISPATCHED", "DELIVERED", "CANCELLED"].includes(status);
}
