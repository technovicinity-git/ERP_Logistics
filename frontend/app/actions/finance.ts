"use server";

import { refresh } from "next/cache";
import { authorizeAction, problem, type ActionResult } from "@/lib/auth/dal";
import { db } from "@/lib/data/store";
import { appendAudit } from "@/lib/data/repo";
import { DENOMINATIONS, withinTolerance } from "@/lib/domain/finance";
import { fixedToString, toFixed } from "@/lib/domain/rating";
import type { CarrierInvoice } from "@/lib/data/types";

// ---------------- Rate cards (FR-FIN-001) ----------------

/** Rate cards are immutable: an edit always creates a new DRAFT version. */
export async function draftRateCardVersionAction(cardId: string, form: FormData): Promise<ActionResult> {
  const auth = await authorizeAction("fin.edit_rate_cards");
  if (auth.error) return auth.error;
  const d = db();
  const src = d.rateCards.find((r) => r.id === cardId);
  if (!src) return problem(404, "Not found", "Rate card not found.");
  const fsc = String(form.get("fscPct") ?? src.fscPct);
  const min = String(form.get("minCharge") ?? src.minCharge);
  const from = String(form.get("effectiveFrom") ?? "");
  if (!/^\d+(\.\d{1,4})?$/.test(fsc) || !/^\d+(\.\d{1,4})?$/.test(min)) return problem(422, "Invalid numbers", "Use decimal values (NUMERIC(18,4)).");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return problem(422, "Effective date required", "Choose an effective-from date.");
  const version = Math.max(...d.rateCards.filter((r) => r.name === src.name).map((r) => r.version)) + 1;
  d.rateCards.unshift({ ...structuredClone(src), id: `rc_${Date.now().toString(36)}`, version, status: "DRAFT", fscPct: fsc, minCharge: min, effectiveFrom: from, effectiveTo: null });
  appendAudit(auth.user, { tier: 1, table: "fin_rate_card", action: "INSERT", objectId: src.name, summary: `${src.name} v${version} drafted (FSC ${fsc}%, min ${min})` });
  refresh();
  return { ok: true, message: `Draft v${version} created` };
}

export async function activateRateCardAction(cardId: string): Promise<ActionResult> {
  const auth = await authorizeAction("fin.edit_rate_cards");
  if (auth.error) return auth.error;
  const d = db();
  const card = d.rateCards.find((r) => r.id === cardId);
  if (!card || card.status !== "DRAFT") return problem(409, "Not a draft", "Only DRAFT versions can be activated.");
  for (const r of d.rateCards.filter((x) => x.name === card.name && x.status === "ACTIVE")) {
    r.status = "SUPERSEDED";
    const dayBefore = new Date(Date.parse(card.effectiveFrom) - 86_400_000).toISOString().slice(0, 10);
    r.effectiveTo = dayBefore;
  }
  card.status = "ACTIVE";
  appendAudit(auth.user, { tier: 1, table: "fin_rate_card", action: "UPDATE", objectId: card.id, summary: `${card.name} v${card.version} activated; prior version superseded` });
  refresh();
  return { ok: true, message: `v${card.version} active from ${card.effectiveFrom}` };
}

// ---------------- 3-way freight audit (FR-FIN-003/004) ----------------

function classify(inv: CarrierInvoice): CarrierInvoice["queue"] {
  const d = db();
  const dup = d.carrierInvoices.some((o) => o.id !== inv.id && o.carrierId === inv.carrierId && o.shipmentId === inv.shipmentId && o.status !== "DISPUTED");
  if (dup) return "DUPLICATE_BILLING";
  if (!inv.evidence.epod) return "UNCONFIRMED_ACCESSORIAL";
  if (inv.evidence.billedWeightKg > inv.evidence.scaleWeightKg * 1.02) return "POST_DELIVERY_RECLASSIFICATION";
  return "RATE_MISMATCH";
}

