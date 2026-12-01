import "server-only";
import { createHash } from "node:crypto";
import type { SessionUser } from "@/lib/auth/dal";
import { db } from "./store";
import { appendAudit } from "./repo";
import { NDR_REASONS } from "@/lib/domain/state-machines";
import { fixedToString, toFixed } from "@/lib/domain/rating";
import type { DvirDefect } from "./types";

export const GEOFENCE_RADIUS_M = 150;

/** Haversine distance in metres; production uses PostGIS ST_DWithin on GEOGRAPHY(Point,4326). */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

/** Demo consignee OTP (production: random 6-digit code sent by SMS, stored hashed). */
export function stopOtp(stopId: string): string {
  const n = parseInt(createHash("sha256").update(`otp:${stopId}`).digest("hex").slice(0, 8), 16);
  return String(n % 1_000_000).padStart(6, "0");
}

export type SyncEvent = {
  id: string;
  type: "ARRIVED" | "POD_CAPTURED" | "COD_COLLECTED" | "NDR_LOGGED" | "DVIR_SUBMITTED";
  stopId?: string;
  payload: Record<string, unknown>;
  deviceAt: string;
};

export type SyncResult = { id: string; ok: boolean; retryable?: boolean; detail?: string };

const processed = new Map<string, SyncResult>(); // Idempotency store (24h in Redis/PG in production)

/**
 * FR-LMD-002: apply events in UUIDv7 order. Duplicates return the original
 * result. Business-rule rejections are non-retryable (dropped from the device
 * queue with a reason) so one bad event cannot block the rest of the day.
 */
export function applyEvents(user: SessionUser, events: SyncEvent[]): SyncResult[] {
  const sorted = [...events].sort((a, b) => a.id.localeCompare(b.id));
  return sorted.map((e) => {
    const key = `${user.id}:${e.id}`;
    const prior = processed.get(key);
    if (prior) return { ...prior, detail: `${prior.detail ?? ""} (duplicate ignored)`.trim() };
    let r: SyncResult;
    try {
      r = applyOne(user, e);
    } catch (err) {
      r = { id: e.id, ok: false, retryable: true, detail: (err as Error).message };
    }
    if (r.ok || !r.retryable) processed.set(key, r);
    return r;
  });
}

function reject(id: string, detail: string): SyncResult {
  return { id, ok: false, retryable: false, detail };
}

