"use server";

import { refresh } from "next/cache";
import { authorizeAction, hasCap, problem, type ActionResult, type SessionUser } from "@/lib/auth/dal";
import { db } from "@/lib/data/store";
import { appendAudit } from "@/lib/data/repo";
import { buildSscc, parseGs1 } from "@/lib/domain/gs1";
import { policyFor, rankLots, recommendBins, varianceNeedsApproval } from "@/lib/domain/wms";
import { DEMO_NOW } from "@/lib/data/seed";
import type { LedgerType } from "@/lib/data/types";

function inScope(u: SessionUser, warehouseId: string) {
  return !u.scope.warehouseIds || u.scope.warehouseIds.includes(warehouseId);
}

/** FR-WMS-002: one transaction posts a balanced debit/credit pair. */
function postLedger(u: SessionUser, e: { type: LedgerType; warehouseId: string; skuId: string; lotId: string; from: string; to: string; qty: number; reference: string }) {
  const d = db();
  if (e.qty <= 0) throw new Error("Ledger quantity must be positive");
  d.ledger.unshift({
    id: `led_${d.ledger.length + 1}_${Date.now().toString(36)}`,
    txnId: `TXN-${(900000 + d.ledger.length).toString()}`,
    postedAt: new Date().toISOString(),
    type: e.type,
    warehouseId: e.warehouseId,
    skuId: e.skuId,
    lotId: e.lotId,
    debitAccount: e.from,
    creditAccount: e.to,
    qty: e.qty,
    actor: u.name,
    reference: e.reference,
  });
  appendAudit(u, { tier: 1, table: "wms_inventory_ledger_entry", action: "INSERT", objectId: e.reference, summary: `${e.type} ${e.qty} × ${e.skuId}: ${e.from} → ${e.to}` });
}

export type ReceiveResult = {
  lotId: string;
  skuId: string;
  qty: number;
  crossDock: { orderNumber: string } | null;
  recommendations: { binId: string; code: string; freeKg: number; sameLot: boolean; fits: boolean }[];
  sscc: string;
};

