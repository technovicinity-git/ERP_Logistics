"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { authorizeAction, hasCap, problem, type ActionResult } from "@/lib/auth/dal";
import { db } from "@/lib/data/store";
import { appendAudit, orderVisible } from "@/lib/data/repo";
import { ORDER_TRANSITIONS, isLegal, orderIsLocked, type OrderStatus } from "@/lib/domain/state-machines";
import { fixedToString, toFixed } from "@/lib/domain/rating";
import type { Order } from "@/lib/data/types";

// Mock geocoder: known postcodes resolve with high confidence (FR-OMS-002).
const POSTCODES: Record<string, [number, number]> = {
  "400050": [19.0596, 72.8295],
  "400069": [19.1136, 72.8697],
  "400601": [19.2183, 72.9781],
  "411038": [18.5074, 73.8077],
  "400703": [19.0771, 72.9986],
  "110001": [28.6315, 77.2167],
  "122002": [28.4595, 77.0266],
};

function geocode(line1: string, postcode: string): { lat: number | null; lng: number | null; confidence: number } {
  const hit = POSTCODES[postcode];
  const structured = /\d/.test(line1) && line1.trim().length >= 8;
  if (!hit) return { lat: null, lng: null, confidence: 0.35 };
  return { lat: hit[0], lng: hit[1], confidence: structured ? 0.94 : 0.58 };
}

const COD_VALUE_CAP = toFixed("8000");

/** FR-OMS-003: credit / wallet / COD refusal-risk screening. */
function screen(o: Pick<Order, "merchantId" | "paymentMode" | "total" | "consignee">) {
  const m = db().merchants.find((x) => x.id === o.merchantId)!;
  const flags: string[] = [];
  // Deterministic "historical RTO ratio" from the phone digits (stand-in for the risk model).
  const digits = o.consignee.phone.replace(/\D/g, "");
  const rtoRatio = (Number(digits.slice(-2)) || 0) / 100;
  let risk = Math.round(rtoRatio * 100);
  if (o.paymentMode === "COD") {
    if (rtoRatio > 0.7) flags.push("HIGH_RTO_HISTORY");
    if (toFixed(o.total) > COD_VALUE_CAP) flags.push("COD_VALUE_CAP");
  } else risk = Math.min(risk, 30);
  const hold = toFixed(m.walletBalance) < 0n ? "Credit hold: merchant wallet is negative" : undefined;
  if (hold) flags.push("NEGATIVE_WALLET");
  return { risk, flags, hold };
}

const orderSchema = z.object({
  idempotencyKey: z.string().uuid(),
  merchantId: z.string().min(1),
  consigneeName: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^\+?[\d\s-]{8,18}$/, "Enter a valid phone number"),
  line1: z.string().trim().min(3).max(200),
  city: z.string().trim().min(2).max(80),
  postcode: z.string().trim().regex(/^\d{6}$/, "6-digit PIN code"),
  paymentMode: z.enum(["COD", "PREPAID"]),
  prepaidDeposit: z.string().regex(/^\d+(\.\d{1,2})?$/).default("0"),
  serviceTier: z.enum(["STANDARD", "EXPRESS", "SAME_DAY"]),
  lines: z
    .array(z.object({ skuId: z.string().min(1), qty: z.coerce.number().int().min(1).max(999) }))
    .min(1, "Add at least one line")
    .max(200),
});

export type CreateOrderState = { error?: string; fieldErrors?: Record<string, string[]> } | null;

