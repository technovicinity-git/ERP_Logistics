/**
 * Multimodal rating engine helpers — SRS §3.7, FR-FIN-001/002.
 *
 * FR-FIN-002 bans IEEE-754 floats for money. All monetary/weight math here uses
 * scaled bigint "fixed(4)" arithmetic (NUMERIC(18,4) equivalent). Values cross
 * the wire as decimal strings, matching DRF Decimal serialization.
 */

const SCALE = 10_000n;

export type Fixed = bigint; // value × 10^4

export function toFixed(v: string | number): Fixed {
  const s = typeof v === "number" ? v.toString() : v.trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`Not a decimal: ${s}`);
  const neg = s.startsWith("-");
  const [int, frac = ""] = s.replace("-", "").split(".");
  // Round half-up at the 5th decimal.
  const frac5 = (frac + "00000").slice(0, 5);
  let n = BigInt(int) * SCALE + BigInt(frac5.slice(0, 4));
  if (Number(frac5[4]) >= 5) n += 1n;
  return neg ? -n : n;
}

export function fixedToString(v: Fixed, dp = 2): string {
  const neg = v < 0n;
  const abs = neg ? -v : v;
  // Round half-up to dp.
  const div = 10n ** BigInt(4 - dp);
  const rounded = dp < 4 ? (abs + div / 2n) / div : abs;
  const base = 10n ** BigInt(dp);
  const int = rounded / base;
  const frac = (rounded % base).toString().padStart(dp, "0");
  return `${neg ? "-" : ""}${int}${dp > 0 ? "." + frac : ""}`;
}

export const fAdd = (...v: Fixed[]): Fixed => v.reduce((a, b) => a + b, 0n);
export const fSub = (a: Fixed, b: Fixed): Fixed => a - b;
export const fMul = (a: Fixed, b: Fixed): Fixed => (a * b) / SCALE;
export const fDiv = (a: Fixed, b: Fixed): Fixed => (a * SCALE) / b;
export const fMax = (a: Fixed, b: Fixed): Fixed => (a > b ? a : b);
export const fMin = (a: Fixed, b: Fixed): Fixed => (a < b ? a : b);
export const fAbs = (a: Fixed): Fixed => (a < 0n ? -a : a);

/** Round up to the next multiple of `step` (e.g. 0.5 kg). */
export function fCeilStep(v: Fixed, step: Fixed): Fixed {
  if (step <= 0n) return v;
  const q = v / step;
  return (v % step === 0n ? q : q + 1n) * step;
}

export type FreightMode = "IATA_AIR" | "EXPRESS_AIR" | "ROAD" | "REGIONAL_COURIER" | "OCEAN_LCL";

export const MODE_DEFAULTS: Record<FreightMode, { label: string; divisor: number; step: string; basis: string }> = {
  IATA_AIR: { label: "IATA Air Freight", divisor: 6000, step: "0.5", basis: "max(actual kg, volumetric kg)" },
  EXPRESS_AIR: { label: "Express Air (integrator)", divisor: 5000, step: "0.5", basis: "max(actual kg, volumetric kg)" },
  ROAD: { label: "Road / standard courier", divisor: 4000, step: "1.0", basis: "max(actual kg, volumetric kg)" },
  REGIONAL_COURIER: { label: "Regional courier", divisor: 3000, step: "0.5", basis: "max(actual kg, volumetric kg)" },
  OCEAN_LCL: { label: "Ocean LCL (W/M)", divisor: 1_000_000, step: "0.01", basis: "max(CBM, metric tonnes)" },
};

export type ChargeableInput = {
  mode: FreightMode;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  grossKg: string;
  pieces: number;
  divisor?: number;
  step?: string;
};

export type ChargeableResult = {
  volumetric: string;
  actual: string;
  chargeable: string;
  unit: "kg" | "W/M t";
  basis: "ACTUAL" | "VOLUMETRIC";
  cbm: string;
  formula: string;
};

