import "server-only";
import { canSee, hasCap, type SessionUser } from "@/lib/auth/dal";
import { db } from "./store";
import type * as T from "./types";

/**
 * Repository layer = frontend mirror of DRF ScopedQuerysetMixin (RBAC-010) and
 * RoleFieldAccessMixin (RBAC-012). Every read is filtered by the user's scope
 * constraint and every returned object has unauthorised fields stripped.
 *
 * To connect the real backend, replace each function body with a typed
 * fetch to /api/v1/... via lib/api/client.ts; signatures stay the same.
 */

const MASK = undefined;

function inWarehouseScope(u: SessionUser, warehouseId: string | null): boolean {
  const s = u.scope;
  if (s.tenantId === "*") return true;
  if (s.warehouseIds) return warehouseId !== null && s.warehouseIds.includes(warehouseId);
  return true;
}

function warehouseOfBranch(branchId: string): string[] {
  return db().warehouses.filter((w) => w.branchId === branchId).map((w) => w.id);
}

// ---------- reference data ----------
export const listWarehouses = (u: SessionUser) => db().warehouses.filter((w) => inWarehouseScope(u, w.id));
export const listAllWarehouses = () => db().warehouses;
export const listMerchants = (u: SessionUser) => db().merchants.filter((m) => !u.scope.merchantId || m.id === u.scope.merchantId);
export const listCarriers = (u: SessionUser) => db().carriers.filter((c) => !u.scope.carrierId || c.id === u.scope.carrierId);
export const listHubs = () => db().hubs;
export const merchantName = (id: string) => db().merchants.find((m) => m.id === id)?.name ?? id;
export const carrierName = (id: string | null) => (id ? db().carriers.find((c) => c.id === id)?.name ?? id : "—");
export const warehouseName = (id: string | null) => (id ? db().warehouses.find((w) => w.id === id)?.name ?? id : "Unassigned");
export const driverName = (id: string | null) => (id ? db().drivers.find((d) => d.id === id)?.name ?? id : "—");
export const binCode = (id: string) => db().bins.find((b) => b.id === id)?.code ?? id;
export const hubName = (id: string) => db().hubs.find((h) => h.id === id)?.name ?? id;

export function getSku(u: SessionUser, id: string): T.Sku | undefined {
  const s = db().skus.find((x) => x.id === id);
  if (!s) return undefined;
  return canSee(u, "unit_cost") ? s : { ...s, unitCost: MASK as unknown as string };
}
export function listSkus(u: SessionUser): T.Sku[] {
  return db()
    .skus.filter((s) => !u.scope.merchantId || s.merchantId === u.scope.merchantId)
    .map((s) => getSku(u, s.id)!);
}
export const getLot = (id: string | undefined) => db().lots.find((l) => l.id === id);

// ---------- OMS ----------
export function orderVisible(u: SessionUser, o: T.Order): boolean {
  if (u.scope.merchantId) return o.merchantId === u.scope.merchantId;
  if (u.scope.warehouseIds) return inWarehouseScope(u, o.warehouseId);
  if (u.scope.branchIds) return o.warehouseId === null || u.scope.branchIds.some((b) => warehouseOfBranch(b).includes(o.warehouseId!));
  return true;
}

function maskOrder(u: SessionUser, o: T.Order): T.Order {
  let out = o;
  if (!canSee(u, "order_total")) out = { ...out, total: MASK as unknown as string, prepaid: MASK as unknown as string };
  if (!canSee(u, "consignee_phone")) out = { ...out, consignee: { ...out.consignee, phone: "•••• masked" } };
  if (!canSee(u, "fraud_score")) out = { ...out, riskScore: -1 };
  return out;
}

export function listOrders(u: SessionUser): T.Order[] {
  return db()
    .orders.filter((o) => orderVisible(u, o))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((o) => maskOrder(u, o));
}

export function getOrder(u: SessionUser, id: string): T.Order | undefined {
  const o = db().orders.find((x) => x.id === id);
  // BOLA: out-of-scope objects are indistinguishable from missing ones (404).
  if (!o || !orderVisible(u, o)) return undefined;
  return maskOrder(u, o);
}

/** FR-OMS-005: ATP = on hand − allocated − quarantined/damaged, per facility. */
export function atpFor(skuId: string): { warehouseId: string; atp: number; quarantined: number }[] {
  const d = db();
  return d.warehouses.map((w) => {
    let atp = 0;
    let quarantined = 0;
    for (const b of d.balances.filter((x) => x.skuId === skuId && x.warehouseId === w.id)) {
      const lot = d.lots.find((l) => l.id === b.lotId);
      if (lot?.status === "RELEASED") atp += b.qtyOnHand - b.qtyAllocated;
      else quarantined += b.qtyOnHand;
    }
    return { warehouseId: w.id, atp, quarantined };
  });
}