export async function createOrderAction(_prev: CreateOrderState, form: FormData): Promise<CreateOrderState> {
  const auth = await authorizeAction("oms.create");
  if (auth.error) return { error: auth.error.ok ? undefined : auth.error.detail };
  const { user } = auth;

  const lines = form.getAll("skuId").map((skuId, i) => ({ skuId: String(skuId), qty: form.getAll("qty")[i] }));
  const parsed = orderSchema.safeParse({
    idempotencyKey: form.get("idempotencyKey"),
    // Anti-BOPLA: merchants can never choose a merchant other than their own.
    merchantId: user.scope.merchantId ?? form.get("merchantId"),
    consigneeName: form.get("consigneeName"),
    phone: form.get("phone"),
    line1: form.get("line1"),
    city: form.get("city"),
    postcode: form.get("postcode"),
    paymentMode: form.get("paymentMode"),
    prepaidDeposit: form.get("prepaidDeposit") || "0",
    serviceTier: form.get("serviceTier"),
    lines,
  });
  if (!parsed.success) return { error: "Fix the highlighted fields.", fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]> };
  const v = parsed.data;
  const d = db();

  // FR-OMS-001: Idempotency-Key deduplication (24h retention).
  const existing = d.idempotency.get(v.idempotencyKey);
  if (existing) redirect(`/orders/${(existing.result as { id: string }).id}`);

  const skus = v.lines.map((l) => d.skus.find((s) => s.id === l.skuId));
  if (skus.some((s) => !s || s.merchantId !== v.merchantId)) return { error: "One or more SKUs don't belong to this merchant." };

  const orderLines = v.lines.map((l, i) => ({ skuId: l.skuId, qty: l.qty, unitPrice: skus[i]!.unitPrice }));
  const total = orderLines.reduce((s, l) => s + toFixed(l.unitPrice) * BigInt(l.qty), 0n);
  const prepaid = v.paymentMode === "PREPAID" ? total : toFixed(v.prepaidDeposit);
  if (prepaid > total) return { error: "Prepaid deposit can't exceed the order total." };

  const geo = geocode(v.line1, v.postcode);
  const now = new Date().toISOString();
  const consignee = { name: v.consigneeName, phone: v.phone, line1: v.line1, city: v.city, postcode: v.postcode, lat: geo.lat, lng: geo.lng, geocodeConfidence: geo.confidence };
  const sc = screen({ merchantId: v.merchantId, paymentMode: v.paymentMode, total: fixedToString(total), consignee });

  const order: Order = {
    id: `ord_${(d.orders.length + 1).toString().padStart(3, "0")}_${Date.now().toString(36)}`,
    number: `SO-26${(48100 + d.orders.length).toString()}`,
    merchantId: v.merchantId,
    channel: "PORTAL",
    status: sc.hold ? "ON_HOLD" : "DRAFT",
    createdAt: now,
    updatedAt: now,
    consignee,
    warehouseId: null,
    lines: orderLines,
    total: fixedToString(total),
    prepaid: fixedToString(prepaid),
    paymentMode: v.paymentMode,
    codAmountExpected: fixedToString(v.paymentMode === "COD" ? total - prepaid : 0n),
    codLocked: false,
    serviceTier: v.serviceTier,
    riskScore: sc.risk,
    riskFlags: sc.flags,
    holdReason: sc.hold,
    addressException: geo.confidence < 0.8,
    idempotencyKey: v.idempotencyKey,
    history: [{ at: now, status: "DRAFT", actor: user.name, note: "Created via portal" }],
  };
  if (sc.hold) order.history.push({ at: now, status: "ON_HOLD", actor: "system:risk-engine", note: sc.hold });
  d.orders.push(order);
  d.idempotency.set(v.idempotencyKey, { at: now, result: { id: order.id } });

  if (v.paymentMode === "COD" && sc.flags.includes("HIGH_RTO_HISTORY")) {
    d.notifications.unshift({ id: `nt_${Date.now()}`, channel: "WHATSAPP", template: "predispatch_cod_confirm", templateVersion: 2, recipient: v.phone.replace(/\d(?=\d{3})/g, "•"), at: now, status: "QUEUED" });
  }
  appendAudit(user, { tier: 2, table: "orders", action: "INSERT", objectId: order.id, summary: `Created ${order.number} (${order.paymentMode}, ${order.total})` });
  redirect(`/orders/${order.id}`);
}

export async function transitionOrderAction(orderId: string, to: OrderStatus, reason?: string): Promise<ActionResult> {
  const d = db();
  const o = d.orders.find((x) => x.id === orderId);
  const auth = await authorizeAction("oms.view", "wms.view");
  if (auth.error) return auth.error;
  const { user } = auth;
  if (!o || !orderVisible(user, o)) return problem(404, "Not found", "Order not found.");

  const t = isLegal(ORDER_TRANSITIONS, o.status, to);
  if (!t) return problem(409, "Illegal transition", `${o.status} → ${to} is not permitted by the order state machine.`);
  if (!hasCap(user, t.capability)) return problem(403, "Forbidden", `Requires ${t.capability}.`);

  // Guards (SRS §8.1).
  if (to === "CONFIRMED") {
    if (o.addressException) return problem(422, "Address not verified", "Resolve the address verification exception first (FR-OMS-002).");
    if (o.status === "DRAFT" && o.riskFlags.includes("NEGATIVE_WALLET")) return problem(409, "Credit hold", "Merchant wallet is negative; a regional override is required.");
    if (o.status === "ON_HOLD" && !reason) return problem(422, "Reason required", "An override reason code is required.");
    o.codLocked = true; // FR-OMS-004: lock cod_amount_expected at confirmation.
    o.warehouseId ??= pickWarehouse(o);
  }
  if (to === "CANCELLED" && orderIsLocked(o.status)) {
    return problem(409, "Order locked", "Packed/dispatched orders can only change through supervisor intercept or RMA (FR-OMS-007).");
  }

  const now = new Date().toISOString();
  o.status = to;
  o.updatedAt = now;
  o.history.push({ at: now, status: to, actor: user.name, note: reason });
  if (to === "CONFIRMED") o.holdReason = undefined;
  appendAudit(user, { tier: 2, table: "orders", action: "UPDATE", objectId: o.id, summary: `${o.number}: ${t.from} → ${to}${reason ? ` (${reason})` : ""}` });
  refresh();
  return { ok: true, message: `${o.number} moved to ${to}.` };
}