/** FR-WMS-003 receiving + FR-WMS-009 cross-dock detection + FR-WMS-006 put-away suggestion. */
export async function receiveScanAction(input: { scan: string; qty: number; asn: string; warehouseId: string; status: "RELEASED" | "QUARANTINE" | "DAMAGED" }): Promise<ActionResult<ReceiveResult>> {
  const auth = await authorizeAction("wms.receive");
  if (auth.error) return auth.error;
  const { user } = auth;
  if (!inScope(user, input.warehouseId)) return problem(403, "Out of scope", "You can't receive into this warehouse.");
  if (!Number.isInteger(input.qty) || input.qty < 1 || input.qty > 10_000) return problem(422, "Invalid quantity", "Quantity must be 1–10,000.");

  const parsed = parseGs1(input.scan);
  if (parsed.errors.length) return problem(422, "Barcode rejected", parsed.errors.join("; "));
  if (!parsed.gtin) return problem(422, "No GTIN", "Scan must include AI (01) GTIN.");
  const d = db();
  const sku = d.skus.find((s) => s.gtin === parsed.gtin);
  if (!sku) return problem(404, "Unknown GTIN", `GTIN ${parsed.gtin} isn't in the item master.`);
  if (sku.perishable && !parsed.expiry) return problem(422, "Expiry required", "Perishable SKUs need AI (17) expiry.");

  const lotNo = parsed.lot ?? `NOLOT-${Date.now().toString(36)}`;
  let lot = d.lots.find((l) => l.skuId === sku.id && l.lotNo === lotNo);
  if (!lot) {
    lot = { id: `lot_${Date.now().toString(36)}`, skuId: sku.id, lotNo, expiry: parsed.expiry ?? null, receivedAt: new Date().toISOString(), status: input.status };
    d.lots.push(lot);
  }
  // Returns / damaged stock always lands in quarantine, never sellable bins.
  if (input.status !== "RELEASED") lot.status = input.status;

  const sscc = buildSscc(0, d.gs1CompanyPrefix, d.ssccNextSerial++);
  d.handlingUnits.unshift({ sscc, type: "PALLET", parentSscc: null, orderId: null, warehouseId: input.warehouseId, createdAt: new Date().toISOString(), weightKg: Number((sku.weightKg * input.qty).toFixed(2)), dims: { l: 120, w: 100, h: 110 } });
  postLedger(user, { type: "RECEIPT", warehouseId: input.warehouseId, skuId: sku.id, lotId: lot.id, from: `virtual:supplier-inbound/${input.asn}`, to: "dock:RECV-01", qty: input.qty, reference: input.asn });

  // Cross-dock: an urgent (EXPRESS/SAME_DAY) confirmed order waiting on this SKU skips rack put-away.
  const urgent = d.orders.find((o) => o.status === "CONFIRMED" && o.serviceTier !== "STANDARD" && o.warehouseId === input.warehouseId && o.lines.some((l) => l.skuId === sku.id));
  const zoneOf = (binZone: string) => d.zones.find((z) => z.id === binZone)?.code ?? "";
  const whBins = d.bins.filter((b) => b.warehouseId === input.warehouseId);
  const quarantineBins = whBins.filter((b) => zoneOf(b.zoneId) === "Q");
  const recs =
    lot.status !== "RELEASED"
      ? quarantineBins.slice(0, 2).map((b) => ({ binId: b.id, code: b.code, freeKg: Math.round(b.capacityKg - b.usedKg), sameLot: false, fits: true }))
      : urgent
        ? whBins.filter((b) => zoneOf(b.zoneId) === "X").slice(0, 1).map((b) => ({ binId: b.id, code: b.code, freeKg: Math.round(b.capacityKg - b.usedKg), sameLot: false, fits: true }))
        : recommendBins(sku, input.qty, whBins, (b) => zoneOf(b.zoneId), d.balances, lot.id).map((r) => ({ binId: r.bin.id, code: r.bin.code, freeKg: r.freeKg, sameLot: r.sameLot, fits: r.fits }));

  refresh();
  return {
    ok: true,
    message: `Received ${input.qty} × ${sku.code} lot ${lotNo}`,
    data: { lotId: lot.id, skuId: sku.id, qty: input.qty, crossDock: urgent && lot.status === "RELEASED" ? { orderNumber: urgent.number } : null, recommendations: recs, sscc },
  };
}

/** Put-away requires scanning both handling unit and destination bin (FR-WMS-006). */
export async function confirmPutawayAction(input: { lotId: string; skuId: string; qty: number; warehouseId: string; binCodeScanned: string; expectedBinId: string; sscc: string; ssccScanned: string }): Promise<ActionResult> {
  const auth = await authorizeAction("wms.putaway");
  if (auth.error) return auth.error;
  const { user } = auth;
  const d = db();
  const bin = d.bins.find((b) => b.id === input.expectedBinId);
  if (!bin || !inScope(user, bin.warehouseId)) return problem(404, "Bin not found", "Destination bin not found.");
  if (input.ssccScanned.replace(/^\(00\)|^00/, "").trim() !== input.sscc) return problem(409, "Wrong handling unit", "Scanned SSCC doesn't match the received pallet.");
  if (input.binCodeScanned.trim().toUpperCase() !== bin.code.toUpperCase()) return problem(409, "Wrong bin", `Scan ${bin.code} to confirm.`);
  const sku = d.skus.find((s) => s.id === input.skuId)!;
  let bal = d.balances.find((b) => b.binId === bin.id && b.lotId === input.lotId);
  if (!bal) {
    bal = { id: `bal_${Date.now().toString(36)}`, warehouseId: bin.warehouseId, binId: bin.id, skuId: input.skuId, lotId: input.lotId, qtyOnHand: 0, qtyAllocated: 0 };
    d.balances.push(bal);
  }
  bal.qtyOnHand += input.qty;
  bin.usedKg += Math.round(sku.weightKg * input.qty);
  postLedger(user, { type: "PUTAWAY", warehouseId: bin.warehouseId, skuId: input.skuId, lotId: input.lotId, from: "dock:RECV-01", to: `bin:${bin.code}`, qty: input.qty, reference: input.sscc });
  refresh();
  return { ok: true, message: `Put away to ${bin.code}` };
}

