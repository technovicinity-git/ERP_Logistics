import { buildSscc, gs1CheckDigit } from "@/lib/domain/gs1";
import { NDR_REASONS, type OrderStatus } from "@/lib/domain/state-machines";
import { chargeableWeight, fixedToString, rateQuote, toFixed } from "@/lib/domain/rating";
import { settlementNet } from "@/lib/domain/finance";
import type * as T from "./types";

/**
 * Deterministic demo dataset. A seeded PRNG and a fixed demo clock keep server
 * renders stable. Replace the repository layer (lib/data/repo.ts) with DRF
 * calls; nothing else in the UI depends on this file.
 */

export const DEMO_NOW = "2026-12-01T09:00:00.000Z";
const NOW = Date.parse(DEMO_NOW);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSeed() {
  const rand = mulberry32(20261201);
  const pick = <V,>(arr: readonly V[]): V => arr[Math.floor(rand() * arr.length)];
  const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
  const money = (min: number, max: number) => (min + rand() * (max - min)).toFixed(2);
  let seq = 1000;
  const uid = (p: string) => `${p}_${(seq++).toString(36)}${Math.floor(rand() * 1e6).toString(36)}`;
  const traceId = () => Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16)).join("");

  const regions: T.Region[] = [
    { id: "reg_west", name: "West" },
    { id: "reg_north", name: "North" },
  ];
  const warehouses: T.Warehouse[] = [
    { id: "wh_mum", code: "MUM1", name: "Mumbai DC (Bhiwandi)", city: "Bhiwandi", regionId: "reg_west", lat: 19.2813, lng: 73.0483, branchId: "br_mum" },
    { id: "wh_pun", code: "PUN1", name: "Pune Fulfilment Centre", city: "Chakan", regionId: "reg_west", lat: 18.7606, lng: 73.8636, branchId: "br_pun" },
    { id: "wh_del", code: "DEL1", name: "Delhi NCR DC (Gurugram)", city: "Gurugram", regionId: "reg_north", lat: 28.4595, lng: 77.0266, branchId: "br_del" },
  ];
  const hubs: T.Hub[] = [
    { id: "hub_andheri", name: "Andheri Hub", branchId: "br_mum" },
    { id: "hub_thane", name: "Thane Hub", branchId: "br_mum" },
    { id: "hub_kothrud", name: "Kothrud Hub", branchId: "br_pun" },
  ];

  const zoneDefs: [string, T.TempClass][] = [
    ["A", "AMBIENT"],
    ["B", "AMBIENT"],
    ["C", "CHILLED"],
    ["F", "FROZEN"],
    ["H", "HAZMAT"],
    ["Q", "QUARANTINE"],
    ["R", "RETURNS"],
    ["S", "STAGING"],
    ["X", "CROSS_DOCK"],
  ];
  const zones: T.Zone[] = [];
  const bins: T.Bin[] = [];
  for (const wh of warehouses) {
    for (const [code, temp] of zoneDefs) {
      const z: T.Zone = { id: wh.id === "wh_mum" ? `z_${code.toLowerCase()}` : `z_${wh.code}_${code}`, warehouseId: wh.id, code, tempClass: temp };
      zones.push(z);
      const binCount = ["A", "B"].includes(code) ? 10 : 4;
      for (let i = 1; i <= binCount; i++) {
        const capKg = temp === "STAGING" || temp === "CROSS_DOCK" ? 5000 : 800;
        const used = rand();
        bins.push({
          id: uid("bin"),
          warehouseId: wh.id,
          zoneId: z.id,
          code: `${code}-${String(Math.ceil(i / 4)).padStart(2, "0")}-R${(i % 4) + 1}-B${String(i).padStart(2, "0")}-L${(i % 3) + 1}`,
          tempClass: temp,
          capacityKg: capKg,
          capacityM3: 2.4,
          usedKg: Math.round(capKg * used * 0.9),
          usedM3: Number((2.4 * used * 0.85).toFixed(2)),
          pickSeq: bins.length + 1,
        });
      }
    }
  }

  const merchants: T.Merchant[] = [
    { id: "mer_lumen", name: "Lumen Store", codFeePct: "1.75", creditLimit: "500000.00", walletBalance: "42850.00", minShelfLifeDays: 60, slaCutoff: "16:00", maxAttempts: 3 },
    { id: "mer_verde", name: "Verde Grocers", codFeePct: "2.00", creditLimit: "250000.00", walletBalance: "12000.00", minShelfLifeDays: 5, slaCutoff: "14:00", maxAttempts: 2 },
    { id: "mer_apex", name: "Apex Pharma", codFeePct: "1.50", creditLimit: "900000.00", walletBalance: "180000.00", minShelfLifeDays: 180, slaCutoff: "17:00", maxAttempts: 3 },
    { id: "mer_kinetic", name: "Kinetic Sports", codFeePct: "1.75", creditLimit: "150000.00", walletBalance: "-3200.00", minShelfLifeDays: 0, slaCutoff: "16:00", maxAttempts: 3 },
  ];

  const companyPrefix = "8901234";
  const skuDefs: [string, string, T.Abc, T.TempClass, boolean, boolean, number, number, number][] = [
    // name, merchant, abc, temp, hazmat, perishable, cost, price, kg
    ["Wireless Earbuds Pro", "mer_lumen", "A", "AMBIENT", false, false, 1850, 3499, 0.3],
    ["Smart Desk Lamp", "mer_lumen", "B", "AMBIENT", false, false, 1200, 2299, 1.4],
    ["Power Bank 20k (Li-ion)", "mer_lumen", "A", "HAZMAT", true, false, 950, 1899, 0.5],
    ["Ceramic Pour-over Set", "mer_lumen", "C", "AMBIENT", false, false, 640, 1499, 1.1],
    ["Greek Yogurt 400g", "mer_verde", "A", "CHILLED", false, true, 55, 95, 0.45],
    ["Frozen Berry Mix 1kg", "mer_verde", "B", "FROZEN", false, true, 210, 349, 1.0],
    ["Cold-pressed Juice 1L", "mer_verde", "A", "CHILLED", false, true, 120, 199, 1.05],
    ["Insulin Pen (5-pack)", "mer_apex", "A", "CHILLED", false, true, 2100, 2850, 0.2],
    ["Vitamin D3 60ct", "mer_apex", "B", "AMBIENT", false, true, 180, 349, 0.12],
    ["Isopropyl Alcohol 5L", "mer_apex", "C", "HAZMAT", true, false, 420, 690, 5.2],
    ["Trail Running Shoes", "mer_kinetic", "A", "AMBIENT", false, false, 2400, 4999, 0.9],
    ["Yoga Mat 6mm", "mer_kinetic", "B", "AMBIENT", false, false, 520, 1199, 1.6],
    ["Carbon Bike Helmet", "mer_kinetic", "C", "AMBIENT", false, false, 2900, 5499, 0.6],
  ];
  const skus: T.Sku[] = skuDefs.map(([name, merchantId, abc, temp, hazmat, perishable, cost, price, kg], i) => {
    const body = `0${companyPrefix}${String(100 + i).padStart(5, "0")}`;
    return {
      id: `sku_${i + 1}`,
      code: `SKU-${String(10010 + i * 7)}`,
      name,
      gtin: body + gs1CheckDigit(body),
      merchantId,
      abc,
      tempClass: temp,
      unitCost: cost.toFixed(2),
      unitPrice: price.toFixed(2),
      hazmat,
      perishable,
      weightKg: kg,
    };
  });

  const lots: T.Lot[] = [];
  for (const s of skus) {
    const n = s.perishable ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const days = s.perishable ? (s.tempClass === "CHILLED" ? int(3, 40) : int(60, 400)) : null;
      lots.push({
        id: uid("lot"),
        skuId: s.id,
        lotNo: `L${(2611 + i).toString()}${s.code.slice(-3)}${String.fromCharCode(65 + i)}`,
        expiry: days === null ? null : iso(days * DAY).slice(0, 10),
        receivedAt: iso(-int(5, 90) * DAY),
        status: i === n - 1 && s.perishable && rand() < 0.35 ? "QUARANTINE" : "RELEASED",
      });
    }
  }

  const balances: T.StockBalance[] = [];
  for (const lot of lots) {
    const sku = skus.find((s) => s.id === lot.skuId)!;
    for (const wh of warehouses) {
      if (wh.id === "wh_del" && rand() < 0.5) continue;
      const zoneCode = lot.status === "QUARANTINE" ? "Q" : sku.tempClass === "CHILLED" ? "C" : sku.tempClass === "FROZEN" ? "F" : sku.tempClass === "HAZMAT" ? "H" : pick(["A", "B"]);
      const zone = zones.find((z) => z.warehouseId === wh.id && z.code === zoneCode)!;
      const bin = pick(bins.filter((b) => b.zoneId === zone.id));
      const qty = sku.abc === "A" ? int(80, 400) : sku.abc === "B" ? int(30, 160) : int(5, 60);
      balances.push({ id: uid("bal"), warehouseId: wh.id, binId: bin.id, skuId: sku.id, lotId: lot.id, qtyOnHand: qty, qtyAllocated: Math.floor(qty * rand() * 0.3) });
    }
  }

  const ledger: T.LedgerEntry[] = [];
  const actors = ["Arjun Mehta", "Sofia Marin", "Daniel Okafor", "system:wave-allocator", "system:edi-856"];
  for (let i = 0; i < 60; i++) {
    const b = pick(balances);
    const type = pick<T.LedgerType>(["RECEIPT", "PUTAWAY", "PICK", "PICK", "SHIP", "ADJUSTMENT", "RETURN", "TRANSFER"]);
    const bin = bins.find((x) => x.id === b.binId)!;
    const accounts: Record<T.LedgerType, [string, string]> = {
      RECEIPT: ["virtual:supplier-inbound", "dock:RECV-01"],
      PUTAWAY: ["dock:RECV-01", `bin:${bin.code}`],
      PICK: [`bin:${bin.code}`, "tote:T-" + int(100, 999)],
      SHIP: ["staging:OUT-02", "virtual:outbound-shipped"],
      ADJUSTMENT: [`bin:${bin.code}`, "virtual:inventory-adjustment"],
      RETURN: ["virtual:customer-return", "bin:Q-01-R1-B01-L1"],
      QUARANTINE: [`bin:${bin.code}`, "bin:Q-01-R1-B02-L2"],
      TRANSFER: [`bin:${bin.code}`, `bin:${pick(bins.filter((x) => x.warehouseId === b.warehouseId)).code}`],
    };
    const [debit, credit] = accounts[type];
    ledger.push({
      id: uid("led"),
      txnId: `TXN-${(880000 + i).toString()}`,
      postedAt: iso(-i * 47 * 60_000 - int(0, 40) * 60_000),
      type,
      warehouseId: b.warehouseId,
      skuId: b.skuId,
      lotId: b.lotId,
      debitAccount: debit,
      creditAccount: credit,
      qty: int(1, 48),
      actor: pick(actors),
      reference: type === "RECEIPT" ? `ASN-${int(5000, 5999)}` : type === "PICK" ? `WAVE-${int(300, 340)}` : `REF-${int(1000, 9999)}`,
    });
  }

  const firstNames = ["Aarav", "Diya", "Ishaan", "Meera", "Kabir", "Ananya", "Rohan", "Sara", "Vikram", "Nisha", "Zoya", "Aditya", "Priya", "Farhan", "Leela", "Omar"];
  const lastNames = ["Sharma", "Iyer", "Khan", "Patel", "D'Souza", "Nair", "Gupta", "Singh", "Joshi", "Bose", "Reddy", "Kulkarni"];
  const streets = ["Linking Rd", "SV Rd", "Hill Rd", "LBS Marg", "Carter Rd", "MG Rd", "FC Rd", "JM Rd", "Turner Rd", "Ghodbunder Rd"];
  const cities: [string, string, number, number][] = [
    ["Mumbai", "400050", 19.0596, 72.8295],
    ["Mumbai", "400069", 19.1136, 72.8697],
    ["Thane", "400601", 19.2183, 72.9781],
    ["Pune", "411038", 18.5074, 73.8077],
    ["Navi Mumbai", "400703", 19.0771, 72.9986],
  ];

  const statusMix: OrderStatus[] = ["DRAFT", "DRAFT", "CONFIRMED", "CONFIRMED", "CONFIRMED", "ALLOCATED", "ALLOCATED", "PICKING", "PACKED", "PACKED", "DISPATCHED", "DISPATCHED", "DISPATCHED", "DELIVERED", "DELIVERED", "DELIVERED", "ON_HOLD", "CANCELLED"];
  const orders: T.Order[] = [];
  for (let i = 0; i < 64; i++) {
    const merchant = merchants[i % merchants.length];
    const mSkus = skus.filter((s) => s.merchantId === merchant.id);
    const lines: T.OrderLine[] = Array.from({ length: int(1, 3) }, () => {
      const s = pick(mSkus);
      return { skuId: s.id, qty: int(1, 4), unitPrice: s.unitPrice };
    });
    const total = lines.reduce((sum, l) => sum + toFixed(l.unitPrice) * BigInt(l.qty), 0n);
    const isCod = rand() < 0.55;
    const prepaid = isCod ? (rand() < 0.3 ? toFixed("200") : 0n) : total;
    const status = statusMix[i % statusMix.length];
    const [city, postcode, lat, lng] = pick(cities);
    const lowConfidence = status === "DRAFT" && rand() < 0.5;
    const name = `${pick(firstNames)} ${pick(lastNames)}`;
    const created = -int(1, 96) * HOUR;
    const risk = isCod ? int(5, 92) : int(1, 30);
    const riskFlags: string[] = [];
    if (isCod && risk > 70) riskFlags.push("HIGH_RTO_HISTORY");
    if (isCod && total > toFixed("8000")) riskFlags.push("COD_VALUE_CAP");
    if (merchant.walletBalance.startsWith("-")) riskFlags.push("NEGATIVE_WALLET");
    const order: T.Order = {
      id: `ord_${(i + 1).toString().padStart(3, "0")}`,
      number: `SO-26${(48100 + i).toString()}`,
      merchantId: merchant.id,
      channel: pick<T.OrderChannel>(["PORTAL", "API", "API", "CSV", "EDI_940"]),
      status,
      createdAt: iso(created),
      updatedAt: iso(created + int(1, 10) * HOUR > 0 ? -HOUR : created + int(1, 10) * HOUR),
      consignee: {
        name,
        phone: `+91 98${int(10, 99)} ${int(100, 999)} ${int(100, 999)}`,
        line1: `${int(2, 220)}, ${pick(streets)}`,
        city,
        postcode,
        lat: lowConfidence ? null : lat + (rand() - 0.5) * 0.04,
        lng: lowConfidence ? null : lng + (rand() - 0.5) * 0.04,
        geocodeConfidence: lowConfidence ? Number((0.3 + rand() * 0.3).toFixed(2)) : Number((0.86 + rand() * 0.13).toFixed(2)),
      },
      warehouseId: status === "DRAFT" ? null : merchant.id === "mer_verde" && i % 3 === 0 ? "wh_pun" : "wh_mum",
      lines,
      total: fixedToString(total),
      prepaid: fixedToString(prepaid),
      paymentMode: isCod ? "COD" : "PREPAID",
      codAmountExpected: fixedToString(isCod ? total - prepaid : 0n),
      codLocked: status !== "DRAFT",
      serviceTier: pick(["STANDARD", "STANDARD", "EXPRESS", "SAME_DAY"] as const),
      riskScore: risk,
      riskFlags,
      holdReason: status === "ON_HOLD" ? "Credit limit exceeded — wallet negative" : undefined,
      addressException: lowConfidence,
      idempotencyKey: `idem-${traceId().slice(0, 12)}`,
      history: [{ at: iso(created), status: "DRAFT", actor: "system:intake" }],
    };
    const path: OrderStatus[] = ["CONFIRMED", "ALLOCATED", "PICKING", "PACKED", "DISPATCHED", "DELIVERED"];
    const idx = path.indexOf(status);
    for (let k = 0; k <= idx; k++) order.history.push({ at: iso(created + (k + 1) * 2 * HOUR), status: path[k], actor: k < 2 ? "system:oms" : pick(actors) });
    if (status === "ON_HOLD" || status === "CANCELLED") order.history.push({ at: iso(created + HOUR), status, actor: "system:risk-engine", note: order.holdReason });
    orders.push(order);
  }

  // Self-serve individual customers book parcels under one retail account.
  merchants.push({ id: "mer_retail", name: "Retail customers (self-serve)", codFeePct: "1.75", creditLimit: "0.00", walletBalance: "0.00", minShelfLifeDays: 0, slaCutoff: "18:00", maxAttempts: 3 });
  {
    const body = `0${companyPrefix}99999`;
    skus.push({ id: "sku_parcel", code: "PARCEL", name: "Customer parcel", gtin: body + gs1CheckDigit(body), merchantId: "mer_retail", abc: "C", tempClass: "AMBIENT", unitCost: "0.00", unitPrice: "0.00", hazmat: false, perishable: false, weightKg: 1 });
  }

  const waves: T.Wave[] = [
    { id: "wave_331", number: "WAVE-331", warehouseId: "wh_mum", method: "WAVE", status: "PICKING", orderIds: orders.filter((o) => o.status === "PICKING").map((o) => o.id), carrierCutoff: iso(5 * HOUR), tasksTotal: 42, tasksDone: 27, hazmatConflict: false, createdAt: iso(-3 * HOUR) },
    { id: "wave_332", number: "WAVE-332", warehouseId: "wh_mum", method: "BATCH", status: "RELEASED", orderIds: orders.filter((o) => o.status === "ALLOCATED").map((o) => o.id), carrierCutoff: iso(7 * HOUR), tasksTotal: 36, tasksDone: 0, hazmatConflict: true, createdAt: iso(-1 * HOUR) },
    { id: "wave_333", number: "WAVE-333", warehouseId: "wh_mum", method: "ZONE", status: "PLANNED", orderIds: orders.filter((o) => o.status === "CONFIRMED").slice(0, 4).map((o) => o.id), carrierCutoff: iso(9 * HOUR), tasksTotal: 18, tasksDone: 0, hazmatConflict: false, createdAt: iso(-20 * 60_000) },
    { id: "wave_334", number: "WAVE-334", warehouseId: "wh_pun", method: "CLUSTER", status: "PLANNED", orderIds: orders.filter((o) => o.status === "CONFIRMED").slice(4).map((o) => o.id), carrierCutoff: iso(6 * HOUR), tasksTotal: 24, tasksDone: 0, hazmatConflict: false, createdAt: iso(-40 * 60_000) },
    { id: "wave_330", number: "WAVE-330", warehouseId: "wh_mum", method: "WAVE", status: "COMPLETE", orderIds: orders.filter((o) => o.status === "PACKED").map((o) => o.id), carrierCutoff: iso(-HOUR), tasksTotal: 51, tasksDone: 51, hazmatConflict: false, createdAt: iso(-8 * HOUR) },
  ];
  for (const w of waves) for (const oid of w.orderIds) orders.find((o) => o.id === oid)!.waveId = w.id;

  const pickTasks: T.PickTask[] = [];
  for (const oid of waves[0].orderIds.concat(waves[1].orderIds)) {
    const o = orders.find((x) => x.id === oid)!;
    o.lines.forEach((l) => {
      const bal = balances.find((b) => b.skuId === l.skuId && b.warehouseId === "wh_mum" && lots.find((lt) => lt.id === b.lotId)?.status === "RELEASED");
      if (!bal) return;
      l.lotId = bal.lotId;
      pickTasks.push({ id: uid("pt"), waveId: o.waveId!, orderId: o.id, binId: bal.binId, skuId: l.skuId, lotId: bal.lotId, qty: l.qty, seq: bins.find((b) => b.id === bal.binId)!.pickSeq, status: o.waveId === "wave_331" && rand() < 0.6 ? "PICKED" : "OPEN" });
    });
  }
  pickTasks.sort((a, b) => a.seq - b.seq);

  const cycleCounts: T.CycleCount[] = balances
    .filter((b) => b.warehouseId === "wh_mum")
    .slice(0, 14)
    .map((b, i) => {
      const sku = skus.find((s) => s.id === b.skuId)!;
      const status = (["SCHEDULED", "SCHEDULED", "SCHEDULED", "PENDING_APPROVAL", "RECOUNT", "MATCHED", "POSTED"] as const)[i % 7];
      const counted = status === "SCHEDULED" ? null : status === "MATCHED" ? b.qtyOnHand : b.qtyOnHand - int(1, 9);
      return {
        id: uid("cc"),
        warehouseId: b.warehouseId,
        binId: b.binId,
        skuId: b.skuId,
        lotId: b.lotId,
        abc: sku.abc,
        status,
        systemQty: b.qtyOnHand,
        countedQty: counted,
        recountQty: status === "PENDING_APPROVAL" ? counted : null,
        countedBy: counted === null ? null : "Sofia Marin",
        approvedBy: status === "POSTED" ? "Daniel Okafor" : null,
        scheduledFor: iso((i % 3) * DAY).slice(0, 10),
      };
    });

  const handlingUnits: T.HandlingUnit[] = [];
  let ssccSerial = 410_000;
  for (const o of orders.filter((x) => ["PACKED", "DISPATCHED", "DELIVERED"].includes(x.status))) {
    handlingUnits.push({ sscc: buildSscc(0, companyPrefix, ssccSerial++), type: "CARTON", parentSscc: null, orderId: o.id, warehouseId: o.warehouseId ?? "wh_mum", createdAt: o.updatedAt, weightKg: Number((0.4 + rand() * 6).toFixed(2)), dims: { l: int(20, 60), w: int(15, 40), h: int(8, 35) } });
  }
  const pallet = buildSscc(1, companyPrefix, ssccSerial++);
  handlingUnits.push({ sscc: pallet, type: "PALLET", parentSscc: null, orderId: null, warehouseId: "wh_mum", createdAt: iso(-2 * HOUR), weightKg: 312.4, dims: { l: 120, w: 100, h: 145 } });
  handlingUnits.slice(0, 6).forEach((h) => (h.parentSscc = pallet));

  const carriers: T.Carrier[] = [
    { id: "car_swift", name: "SwiftLine Freight", scac: "SWFL", modes: ["FTL", "LTL"], otif: 94.2, hazmatCertified: true, coldChainCertified: false, transitDays: 2 },
    { id: "car_polar", name: "PolarChain Logistics", scac: "PLRC", modes: ["FTL", "REEFER"], otif: 96.8, hazmatCertified: false, coldChainCertified: true, transitDays: 2 },
    { id: "car_aero", name: "AeroBridge Cargo", scac: "AERB", modes: ["AIR"], otif: 91.5, hazmatCertified: true, coldChainCertified: true, transitDays: 1 },
    { id: "car_blue", name: "BlueWave Ocean", scac: "BLWV", modes: ["OCEAN_LCL", "OCEAN_FCL"], otif: 88.1, hazmatCertified: true, coldChainCertified: false, transitDays: 18 },
    { id: "car_metro", name: "MetroDash Courier", scac: "MTDC", modes: ["PARCEL"], otif: 92.7, hazmatCertified: false, coldChainCertified: false, transitDays: 1 },
  ];

  const lanes: [string, string, string][] = [
    ["Bhiwandi DC", "Pune FC", "FTL"],
    ["Bhiwandi DC", "Gurugram DC", "FTL"],
    ["Mumbai Air Cargo (BOM)", "Delhi Air Cargo (DEL)", "AIR"],
    ["Nhava Sheva (INNSA)", "Jebel Ali (AEJEA)", "OCEAN_LCL"],
    ["Chakan FC", "Bhiwandi DC", "REEFER"],
  ];
  const shipmentStatuses: T.Shipment["status"][] = ["PLANNED", "PLANNED", "TENDERED", "TENDERED", "ACCEPTED", "IN_TRANSIT", "IN_TRANSIT", "IN_TRANSIT", "DELIVERED", "EXCEPTION"];
  const shipments: T.Shipment[] = [];
  const tenders: T.Tender[] = [];
  const dispatched = orders.filter((o) => ["DISPATCHED", "DELIVERED", "PACKED"].includes(o.status));
  for (let i = 0; i < 14; i++) {
    const [from, to, mode] = lanes[i % lanes.length];
    const status = shipmentStatuses[i % shipmentStatuses.length];
    const carrier = mode === "AIR" ? carriers[2] : mode === "OCEAN_LCL" ? carriers[3] : mode === "REEFER" ? carriers[1] : carriers[i % 2 === 0 ? 0 : 1];
    const hasCarrier = status !== "PLANNED";
    const os = dispatched.slice(i * 2, i * 2 + 2);
    const planned = iso(int(-1, 5) * DAY + int(2, 20) * HOUR);
    const delayHrs = status === "EXCEPTION" ? 30 : i % 4 === 0 ? int(2, 9) : 0;
    const shp: T.Shipment = {
      id: `shp_${i + 1}`,
      number: `SHP-${(77100 + i).toString()}`,
      trackingCode: `NX${(9_400_000 + i * 7919).toString()}IN`,
      orderIds: os.map((o) => o.id),
      merchantId: os[0]?.merchantId ?? merchants[i % merchants.length].id,
      status,
      mode,
      carrierId: hasCarrier ? carrier.id : null,
      vehicleId: null,
      incoterm: mode === "OCEAN_LCL" ? "FOB" : mode === "AIR" ? "CPT" : "DAP",
      origin: from,
      destination: to,
      plannedEta: planned,
      predictedEta: new Date(Date.parse(planned) + delayHrs * HOUR).toISOString(),
      weightKg: mode === "OCEAN_LCL" ? int(800, 4000) : mode === "AIR" ? int(40, 600) : int(1200, 9000),
      hazmat: i % 5 === 1,
      legs: [],
      milestones: [],
      buyCost: money(18000, 90000),
      sellPrice: "0.00",
    };
    shp.sellPrice = fixedToString((toFixed(shp.buyCost) * 118n) / 100n);
    for (const o of os) o.shipmentId = shp.id;
    const legTypes: T.LegType[] = mode === "AIR" ? ["PICKUP", "AIR_MAIN_CARRIAGE", "LAST_MILE"] : mode === "OCEAN_LCL" ? ["PICKUP", "CROSS_DOCK_TRANSFER", "OCEAN_MAIN_CARRIAGE"] : ["PICKUP", "LINEHAUL"];
    shp.legs = legTypes.map((t, k) => ({
      seq: k + 1,
      type: t,
      carrierId: t === "PICKUP" || t === "LAST_MILE" ? "car_metro" : carrier.id,
      mode: t === "AIR_MAIN_CARRIAGE" ? "AIR" : t === "OCEAN_MAIN_CARRIAGE" ? "OCEAN" : "ROAD",
      reference: t === "AIR_MAIN_CARRIAGE" ? `AWB 176-${int(1000, 9999)}${int(1000, 9999)}` : t === "OCEAN_MAIN_CARRIAGE" ? `BOL BLWV${int(100000, 999999)}` : `PRO ${int(10000000, 99999999)}`,
      from: k === 0 ? from : `${legTypes[k - 1].replace(/_/g, " ").toLowerCase()} hand-off`,
      to: k === legTypes.length - 1 ? to : `${t.replace(/_/g, " ").toLowerCase()} terminal`,
      plannedEta: new Date(Date.parse(planned) - (legTypes.length - 1 - k) * 10 * HOUR).toISOString(),
      actualEta: status === "DELIVERED" || (status === "IN_TRANSIT" && k === 0) ? new Date(Date.parse(planned) - (legTypes.length - 1 - k) * 10 * HOUR + delayHrs * HOUR).toISOString() : null,
      status: status === "DELIVERED" ? "COMPLETED" : status === "IN_TRANSIT" ? (k === 0 ? "COMPLETED" : k === 1 ? (delayHrs ? "DELAYED" : "IN_TRANSIT") : "PLANNED") : status === "EXCEPTION" && k === 1 ? "DELAYED" : "PLANNED",
    }));
    if (["IN_TRANSIT", "DELIVERED", "EXCEPTION"].includes(status)) {
      shp.milestones = [
        { at: iso(-30 * HOUR), code: "PICKED_UP", carrierCode: "AF", location: from },
        { at: iso(-22 * HOUR), code: "DEPARTED_ORIGIN", carrierCode: "P1", location: from },
        { at: iso(-6 * HOUR), code: delayHrs ? "DELAYED_WEATHER" : "IN_TRANSIT", carrierCode: delayHrs ? "SD" : "X6", location: "En route" },
      ];
      if (status === "DELIVERED") shp.milestones.push({ at: iso(-HOUR), code: "DELIVERED", carrierCode: "D1", location: to });
    }
    shipments.push(shp);
    if (status !== "PLANNED") {
      const ranked = carriers.filter((c) => c.modes.some((m) => mode.includes(m) || (m === "FTL" && mode === "FTL") || (m === "REEFER" && mode === "REEFER")));
      (ranked.length ? ranked : [carrier]).slice(0, 3).forEach((c, r) => {
        const tStatus: T.Tender["status"] = status === "TENDERED" ? (r === 0 && i % 2 === 1 ? "REJECTED" : r === (i % 2 === 1 ? 1 : 0) ? "PENDING" : "QUEUED") : r === 0 ? "ACCEPTED" : "QUEUED";
        tenders.push({ id: uid("tnd"), shipmentId: shp.id, carrierId: c.id, rank: r + 1, sentAt: iso(-int(2, 10) * HOUR), respondBy: iso(int(1, 4) * HOUR), status: tStatus, ediRef: `204-${int(100000, 999999)}`, quotedCost: money(18000, 90000) });
      });
      const acc = tenders.find((t) => t.shipmentId === shp.id && (t.status === "ACCEPTED" || t.status === "PENDING"));
      if (acc) shp.carrierId = acc.carrierId;
    }
  }

  const dockAppointments: T.DockAppointment[] = Array.from({ length: 10 }, (_, i) => {
    const start = iso((i - 3) * 90 * 60_000);
    const status = (["DEPARTED", "DEPARTED", "AT_DOOR", "AT_GATE", "BOOKED", "BOOKED", "BOOKED", "NO_SHOW", "BOOKED", "BOOKED"] as const)[i];
    return {
      id: uid("dock"),
      warehouseId: i % 4 === 3 ? "wh_pun" : "wh_mum",
      door: `D${String((i % 8) + 1).padStart(2, "0")}`,
      direction: i % 2 === 0 ? "INBOUND" : "OUTBOUND",
      carrierId: carriers[i % 3].id,
      trailer: `MH04-${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(70 + (i % 10))}-${int(1000, 9999)}`,
      slotStart: start,
      slotEnd: new Date(Date.parse(start) + 75 * 60_000).toISOString(),
      gateIn: ["DEPARTED", "AT_DOOR", "AT_GATE"].includes(status) ? new Date(Date.parse(start) - int(5, 40) * 60_000).toISOString() : null,
      gateOut: status === "DEPARTED" ? new Date(Date.parse(start) + int(80, 240) * 60_000).toISOString() : null,
      yardSlot: status === "AT_GATE" ? `Y-${int(1, 30)}` : null,
      status,
    };
  });

  const vrpJobs: T.VrpJob[] = [
    { id: "vrp_901", branchId: "br_mum", createdAt: iso(-14 * HOUR), status: "SOLVED", stops: 486, vehicles: 38, solveSeconds: 24.6, droppedStops: 3, distanceKm: 3920, volumeCapPct: 90, stage2Flags: 2, engine: "VALHALLA" },
    { id: "vrp_902", branchId: "br_mum", createdAt: iso(-2 * HOUR), status: "SOLVED", stops: 212, vehicles: 14, solveSeconds: 9.1, droppedStops: 0, distanceKm: 1408, volumeCapPct: 90, stage2Flags: 0, engine: "OSRM" },
    { id: "vrp_903", branchId: "br_pun", createdAt: iso(-30 * 60_000), status: "SOLVING", stops: 1840, vehicles: 96, solveSeconds: null, droppedStops: 0, distanceKm: null, volumeCapPct: 90, stage2Flags: 0, engine: "VALHALLA" },
  ];

  const drivers: T.Driver[] = [
    { id: "drv_kiran", name: "Kiran Rao", phone: "+91 98200 11223", hubId: "hub_andheri", branchId: "br_mum", hosRemainingMin: 410, floatCap: "25000.00", cashInHand: "18640.00", falseNdrRatio: 0.04, shortCollectRatio: 0.01 },
    { id: "drv_amit", name: "Amit Pawar", phone: "+91 98200 44556", hubId: "hub_andheri", branchId: "br_mum", hosRemainingMin: 95, floatCap: "25000.00", cashInHand: "27150.00", falseNdrRatio: 0.21, shortCollectRatio: 0.06 },
    { id: "drv_neha", name: "Neha Kulkarni", phone: "+91 98200 77889", hubId: "hub_thane", branchId: "br_mum", hosRemainingMin: 320, floatCap: "20000.00", cashInHand: "6420.00", falseNdrRatio: 0.03, shortCollectRatio: 0.0 },
    { id: "drv_sam", name: "Samuel Dias", phone: "+91 98200 99001", hubId: "hub_kothrud", branchId: "br_pun", hosRemainingMin: 280, floatCap: "20000.00", cashInHand: "11280.00", falseNdrRatio: 0.07, shortCollectRatio: 0.02 },
  ];

  const vehicleDefs: [string, string, number, boolean, boolean, T.VehicleStatus, string | null][] = [
    ["MH04-KT-2291", "LCV 1.5t", 1500, false, false, "ON_ROUTE", "drv_kiran"],
    ["MH04-KT-2292", "LCV 1.5t", 1500, false, false, "ON_ROUTE", "drv_amit"],
    ["MH04-RF-7710", "Reefer 3t", 3000, false, true, "ON_ROUTE", "drv_neha"],
    ["MH12-PN-4408", "LCV 1.5t", 1500, false, false, "ON_ROUTE", "drv_sam"],
    ["MH04-HZ-0915", "Hazmat 7t", 7000, true, false, "AVAILABLE", null],
    ["MH04-TR-3302", "Tractor-trailer 25t", 25000, true, false, "INTERLOCKED", null],
    ["MH04-RF-7711", "Reefer 3t", 3000, false, true, "MAINTENANCE", null],
    ["MH12-PN-4409", "2W EV Scooter", 40, false, false, "AVAILABLE", null],
  ];
  const vehicles: T.Vehicle[] = vehicleDefs.map(([plate, cls, payload, hz, reefer, status, driverId], i) => ({
    id: `veh_${i + 1}`,
    plate,
    vin: `MA1${Array.from({ length: 14 }, () => "ABCDEFGHJKLMNPRSTUVWXYZ0123456789"[int(0, 32)]).join("")}`,
    vehicleClass: cls,
    payloadKg: payload,
    tareKg: Math.round(payload * 0.9),
    cargoDims: { l: cls.includes("Tractor") ? 1360 : cls.includes("Scooter") ? 50 : 300, w: cls.includes("Scooter") ? 40 : 180, h: cls.includes("Scooter") ? 45 : 190 },
    hazmatEligible: hz,
    reefer,
    setpointC: reefer ? 4 : null,
    insuranceExpiry: iso(int(-5, 300) * DAY).slice(0, 10),
    fitnessExpiry: iso(int(20, 500) * DAY).slice(0, 10),
    deviceId: `TRC-${int(100000, 999999)}`,
    branchId: plate.startsWith("MH12") ? "br_pun" : "br_mum",
    status,
    odometerKm: int(12000, 240000),
    engineHours: int(800, 9000),
    lat: plate.startsWith("MH12") ? 18.52 + (rand() - 0.5) * 0.1 : 19.1 + (rand() - 0.5) * 0.18,
    lng: plate.startsWith("MH12") ? 73.85 + (rand() - 0.5) * 0.1 : 72.9 + (rand() - 0.5) * 0.15,
    speedKph: status === "ON_ROUTE" ? int(0, 48) : 0,
    heading: int(0, 359),
    tempC: reefer ? (i === 2 ? 9.4 : 3.8) : null,
    fuelPct: int(18, 96),
    lastPingAt: iso(-int(4, 90) * 1000),
    driverId,
  }));

  const dvirs: T.Dvir[] = [
    { id: "dvir_1", vehicleId: "veh_1", driverId: "drv_kiran", type: "PRE_TRIP", submittedAt: iso(-3 * HOUR), defects: [], status: "CLEAR", workOrderId: null, odometerKm: vehicles[0].odometerKm - 40 },
    { id: "dvir_2", vehicleId: "veh_2", driverId: "drv_amit", type: "PRE_TRIP", submittedAt: iso(-3 * HOUR), defects: [{ item: "Wiper blades", severity: "MINOR", note: "Streaking" }], status: "CLEAR", workOrderId: null, odometerKm: vehicles[1].odometerKm - 52 },
    { id: "dvir_3", vehicleId: "veh_6", driverId: "drv_sam", type: "PRE_TRIP", submittedAt: iso(-5 * HOUR), defects: [{ item: "Brakes", severity: "CRITICAL", note: "Air pressure drop on trailer circuit" }], status: "DEFECT_OPEN", workOrderId: "WO-55012", odometerKm: vehicles[5].odometerKm },
    { id: "dvir_4", vehicleId: "veh_3", driverId: "drv_neha", type: "PRE_TRIP", submittedAt: iso(-4 * HOUR), defects: [], status: "CLEAR", workOrderId: null, odometerKm: vehicles[2].odometerKm - 31 },
    { id: "dvir_5", vehicleId: "veh_7", driverId: "drv_neha", type: "POST_TRIP", submittedAt: iso(-20 * HOUR), defects: [{ item: "Reefer unit", severity: "CRITICAL", note: "Compressor not reaching setpoint" }], status: "DEFECT_OPEN", workOrderId: "WO-55007", odometerKm: vehicles[6].odometerKm },
  ];

  const pmSchedules: T.PmSchedule[] = vehicles.flatMap((v, i) => [
    { id: uid("pm"), vehicleId: v.id, service: "Engine oil & filter", basis: "KM" as const, interval: 10000, sinceLast: [9420, 4100, 9800, 2200, 10350, 7600, 5100, 300][i], blocksDispatch: false },
    { id: uid("pm"), vehicleId: v.id, service: "Brake inspection", basis: "DAYS" as const, interval: 90, sinceLast: [40, 88, 61, 12, 93, 70, 15, 5][i], blocksDispatch: true },
    ...(v.reefer ? [{ id: uid("pm"), vehicleId: v.id, service: "Reefer unit service", basis: "HOURS" as const, interval: 1500, sinceLast: i === 2 ? 1390 : 1610, blocksDispatch: true }] : []),
  ]);

  const alerts: T.Alert[] = [
    { id: "al_1", type: "COLD_CHAIN", severity: "critical", vehicleId: "veh_3", branchId: "br_mum", message: "Reefer MH04-RF-7710 at 9.4 °C (setpoint 4 °C, tolerance 2–8 °C) for 14 min — exceeds 10 min grace", at: iso(-12 * 60_000), acknowledged: false },
    { id: "al_2", type: "DVIR_CRITICAL", severity: "critical", vehicleId: "veh_6", branchId: "br_mum", message: "Critical DVIR defect (Brakes) — dispatch interlock applied, WO-55012 opened", at: iso(-5 * HOUR), acknowledged: true },
    { id: "al_3", type: "CORRIDOR_DEVIATION", severity: "serious", vehicleId: "veh_2", branchId: "br_mum", message: "MH04-KT-2292 2.4 km outside planned corridor near Jogeshwari", at: iso(-35 * 60_000), acknowledged: false },
    { id: "al_4", type: "FUEL_ANOMALY", severity: "serious", vehicleId: "veh_4", branchId: "br_pun", message: "Fuel level dropped 22% in 6 min with 0.4 km travelled", at: iso(-2 * HOUR), acknowledged: false },
    { id: "al_5", type: "GEOFENCE_OVERRIDE", severity: "warning", vehicleId: "veh_1", branchId: "br_mum", message: "Stop 4 of RT-MUM-07 completed 412 m from destination (override: 'Gated society, delivered at main gate')", at: iso(-50 * 60_000), acknowledged: false },
    { id: "al_6", type: "HOS", severity: "warning", vehicleId: "veh_2", branchId: "br_mum", message: "Amit Pawar has 95 min legal driving time remaining — excluded from next VRPTW run", at: iso(-15 * 60_000), acknowledged: false },
    { id: "al_7", type: "UNAUTHORIZED_MOVEMENT", severity: "serious", vehicleId: "veh_5", branchId: "br_mum", message: "MH04-HZ-0915 moved 300 m from yard with ignition on outside shift", at: iso(-7 * HOUR), acknowledged: true },
  ];

  const geofences: T.Geofence[] = [
    { id: "gf_1", name: "Bhiwandi DC yard", kind: "POLYGON", radiusM: null, lat: 19.2813, lng: 73.0483, dwellSeconds: 60 },
    { id: "gf_2", name: "Andheri Hub", kind: "RADIAL", radiusM: 150, lat: 19.1197, lng: 72.8468, dwellSeconds: 60 },
    { id: "gf_3", name: "Customer delivery default", kind: "RADIAL", radiusM: 150, lat: 0, lng: 0, dwellSeconds: 60 },
  ];

  // Last-mile routes & stops for today.
  const routes: T.Route[] = [];
  const stops: T.Stop[] = [];
  const ndrs: T.Ndr[] = [];
  const lmOrders = orders.filter((o) => ["DISPATCHED", "DELIVERED"].includes(o.status));
  const routeDefs = [
    { code: "RT-MUM-07", driverId: "drv_kiran", vehicleId: "veh_1", hubId: "hub_andheri", branchId: "br_mum" },
    { code: "RT-MUM-11", driverId: "drv_amit", vehicleId: "veh_2", hubId: "hub_andheri", branchId: "br_mum" },
    { code: "RT-THN-02", driverId: "drv_neha", vehicleId: "veh_3", hubId: "hub_thane", branchId: "br_mum" },
    { code: "RT-PUN-04", driverId: "drv_sam", vehicleId: "veh_4", hubId: "hub_kothrud", branchId: "br_pun" },
  ];
  routeDefs.forEach((rd, r) => {
    const route: T.Route = { id: `rt_${r + 1}`, ...rd, date: DEMO_NOW.slice(0, 10), status: "OUT", stopIds: [], delayedMin: r === 1 ? 42 : r === 3 ? 18 : 0 };
    const n = 8;
    for (let s = 0; s < n; s++) {
      const o = lmOrders[(r * n + s) % lmOrders.length];
      const [, , lat, lng] = cities[(r + s) % cities.length];
      const windowStart = iso((s - 3) * HOUR);
      let status: T.Stop["status"] = s < 3 ? "DELIVERED" : s === 3 ? (r % 2 === 0 ? "NDR_OPEN" : "DELIVERED") : s === 4 && r !== 2 ? "OUT_FOR_DELIVERY" : "OUT_FOR_DELIVERY";
      if (r === 1 && s === 5) status = "NDR_OPEN";
      if (r === 3 && s === 2) status = "PARTIAL";
      const isCod = o.paymentMode === "COD";
      const stop: T.Stop = {
        id: `stp_${r + 1}_${s + 1}`,
        routeId: route.id,
        seq: s + 1,
        orderId: o.id,
        consigneeName: o.consignee.name,
        address: `${o.consignee.line1}, ${o.consignee.city} ${o.consignee.postcode}`,
        lat: lat + (rand() - 0.5) * 0.03,
        lng: lng + (rand() - 0.5) * 0.03,
        windowStart,
        windowEnd: new Date(Date.parse(windowStart) + 2 * HOUR).toISOString(),
        status,
        codAmount: isCod ? o.codAmountExpected : "0.00",
        attempts: status === "NDR_OPEN" ? (r === 1 ? 2 : 1) : status === "DELIVERED" || status === "PARTIAL" ? 1 : 0,
        instructions: pick(["Gate code 4471#", "Call on arrival", "Leave with security only if prepaid", "Ring bell twice", "Office hours 10–6"]),
        evidenceRules: o.merchantId === "mer_apex" ? ["SIGNATURE", "PHOTO", "OTP", "TEMP"] : isCod ? ["SIGNATURE", "PHOTO", "OTP"] : ["SIGNATURE", "PHOTO"],
        epod: null,
        ndrId: null,
        codCollected: null,
      };
      if (status === "DELIVERED" || status === "PARTIAL") {
        const dist = r === 0 && s === 2 ? 412 : int(8, 120);
        stop.epod = {
          signedBy: o.consignee.name.split(" ")[0],
          signatureDataUrl: null,
          photos: int(1, 3),
          otpVerified: isCod,
          tempC: o.merchantId === "mer_apex" ? 4.6 : null,
          lat: stop.lat,
          lng: stop.lng,
          distanceM: dist,
          geofenceOverride: dist > 150 ? "Gated society, delivered at main gate" : null,
          deviceAt: iso(-(4 - s) * HOUR),
          serverAt: iso(-(4 - s) * HOUR + 40_000),
          deliveredQty: status === "PARTIAL" ? 1 : o.lines.reduce((a, l) => a + l.qty, 0),
          rejectedQty: status === "PARTIAL" ? 1 : 0,
          rejectionReason: status === "PARTIAL" ? "DAMAGED_IN_TRANSIT" : null,
        };
        stop.codCollected = isCod ? stop.codAmount : null;
      }
      if (status === "NDR_OPEN") {
        const reason = NDR_REASONS[(r + s) % NDR_REASONS.length];
        const loggedAt = iso(-(r === 1 ? 31 : r * 3 + 1) * HOUR);
        const ndr: T.Ndr = {
          id: `ndr_${r + 1}_${s + 1}`,
          stopId: stop.id,
          orderId: o.id,
          reason,
          loggedAt,
          attempts: stop.attempts,
          status: r === 1 ? "ESCALATED" : "OUTREACH_SENT",
          outreach: [
            { channel: "WHATSAPP", at: new Date(Date.parse(loggedAt) + 3 * 60_000).toISOString(), status: r === 0 ? "READ" : "DELIVERED" },
            { channel: "SMS", at: new Date(Date.parse(loggedAt) + 3 * 60_000).toISOString(), status: "DELIVERED" },
          ],
          rescueToken: `rsq_${traceId().slice(0, 20)}`,
          codValue: stop.codAmount,
          highRisk: isCod && toFixed(stop.codAmount) > toFixed("3000"),
          rescheduledFor: null,
          notes: [],
        };
        stop.ndrId = ndr.id;
        ndrs.push(ndr);
      }
      stops.push(stop);
      route.stopIds.push(stop.id);
    }
    routes.push(route);
  });
  // Older NDRs from previous days for the queue.
  for (let k = 0; k < 6; k++) {
    const o = orders[(k * 7) % orders.length];
    const loggedAt = iso(-(k * 6 + 4) * HOUR);
    ndrs.push({
      id: `ndr_hist_${k}`,
      stopId: "",
      orderId: o.id,
      reason: NDR_REASONS[k % NDR_REASONS.length],
      loggedAt,
      attempts: (k % 3) + 1,
      status: (["RESCHEDULED", "CONSIGNEE_RESPONDED", "RTO_INITIATED", "OUTREACH_SENT", "OPEN", "RESCHEDULED"] as const)[k],
      outreach: k === 4 ? [] : [{ channel: "WHATSAPP", at: new Date(Date.parse(loggedAt) + 4 * 60_000).toISOString(), status: "READ" }],
      rescueToken: `rsq_${traceId().slice(0, 20)}`,
      codValue: o.codAmountExpected,
      highRisk: o.paymentMode === "COD" && toFixed(o.codAmountExpected) > toFixed("3000"),
      rescheduledFor: k === 0 || k === 5 ? iso((k + 1) * 12 * HOUR) : null,
      notes: k === 1 ? ["Consignee shared corrected GPS pin via rescue link"] : [],
    });
  }

  const rmaReasons = ["Damaged on arrival", "Wrong size", "Defective — no power", "Changed mind", "Temperature excursion suspected", "Expired on delivery"];
  const rmaStatuses: T.Rma["status"][] = ["REQUESTED", "REQUESTED", "APPROVED", "RECEIVED_QUARANTINE", "RECEIVED_QUARANTINE", "INSPECTED", "INSPECTED", "DISPOSITIONED", "REJECTED"];
  const delivered = orders.filter((o) => o.status === "DELIVERED");
  const rmas: T.Rma[] = rmaStatuses.map((status, i) => {
    const o = delivered[i % delivered.length];
    const sku = skus.find((s) => s.id === o.lines[0].skuId)!;
    const coldChainBreach = sku.perishable && (i === 4 || i === 6);
    return {
      id: `rma_${i + 1}`,
      number: `RMA-26${(3300 + i).toString()}`,
      orderId: o.id,
      merchantId: o.merchantId,
      warehouseId: "wh_mum",
      status,
      reason: sku.perishable ? rmaReasons[4 + (i % 2)] : rmaReasons[i % 4],
      requestedAt: iso(-(i + 1) * 9 * HOUR),
      lines: [{ skuId: sku.id, qty: 1, serial: sku.perishable ? null : `SN${int(10000000, 99999999)}`, lot: o.lines[0].lotId ? lots.find((l) => l.id === o.lines[0].lotId)?.lotNo ?? null : lots.find((l) => l.skuId === sku.id)?.lotNo ?? null }],
      grade: ["INSPECTED", "DISPOSITIONED"].includes(status) ? (["B", "D", "A"] as const)[i % 3] : null,
      disposition: status === "DISPOSITIONED" ? "RESTOCK" : null,
      perishable: sku.perishable,
      coldChainBreach,
      photos: ["REQUESTED", "APPROVED"].includes(status) ? 0 : int(3, 5),
      scanVerified: !["REQUESTED", "APPROVED"].includes(status),
      mrbEscalated: coldChainBreach && status === "INSPECTED",
      witness: null,
      inspector: ["INSPECTED", "DISPOSITIONED"].includes(status) ? "Daniel Okafor" : null,
      receiver: ["REQUESTED", "APPROVED"].includes(status) ? null : "Arjun Mehta",
      creditIssued: status === "DISPOSITIONED",
    };
  });

  const rateCards: T.RateCard[] = [
    { id: "rc_1", name: "SwiftLine FTL West", kind: "BUY", carrierId: "car_swift", merchantId: null, mode: "ROAD", lane: "MH → MH/GJ", serviceTier: "STANDARD", version: 4, effectiveFrom: "2026-10-01", effectiveTo: null, status: "ACTIVE", divisor: 4000, step: "1.0", minCharge: "450.00", fscPct: "12.5", breaks: [{ minKg: "0", ratePerKg: "14.5000" }, { minKg: "100", ratePerKg: "11.2000" }, { minKg: "500", ratePerKg: "8.9000" }], accessorials: [{ code: "LIFTGATE", amount: "350.00" }, { code: "DETENTION_HR", amount: "600.00" }], currency: "BDT" },
    { id: "rc_1v3", name: "SwiftLine FTL West", kind: "BUY", carrierId: "car_swift", merchantId: null, mode: "ROAD", lane: "MH → MH/GJ", serviceTier: "STANDARD", version: 3, effectiveFrom: "2026-04-01", effectiveTo: "2026-09-30", status: "SUPERSEDED", divisor: 4000, step: "1.0", minCharge: "420.00", fscPct: "11.0", breaks: [{ minKg: "0", ratePerKg: "13.9000" }, { minKg: "100", ratePerKg: "10.8000" }, { minKg: "500", ratePerKg: "8.5000" }], accessorials: [{ code: "LIFTGATE", amount: "300.00" }], currency: "BDT" },
    { id: "rc_2", name: "AeroBridge BOM–DEL GCR", kind: "BUY", carrierId: "car_aero", merchantId: null, mode: "IATA_AIR", lane: "BOM → DEL", serviceTier: "NEXT_FLIGHT", version: 2, effectiveFrom: "2026-11-01", effectiveTo: null, status: "ACTIVE", divisor: 6000, step: "0.5", minCharge: "1800.00", fscPct: "18.0", breaks: [{ minKg: "0", ratePerKg: "92.0000" }, { minKg: "45", ratePerKg: "78.0000" }, { minKg: "100", ratePerKg: "64.0000" }], accessorials: [{ code: "SECURITY_SCREENING", amount: "450.00" }, { code: "HAZMAT_DG", amount: "2500.00" }], currency: "BDT" },
    { id: "rc_3", name: "BlueWave LCL INNSA–AEJEA", kind: "BUY", carrierId: "car_blue", merchantId: null, mode: "OCEAN_LCL", lane: "INNSA → AEJEA", serviceTier: "PORT_TO_PORT", version: 1, effectiveFrom: "2026-09-15", effectiveTo: null, status: "ACTIVE", divisor: 1_000_000, step: "0.01", minCharge: "35.00", fscPct: "6.0", breaks: [{ minKg: "0", ratePerKg: "48.0000" }], accessorials: [{ code: "CFS_HANDLING", amount: "22.00" }], currency: "USD" },
    { id: "rc_4", name: "Lumen Store — Express Courier", kind: "SELL", carrierId: null, merchantId: "mer_lumen", mode: "EXPRESS_AIR", lane: "Metro → Metro", serviceTier: "EXPRESS", version: 5, effectiveFrom: "2026-11-15", effectiveTo: null, status: "ACTIVE", divisor: 5000, step: "0.5", minCharge: "65.00", fscPct: "9.0", breaks: [{ minKg: "0", ratePerKg: "110.0000" }, { minKg: "5", ratePerKg: "84.0000" }], accessorials: [{ code: "COD_HANDLING", amount: "35.00" }, { code: "REATTEMPT", amount: "40.00" }, { code: "RTO", amount: "75.00" }], currency: "BDT" },
    { id: "rc_5", name: "Verde Grocers — Regional Chilled", kind: "SELL", carrierId: null, merchantId: "mer_verde", mode: "REGIONAL_COURIER", lane: "MMR intra-city", serviceTier: "SAME_DAY", version: 2, effectiveFrom: "2026-08-01", effectiveTo: null, status: "ACTIVE", divisor: 3000, step: "0.5", minCharge: "55.00", fscPct: "7.5", breaks: [{ minKg: "0", ratePerKg: "42.0000" }], accessorials: [{ code: "COLD_CHAIN", amount: "60.00" }], currency: "BDT" },
    { id: "rc_6", name: "PolarChain Reefer West (draft)", kind: "BUY", carrierId: "car_polar", merchantId: null, mode: "ROAD", lane: "MH ⇄ KA", serviceTier: "REEFER", version: 3, effectiveFrom: "2027-01-01", effectiveTo: null, status: "DRAFT", divisor: 4000, step: "1.0", minCharge: "900.00", fscPct: "13.0", breaks: [{ minKg: "0", ratePerKg: "19.0000" }, { minKg: "500", ratePerKg: "15.5000" }], accessorials: [{ code: "REEFER_PRECOOL", amount: "1200.00" }], currency: "BDT" },
  ];

  const invoiceScenarios: { queue: T.CarrierInvoice["queue"]; status: T.CarrierInvoice["status"]; delta: string; billedExtraKg: number }[] = [
    { queue: null, status: "AUTO_APPROVED", delta: "2.10", billedExtraKg: 0 },
    { queue: null, status: "PAID", delta: "0.00", billedExtraKg: 0 },
    { queue: "RATE_MISMATCH", status: "EXCEPTION", delta: "1840.00", billedExtraKg: 0 },
    { queue: "DUPLICATE_BILLING", status: "EXCEPTION", delta: "0.00", billedExtraKg: 0 },
    { queue: "UNCONFIRMED_ACCESSORIAL", status: "EXCEPTION", delta: "600.00", billedExtraKg: 0 },
    { queue: "POST_DELIVERY_RECLASSIFICATION", status: "DISPUTED", delta: "2210.00", billedExtraKg: 180 },
    { queue: null, status: "APPROVED_FOR_PAYMENT", delta: "-1.50", billedExtraKg: 0 },
    { queue: "RATE_MISMATCH", status: "EXCEPTION", delta: "312.40", billedExtraKg: 0 },
    { queue: null, status: "AUTO_APPROVED", delta: "4.80", billedExtraKg: 0 },
  ];
  const carrierInvoices: T.CarrierInvoice[] = invoiceScenarios.map((sc, i) => {
    const shp = shipments.filter((s) => s.carrierId)[i % shipments.filter((s) => s.carrierId).length];
    const expected = shp.buyCost;
    const invoiced = fixedToString(toFixed(expected) + toFixed(sc.delta));
    return {
      id: `inv_${i + 1}`,
      carrierId: shp.carrierId!,
      invoiceNumber: sc.queue === "DUPLICATE_BILLING" ? `INV-${shp.carrierId!.slice(4).toUpperCase()}-${(20400 + i - 1).toString()}-R` : `INV-${shp.carrierId!.slice(4).toUpperCase()}-${(20400 + i).toString()}`,
      shipmentId: shp.id,
      source: (["EDI_210", "API", "OCR"] as const)[i % 3],
      receivedAt: iso(-(i + 1) * 7 * HOUR),
      invoiced,
      expected,
      status: sc.status,
      queue: sc.queue,
      evidence: { bol: true, epod: sc.queue !== "UNCONFIRMED_ACCESSORIAL", scaleWeightKg: shp.weightKg, billedWeightKg: shp.weightKg + sc.billedExtraKg },
      lines: [
        { code: "LINEHAUL", invoiced: fixedToString((toFixed(invoiced) * 85n) / 100n), contracted: fixedToString((toFixed(expected) * 85n) / 100n) },
        { code: "FSC", invoiced: fixedToString((toFixed(invoiced) * 15n) / 100n), contracted: fixedToString((toFixed(expected) * 15n) / 100n) },
      ],
      disputeNote: sc.status === "DISPUTED" ? "Billed weight class exceeds verified scale weight (BOL + dimensioner record attached)" : null,
      currency: "BDT",
    };
  });

  const codRecords: T.CodRecord[] = routes.map((r, i) => {
    const expected = stops.filter((s) => s.routeId === r.id && s.codCollected).reduce((a, s) => a + toFixed(s.codAmount), 0n);
    const short = i === 1 ? toFixed("500") : 0n;
    const status = (["CAPTURED", "ROUTE_CLOSED", "HUB_HANDED_OVER", "CAPTURED"] as const)[i];
    return {
      id: `cod_${r.id}`,
      routeId: r.id,
      driverId: r.driverId,
      hubId: r.hubId,
      date: r.date,
      expected: fixedToString(expected),
      collected: fixedToString(expected - short),
      status,
      denominations: {},
      deltas: short ? [{ reason: "SHORT_COLLECTION_DISPUTED", amount: "-500.00" }] : [],
      depositSlipId: null,
      handoverBy: status === "HUB_HANDED_OVER" ? "Tomás Rivera" : null,
      discrepancyPhoto: short > 0n,
    };
  });
  // Historic COD days further along the pipeline.
  const histStatuses = ["BANK_DEPOSITED", "BANK_MATCHED", "SETTLED", "SETTLED", "BANK_MATCHED"] as const;
  histStatuses.forEach((st, k) => {
    const amt = money(8000, 32000);
    codRecords.push({ id: `cod_hist_${k}`, routeId: `rt_h${k}`, driverId: drivers[k % 3].id, hubId: k % 2 ? "hub_thane" : "hub_andheri", date: iso(-(k + 1) * DAY).slice(0, 10), expected: amt, collected: amt, status: st, denominations: { 500: 12, 200: 8 }, deltas: [], depositSlipId: `dep_${k}`, handoverBy: "Tomás Rivera", discrepancyPhoto: false });
  });
  const depositSlips: T.DepositSlip[] = histStatuses.map((st, k) => {
    const c = codRecords.find((x) => x.id === `cod_hist_${k}`)!;
    return { id: `dep_${k}`, hubId: c.hubId, createdAt: iso(-(k + 1) * DAY + 8 * HOUR), amount: c.collected, codIds: [c.id], bankRef: st === "BANK_DEPOSITED" ? null : `UTR${int(100000000, 999999999)}`, bankAmount: st === "BANK_DEPOSITED" ? null : c.collected, status: st === "BANK_DEPOSITED" ? "DEPOSITED" : "MATCHED", createdBy: "Tomás Rivera", matchedBy: st === "BANK_DEPOSITED" ? null : "Hannah Brooks" };
  });

  const settlements: T.Settlement[] = merchants.flatMap((m, i) =>
    [0, 1, 2].map((k) => {
      const gross = money(40000, 220000);
      const s = { gross, deliveryFees: money(4000, 16000), codFees: fixedToString((toFixed(gross) * toFixed(m.codFeePct)) / toFixed("100")), rtoFees: money(0, 3500), wht: fixedToString((toFixed(gross) * 1n) / 100n), clawbacks: k === 0 && i === 0 ? "1899.00" : "0.00" };
      return {
        id: `stl_${m.id}_${k}`,
        merchantId: m.id,
        cycle: m.id === "mer_verde" ? "T+1" : "T+2",
        periodEnd: iso(-(k + 1) * DAY).slice(0, 10),
        payoutDate: iso(-(k + 1) * DAY + (m.id === "mer_verde" ? 1 : 2) * DAY).slice(0, 10),
        ...s,
        net: settlementNet(s),
        status: k === 0 ? "DRAFT" : k === 1 ? "APPROVED" : "PAID",
      } satisfies T.Settlement;
    }),
  );

  const fraudSignals: T.FraudSignal[] = [
    { id: "fr_1", subjectType: "DRIVER", subjectId: "drv_amit", name: "Amit Pawar", score: 78, reason: "False-NDR ratio 21% (hub median 5%); 6% short collections over 14 days; cash-in-hand above float cap" },
    { id: "fr_2", subjectType: "CASHIER", subjectId: "usr_cashier_2", name: "Thane Hub cashier (shift B)", score: 54, reason: "3 deposit discrepancies in 10 days (৳200–৳1,100)" },
    { id: "fr_3", subjectType: "MERCHANT", subjectId: "mer_kinetic", name: "Kinetic Sports", score: 61, reason: "RTO rate spiked 9% → 23% week-on-week; refund requests clustered on 2 pincodes" },
    { id: "fr_4", subjectType: "DRIVER", subjectId: "drv_sam", name: "Samuel Dias", score: 32, reason: "Elevated partial deliveries on chilled SKUs" },
  ];

  const auditTables = ["rbac_user_role_assignment", "wms_inventory_ledger_entry", "fin_rate_card", "fin_cod_transaction", "lmd_epod_record", "rbac_scoped_permission", "fin_freight_invoice_audit", "orders", "notification_templates"];
  const auditEvents: T.AuditEvent[] = Array.from({ length: 40 }, (_, i) => {
    const table = auditTables[i % auditTables.length];
    const tier: 1 | 2 = ["orders", "notification_templates"].includes(table) ? 2 : 1;
    const action = (["UPDATE", "INSERT", "UPDATE", "READ", "INSERT", "ROLE_SWITCH", "EXPORT", "LOGIN"] as const)[i % 8];
    const actor = pick(["Morgan Ellis", "Daniel Okafor", "Hannah Brooks", "Tomás Rivera", "Kiran Rao", "system:celery", "Lena Fischer"]);
    const summaries: Record<string, string> = {
      rbac_user_role_assignment: "Assigned role warehouse_manager to user Sofia Marin — rejected 409 (SSD ⊥ inventory_controller)",
      wms_inventory_ledger_entry: "Posted PICK 12 × SKU-10017 bin A-01-R2-B05-L3 → tote T-418",
      fin_rate_card: "Rate card SwiftLine FTL West v4 activated (v3 superseded)",
      fin_cod_transaction: "COD RT-MUM-11 route-close: expected ৳18,450.00, collected ৳17,950.00 (delta categorised)",
      lmd_epod_record: "ePOD captured stop 4 RT-MUM-07 — geofence override (412 m)",
      rbac_scoped_permission: "Policy 'CS read orders' constraints updated: + {\"status__in\": [\"CONFIRMED\",\"DISPATCHED\"]}",
      fin_freight_invoice_audit: "Invoice INV-SWIFT-20402 routed to RATE_MISMATCH (variance ৳1,840.00 > ৳5.00)",
      orders: "Draft order SO-2648107 address corrected via NDR rescue link",
      notification_templates: "Template ndr_rescue_whatsapp v7 published",
    };
    return {
      id: `aud_${i}`,
      at: iso(-i * 37 * 60_000),
      actor,
      activeRole: pick(["tenant_admin", "warehouse_manager", "freight_cod_auditor", "hub_cashier", "delivery_driver", "fleet_dispatch_manager"]),
      tier,
      table,
      action,
      objectId: uid("obj"),
      summary: action === "ROLE_SWITCH" ? "Session role switched fleet_dispatch_manager → cs_ndr_agent (DSD)" : action === "LOGIN" ? "Login with TOTP MFA, new token family issued" : action === "EXPORT" ? "PII export: NDR queue CSV (24h presigned URL)" : action === "READ" ? "Read consignee PII for order SO-2648122" : summaries[table],
      ip: `10.${int(0, 40)}.${int(0, 255)}.${int(1, 254)}`,
      traceId: traceId(),
    };
  });

  const jitGrants: T.JitGrant[] = [
    { id: "jit_1", requesterId: "usr_director", role: "tenant_admin", justification: "Provision emergency SSD exception review for Pune go-live", validFrom: iso(-HOUR), validUntil: iso(3 * HOUR), status: "ACTIVE", approvals: ["Morgan Ellis", "Avery Quinn"] },
    { id: "jit_2", requesterId: "usr_whmgr", role: "regional_ops_director", justification: "Approve high-value variance on cycle count CC-1182 while director is travelling", validFrom: iso(HOUR), validUntil: iso(9 * HOUR), status: "PENDING", approvals: ["Morgan Ellis"] },
    { id: "jit_3", requesterId: "usr_dispatch", role: "fleet_dispatch_manager", justification: "Weekend dispatch cover for Pune branch", validFrom: iso(-3 * DAY), validUntil: iso(-2 * DAY), status: "EXPIRED", approvals: ["Riya Kapoor", "Morgan Ellis"] },
  ];

  const notifications: T.Notification[] = [
    { id: "nt_1", channel: "WHATSAPP", template: "ndr_rescue_whatsapp", templateVersion: 7, recipient: "+91 98•• ••• 412", at: iso(-40 * 60_000), status: "DELIVERED" },
    { id: "nt_2", channel: "SMS", template: "cod_otp", templateVersion: 3, recipient: "+91 98•• ••• 090", at: iso(-25 * 60_000), status: "DELIVERED" },
    { id: "nt_3", channel: "WEB_PUSH", template: "cold_chain_excursion", templateVersion: 2, recipient: "Lena Fischer", at: iso(-12 * 60_000), status: "SENT" },
    { id: "nt_4", channel: "WEBHOOK", template: "shipment.milestone", templateVersion: 4, recipient: "https://hooks.lumenstore.example/nx", at: iso(-9 * 60_000), status: "FAILED" },
    { id: "nt_5", channel: "EMAIL", template: "settlement_statement", templateVersion: 5, recipient: "finance@verde.example", at: iso(-3 * HOUR), status: "DELIVERED" },
    { id: "nt_6", channel: "SMS", template: "predispatch_cod_confirm", templateVersion: 2, recipient: "+91 99•• ••• 771", at: iso(-2 * HOUR), status: "OPTED_OUT" },
  ];

  const kpis: T.KpiDay[] = Array.from({ length: 30 }, (_, d) => {
    const day = iso(-(29 - d) * DAY).slice(0, 10);
    const wobble = Math.sin(d / 3) * 0.8;
    return {
      date: day,
      ordersShipped: int(1100, 1700) + d * 6,
      otif: Number((92 + wobble + rand() * 2.4 + d * 0.04).toFixed(1)),
      otd: Number((95 + wobble * 0.7 + rand() * 2 + d * 0.03).toFixed(1)),
      perfectOrder: Number((88 + wobble + rand() * 3).toFixed(1)),
      fillRate: Number((96.5 + rand() * 2.5).toFixed(1)),
      invAccuracy: Number((98.2 + rand() * 1.4).toFixed(2)),
      pickAccuracy: Number((99.1 + rand() * 0.8).toFixed(2)),
      dockToStockHrs: Number((5.5 - d * 0.04 + rand() * 1.8).toFixed(1)),
      ndrRescue: Number((31 + d * 0.45 + rand() * 6).toFixed(1)),
      freightBillAccuracy: Number((93 + rand() * 4).toFixed(1)),
      codMatchRate: Number((97.5 + rand() * 2.2).toFixed(1)),
    };
  });

  // Sanity: verify one rating quote compiles with seeded card.
  void rateQuote({ chargeable: chargeableWeight({ mode: "ROAD", lengthCm: "120", widthCm: "100", heightCm: "145", grossKg: "312.4", pieces: 1 }).chargeable, breaks: rateCards[0].breaks, minCharge: rateCards[0].minCharge, fscPct: rateCards[0].fscPct, accessorials: [] });

  return {
    regions,
    warehouses,
    hubs,
    zones,
    bins,
    merchants,
    skus,
    lots,
    balances,
    ledger,
    orders,
    waves,
    pickTasks,
    cycleCounts,
    handlingUnits,
    ssccNextSerial: ssccSerial,
    gs1CompanyPrefix: companyPrefix,
    carriers,
    shipments,
    tenders,
    dockAppointments,
    vrpJobs,
    drivers,
    vehicles,
    dvirs,
    pmSchedules,
    alerts,
    geofences,
    routes,
    stops,
    ndrs,
    rmas,
    rateCards,
    carrierInvoices,
    codRecords,
    depositSlips,
    settlements,
    fraudSignals,
    auditEvents,
    jitGrants,
    notifications,
    kpis,
    customers: [] as T.Customer[],
    bookings: [] as T.Booking[],
    idempotency: new Map<string, { at: string; result: unknown }>(),
  };
}

export type Db = ReturnType<typeof buildSeed>;