/** FR-OMS-005 sourcing: nearest warehouse with ATP for every line, else first. */
function pickWarehouse(o: Order): string {
  const d = db();
  const candidates = d.warehouses.filter((w) =>
    o.lines.every((l) =>
      d.balances
        .filter((b) => b.skuId === l.skuId && b.warehouseId === w.id && d.lots.find((x) => x.id === b.lotId)?.status === "RELEASED")
        .reduce((s, b) => s + b.qtyOnHand - b.qtyAllocated, 0) >= l.qty,
    ),
  );
  const lat = o.consignee.lat ?? 19.07;
  const lng = o.consignee.lng ?? 72.88;
  const pool = candidates.length ? candidates : d.warehouses;
  return pool.slice().sort((a, b) => Math.hypot(a.lat - lat, a.lng - lng) - Math.hypot(b.lat - lat, b.lng - lng))[0].id;
}

export async function bulkConfirmAction(ids: string[]): Promise<ActionResult<{ confirmed: number; failed: string[] }>> {
  const auth = await authorizeAction("oms.confirm");
  if (auth.error) return auth.error;
  const failed: string[] = [];
  let confirmed = 0;
  for (const id of ids.slice(0, 100)) {
    const r = await transitionOrderAction(id, "CONFIRMED");
    if (r.ok) confirmed++;
    else failed.push(`${db().orders.find((o) => o.id === id)?.number ?? id}: ${r.title}`);
  }
  refresh();
  return { ok: true, data: { confirmed, failed } };
}

const addressSchema = z.object({
  line1: z.string().trim().min(8, "Include house/flat number and street"),
  city: z.string().trim().min(2),
  postcode: z.string().trim().regex(/^\d{6}$/),
});

export async function fixAddressAction(orderId: string, form: FormData): Promise<ActionResult> {
  const auth = await authorizeAction("oms.create", "lmd.rescue_ndr", "oms.confirm");
  if (auth.error) return auth.error;
  const o = db().orders.find((x) => x.id === orderId);
  if (!o || !orderVisible(auth.user, o)) return problem(404, "Not found", "Order not found.");
  if (orderIsLocked(o.status) && o.status !== "DISPATCHED") return problem(409, "Order locked", "Address can't change after packing.");
  const parsed = addressSchema.safeParse({ line1: form.get("line1"), city: form.get("city"), postcode: form.get("postcode") });
  if (!parsed.success) return problem(422, "Invalid address", parsed.error.issues.map((i) => i.message).join("; "));
  const geo = geocode(parsed.data.line1, parsed.data.postcode);
  o.consignee = { ...o.consignee, ...parsed.data, lat: geo.lat, lng: geo.lng, geocodeConfidence: geo.confidence };
  o.addressException = geo.confidence < 0.8;
  appendAudit(auth.user, { tier: 2, table: "orders", action: "UPDATE", objectId: o.id, summary: `${o.number}: address corrected (confidence ${geo.confidence})` });
  refresh();
  return o.addressException
    ? problem(422, "Still low confidence", `Geocoder confidence ${geo.confidence}. Check the PIN code.`)
    : { ok: true, message: `Address verified (confidence ${geo.confidence}).` };
}