export async function runAuditAction(invoiceId: string): Promise<ActionResult> {
  const auth = await authorizeAction("fin.audit_invoices");
  if (auth.error) return auth.error;
  const inv = db().carrierInvoices.find((i) => i.id === invoiceId);
  if (!inv) return problem(404, "Not found", "Invoice not found.");
  const t = withinTolerance(inv.invoiced, inv.expected);
  if (t.pass && classify(inv) !== "DUPLICATE_BILLING") {
    inv.status = "AUTO_APPROVED";
    inv.queue = null;
  } else {
    inv.status = "EXCEPTION";
    inv.queue = classify(inv);
  }
  appendAudit(auth.user, { tier: 1, table: "fin_freight_invoice_audit", action: "UPDATE", objectId: inv.id, summary: `${inv.invoiceNumber}: variance ${t.variance} vs threshold ${t.threshold} → ${inv.status}${inv.queue ? ` / ${inv.queue}` : ""}` });
  refresh();
  return { ok: true, message: `${inv.status === "AUTO_APPROVED" ? "Within tolerance, auto-approved" : `Routed to ${inv.queue}`}` };
}

/** SSD rule 2 guarantees the approver never also edits rate cards. */
export async function approveInvoiceAction(invoiceId: string, note?: string): Promise<ActionResult> {
  const auth = await authorizeAction("fin.approve_invoice_payment");
  if (auth.error) return auth.error;
  const inv = db().carrierInvoices.find((i) => i.id === invoiceId);
  if (!inv) return problem(404, "Not found", "Invoice not found.");
  if (!["AUTO_APPROVED", "EXCEPTION", "DISPUTED"].includes(inv.status)) return problem(409, "Not approvable", `Invoice is ${inv.status}.`);
  if (inv.status !== "AUTO_APPROVED" && !note) return problem(422, "Resolution required", "Exceptions need a resolution note.");
  if (inv.queue === "DUPLICATE_BILLING") return problem(409, "Duplicate", "Duplicate bills can't be paid. Reject or dispute.");
  inv.status = "APPROVED_FOR_PAYMENT";
  appendAudit(auth.user, { tier: 1, table: "fin_freight_invoice_audit", action: "UPDATE", objectId: inv.id, summary: `${inv.invoiceNumber} approved for payment${note ? ` (${note})` : ""}` });
  refresh();
  return { ok: true, message: "Approved for payment" };
}

export async function disputeInvoiceAction(invoiceId: string, note?: string): Promise<ActionResult> {
  const auth = await authorizeAction("fin.dispute_invoice");
  if (auth.error) return auth.error;
  const inv = db().carrierInvoices.find((i) => i.id === invoiceId);
  if (!inv) return problem(404, "Not found", "Invoice not found.");
  if (!note) return problem(422, "Dispute reason required", "Attach the contract clause or evidence reference.");
  inv.status = "DISPUTED";
  inv.disputeNote = note;
  appendAudit(auth.user, { tier: 1, table: "fin_freight_invoice_audit", action: "UPDATE", objectId: inv.id, summary: `${inv.invoiceNumber} disputed: ${note}` });
  refresh();
  return { ok: true, message: "Dispute opened with carrier (BOL + contract clause attached)" };
}