/** FR-WMS-008 / NFR-SAF-001(2): release wave; incompatible hazmat needs acknowledgement. */
export async function releaseWaveAction(waveId: string, acknowledgement?: string): Promise<ActionResult> {
  const auth = await authorizeAction("wms.release_wave");
  if (auth.error) return auth.error;
  const d = db();
  const w = d.waves.find((x) => x.id === waveId);
  if (!w || !inScope(auth.user, w.warehouseId)) return problem(404, "Not found", "Wave not found.");
  if (w.status !== "PLANNED") return problem(409, "Already released", "Released waves are closed to modification.");
  if (w.hazmatConflict && !acknowledgement) return problem(409, "Hazmat segregation", "This wave mixes incompatible hazmat classes. Acknowledge the segregation plan to release it.");
  w.status = "RELEASED";
  for (const oid of w.orderIds) {
    const o = d.orders.find((x) => x.id === oid);
    if (o && o.status === "CONFIRMED") {
      o.status = "ALLOCATED";
      o.history.push({ at: new Date().toISOString(), status: "ALLOCATED", actor: auth.user.name, note: `Wave ${w.number}` });
    }
  }
  appendAudit(auth.user, { tier: 2, table: "wms_wave", action: "UPDATE", objectId: w.id, summary: `${w.number} released (${w.method})${acknowledgement ? ` · hazmat ack: ${acknowledgement}` : ""}` });
  refresh();
  return { ok: true, message: `${w.number} released to the floor.` };
}

/**
 * RF pick confirmation (FR-WMS-007, FR-WMS-012). Validates bin and lot against
 * the allocation; a non-allocated lot is rejected unless a supervisor overrides.
 * Production: SELECT … FOR NO KEY UPDATE on stock_balances in ascending id order.
 */
export async function confirmPickAction(input: { taskId: string; binScan: string; itemScan: string; override?: boolean }): Promise<ActionResult<{ next: string | null }>> {
  const auth = await authorizeAction("wms.pick");
  if (auth.error) return auth.error;
  const d = db();
  const t = d.pickTasks.find((x) => x.id === input.taskId);
  if (!t) return problem(404, "Task not found", "Pick task not found.");
  if (t.status !== "OPEN") return problem(409, "Already picked", "This task is already complete.");
  const bin = d.bins.find((b) => b.id === t.binId)!;
  if (input.binScan.trim().toUpperCase() !== bin.code.toUpperCase()) return problem(409, "Wrong bin", `Expected ${bin.code}.`);
  const parsed = parseGs1(input.itemScan);
  const sku = d.skus.find((s) => s.id === t.skuId)!;
  if (parsed.gtin !== sku.gtin) return problem(409, "Wrong SKU", `Expected GTIN ${sku.gtin}.`);
  const lot = d.lots.find((l) => l.id === t.lotId)!;
  if (parsed.lot && parsed.lot !== lot.lotNo) {
    if (!input.override || !hasCap(auth.user, "wms.release_wave")) return problem(409, "Lot not allocated", `${policyFor(sku)} requires lot ${lot.lotNo}. Supervisor override needed.`);
  }
  if (lot.expiry && Date.parse(lot.expiry) < Date.parse(DEMO_NOW)) return problem(409, "Expired lot", "Lot is expired; move to quarantine.");
  const bal = d.balances.find((b) => b.binId === t.binId && b.lotId === t.lotId);
  if (!bal || bal.qtyOnHand < t.qty) return problem(409, "Insufficient stock", "Bin balance can't go negative (FR-WMS-002). Report short pick.");
  bal.qtyOnHand -= t.qty;
  bal.qtyAllocated = Math.max(0, bal.qtyAllocated - t.qty);
  t.status = "PICKED";
  const w = d.waves.find((x) => x.id === t.waveId)!;
  w.tasksDone = Math.min(w.tasksTotal, w.tasksDone + 1);
  if (w.status === "RELEASED") w.status = "PICKING";
  postLedger(auth.user, { type: "PICK", warehouseId: bin.warehouseId, skuId: t.skuId, lotId: t.lotId, from: `bin:${bin.code}`, to: `tote:${w.number}`, qty: t.qty, reference: w.number });
  const next = d.pickTasks.filter((x) => x.waveId === t.waveId && x.status === "OPEN").sort((a, b) => a.seq - b.seq)[0];
  refresh();
  return { ok: true, message: `Picked ${t.qty} × ${sku.code}`, data: { next: next?.id ?? null } };
}