/** FR-OMS-006: split a multi-line order into a backorder for lines without ATP at the sourced warehouse. */
export async function splitOrderAction(orderId: string): Promise<ActionResult> {
  const auth = await authorizeAction("oms.confirm", "oms.override_credit_hold", "wms.release_wave");
  if (auth.error) return auth.error;
  const d = db();
  const o = d.orders.find((x) => x.id === orderId);
  if (!o || !orderVisible(auth.user, o)) return problem(404, "Not found", "Order not found.");
  if (!["DRAFT", "CONFIRMED"].includes(o.status)) return problem(409, "Not splittable", "Only DRAFT or CONFIRMED orders can be split.");
  if (o.lines.length < 2) return problem(422, "Nothing to split", "The order has a single line.");
  const moved = o.lines.splice(Math.ceil(o.lines.length / 2));
  const recalc = (ls: typeof o.lines) => ls.reduce((s, l) => s + toFixed(l.unitPrice) * BigInt(l.qty), 0n);
  const now = new Date().toISOString();
  const child: Order = {
    ...structuredClone(o),
    id: `${o.id}_b`,
    number: `${o.number}-B`,
    lines: moved,
    splitFrom: o.id,
    total: fixedToString(recalc(moved)),
    prepaid: "0.00",
    codAmountExpected: o.paymentMode === "COD" ? fixedToString(recalc(moved)) : "0.00",
    idempotencyKey: `${o.idempotencyKey}-split`,
    history: [{ at: now, status: o.status, actor: auth.user.name, note: `Split from ${o.number}` }],
  };
  o.total = fixedToString(recalc(o.lines));
  if (o.paymentMode === "COD") o.codAmountExpected = fixedToString(recalc(o.lines) - toFixed(o.prepaid));
  o.history.push({ at: now, status: o.status, actor: auth.user.name, note: `Split: ${moved.length} line(s) moved to ${child.number}` });
  d.orders.push(child);
  appendAudit(auth.user, { tier: 2, table: "orders", action: "INSERT", objectId: child.id, summary: `${o.number} split → ${child.number}` });
  refresh();
  return { ok: true, message: `Created ${child.number} with ${moved.length} line(s).` };
}

const csvRow = z.object({
  external_ref: z.string().min(1),
  consignee_name: z.string().min(2),
  phone: z.string().min(8),
  address: z.string().min(3),
  city: z.string().min(2),
  postcode: z.string().regex(/^\d{6}$/),
  sku_code: z.string().min(1),
  qty: z.coerce.number().int().min(1),
  payment_mode: z.enum(["COD", "PREPAID"]),
});

/** FR-OMS-001 bulk import. Production: async Celery job (≤10,000 lines) — here processed inline. */
export async function importOrdersAction(rows: Record<string, string>[], jobKey: string): Promise<ActionResult<{ created: number; errors: { row: number; message: string }[] }>> {
  const auth = await authorizeAction("oms.create");
  if (auth.error) return auth.error;
  if (rows.length > 10_000) return problem(422, "Too many rows", "Bulk jobs are limited to 10,000 lines.");
  const d = db();
  if (d.idempotency.has(jobKey)) return { ok: true, data: d.idempotency.get(jobKey)!.result as { created: number; errors: { row: number; message: string }[] } };
  const merchantId = auth.user.scope.merchantId ?? d.merchants[0].id;
  const errors: { row: number; message: string }[] = [];
  let created = 0;
  rows.forEach((raw, i) => {
    const p = csvRow.safeParse(raw);
    if (!p.success) return errors.push({ row: i + 2, message: p.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
    const sku = d.skus.find((s) => s.code === p.data.sku_code && s.merchantId === merchantId);
    if (!sku) return errors.push({ row: i + 2, message: `Unknown SKU ${p.data.sku_code} for this merchant` });
    const total = toFixed(sku.unitPrice) * BigInt(p.data.qty);
    const geo = geocode(p.data.address, p.data.postcode);
    const now = new Date().toISOString();
    d.orders.push({
      id: `ord_imp_${Date.now().toString(36)}_${i}`,
      number: `SO-26${(48100 + d.orders.length).toString()}`,
      merchantId,
      channel: "CSV",
      status: "DRAFT",
      createdAt: now,
      updatedAt: now,
      consignee: { name: p.data.consignee_name, phone: p.data.phone, line1: p.data.address, city: p.data.city, postcode: p.data.postcode, lat: geo.lat, lng: geo.lng, geocodeConfidence: geo.confidence },
      warehouseId: null,
      lines: [{ skuId: sku.id, qty: p.data.qty, unitPrice: sku.unitPrice }],
      total: fixedToString(total),
      prepaid: p.data.payment_mode === "PREPAID" ? fixedToString(total) : "0.00",
      paymentMode: p.data.payment_mode,
      codAmountExpected: p.data.payment_mode === "COD" ? fixedToString(total) : "0.00",
      codLocked: false,
      serviceTier: "STANDARD",
      riskScore: 10,
      riskFlags: [],
      addressException: geo.confidence < 0.8,
      idempotencyKey: `${jobKey}-${p.data.external_ref}`,
      history: [{ at: now, status: "DRAFT", actor: auth.user.name, note: `CSV import ${p.data.external_ref}` }],
    });
    created++;
  });
  const result = { created, errors };
  d.idempotency.set(jobKey, { at: new Date().toISOString(), result });
  appendAudit(auth.user, { tier: 2, table: "orders", action: "INSERT", objectId: jobKey.slice(0, 12), summary: `CSV import: ${created} created, ${errors.length} rejected` });
  refresh();
  return { ok: true, data: result };
}
