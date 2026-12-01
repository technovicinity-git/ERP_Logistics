"use server";

import { refresh } from "next/cache";
import { authorizeAction, problem, type ActionResult } from "@/lib/auth/dal";
import { db } from "@/lib/data/store";
import { appendAudit } from "@/lib/data/repo";
import { DEMO_NOW } from "@/lib/data/seed";

function ndrAgeHours(loggedAt: string): number {
  return (Date.parse(DEMO_NOW) - Date.parse(loggedAt)) / 3_600_000;
}

/** FR-LMD-007: automated outreach (WhatsApp/SMS/email) with a signed self-service rescue link. */
export async function sendRescueAction(ndrId: string, channel?: string): Promise<ActionResult> {
  const auth = await authorizeAction("lmd.rescue_ndr");
  if (auth.error) return auth.error;
  const d = db();
  const n = d.ndrs.find((x) => x.id === ndrId);
  if (!n) return problem(404, "Not found", "NDR not found.");
  if (["RESCHEDULED", "RTO_INITIATED"].includes(n.status)) return problem(409, "Closed", `NDR is ${n.status}.`);
  const ch = (["WHATSAPP", "SMS", "EMAIL", "IVR"].includes(channel ?? "") ? channel : "WHATSAPP") as "WHATSAPP" | "SMS" | "EMAIL" | "IVR";
  n.outreach.push({ channel: ch, at: new Date().toISOString(), status: "SENT" });
  if (n.status === "OPEN") n.status = "OUTREACH_SENT";
  d.notifications.unshift({ id: `nt_${Date.now()}`, channel: ch === "IVR" ? "SMS" : ch, template: "ndr_rescue_whatsapp", templateVersion: 7, recipient: "consignee (masked)", at: new Date().toISOString(), status: "SENT" });
  appendAudit(auth.user, { tier: 2, table: "lmd_ndr_event", action: "UPDATE", objectId: n.id, summary: `Rescue link sent via ${ch}` });
  refresh();
  return { ok: true, message: `Rescue link sent via ${ch.toLowerCase()}` };
}

export async function rescheduleNdrAction(ndrId: string, slot?: string): Promise<ActionResult> {
  const auth = await authorizeAction("lmd.rescue_ndr");
  if (auth.error) return auth.error;
  const n = db().ndrs.find((x) => x.id === ndrId);
  if (!n) return problem(404, "Not found", "NDR not found.");
  if (n.status === "RTO_INITIATED") return problem(409, "Closed", "Already converted to RTO.");
  const hours = { "TOMORROW_AM": 24, "TOMORROW_PM": 30, "DAY_AFTER": 48 }[(slot ?? "").split(":")[0]] ?? 24;
  n.status = "RESCHEDULED";
  n.rescheduledFor = new Date(Date.parse(DEMO_NOW) + hours * 3_600_000).toISOString();
  n.notes.push(`Rescheduled by ${auth.user.name}`);
  const stop = db().stops.find((s) => s.id === n.stopId);
  if (stop) stop.status = "RESCHEDULED";
  appendAudit(auth.user, { tier: 2, table: "lmd_ndr_event", action: "UPDATE", objectId: n.id, summary: `NDR rescheduled (${slot})` });
  refresh();
  return { ok: true, message: "Re-attempt scheduled" };
}

export async function escalateNdrAction(ndrId: string): Promise<ActionResult> {
  const auth = await authorizeAction("lmd.escalate_ndr", "lmd.rescue_ndr");
  if (auth.error) return auth.error;
  const n = db().ndrs.find((x) => x.id === ndrId);
  if (!n) return problem(404, "Not found", "NDR not found.");
  if (!["OPEN", "OUTREACH_SENT", "CONSIGNEE_RESPONDED"].includes(n.status)) return problem(409, "Not escalatable", `NDR is ${n.status}.`);
  n.status = "ESCALATED";
  n.notes.push(`Escalated to CS call queue by ${auth.user.name}`);
  refresh();
  return { ok: true, message: "Escalated to the CS call queue" };
}

/** FR-LMD-008: RTO only after attempt cap or NDR-to-RTO timer expiry. */
export async function convertRtoAction(ndrId: string, reason?: string): Promise<ActionResult> {
  const auth = await authorizeAction("lmd.convert_rto", "lmd.escalate_ndr", "lmd.rescue_ndr");
  if (auth.error) return auth.error;
  const d = db();
  const n = d.ndrs.find((x) => x.id === ndrId);
  if (!n) return problem(404, "Not found", "NDR not found.");
  if (n.status === "RTO_INITIATED") return problem(409, "Already RTO", "Already converted.");
  const order = d.orders.find((o) => o.id === n.orderId);
  const maxAttempts = d.merchants.find((m) => m.id === order?.merchantId)?.maxAttempts ?? 3;
  const age = ndrAgeHours(n.loggedAt);
  if (n.attempts < maxAttempts && age < 24) {
    return problem(409, "RTO not yet permitted", `Attempts ${n.attempts}/${maxAttempts} and NDR age ${age.toFixed(1)} h. RTO is allowed after the attempt cap or 24–36 h.`);
  }
  if (n.highRisk && n.status !== "ESCALATED") return problem(409, "Escalate first", "High-risk COD NDRs must go through the CS call queue before RTO.");
  n.status = "RTO_INITIATED";
  n.notes.push(`RTO: ${reason ?? "SLA expired"}`);
  const stop = d.stops.find((s) => s.id === n.stopId);
  if (stop) stop.status = "RTO_INITIATED";
  appendAudit(auth.user, { tier: 2, table: "lmd_ndr_event", action: "UPDATE", objectId: n.id, summary: `Converted to RTO (${reason ?? "SLA"})` });
  refresh();
  return { ok: true, message: "Return to origin initiated" };
}