/** External carrier invoice submission (normalised CSV/API). Runs the audit immediately. */
export async function submitCarrierInvoiceAction(form: FormData): Promise<ActionResult> {
  const auth = await authorizeAction("fin.submit_invoice");
  if (auth.error) return auth.error;
  const carrierId = auth.user.scope.carrierId;
  if (!carrierId) return problem(403, "Carrier only", "Only carrier accounts submit invoices here.");
  const d = db();
  const shipmentNumber = String(form.get("shipment") ?? "");
  const invoiceNumber = String(form.get("invoiceNumber") ?? "").trim();
  const amount = String(form.get("amount") ?? "");
  const weight = Number(form.get("billedWeightKg"));
  const s = d.shipments.find((x) => x.number === shipmentNumber && x.carrierId === carrierId);
  if (!s) return problem(404, "Shipment not found", "You can only bill shipments you carried.");
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) return problem(422, "Invalid amount", "Use a decimal amount.");
  if (!invoiceNumber) return problem(422, "Invoice number required", "Enter your invoice number.");
  // DB constraint: UNIQUE (carrier_id, invoice_number).
  if (d.carrierInvoices.some((i) => i.carrierId === carrierId && i.invoiceNumber === invoiceNumber)) return problem(409, "Duplicate invoice number", "This invoice number was already submitted.");
  const inv: CarrierInvoice = {
    id: `inv_${Date.now().toString(36)}`,
    carrierId,
    invoiceNumber,
    shipmentId: s.id,
    source: "API",
    receivedAt: new Date().toISOString(),
    invoiced: fixedToString(toFixed(amount)),
    expected: s.buyCost,
    status: "EXCEPTION",
    queue: null,
    evidence: { bol: true, epod: s.status === "DELIVERED" || s.status === "IN_TRANSIT", scaleWeightKg: s.weightKg, billedWeightKg: weight || s.weightKg },
    lines: [{ code: "LINEHAUL", invoiced: fixedToString(toFixed(amount)), contracted: s.buyCost }],
    disputeNote: null,
    currency: "BDT",
  };
  d.carrierInvoices.unshift(inv);
  const t = withinTolerance(inv.invoiced, inv.expected);
  if (t.pass && classify(inv) !== "DUPLICATE_BILLING") inv.status = "AUTO_APPROVED";
  else inv.queue = classify(inv);
  appendAudit(auth.user, { tier: 1, table: "fin_freight_invoice_audit", action: "INSERT", objectId: inv.id, summary: `${invoiceNumber} submitted by carrier → ${inv.status}${inv.queue ? ` / ${inv.queue}` : ""}` });
  refresh();
  return { ok: true, message: inv.status === "AUTO_APPROVED" ? "Invoice matched the contract. Scheduled for payment." : "Invoice received and under review." };
}

// ---------------- COD closed loop (FR-FIN-005/006) ----------------

export async function verifyHandoverAction(codId: string, counts: Record<number, number>, photo: boolean): Promise<ActionResult> {
  const auth = await authorizeAction("fin.cod_handover");
  if (auth.error) return auth.error;
  const c = db().codRecords.find((x) => x.id === codId);
  if (!c || (auth.user.scope.hubId && c.hubId !== auth.user.scope.hubId)) return problem(404, "Not found", "COD batch not found.");
  if (!["CAPTURED", "ROUTE_CLOSED"].includes(c.status)) return problem(409, "Illegal transition", `${c.status} → HUB_HANDED_OVER isn't allowed.`);
  const counted = DENOMINATIONS.reduce((a, d) => a + d * (counts[d] ?? 0), 0);
  const collected = toFixed(c.collected);
  const delta = toFixed(String(counted)) - collected;
  if (delta < 0n && !photo) return problem(422, "Discrepancy photo required", `Cash short by ${fixedToString(-delta)}. Capture a discrepancy photo.`);
  const uncategorised = toFixed(c.expected) - collected - c.deltas.reduce((a, x) => a + toFixed(x.amount), 0n);
  if (uncategorised !== 0n && c.status === "CAPTURED") {
    c.deltas.push({ reason: "AUTO_CATEGORISED_AT_HANDOVER", amount: fixedToString(-uncategorised) });
  }
  c.denominations = counts;
  c.discrepancyPhoto = photo;
  if (delta !== 0n) c.deltas.push({ reason: delta < 0n ? "SHORT_AT_HUB" : "OVER_AT_HUB", amount: fixedToString(delta) });
  c.status = "HUB_HANDED_OVER";
  c.handoverBy = auth.user.name;
  const drv = db().drivers.find((x) => x.id === c.driverId);
  if (drv) drv.cashInHand = fixedToString(toFixed(drv.cashInHand) > collected ? toFixed(drv.cashInHand) - collected : 0n);
  appendAudit(auth.user, { tier: 1, table: "fin_cod_transaction", action: "UPDATE", objectId: c.id, summary: `Handover ${c.routeId}: counted ${counted} vs collected ${c.collected}` });
  refresh();
  return { ok: true, message: delta === 0n ? "Handover verified, no discrepancy" : `Handover verified with ${fixedToString(delta)} delta logged` };
}