// ---------- WMS ----------
export function listBalances(u: SessionUser, warehouseId?: string) {
  const d = db();
  return d.balances
    .filter((b) => inWarehouseScope(u, b.warehouseId) && (!warehouseId || b.warehouseId === warehouseId))
    .filter((b) => !u.scope.merchantId || d.skus.find((s) => s.id === b.skuId)?.merchantId === u.scope.merchantId)
    .filter((b) => !u.scope.zoneIds || u.scope.zoneIds.includes(d.bins.find((x) => x.id === b.binId)!.zoneId))
    .map((b) => {
      const sku = getSku(u, b.skuId)!;
      const lot = d.lots.find((l) => l.id === b.lotId)!;
      const bin = d.bins.find((x) => x.id === b.binId)!;
      return { ...b, sku, lot, bin };
    });
}

export function listLedger(u: SessionUser) {
  return db()
    .ledger.filter((l) => inWarehouseScope(u, l.warehouseId))
    .sort((a, b) => b.postedAt.localeCompare(a.postedAt));
}

export const listWaves = (u: SessionUser) => db().waves.filter((w) => inWarehouseScope(u, w.warehouseId));
export const listPickTasks = (u: SessionUser, waveId: string) =>
  db()
    .pickTasks.filter((t) => t.waveId === waveId)
    .filter((t) => !u.scope.zoneIds || u.scope.zoneIds.includes(db().bins.find((b) => b.id === t.binId)!.zoneId));

export function listCycleCounts(u: SessionUser) {
  const blind = !hasCap(u, "wms.approve_variance"); // FR-WMS-011 blind counting
  return db()
    .cycleCounts.filter((c) => inWarehouseScope(u, c.warehouseId))
    .map((c) => (blind && c.status !== "POSTED" ? { ...c, systemQty: -1 } : c));
}

export const listHandlingUnits = (u: SessionUser) => db().handlingUnits.filter((h) => inWarehouseScope(u, h.warehouseId));
export const listBins = (u: SessionUser, warehouseId: string) => db().bins.filter((b) => b.warehouseId === warehouseId && inWarehouseScope(u, warehouseId));
export const listZones = (warehouseId: string) => db().zones.filter((z) => z.warehouseId === warehouseId);

// ---------- TMS ----------
function shipmentVisible(u: SessionUser, s: T.Shipment): boolean {
  if (u.scope.carrierId) return s.carrierId === u.scope.carrierId || db().tenders.some((t) => t.shipmentId === s.id && t.carrierId === u.scope.carrierId && t.status !== "QUEUED");
  if (u.scope.merchantId) return s.merchantId === u.scope.merchantId;
  return true;
}
function maskShipment(u: SessionUser, s: T.Shipment): T.Shipment {
  let out = s;
  if (!hasCap(u, "fin.view_buy_rates") && !u.scope.carrierId) out = { ...out, buyCost: MASK as unknown as string };
  if (!hasCap(u, "fin.view_sell_rates") || u.scope.carrierId) out = { ...out, sellPrice: MASK as unknown as string };
  return out;
}
export const listShipments = (u: SessionUser) => db().shipments.filter((s) => shipmentVisible(u, s)).map((s) => maskShipment(u, s));
export function getShipment(u: SessionUser, id: string) {
  const s = db().shipments.find((x) => x.id === id);
  return s && shipmentVisible(u, s) ? maskShipment(u, s) : undefined;
}
export const getShipmentByTracking = (code: string) => db().shipments.find((s) => s.trackingCode.toLowerCase() === code.toLowerCase());
export function listTenders(u: SessionUser) {
  return db()
    .tenders.filter((t) => !u.scope.carrierId || (t.carrierId === u.scope.carrierId && t.status !== "QUEUED"))
    .map((t) => (hasCap(u, "fin.view_buy_rates") || u.scope.carrierId ? t : { ...t, quotedCost: MASK as unknown as string }));
}
export const listDock = (u: SessionUser) => db().dockAppointments.filter((d) => inWarehouseScope(u, d.warehouseId));
export const listVrpJobs = (u: SessionUser) => db().vrpJobs.filter((j) => !u.scope.branchIds || u.scope.branchIds.includes(j.branchId));

// ---------- Last mile ----------
function routeVisible(u: SessionUser, r: T.Route) {
  if (u.scope.driverId) return r.driverId === u.scope.driverId;
  if (u.scope.hubId) return r.hubId === u.scope.hubId;
  if (u.scope.branchIds) return u.scope.branchIds.includes(r.branchId);
  return !u.scope.merchantId && !u.scope.carrierId;
}
export const listRoutes = (u: SessionUser) => db().routes.filter((r) => routeVisible(u, r));
export const listStops = (u: SessionUser, routeId: string) => {
  const r = db().routes.find((x) => x.id === routeId);
  if (!r || !routeVisible(u, r)) return [];
  return db().stops.filter((s) => s.routeId === routeId).sort((a, b) => a.seq - b.seq);
};
export function listNdrs(u: SessionUser) {
  const d = db();
  return d.ndrs
    .filter((n) => {
      const o = d.orders.find((x) => x.id === n.orderId);
      if (u.scope.merchantId) return o?.merchantId === u.scope.merchantId;
      return !u.scope.carrierId && !u.scope.driverId;
    })
    .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
}
export const getNdrByToken = (token: string) => db().ndrs.find((n) => n.rescueToken === token);
export const getStop = (id: string) => db().stops.find((s) => s.id === id);
export const listDrivers = (u: SessionUser) => db().drivers.filter((d) => (!u.scope.branchIds || u.scope.branchIds.includes(d.branchId)) && (!u.scope.hubId || d.hubId === u.scope.hubId) && (!u.scope.driverId || d.id === u.scope.driverId));