/** FR-WMS-011 blind count: first mismatch → recount; second mismatch beyond threshold → manager approval. */
export async function submitCountAction(countId: string, qtyRaw?: string): Promise<ActionResult> {
  const auth = await authorizeAction("wms.cycle_count");
  if (auth.error) return auth.error;
  const qty = Number(qtyRaw);
  if (!Number.isInteger(qty) || qty < 0) return problem(422, "Invalid count", "Enter a whole number ≥ 0.");
  const c = db().cycleCounts.find((x) => x.id === countId);
  if (!c || !inScope(auth.user, c.warehouseId)) return problem(404, "Not found", "Count task not found.");
  if (!["SCHEDULED", "RECOUNT"].includes(c.status)) return problem(409, "Not countable", `Count is ${c.status}.`);
  const first = c.status === "SCHEDULED";
  if (first) c.countedQty = qty;
  else c.recountQty = qty;
  c.countedBy = auth.user.name;
  if (qty === c.systemQty) c.status = "MATCHED";
  else if (first) c.status = "RECOUNT";
  else c.status = varianceNeedsApproval(c.systemQty, qty) ? "PENDING_APPROVAL" : "POSTED";
  appendAudit(auth.user, { tier: 2, table: "wms_cycle_count", action: "UPDATE", objectId: c.id, summary: `Blind count ${first ? "1" : "2"} submitted → ${c.status}` });
  refresh();
  const msg = { MATCHED: "Count matches. No adjustment needed.", RECOUNT: "Mismatch. A blind recount has been triggered.", PENDING_APPROVAL: "Variance sent for Warehouse Manager approval.", POSTED: "Small variance auto-posted." } as const;
  return { ok: true, message: msg[c.status as keyof typeof msg] ?? "Saved" };
}

/** Dual control: approver must differ from counter (SSD rule 3) and hold wms.approve_variance. */
export async function approveVarianceAction(countId: string, decision?: string): Promise<ActionResult> {
  const auth = await authorizeAction("wms.approve_variance");
  if (auth.error) return auth.error;
  const d = db();
  const c = d.cycleCounts.find((x) => x.id === countId);
  if (!c || !inScope(auth.user, c.warehouseId)) return problem(404, "Not found", "Count not found.");
  if (c.status !== "PENDING_APPROVAL") return problem(409, "Nothing to approve", `Count is ${c.status}.`);
  if (c.countedBy === auth.user.name) return problem(403, "Separation of duties", "You can't approve a variance you counted (SSD).");
  if (decision?.startsWith("REJECT")) {
    c.status = "RECOUNT";
    c.recountQty = null;
    refresh();
    return { ok: true, message: "Rejected. Recount requested." };
  }
  const counted = c.recountQty ?? c.countedQty ?? c.systemQty;
  const delta = counted - c.systemQty;
  const bin = d.bins.find((b) => b.id === c.binId)!;
  const bal = d.balances.find((b) => b.binId === c.binId && b.lotId === c.lotId);
  if (bal) bal.qtyOnHand = Math.max(0, bal.qtyOnHand + delta);
  if (delta !== 0) {
    postLedger(auth.user, {
      type: "ADJUSTMENT",
      warehouseId: c.warehouseId,
      skuId: c.skuId,
      lotId: c.lotId,
      from: delta < 0 ? `bin:${bin.code}` : "virtual:inventory-adjustment",
      to: delta < 0 ? "virtual:inventory-adjustment" : `bin:${bin.code}`,
      qty: Math.abs(delta),
      reference: `CC-${c.id}`,
    });
  }
  c.status = "POSTED";
  c.approvedBy = auth.user.name;
  refresh();
  return { ok: true, message: `Variance ${delta > 0 ? "+" : ""}${delta} posted to the ledger.` };
}