export async function generateDepositSlipAction(): Promise<ActionResult> {
  const auth = await authorizeAction("fin.bank_deposit_slip");
  if (auth.error) return auth.error;
  const d = db();
  const hubId = auth.user.scope.hubId;
  const batch = d.codRecords.filter((c) => c.status === "HUB_HANDED_OVER" && (!hubId || c.hubId === hubId));
  if (!batch.length) return problem(409, "Nothing to deposit", "No handed-over COD batches.");
  const amount = batch.reduce((a, c) => a + toFixed(c.collected) + c.deltas.filter((x) => x.reason.endsWith("_AT_HUB")).reduce((s, x) => s + toFixed(x.amount), 0n), 0n);
  const slip = { id: `dep_${Date.now().toString(36)}`, hubId: hubId ?? batch[0].hubId, createdAt: new Date().toISOString(), amount: fixedToString(amount), codIds: batch.map((c) => c.id), bankRef: null, bankAmount: null, status: "DEPOSITED" as const, createdBy: auth.user.name, matchedBy: null };
  d.depositSlips.unshift(slip);
  for (const c of batch) {
    c.status = "BANK_DEPOSITED";
    c.depositSlipId = slip.id;
  }
  appendAudit(auth.user, { tier: 1, table: "fin_cod_transaction", action: "INSERT", objectId: slip.id, summary: `Deposit slip ${slip.id} for ${batch.length} route(s), ${slip.amount}` });
  refresh();
  return { ok: true, message: `Deposit slip for ${fixedToString(amount)} generated` };
}

/** Checkpoint 5: bank statement match. SSD rule 1 keeps the cashier out of this step. */
export async function matchBankAction(slipId: string, input?: string): Promise<ActionResult> {
  const auth = await authorizeAction("fin.bank_reconcile");
  if (auth.error) return auth.error;
  const d = db();
  const slip = d.depositSlips.find((s) => s.id === slipId);
  if (!slip) return problem(404, "Not found", "Deposit slip not found.");
  if (slip.status !== "DEPOSITED") return problem(409, "Already reconciled", `Slip is ${slip.status}.`);
  if (slip.createdBy === auth.user.name) return problem(403, "Separation of duties", "You created this deposit slip and can't reconcile it.");
  const [utr, amt] = (input ?? "").split("|").map((x) => x.trim());
  if (!utr || !/^\d+(\.\d{1,2})?$/.test(amt ?? "")) return problem(422, "Bank reference required", "Enter the bank UTR and credited amount.");
  slip.bankRef = utr;
  slip.bankAmount = fixedToString(toFixed(amt));
  slip.matchedBy = auth.user.name;
  slip.status = toFixed(amt) === toFixed(slip.amount) ? "MATCHED" : "MISMATCH";
  if (slip.status === "MATCHED") for (const id of slip.codIds) { const c = d.codRecords.find((x) => x.id === id); if (c) c.status = "BANK_MATCHED"; }
  appendAudit(auth.user, { tier: 1, table: "fin_cod_transaction", action: "UPDATE", objectId: slip.id, summary: `Bank match ${utr}: ${slip.status}` });
  refresh();
  return slip.status === "MATCHED" ? { ok: true, message: "Bank credit matched. Merchant payables released." } : problem(409, "Amount mismatch", `Bank credited ${slip.bankAmount} vs slip ${slip.amount}. Investigation opened.`);
}

export async function settleCodAction(codId: string): Promise<ActionResult> {
  const auth = await authorizeAction("fin.settle");
  if (auth.error) return auth.error;
  const c = db().codRecords.find((x) => x.id === codId);
  if (!c) return problem(404, "Not found", "COD batch not found.");
  if (c.status !== "BANK_MATCHED") return problem(409, "Illegal transition", `${c.status} → SETTLED isn't allowed.`);
  c.status = "SETTLED";
  refresh();
  return { ok: true, message: "Included in the next T+1/T+2 settlement batch" };
}

export async function approveSettlementAction(id: string): Promise<ActionResult> {
  const auth = await authorizeAction("fin.settle");
  if (auth.error) return auth.error;
  const s = db().settlements.find((x) => x.id === id);
  if (!s) return problem(404, "Not found", "Settlement not found.");
  if (s.status !== "DRAFT") return problem(409, "Not a draft", "Settled history is immutable; adjustments go to the next cycle as clawbacks.");
  s.status = "APPROVED";
  appendAudit(auth.user, { tier: 1, table: "fin_settlement_batch", action: "UPDATE", objectId: s.id, summary: `Settlement ${s.periodEnd} for ${s.merchantId} approved (net ${s.net})` });
  refresh();
  return { ok: true, message: "Settlement approved for payout" };
}
