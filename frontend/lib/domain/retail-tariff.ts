import { chargeableWeight, fAdd, fMax, fMul, fixedToString, rateQuote, toFixed, type QuoteLine } from "./rating";

/**
 * Self-serve parcel tariff for individual customers (shipper sell rates).
 * Pure + decimal-safe (FR-FIN-002): the browser uses it for the live quote and
 * the server recomputes it on booking — the client price is never trusted.
 */

export const PARCEL_SERVICES = {
  STANDARD: { label: "Standard", eta: "3–5 days", days: 4, divisor: 5000, minCharge: "60.00", breaks: [{ minKg: "0", ratePerKg: "48.0000" }, { minKg: "5", ratePerKg: "38.0000" }, { minKg: "20", ratePerKg: "30.0000" }] },
  EXPRESS: { label: "Express", eta: "1–2 days", days: 2, divisor: 5000, minCharge: "110.00", breaks: [{ minKg: "0", ratePerKg: "92.0000" }, { minKg: "5", ratePerKg: "74.0000" }, { minKg: "20", ratePerKg: "60.0000" }] },
  SAME_DAY: { label: "Same day (same city)", eta: "Today, by 9 pm", days: 0, divisor: 5000, minCharge: "180.00", breaks: [{ minKg: "0", ratePerKg: "140.0000" }, { minKg: "5", ratePerKg: "110.0000" }] },
} as const;
export type ParcelService = keyof typeof PARCEL_SERVICES;

export const PARCEL_LIMITS = { maxKg: 70, maxSideCm: 150, maxPieces: 10, maxDeclared: 200_000, maxCod: 50_000 };

export const FUEL_SURCHARGE_PCT = "8.5";
export const GST_PCT = "18";

export type ParcelQuoteInput = {
  service: ParcelService;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  weightKg: string;
  pieces: number;
  declaredValue: string;
  fragile: boolean;
  payment: "PAY_AT_PICKUP" | "COD";
  codAmount: string;
};

export type ParcelQuote = {
  chargeableKg: string;
  volumetricKg: string;
  actualKg: string;
  basis: "ACTUAL" | "VOLUMETRIC";
  lines: QuoteLine[];
  subtotal: string;
  gst: string;
  total: string;
};

const dec = (v: string) => (/^\d+(\.\d+)?$/.test(v.trim()) ? v.trim() : "0");

export function quoteParcel(i: ParcelQuoteInput): ParcelQuote {
  const svc = PARCEL_SERVICES[i.service];
  const cw = chargeableWeight({
    mode: "ROAD",
    lengthCm: dec(i.lengthCm),
    widthCm: dec(i.widthCm),
    heightCm: dec(i.heightCm),
    grossKg: dec(i.weightKg),
    pieces: Math.max(1, i.pieces),
    divisor: svc.divisor,
    step: "0.5",
  });
  const accessorials: { code: string; amount: string }[] = [];
  if (i.fragile) accessorials.push({ code: "Fragile handling", amount: "40.00" });
  const declared = toFixed(dec(i.declaredValue));
  // Transit cover: 0.5% of declared value above ৳5,000.
  if (declared > toFixed("5000")) accessorials.push({ code: "Transit cover (0.5%)", amount: fixedToString(fMul(declared, toFixed("0.005"))) });
  if (i.payment === "COD") {
    const cod = toFixed(dec(i.codAmount));
    accessorials.push({ code: "COD handling (1.75%, min ৳35)", amount: fixedToString(fMax(fMul(cod, toFixed("0.0175")), toFixed("35"))) });
  }
  const q = rateQuote({ chargeable: cw.chargeable, breaks: [...svc.breaks], minCharge: svc.minCharge, fscPct: FUEL_SURCHARGE_PCT, accessorials });
  const subtotal = toFixed(q.total);
  const gst = fMul(subtotal, toFixed(GST_PCT)) / 100n;
  return {
    chargeableKg: cw.chargeable,
    volumetricKg: cw.volumetric,
    actualKg: cw.actual,
    basis: cw.basis,
    lines: q.lines,
    subtotal: fixedToString(subtotal),
    gst: fixedToString(gst),
    total: fixedToString(fAdd(subtotal, gst)),
  };
}
