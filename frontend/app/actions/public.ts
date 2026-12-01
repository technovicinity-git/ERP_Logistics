"use server";

import { headers } from "next/headers";
import { db } from "@/lib/data/store";
import { DEMO_NOW } from "@/lib/data/seed";

/** Consignee self-service via signed rescue link (FR-LMD-007). Token possession is the only authority. */

const hits = new Map<string, { n: number; reset: number }>();
async function throttle(key: string, limit = 10, windowMs = 60_000): Promise<boolean> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const k = `${key}:${ip}`;
  const now = Date.now();
  const h = hits.get(k);
  if (!h || h.reset < now) {
    hits.set(k, { n: 1, reset: now + windowMs });
    return true;
  }
  h.n += 1;
  return h.n <= limit;
}

export type RescueState = { ok?: boolean; message?: string; error?: string } | null;

export async function rescueAction(token: string, _prev: RescueState, form: FormData): Promise<RescueState> {
  if (!(await throttle("rescue"))) return { error: "Too many attempts. Please wait a minute." };
  const d = db();
  const n = d.ndrs.find((x) => x.rescueToken === token);
  if (!n) return { error: "This link is invalid or has expired." };
  const ageH = (Date.parse(DEMO_NOW) - Date.parse(n.loggedAt)) / 3_600_000;
  if (["RTO_INITIATED"].includes(n.status) || ageH > 72) return { error: "This shipment is already being returned to the sender." };
  const choice = String(form.get("choice") ?? "");
  const stop = d.stops.find((s) => s.id === n.stopId);

  if (choice === "reschedule") {
    const slot = String(form.get("slot") ?? "");
    const offsets: Record<string, number> = { "tomorrow-am": 24, "tomorrow-pm": 30, "day-after": 48 };
    if (!(slot in offsets)) return { error: "Pick a delivery slot." };
    n.status = "RESCHEDULED";
    n.rescheduledFor = new Date(Date.parse(DEMO_NOW) + offsets[slot] * 3_600_000).toISOString();
    n.notes.push(`Consignee rescheduled via rescue link (${slot})`);
    if (stop) stop.status = "RESCHEDULED";
    return { ok: true, message: "Thanks! We'll deliver in your chosen slot. You'll get a confirmation SMS." };
  }
  if (choice === "pin") {
    const lat = Number(form.get("lat"));
    const lng = Number(form.get("lng"));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { error: "We couldn't read your location." };
    if (stop) {
      stop.lat = lat;
      stop.lng = lng;
    }
    n.status = "CONSIGNEE_RESPONDED";
    n.notes.push("Consignee shared corrected GPS pin via rescue link");
    return { ok: true, message: "Location updated. Our driver will use your pin on the next attempt." };
  }
  if (choice === "cancel") {
    n.status = "RTO_INITIATED";
    n.notes.push("Consignee cancelled via rescue link (verified)");
    if (stop) stop.status = "RTO_INITIATED";
    return { ok: true, message: "Order cancelled. The parcel will be returned to the seller." };
  }
  return { error: "Choose an option." };
}