// ---------- Fleet ----------
const fleetVisible = (u: SessionUser, branchId: string) => !u.scope.branchIds || u.scope.branchIds.includes(branchId);
export const listVehicles = (u: SessionUser) => db().vehicles.filter((v) => fleetVisible(u, v.branchId) && (!u.scope.driverId || v.driverId === u.scope.driverId));
export const listDvirs = (u: SessionUser) => db().dvirs.filter((d) => listVehicles(u).some((v) => v.id === d.vehicleId)).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
export const listPm = (u: SessionUser) => db().pmSchedules.filter((p) => listVehicles(u).some((v) => v.id === p.vehicleId));
export const listAlerts = (u: SessionUser) => db().alerts.filter((a) => fleetVisible(u, a.branchId)).sort((a, b) => b.at.localeCompare(a.at));
export const listGeofences = () => db().geofences;

/** NFR-SAF-001 (1): open critical DVIR or overdue blocking PM ⇒ dispatch interlock. */
export function dispatchInterlock(vehicleId: string): string[] {
  const d = db();
  const reasons: string[] = [];
  for (const dv of d.dvirs.filter((x) => x.vehicleId === vehicleId && x.status === "DEFECT_OPEN")) {
    for (const df of dv.defects.filter((x) => x.severity === "CRITICAL")) reasons.push(`Open critical DVIR defect: ${df.item} (${dv.workOrderId ?? "no WO"})`);
  }
  for (const pm of d.pmSchedules.filter((p) => p.vehicleId === vehicleId && p.blocksDispatch && p.sinceLast >= p.interval)) {
    reasons.push(`Overdue safety service: ${pm.service}`);
  }
  return reasons;
}

// ---------- RMA ----------
function rmaVisible(u: SessionUser, r: T.Rma) {
  if (u.scope.merchantId) return r.merchantId === u.scope.merchantId;
  return inWarehouseScope(u, r.warehouseId);
}
export const listRmas = (u: SessionUser) => db().rmas.filter((r) => rmaVisible(u, r)).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
export const getRma = (u: SessionUser, id: string) => {
  const r = db().rmas.find((x) => x.id === id);
  return r && rmaVisible(u, r) ? r : undefined;
};

// ---------- Finance ----------
export function listRateCards(u: SessionUser): T.RateCard[] {
  return db().rateCards.filter((r) => {
    if (r.kind === "BUY") return hasCap(u, "fin.view_buy_rates") || (u.scope.carrierId !== undefined && r.carrierId === u.scope.carrierId);
    if (u.scope.merchantId) return r.merchantId === u.scope.merchantId;
    return hasCap(u, "fin.view_sell_rates");
  });
}
export const listInvoices = (u: SessionUser) => db().carrierInvoices.filter((i) => !u.scope.carrierId || i.carrierId === u.scope.carrierId).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
export const listCod = (u: SessionUser) => db().codRecords.filter((c) => (!u.scope.hubId || c.hubId === u.scope.hubId) && (!u.scope.driverId || c.driverId === u.scope.driverId)).sort((a, b) => b.date.localeCompare(a.date));
export const listDepositSlips = (u: SessionUser) => db().depositSlips.filter((s) => !u.scope.hubId || s.hubId === u.scope.hubId);
export const listSettlements = (u: SessionUser) => db().settlements.filter((s) => !u.scope.merchantId || s.merchantId === u.scope.merchantId);
export const listFraudSignals = (u: SessionUser) => (canSee(u, "fraud_score") ? db().fraudSignals : []);

// ---------- Governance / analytics ----------
export const listAudit = () => db().auditEvents.slice().sort((a, b) => b.at.localeCompare(a.at));
export const listJit = () => db().jitGrants;
export const listNotifications = () => db().notifications;
export const listKpis = () => db().kpis;
export const gs1Config = () => ({ prefix: db().gs1CompanyPrefix });

export function appendAudit(u: SessionUser | { name: string; activeRole: string }, e: Omit<T.AuditEvent, "id" | "at" | "actor" | "activeRole" | "ip" | "traceId">) {
  const d = db();
  d.auditEvents.unshift({
    ...e,
    id: `aud_${d.auditEvents.length + 1}_${Date.now().toString(36)}`,
    at: new Date().toISOString(),
    actor: u.name,
    activeRole: u.activeRole,
    ip: "10.0.0.1",
    traceId: crypto.randomUUID().replace(/-/g, ""),
  });
}
