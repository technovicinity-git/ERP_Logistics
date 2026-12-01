"use server";

import { refresh } from "next/cache";
import { authorizeAction, problem, type ActionResult } from "@/lib/auth/dal";
import { db } from "@/lib/data/store";
import { appendAudit, dispatchInterlock } from "@/lib/data/repo";

export async function acknowledgeAlertAction(alertId: string): Promise<ActionResult> {
  const auth = await authorizeAction("fleet.review_dvir", "fleet.manage", "lmd.review_geofence");
  if (auth.error) return auth.error;
  const a = db().alerts.find((x) => x.id === alertId);
  if (!a) return problem(404, "Not found", "Alert not found.");
  a.acknowledged = true;
  refresh();
  return { ok: true, message: "Alert acknowledged" };
}

/** Closing a DVIR defect (work order complete) lifts the interlock only if nothing else blocks. */
export async function resolveDvirAction(dvirId: string, workOrderRef?: string): Promise<ActionResult> {
  const auth = await authorizeAction("fleet.review_dvir");
  if (auth.error) return auth.error;
  const d = db();
  const dv = d.dvirs.find((x) => x.id === dvirId);
  if (!dv) return problem(404, "Not found", "DVIR not found.");
  if (dv.status !== "DEFECT_OPEN") return problem(409, "Nothing to resolve", `DVIR is ${dv.status}.`);
  if (!workOrderRef) return problem(422, "Work order sign-off required", "Enter the mechanic sign-off reference.");
  dv.status = "RESOLVED";
  const v = d.vehicles.find((x) => x.id === dv.vehicleId)!;
  const remaining = dispatchInterlock(v.id);
  if (!remaining.length && v.status === "INTERLOCKED") v.status = "AVAILABLE";
  appendAudit(auth.user, { tier: 2, table: "fleet_dvir", action: "UPDATE", objectId: dv.id, summary: `DVIR defect resolved (${workOrderRef}) on ${v.plate}${remaining.length ? `; still blocked: ${remaining.join(", ")}` : "; interlock lifted"}` });
  refresh();
  return { ok: true, message: remaining.length ? `Resolved, but still blocked: ${remaining[0]}` : `${v.plate} cleared for dispatch` };
}

export async function completePmAction(pmId: string): Promise<ActionResult> {
  const auth = await authorizeAction("fleet.manage");
  if (auth.error) return auth.error;
  const d = db();
  const pm = d.pmSchedules.find((x) => x.id === pmId);
  if (!pm) return problem(404, "Not found", "Schedule not found.");
  pm.sinceLast = 0;
  const v = d.vehicles.find((x) => x.id === pm.vehicleId)!;
  if (v.status === "INTERLOCKED" && !dispatchInterlock(v.id).length) v.status = "AVAILABLE";
  appendAudit(auth.user, { tier: 2, table: "fleet_pm_schedule", action: "UPDATE", objectId: pm.id, summary: `${pm.service} completed on ${v.plate}` });
  refresh();
  return { ok: true, message: `${pm.service} recorded for ${v.plate}` };
}
