"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { authorizeAction, hasCap, problem, type ActionResult } from "@/lib/auth/dal";
import { db } from "@/lib/data/store";
import { appendAudit, orderVisible } from "@/lib/data/repo";
import { parseGs1 } from "@/lib/domain/gs1";
import { DEMO_NOW } from "@/lib/data/seed";
import type { Disposition, RmaGrade } from "@/lib/domain/state-machines";

const RETURN_WINDOW_DAYS = 30;

export type CreateRmaState = { error?: string } | null;

/** FR-RMA-001: verify order, window, eligible qty and reason before issuing an RMA. */
export async function createRmaAction(_prev: CreateRmaState, form: FormData): Promise<CreateRmaState> {
  const auth = await authorizeAction("rma.create");
  if (auth.error) return { error: auth.error.ok ? undefined : auth.error.detail };
  const d = db();
  const orderNumber = String(form.get("orderNumber") ?? "").trim().toUpperCase();
  const qty = Number(form.get("qty"));
  const reason = String(form.get("reason") ?? "").trim();
  const order = d.orders.find((o) => o.number === orderNumber);
  if (!order || !orderVisible(auth.user, order)) return { error: "Order not found in your account." };
  if (order.status !== "DELIVERED") return { error: `Only delivered orders can be returned (order is ${order.status}).` };
  const deliveredAt = order.history.find((h) => h.status === "DELIVERED")?.at ?? order.updatedAt;
  const ageDays = (Date.parse(DEMO_NOW) - Date.parse(deliveredAt)) / 86_400_000;
  if (ageDays > RETURN_WINDOW_DAYS) return { error: `Return window of ${RETURN_WINDOW_DAYS} days has passed.` };
  const line = order.lines[0];
  const alreadyReturned = d.rmas.filter((r) => r.orderId === order.id && r.status !== "REJECTED").reduce((a, r) => a + r.lines.reduce((x, l) => x + l.qty, 0), 0);
  if (!Number.isInteger(qty) || qty < 1 || qty + alreadyReturned > line.qty) return { error: `Eligible quantity is ${line.qty - alreadyReturned}.` };
  if (reason.length < 4) return { error: "Describe the return reason." };
  const sku = d.skus.find((s) => s.id === line.skuId)!;
  const rma = {
    id: `rma_${Date.now().toString(36)}`,
    number: `RMA-26${(3300 + d.rmas.length).toString()}`,
    orderId: order.id,
    merchantId: order.merchantId,
    warehouseId: order.warehouseId ?? "wh_mum",
    status: "REQUESTED" as const,
    reason,
    requestedAt: new Date().toISOString(),
    lines: [{ skuId: sku.id, qty, serial: null, lot: d.lots.find((l) => l.id === line.lotId)?.lotNo ?? null }],
    grade: null,
    disposition: null,
    perishable: sku.perishable,
    coldChainBreach: false,
    photos: 0,
    scanVerified: false,
    mrbEscalated: false,
    witness: null,
    inspector: null,
    receiver: null,
    creditIssued: false,
  };
  d.rmas.unshift(rma);
  appendAudit(auth.user, { tier: 2, table: "rma_requests", action: "INSERT", objectId: rma.id, summary: `${rma.number} requested for ${order.number}` });
  redirect(`/rma/${rma.id}`);
}

function load(id: string) {
  return db().rmas.find((r) => r.id === id);
}

export async function approveRmaAction(id: string, decision?: string): Promise<ActionResult> {
  const auth = await authorizeAction("rma.approve");
  if (auth.error) return auth.error;
  const r = load(id);
  if (!r) return problem(404, "Not found", "RMA not found.");
  if (r.status !== "REQUESTED") return problem(409, "Illegal transition", `${r.status} can't be approved.`);
  if (auth.user.scope.merchantId) return problem(403, "Forbidden", "Merchants can request but not approve RMAs.");
  r.status = decision?.startsWith("REJECT") ? "REJECTED" : "APPROVED";
  appendAudit(auth.user, { tier: 2, table: "rma_requests", action: "UPDATE", objectId: r.id, summary: `${r.number} ${r.status} — return label / pickup job issued` });
  refresh();
  return { ok: true, message: r.status === "APPROVED" ? "Approved. Return label issued." : "RMA rejected" };
}

/** FR-RMA-002: 100% of returns land in Quarantine; prior released status invalidated. */
export async function receiveRmaAction(id: string): Promise<ActionResult> {
  const auth = await authorizeAction("rma.receive");
  if (auth.error) return auth.error;
  const r = load(id);
  if (!r) return problem(404, "Not found", "RMA not found.");
  if (r.status !== "APPROVED") return problem(409, "Illegal transition", `${r.status} → RECEIVED_QUARANTINE isn't allowed.`);
  r.status = "RECEIVED_QUARANTINE";
  r.receiver = auth.user.name;
  appendAudit(auth.user, { tier: 1, table: "wms_inventory_ledger_entry", action: "INSERT", objectId: r.id, summary: `RETURN ${r.number}: virtual:customer-return → bin:Q (quarantine)` });
  refresh();
  return { ok: true, message: "Received into quarantine bin Q-01" };
}

