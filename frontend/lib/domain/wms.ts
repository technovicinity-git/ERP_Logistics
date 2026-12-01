import type { Abc, Bin, Lot, Sku, StockBalance, TempClass } from "@/lib/data/types";

export type RotationPolicy = "FIFO" | "FEFO" | "LIFO";

/** Default rotation per SKU: perishables FEFO, everything else FIFO (FR-WMS-007). */
export function policyFor(sku: Sku): RotationPolicy {
  return sku.perishable ? "FEFO" : "FIFO";
}

/**
 * FR-WMS-007 lot ordering. FIFO = ascending receipt (tie-break id), FEFO =
 * ascending expiry excluding lots below min remaining shelf life, LIFO only
 * permitted in bulk/aggregate zones (caller must enforce).
 */
export function rankLots(lots: Lot[], policy: RotationPolicy, todayIso: string, minShelfLifeDays = 0): Lot[] {
  const today = Date.parse(todayIso);
  const eligible = lots.filter((l) => {
    if (l.status !== "RELEASED") return false;
    if (policy !== "FEFO" || !l.expiry) return true;
    const days = (Date.parse(l.expiry) - today) / 86_400_000;
    return days >= minShelfLifeDays;
  });
  const cmp = {
    FIFO: (a: Lot, b: Lot) => a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id),
    LIFO: (a: Lot, b: Lot) => b.receivedAt.localeCompare(a.receivedAt) || a.id.localeCompare(b.id),
    FEFO: (a: Lot, b: Lot) => (a.expiry ?? "9999").localeCompare(b.expiry ?? "9999") || a.receivedAt.localeCompare(b.receivedAt),
  }[policy];
  return eligible.sort(cmp);
}

const ZONE_FOR_TEMP: Partial<Record<TempClass, string>> = { CHILLED: "C", FROZEN: "F", HAZMAT: "H" };

/**
 * FR-WMS-006 directed put-away: candidate bins in the right temperature/hazmat
 * zone, enough remaining weight & volume, A-class SKUs nearest the pick face,
 * and preference for a bin that already holds the same lot.
 */
export function recommendBins(sku: Sku, qty: number, bins: Bin[], zoneCodeOf: (b: Bin) => string, existing: StockBalance[], lotId?: string) {
  const requiredZone = ZONE_FOR_TEMP[sku.tempClass];
  const addKg = sku.weightKg * qty;
  const addM3 = 0.004 * qty;
  return bins
    .filter((b) => {
      const z = zoneCodeOf(b);
      if (requiredZone) return z === requiredZone;
      return z === "A" || z === "B";
    })
    .map((b) => {
      const freeKg = b.capacityKg - b.usedKg;
      const freeM3 = b.capacityM3 - b.usedM3;
      const fits = freeKg >= addKg && freeM3 >= addM3;
      const sameLot = existing.some((e) => e.binId === b.id && e.lotId === lotId);
      const velocityFit = abcZoneScore(sku.abc, zoneCodeOf(b), b.pickSeq);
      const score = (fits ? 100 : -1000) + (sameLot ? 40 : 0) + velocityFit + Math.min(freeKg / 50, 20);
      return { bin: b, fits, sameLot, freeKg: Math.round(freeKg), freeM3: Number(freeM3.toFixed(2)), score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

function abcZoneScore(abc: Abc, zone: string, pickSeq: number): number {
  if (abc === "A") return zone === "A" ? 30 - Math.min(pickSeq, 30) * 0.5 : 0;
  if (abc === "B") return zone === "B" ? 15 : 5;
  return zone === "B" ? 10 : 0;
}

/** FR-WMS-011 cycle-count cadence (days) by ABC class. */
export const COUNT_CADENCE_DAYS: Record<Abc, number> = { A: 30, B: 90, C: 180 };

/** Variance needing Warehouse Manager approval: |Δ| > 2 units or > 2% of system qty. */
export function varianceNeedsApproval(system: number, counted: number): boolean {
  const d = Math.abs(counted - system);
  return d > 2 || (system > 0 && d / system > 0.02);
}

// ---------- GS1-128 (Code 128 subset C + FNC1) barcode encoding ----------
// Bar/space module widths for Code 128 values 0–106 (106 = stop, 7 elements).
const C128 = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112"
).split(" ");

const START_C = 105;
const FNC1 = 102;
const STOP = 106;

/** Encode an all-numeric GS1 element string (even length) as GS1-128 module widths. */
export function encodeGs1128(digits: string): number[] {
  if (!/^\d+$/.test(digits) || digits.length % 2) throw new Error("Subset C requires an even number of digits");
  const values = [START_C, FNC1];
  for (let i = 0; i < digits.length; i += 2) values.push(Number(digits.slice(i, i + 2)));
  const checksum = values.reduce((sum, v, i) => sum + v * (i === 0 ? 1 : i), 0) % 103;
  values.push(checksum, STOP);
  return values.flatMap((v) => C128[v].split("").map(Number));
}
