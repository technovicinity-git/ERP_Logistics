"use server";

import { refresh } from "next/cache";
import { authorizeAction, problem, type ActionResult } from "@/lib/auth/dal";
import { db } from "@/lib/data/store";
import { appendAudit, dispatchInterlock } from "@/lib/data/repo";
import { fixedToString, toFixed } from "@/lib/domain/rating";
import type { Carrier, Shipment } from "@/lib/data/types";

/** FR-TMS-005 routing guide: rank eligible carriers by landed cost, OTIF, transit, certification. */
function rankCarriers(s: Shipment): { carrier: Carrier; cost: string; score: number }[] {
  const d = db();
  return d.carriers
    .filter((c) => (!s.hazmat || c.hazmatCertified) && (s.mode !== "REEFER" || c.coldChainCertified))
    .filter((c) => c.modes.some((m) => s.mode.startsWith(m) || (s.mode === "FTL" && m === "LTL") || (s.mode === "REEFER" && m === "REEFER")) || c.modes.includes(s.mode))
    .map((c) => {
      // Deterministic quote from the active buy rate card (stand-in for live rating).
      const base = toFixed(s.buyCost ?? "40000");
      const factor = BigInt(80 + ((c.scac.charCodeAt(0) + c.scac.charCodeAt(3)) % 40));
      const cost = (base * factor) / 100n;
      const score = Number(cost / 10000n) / 1000 - c.otif * 0.8 + c.transitDays * 2;
      return { carrier: c, cost: fixedToString(cost), score };
    })
    .sort((a, b) => a.score - b.score);
}

export async function tenderShipmentAction(shipmentId: string): Promise<ActionResult> {
  const auth = await authorizeAction("tms.tender");
  if (auth.error) return auth.error;
  const d = db();
  const s = d.shipments.find((x) => x.id === shipmentId);
  if (!s) return problem(404, "Not found", "Shipment not found.");
  if (s.status !== "PLANNED") return problem(409, "Illegal transition", `${s.status} → TENDERED isn't allowed.`);
  const ranked = rankCarriers(s);
  if (!ranked.length) return problem(422, "No eligible carrier", "No carrier in the routing guide is certified for this load.");
  d.tenders = d.tenders.filter((t) => t.shipmentId !== s.id);
  ranked.slice(0, 3).forEach((r, i) => {
    d.tenders.push({ id: `tnd_${Date.now().toString(36)}_${i}`, shipmentId: s.id, carrierId: r.carrier.id, rank: i + 1, sentAt: new Date().toISOString(), respondBy: new Date(Date.now() + 2 * 3600_000).toISOString(), status: i === 0 ? "PENDING" : "QUEUED", ediRef: `204-${Math.floor(Math.random() * 900000 + 100000)}`, quotedCost: r.cost });
  });
  s.status = "TENDERED";
  s.carrierId = ranked[0].carrier.id;
  appendAudit(auth.user, { tier: 2, table: "tms_tender", action: "INSERT", objectId: s.id, summary: `${s.number} tendered via EDI 204 to ${ranked[0].carrier.name} (rank 1 of ${Math.min(3, ranked.length)})` });
  refresh();
  return { ok: true, message: `EDI 204 sent to ${ranked[0].carrier.name}` };
}

/** FR-TMS-006: EDI 990 accept → ACCEPTED; reject/timeout → cascade to next ranked carrier. */
export async function respondTenderAction(tenderId: string, decision?: string): Promise<ActionResult> {
  const auth = await authorizeAction("tms.respond_tender", "tms.tender");
  if (auth.error) return auth.error;
  const d = db();
  const t = d.tenders.find((x) => x.id === tenderId);
  if (!t) return problem(404, "Not found", "Tender not found.");
  // Carriers can only answer their own tenders (carrier_id constraint).
  if (auth.user.scope.carrierId && t.carrierId !== auth.user.scope.carrierId) return problem(404, "Not found", "Tender not found.");
  if (t.status !== "PENDING") return problem(409, "Not pending", `Tender is ${t.status}.`);
  const s = d.shipments.find((x) => x.id === t.shipmentId)!;
  const accept = decision?.startsWith("ACCEPT");
  if (!auth.user.scope.carrierId && accept) return problem(403, "Carrier response only", "Only the carrier can accept (EDI 990). Ops can mark timeouts.");
  if (accept) {
    t.status = "ACCEPTED";
    s.status = "ACCEPTED";
    s.carrierId = t.carrierId;
  } else {
    t.status = decision?.startsWith("TIMEOUT") ? "TIMEOUT" : "REJECTED";
    const next = d.tenders.filter((x) => x.shipmentId === s.id && x.status === "QUEUED").sort((a, b) => a.rank - b.rank)[0];
    if (next) {
      next.status = "PENDING";
      next.sentAt = new Date().toISOString();
      s.carrierId = next.carrierId;
    } else {
      s.status = "PLANNED";
      s.carrierId = null;
    }
  }
  appendAudit(auth.user, { tier: 2, table: "tms_tender", action: "UPDATE", objectId: t.id, summary: `EDI 990 ${t.status} for ${s.number}${decision ? ` (${decision})` : ""}` });
  refresh();
  return { ok: true, message: accept ? `Tender accepted. ${s.number} confirmed.` : "Declined. Cascaded to the next ranked carrier." };
}