export async function generateSsccAction(input: { extension: number; orderId?: string; type: "PALLET" | "CARTON"; warehouseId: string; weightKg: number; dims: { l: number; w: number; h: number }; parentSscc?: string }): Promise<ActionResult<{ sscc: string }>> {
  const auth = await authorizeAction("wms.print_label", "wms.pack");
  if (auth.error) return auth.error;
  const d = db();
  if (!inScope(auth.user, input.warehouseId)) return problem(403, "Out of scope", "Warehouse outside your scope.");
  if (input.weightKg <= 0) return problem(422, "Weight required", "Record gross scale weight before labelling (FR-WMS-010).");
  // Globally unique, never reused: serial counter is monotonic.
  const sscc = buildSscc(input.extension, d.gs1CompanyPrefix, d.ssccNextSerial++);
  d.handlingUnits.unshift({ sscc, type: input.type, parentSscc: input.parentSscc ?? null, orderId: input.orderId ?? null, warehouseId: input.warehouseId, createdAt: new Date().toISOString(), weightKg: input.weightKg, dims: input.dims });
  appendAudit(auth.user, { tier: 1, table: "wms_handling_unit", action: "INSERT", objectId: sscc, summary: `SSCC ${sscc} issued (${input.type})` });
  refresh();
  return { ok: true, message: `SSCC ${sscc} issued`, data: { sscc } };
}

export async function setLotStatusAction(lotId: string, status: "RELEASED" | "QUARANTINE", reason?: string): Promise<ActionResult> {
  const auth = await authorizeAction(status === "RELEASED" ? "wms.release_quarantine" : "wms.quarantine");
  if (auth.error) return auth.error;
  const lot = db().lots.find((l) => l.id === lotId);
  if (!lot) return problem(404, "Not found", "Lot not found.");
  if (status === "RELEASED" && !reason) return problem(422, "QA reason required", "Quality release needs a QA reference.");
  lot.status = status;
  appendAudit(auth.user, { tier: 1, table: "wms_lot", action: "UPDATE", objectId: lot.id, summary: `Lot ${lot.lotNo} → ${status}${reason ? ` (${reason})` : ""}` });
  refresh();
  return { ok: true, message: `Lot ${lot.lotNo} ${status === "RELEASED" ? "released" : "quarantined"}` };
}

/** Helper used by RF pick screens: FEFO/FIFO-ranked lots for a SKU at a warehouse. */
export async function rankedLotsAction(skuId: string): Promise<{ lotNo: string; expiry: string | null }[]> {
  const auth = await authorizeAction("wms.view");
  if (auth.error) return [];
  const d = db();
  const sku = d.skus.find((s) => s.id === skuId);
  if (!sku) return [];
  const m = d.merchants.find((x) => x.id === sku.merchantId);
  return rankLots(d.lots.filter((l) => l.skuId === skuId), policyFor(sku), DEMO_NOW, m?.minShelfLifeDays ?? 0).map((l) => ({ lotNo: l.lotNo, expiry: l.expiry }));
}