function applyOne(user: SessionUser, e: SyncEvent): SyncResult {
  const d = db();
  const driverId = user.scope.driverId;
  if (!driverId) return reject(e.id, "Only drivers can sync field events");

  if (e.type === "DVIR_SUBMITTED") {
    const vehicleId = String(e.payload.vehicleId);
    const v = d.vehicles.find((x) => x.id === vehicleId && x.driverId === driverId);
    if (!v) return reject(e.id, "Vehicle not assigned to you");
    const defects = (e.payload.defects as DvirDefect[]) ?? [];
    const critical = defects.some((x) => x.severity === "CRITICAL");
    const wo = critical ? `WO-${55100 + d.dvirs.length}` : null;
    d.dvirs.unshift({ id: `dvir_${e.id}`, vehicleId, driverId, type: e.payload.kind === "POST_TRIP" ? "POST_TRIP" : "PRE_TRIP", submittedAt: e.deviceAt, defects, status: critical ? "DEFECT_OPEN" : "CLEAR", workOrderId: wo, odometerKm: Number(e.payload.odometerKm) || v.odometerKm });
    if (critical) {
      v.status = "INTERLOCKED";
      d.alerts.unshift({ id: `al_${e.id}`, type: "DVIR_CRITICAL", severity: "critical", vehicleId, branchId: v.branchId, message: `Critical DVIR defect on ${v.plate}: ${defects.filter((x) => x.severity === "CRITICAL").map((x) => x.item).join(", ")}. Dispatch interlock applied, ${wo} opened.`, at: new Date().toISOString(), acknowledged: false });
    }
    appendAudit(user, { tier: 2, table: "fleet_dvir", action: "INSERT", objectId: vehicleId, summary: `DVIR ${critical ? "with CRITICAL defect" : "clear"} for ${v.plate}` });
    return { id: e.id, ok: true, detail: critical ? `Interlock applied · ${wo}` : "DVIR clear" };
  }

  const stop = d.stops.find((s) => s.id === e.stopId);
  const route = stop && d.routes.find((r) => r.id === stop.routeId);
  if (!stop || !route || route.driverId !== driverId) return reject(e.id, "Stop not on your route"); // driver_id = $user

  if (e.type === "ARRIVED") {
    if (!["OUT_FOR_DELIVERY", "RESCHEDULED"].includes(stop.status)) return { id: e.id, ok: true, detail: "Already past arrival" };
    stop.status = "ARRIVED";
    return { id: e.id, ok: true, detail: "Arrival recorded" };
  }

  if (e.type === "POD_CAPTURED") {
    if (["DELIVERED", "PARTIAL"].includes(stop.status)) return { id: e.id, ok: true, detail: "Already delivered" };
    const p = e.payload as { signedBy?: string; signature?: string | null; photos?: string[]; otp?: string; tempC?: number | null; lat: number; lng: number; override?: string; deliveredQty: number; rejectedQty: number; rejectionReason?: string };
    const rules = stop.evidenceRules;
    if (rules.includes("SIGNATURE") && (!p.signature || !p.signedBy?.trim())) return reject(e.id, "Signature and typed signatory name required");
    if (rules.includes("PHOTO") && !(p.photos?.length)) return reject(e.id, "Photo evidence required");
    if (rules.includes("OTP") && p.otp !== stopOtp(stop.id)) return reject(e.id, "Consignee OTP invalid");
    if (rules.includes("TEMP") && (p.tempC === null || p.tempC === undefined)) return reject(e.id, "Probe temperature required for cold-chain cargo");
    if (p.rejectedQty > 0 && !p.rejectionReason) return reject(e.id, "Reason code required for quantity reduction"); // FR-LMD-005
    const dist = distanceM(p.lat, p.lng, stop.lat, stop.lng);
    if (dist > GEOFENCE_RADIUS_M && !p.override?.trim()) return reject(e.id, `Outside ${GEOFENCE_RADIUS_M} m geofence (${dist} m); override reason required`);
    stop.status = p.rejectedQty > 0 ? "PARTIAL" : "DELIVERED";
    stop.attempts += 1;
    stop.epod = {
      signedBy: p.signedBy ?? "",
      signatureDataUrl: p.signature ?? null,
      photos: p.photos?.length ?? 0,
      otpVerified: rules.includes("OTP"),
      tempC: p.tempC ?? null,
      lat: p.lat,
      lng: p.lng,
      distanceM: dist,
      geofenceOverride: dist > GEOFENCE_RADIUS_M ? p.override ?? null : null,
      deviceAt: e.deviceAt,
      serverAt: new Date().toISOString(),
      deliveredQty: p.deliveredQty,
      rejectedQty: p.rejectedQty,
      rejectionReason: p.rejectionReason ?? null,
    };
    if (dist > GEOFENCE_RADIUS_M) {
      d.alerts.unshift({ id: `al_${e.id}`, type: "GEOFENCE_OVERRIDE", severity: "warning", vehicleId: route.vehicleId, branchId: route.branchId, message: `Stop ${stop.seq} of ${route.code} completed ${dist} m from destination (override: '${p.override}')`, at: new Date().toISOString(), acknowledged: false });
    }
    // Partial delivery: recompute collectible COD pro-rata to delivered qty.
    if (p.rejectedQty > 0 && toFixed(stop.codAmount) > 0n) {
      const total = p.deliveredQty + p.rejectedQty;
      stop.codAmount = fixedToString((toFixed(stop.codAmount) * BigInt(p.deliveredQty)) / BigInt(total));
    }
    const order = d.orders.find((o) => o.id === stop.orderId);
    if (order && stop.status === "DELIVERED") {
      order.status = "DELIVERED";
      order.history.push({ at: new Date().toISOString(), status: "DELIVERED", actor: user.name, note: `ePOD ${route.code}/${stop.seq}` });
    }
    appendAudit(user, { tier: 1, table: "lmd_epod_record", action: "INSERT", objectId: stop.id, summary: `ePOD ${route.code} stop ${stop.seq}: ${stop.status}, ${dist} m${stop.epod.geofenceOverride ? " (override)" : ""}` });
    return { id: e.id, ok: true, detail: `${stop.status === "PARTIAL" ? "Partial delivery" : "Delivered"} · ${dist} m from pin` };
  }

  if (e.type === "COD_COLLECTED") {
    if (!["DELIVERED", "PARTIAL"].includes(stop.status)) return { id: e.id, ok: false, retryable: true, detail: "Waiting for ePOD to sync first" };
    const amount = String(e.payload.amount ?? "0");
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) return reject(e.id, "Invalid amount");
    stop.codCollected = fixedToString(toFixed(amount));
    const drv = d.drivers.find((x) => x.id === driverId)!;
    drv.cashInHand = fixedToString(toFixed(drv.cashInHand) + toFixed(amount));
    const cod = d.codRecords.find((c) => c.routeId === route.id);
    if (cod) {
      cod.collected = fixedToString(toFixed(cod.collected) + toFixed(amount));
      cod.expected = fixedToString(toFixed(cod.expected) + toFixed(stop.codAmount));
      const den = (e.payload.denominations as Record<string, number>) ?? {};
      for (const [k, v] of Object.entries(den)) cod.denominations[Number(k)] = (cod.denominations[Number(k)] ?? 0) + v;
      const delta = toFixed(amount) - toFixed(stop.codAmount);
      if (delta !== 0n) cod.deltas.push({ reason: delta < 0n ? "SHORT_AT_DOOR" : "OVER_AT_DOOR", amount: fixedToString(delta) });
    }
    appendAudit(user, { tier: 1, table: "fin_cod_transaction", action: "INSERT", objectId: stop.id, summary: `COD ${amount} collected at ${route.code}/${stop.seq}` });
    const overCap = toFixed(drv.cashInHand) > toFixed(drv.floatCap);
    return { id: e.id, ok: true, detail: overCap ? "Collected. Cash-in-hand is over your float cap, so hand over at the hub." : "Collected" };
  }

  if (e.type === "NDR_LOGGED") {
    const reason = String(e.payload.reason);
    if (!(NDR_REASONS as readonly string[]).includes(reason)) return reject(e.id, "Mandatory NDR reason code missing");
    if (stop.ndrId && stop.status === "NDR_OPEN") return { id: e.id, ok: true, detail: "NDR already open" };
    const order = d.orders.find((o) => o.id === stop.orderId);
    const ndrId = `ndr_${e.id}`;
    stop.status = "NDR_OPEN";
    stop.attempts += 1;
    stop.ndrId = ndrId;
    d.ndrs.unshift({
      id: ndrId,
      stopId: stop.id,
      orderId: stop.orderId,
      reason: reason as (typeof NDR_REASONS)[number],
      loggedAt: e.deviceAt,
      attempts: stop.attempts,
      status: "OUTREACH_SENT",
      outreach: [{ channel: "WHATSAPP", at: new Date().toISOString(), status: "SENT" }], // auto within 5 min (FR-LMD-007)
      rescueToken: `rsq_${e.id.replace(/-/g, "").slice(0, 20)}`,
      codValue: stop.codAmount,
      highRisk: order?.paymentMode === "COD" && toFixed(stop.codAmount) > toFixed("3000"),
      rescheduledFor: null,
      notes: e.payload.note ? [String(e.payload.note)] : [],
    });
    appendAudit(user, { tier: 2, table: "lmd_ndr_event", action: "INSERT", objectId: ndrId, summary: `NDR ${reason} at ${route.code}/${stop.seq}; rescue link queued` });
    return { id: e.id, ok: true, detail: "NDR logged. The consignee gets a rescue link automatically." };
  }

  return reject(e.id, `Unknown event type ${e.type}`);
}