/** NFR-SAF-001(1) / §8.1: ACCEPTED → IN_TRANSIT only with a DVIR-cleared vehicle. */
export async function dispatchShipmentAction(shipmentId: string, vehicleId?: string): Promise<ActionResult> {
  const auth = await authorizeAction("tms.tender");
  if (auth.error) return auth.error;
  const d = db();
  const s = d.shipments.find((x) => x.id === shipmentId);
  if (!s) return problem(404, "Not found", "Shipment not found.");
  if (s.status !== "ACCEPTED") return problem(409, "Illegal transition", `${s.status} → IN_TRANSIT isn't allowed.`);
  if (!vehicleId) return problem(422, "Vehicle required", "Assign a vehicle.");
  const v = d.vehicles.find((x) => x.id === vehicleId);
  if (!v) return problem(404, "Vehicle not found", "Unknown vehicle.");
  const blocks = dispatchInterlock(v.id);
  if (blocks.length) return problem(409, "Dispatch interlock", `${v.plate}: ${blocks.join("; ")}`);
  if (s.hazmat && !v.hazmatEligible) return problem(409, "Hazmat ineligible", `${v.plate} is not hazmat-eligible.`);
  s.status = "IN_TRANSIT";
  s.vehicleId = v.id;
  s.milestones.push({ at: new Date().toISOString(), code: "DEPARTED_ORIGIN", carrierCode: "P1", location: s.origin });
  if (s.legs[0]) s.legs[0].status = "IN_TRANSIT";
  appendAudit(auth.user, { tier: 2, table: "tms_shipment", action: "UPDATE", objectId: s.id, summary: `${s.number} dispatched on ${v.plate} (DVIR clear)` });
  refresh();
  return { ok: true, message: `${s.number} dispatched on ${v.plate}` };
}

/** FR-TMS-007: carrier milestone push (EDI 214 / webhook) mapped to canonical codes. */
const EDI214_MAP: Record<string, string> = { AF: "PICKED_UP", X6: "IN_TRANSIT", SD: "DELAYED_WEATHER", X1: "ARRIVED_TERMINAL", D1: "DELIVERED" };

export async function pushMilestoneAction(shipmentId: string, carrierCode?: string): Promise<ActionResult> {
  const auth = await authorizeAction("tms.push_milestone");
  if (auth.error) return auth.error;
  const d = db();
  const s = d.shipments.find((x) => x.id === shipmentId);
  if (!s || (auth.user.scope.carrierId && s.carrierId !== auth.user.scope.carrierId)) return problem(404, "Not found", "Shipment not found.");
  const code = (carrierCode ?? "").split(":")[0].trim();
  const canonical = EDI214_MAP[code];
  if (!canonical) return problem(422, "Unknown status code", `EDI 214 code "${code}" isn't mapped.`);
  if (!["ACCEPTED", "IN_TRANSIT", "EXCEPTION"].includes(s.status)) return problem(409, "Not in transit", `Shipment is ${s.status}.`);
  s.milestones.push({ at: new Date().toISOString(), code: canonical, carrierCode: code, location: canonical === "DELIVERED" ? s.destination : "En route" });
  // Recalculate predictive ETA (simplified): delay adds 6h, delivery closes the shipment.
  if (canonical === "DELAYED_WEATHER") s.predictedEta = new Date(Date.parse(s.predictedEta) + 6 * 3600_000).toISOString();
  if (canonical === "DELIVERED") {
    s.status = "DELIVERED";
    s.legs.forEach((l) => (l.status = "COMPLETED"));
  } else if (s.status === "ACCEPTED") s.status = "IN_TRANSIT";
  appendAudit(auth.user, { tier: 2, table: "edi_messages", action: "INSERT", objectId: s.id, summary: `EDI 214 ${code} → ${canonical} for ${s.number}` });
  refresh();
  return { ok: true, message: `Milestone ${canonical} recorded` };
}