/** FR-RMA-003/004/005: scan verification against outbound history, photos, grade, MRB escalation. */
export async function inspectRmaAction(id: string, input: { scan: string; serial: string; photos: number; grade: RmaGrade; tempAbuse: boolean }): Promise<ActionResult> {
  const auth = await authorizeAction("rma.inspect");
  if (auth.error) return auth.error;
  const d = db();
  const r = load(id);
  if (!r) return problem(404, "Not found", "RMA not found.");
  if (r.status !== "RECEIVED_QUARANTINE") return problem(409, "Illegal transition", `${r.status} can't be inspected.`);
  const sku = d.skus.find((s) => s.id === r.lines[0].skuId)!;
  const parsed = parseGs1(input.scan);
  if (parsed.gtin !== sku.gtin) return problem(409, "GTIN mismatch", "Scanned GTIN doesn't match the original shipment. Possible counterfeit or wrong item.");
  if (r.lines[0].serial && input.serial.trim() !== r.lines[0].serial) return problem(409, "Serial mismatch", "Serial number doesn't match outbound history (duplicate or fraudulent claim).");
  if (r.lines[0].lot && parsed.lot && parsed.lot !== r.lines[0].lot) return problem(409, "Lot mismatch", `Shipped lot was ${r.lines[0].lot}.`);
  if (input.photos < 3) return problem(422, "Photo evidence required", "Front/back exterior, tracking barcode, and any damage or broken seals (minimum 3).");
  r.scanVerified = true;
  r.photos = input.photos;
  r.grade = input.grade;
  r.inspector = auth.user.name;
  r.coldChainBreach = r.perishable && input.tempAbuse;
  r.mrbEscalated = r.coldChainBreach;
  r.status = "INSPECTED";
  appendAudit(auth.user, { tier: 1, table: "rma_inspections", action: "INSERT", objectId: r.id, summary: `${r.number} graded ${input.grade}${r.mrbEscalated ? " · escalated to MRB (cold-chain)" : ""}` });
  refresh();
  return { ok: true, message: r.mrbEscalated ? "Graded. Cold-chain abuse escalated to MRB / QA; Restock is blocked." : `Graded ${input.grade}` };
}

export async function disposeRmaAction(id: string, disposition?: string): Promise<ActionResult> {
  const auth = await authorizeAction("rma.dispose", "rma.witness_scrap");
  if (auth.error) return auth.error;
  const r = load(id);
  if (!r) return problem(404, "Not found", "RMA not found.");
  const disp = (disposition ?? "").split(":")[0] as Disposition;
  // Witness step for scrap (SSD rule 4: witness ≠ receiver).
  if (r.status === "INSPECTED" && r.disposition === "SCRAP" && hasCap(auth.user, "rma.witness_scrap")) {
    if (r.receiver === auth.user.name) return problem(403, "Separation of duties", "The receiving operator can't witness destruction.");
    r.witness = auth.user.name;
    return close(r, auth.user);
  }
  if (!hasCap(auth.user, "rma.dispose")) return problem(403, "Forbidden", "Requires rma.dispose.");
  if (r.status !== "INSPECTED") return problem(409, "Illegal transition", `${r.status} can't be dispositioned.`);
  if (disp === "RESTOCK") {
    if (r.coldChainBreach) return problem(409, "Restock blocked", "Cold-chain abuse suspected. MRB/QA review is required (FR-RMA-005).");
    if (r.grade === "C" || r.grade === "D") return problem(409, "Grade too low", `Grade ${r.grade} can't be restocked as sellable.`);
    if (!hasCap(auth.user, "wms.release_quarantine")) return problem(403, "QA approval required", "Moving stock from Quarantine to Released needs QA release.");
  }
  if (!["RESTOCK", "REFURBISH", "LIQUIDATE", "RTV", "SCRAP"].includes(disp)) return problem(422, "Choose a disposition", "Pick a disposition lane.");
  r.disposition = disp;
  if (disp === "SCRAP") {
    refresh();
    return { ok: true, message: "Scrap recorded. Waiting for an independent witness and disposal certificate." };
  }
  return close(r, auth.user);
}

function close(r: NonNullable<ReturnType<typeof load>>, user: { name: string; activeRole: string }): ActionResult {
  r.status = "DISPOSITIONED";
  r.creditIssued = true;
  // FR-RMA-006: idempotent outbox event → billing / ERP / COD reversal.
  db().notifications.unshift({ id: `nt_${Date.now()}`, channel: "WEBHOOK", template: "rma.dispositioned", templateVersion: 1, recipient: "billing-outbox", at: new Date().toISOString(), status: "QUEUED" });
  appendAudit(user, { tier: 1, table: "rma_inspections", action: "UPDATE", objectId: r.id, summary: `${r.number} → ${r.disposition}${r.witness ? ` (witness ${r.witness})` : ""}; outbox event rma.dispositioned published` });
  refresh();
  return { ok: true, message: `${r.number} closed as ${r.disposition}. Credit and billing event published.` };
}