/**
 * W_vol = (L × W × H) / D per piece; W_charge = ceil_step(max(W_actual, W_vol)).
 * Ocean LCL: chargeable freight tonnes = max(CBM, gross kg / 1000).
 */
export function chargeableWeight(i: ChargeableInput): ChargeableResult {
  const d = MODE_DEFAULTS[i.mode];
  const divisor = BigInt(i.divisor ?? d.divisor);
  const pieces = BigInt(Math.max(1, i.pieces));
  const L = toFixed(i.lengthCm);
  const W = toFixed(i.widthCm);
  const H = toFixed(i.heightCm);
  const volumeCm3 = fMul(fMul(L, W), H) * pieces; // fixed(4) cm³
  const cbm = volumeCm3 / 1_000_000n;
  const actual = toFixed(i.grossKg) * pieces;
  const step = toFixed(i.step ?? d.step);

  if (i.mode === "OCEAN_LCL") {
    const tonnes = actual / 1000n;
    const chargeable = fCeilStep(fMax(cbm, tonnes), step);
    return {
      volumetric: fixedToString(cbm, 3),
      actual: fixedToString(tonnes, 3),
      chargeable: fixedToString(chargeable, 2),
      unit: "W/M t",
      basis: cbm >= tonnes ? "VOLUMETRIC" : "ACTUAL",
      cbm: fixedToString(cbm, 3),
      formula: `max(${fixedToString(cbm, 3)} CBM, ${fixedToString(tonnes, 3)} t) → ${fixedToString(chargeable, 2)} W/M`,
    };
  }

  const volumetric = volumeCm3 / divisor;
  const chargeable = fCeilStep(fMax(actual, volumetric), step);
  return {
    volumetric: fixedToString(volumetric, 2),
    actual: fixedToString(actual, 2),
    chargeable: fixedToString(chargeable, 2),
    unit: "kg",
    basis: volumetric > actual ? "VOLUMETRIC" : "ACTUAL",
    cbm: fixedToString(cbm, 3),
    formula: `(${i.lengthCm}×${i.widthCm}×${i.heightCm} cm × ${i.pieces}) / ${divisor} = ${fixedToString(volumetric, 2)} kg vol; max with ${fixedToString(actual, 2)} kg actual, ceil to ${fixedToString(step, 2)}`,
  };
}

export type RateBreak = { minKg: string; ratePerKg: string };

export type QuoteInput = {
  chargeable: string;
  breaks: RateBreak[];
  minCharge: string;
  fscPct: string;
  accessorials: { code: string; amount: string }[];
};

export type QuoteLine = { label: string; amount: string };

export function rateQuote(q: QuoteInput): { lines: QuoteLine[]; total: string } {
  const cw = toFixed(q.chargeable);
  const sorted = [...q.breaks].sort((a, b) => (toFixed(a.minKg) < toFixed(b.minKg) ? -1 : 1));
  let rate = toFixed(sorted[0]?.ratePerKg ?? "0");
  for (const b of sorted) if (cw >= toFixed(b.minKg)) rate = toFixed(b.ratePerKg);
  const linehaul = fMax(fMul(cw, rate), toFixed(q.minCharge));
  const fsc = fMul(linehaul, toFixed(q.fscPct)) / 100n;
  const acc = q.accessorials.map((a) => ({ label: a.code, amount: toFixed(a.amount) }));
  const total = fAdd(linehaul, fsc, ...acc.map((a) => a.amount));
  return {
    lines: [
      { label: `Linehaul (${q.chargeable} kg × ${fixedToString(rate, 4)})`, amount: fixedToString(linehaul) },
      { label: `Fuel surcharge (${q.fscPct}%)`, amount: fixedToString(fsc) },
      ...acc.map((a) => ({ label: a.label, amount: fixedToString(a.amount) })),
    ],
    total: fixedToString(total),
  };
}
