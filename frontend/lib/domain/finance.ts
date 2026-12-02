import { fAbs, fMin, fMul, fSub, fixedToString, toFixed } from "./rating";

/** FR-FIN-004 exception queues. */
export const AUDIT_QUEUES = [
  "RATE_MISMATCH",
  "DUPLICATE_BILLING",
  "UNCONFIRMED_ACCESSORIAL",
  "POST_DELIVERY_RECLASSIFICATION",
] as const;
export type AuditQueue = (typeof AUDIT_QUEUES)[number];

export type ToleranceRule = { absolute: string; percent: string };

/** Illustrative default: variance ≤ min($5.00, 1.0%) auto-approves. */
export const DEFAULT_TOLERANCE: ToleranceRule = { absolute: "5.00", percent: "1.0" };

export function withinTolerance(
  invoiced: string,
  expected: string,
  rule: ToleranceRule = DEFAULT_TOLERANCE,
): { variance: string; threshold: string; pass: boolean } {
  const inv = toFixed(invoiced);
  const exp = toFixed(expected);
  const variance = fSub(inv, exp);
  const pctLimit = fMul(exp, toFixed(rule.percent)) / 100n;
  const threshold = fMin(toFixed(rule.absolute), fAbs(pctLimit));
  return {
    variance: fixedToString(variance),
    threshold: fixedToString(threshold),
    pass: fAbs(variance) <= threshold,
  };
}

/** FR-FIN-007 settlement statement lines. */
export function settlementNet(lines: { gross: string; deliveryFees: string; codFees: string; rtoFees: string; wht: string; clawbacks: string }): string {
  const v =
    toFixed(lines.gross) -
    toFixed(lines.deliveryFees) -
    toFixed(lines.codFees) -
    toFixed(lines.rtoFees) -
    toFixed(lines.wht) -
    toFixed(lines.clawbacks);
  return fixedToString(v);
}

export const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10] as const;

export function denominationTotal(counts: Partial<Record<number, number>>): number {
  return DENOMINATIONS.reduce((sum, d) => sum + d * (counts[d] ?? 0), 0);
}