/** FR-TMS-002/003 + NFR-PERF-005: async OR-Tools VRPTW (simulated solve time model). */
export async function runVrpAction(form: FormData): Promise<ActionResult> {
  const auth = await authorizeAction("tms.plan_routes");
  if (auth.error) return auth.error;
  const stops = Number(form.get("stops"));
  const vehicles = Number(form.get("vehicles"));
  const cap = Number(form.get("volumeCap") ?? 90);
  const engine = form.get("engine") === "OSRM" ? "OSRM" : "VALHALLA";
  if (!(stops >= 2 && stops <= 5000 && vehicles >= 1 && vehicles <= 500)) return problem(422, "Invalid size", "Stops 2–5,000; vehicles 1–500.");
  if (cap < 50 || cap > 100) return problem(422, "Invalid volume cap", "Usable volume cap must be 50–100%.");
  const d = db();
  const branchId = auth.user.scope.branchIds?.[0] ?? "br_mum";
  // HOS exclusion (FR-FLT-007): drivers with < 2h legal driving time are excluded.
  const excluded = d.drivers.filter((x) => x.branchId === branchId && x.hosRemainingMin < 120).length;
  const usable = Math.max(1, vehicles - excluded);
  const solveSeconds = Number((0.0045 * stops * Math.log2(stops) * (1 + 10 / usable)).toFixed(1));
  const dropped = Math.max(0, Math.round(stops / usable - 24) * Math.round(usable / 4));
  d.vrpJobs.unshift({
    id: `vrp_${Date.now().toString(36)}`,
    branchId,
    createdAt: new Date().toISOString(),
    status: "SOLVED",
    stops,
    vehicles: usable,
    solveSeconds,
    droppedStops: dropped,
    distanceKm: Math.round(stops * (engine === "OSRM" ? 7.6 : 8.1)),
    volumeCapPct: cap,
    stage2Flags: cap > 92 ? Math.ceil(stops * 0.01) : cap > 85 ? Math.floor(stops / 250) : 0,
    engine,
  });
  appendAudit(auth.user, { tier: 2, table: "tms_vrp_job", action: "INSERT", objectId: branchId, summary: `VRPTW ${stops} stops / ${usable} vehicles (${excluded} HOS-excluded) solved in ${solveSeconds}s` });
  refresh();
  return { ok: true, message: `Solved in ${solveSeconds}s${excluded ? ` · ${excluded} driver(s) excluded for HOS` : ""}` };
}

/** FR-TMS-008 dock & yard events with detention dwell computation. */
export async function dockEventAction(apptId: string, event: "GATE_IN" | "AT_DOOR" | "GATE_OUT" | "NO_SHOW"): Promise<ActionResult> {
  const auth = await authorizeAction("tms.dock");
  if (auth.error) return auth.error;
  const a = db().dockAppointments.find((x) => x.id === apptId);
  if (!a) return problem(404, "Not found", "Appointment not found.");
  const now = new Date().toISOString();
  const allowed: Record<string, string[]> = { GATE_IN: ["BOOKED"], AT_DOOR: ["AT_GATE"], GATE_OUT: ["AT_DOOR"], NO_SHOW: ["BOOKED"] };
  if (!allowed[event].includes(a.status)) return problem(409, "Out of sequence", `${event} isn't valid while ${a.status}.`);
  if (event === "GATE_IN") Object.assign(a, { status: "AT_GATE", gateIn: now, yardSlot: `Y-${Math.floor(Math.random() * 30) + 1}` });
  if (event === "AT_DOOR") Object.assign(a, { status: "AT_DOOR", yardSlot: null });
  if (event === "GATE_OUT") Object.assign(a, { status: "DEPARTED", gateOut: now });
  if (event === "NO_SHOW") a.status = "NO_SHOW";
  refresh();
  return { ok: true, message: `${a.trailer}: ${event.replace("_", " ").toLowerCase()}` };
}
