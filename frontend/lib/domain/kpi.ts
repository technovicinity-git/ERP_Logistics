import type { KpiDay } from "@/lib/data/types";

/** Canonical KPI catalogue — FR-ANA-001. Formulas shown verbatim in the UI. */
export type KpiKey = Exclude<keyof KpiDay, "date">;

export const KPI_DEFS: Record<KpiKey, { label: string; unit: string; higherIsBetter: boolean; formula: string; benchmark?: string }> = {
  ordersShipped: { label: "Orders shipped", unit: "", higherIsBetter: true, formula: "count(orders dispatched in window)" },
  otif: { label: "OTIF", unit: "%", higherIsBetter: true, formula: "orders delivered on time AND in full ÷ orders delivered × 100" },
  otd: { label: "On-time delivery", unit: "%", higherIsBetter: true, formula: "orders delivered by promised date ÷ orders delivered × 100" },
  perfectOrder: { label: "Perfect order rate", unit: "%", higherIsBetter: true, formula: "on-time × in-full × damage-free × correct-docs" },
  fillRate: { label: "Order / line fill rate", unit: "%", higherIsBetter: true, formula: "lines shipped complete ÷ lines ordered × 100" },
  invAccuracy: { label: "Inventory record accuracy", unit: "%", higherIsBetter: true, formula: "bins with system qty = counted qty ÷ bins counted × 100", benchmark: "97–99%+ typical" },
  pickAccuracy: { label: "Picking accuracy", unit: "%", higherIsBetter: true, formula: "(lines picked − mispicks) ÷ lines picked × 100", benchmark: "99% benchmark · 99.9% world-class (WERC)" },
  dockToStockHrs: { label: "Dock-to-stock", unit: " h", higherIsBetter: false, formula: "avg(put-away confirmed − gate-in) per receipt" },
  ndrRescue: { label: "NDR rescue rate", unit: "%", higherIsBetter: true, formula: "NDRs delivered on re-attempt ÷ NDRs raised × 100", benchmark: "20–30% avg · 50–65% world-class" },
  freightBillAccuracy: { label: "Freight bill accuracy", unit: "%", higherIsBetter: true, formula: "invoices auto-approved within tolerance ÷ invoices received × 100" },
  codMatchRate: { label: "COD remittance match", unit: "%", higherIsBetter: true, formula: "COD deposits bank-matched without delta ÷ deposits × 100" },
};

/** Latest value vs. the trailing 7-day average before it. */
export function kpiSummary(days: KpiDay[], key: KpiKey) {
  const latest = days[days.length - 1][key] as number;
  const prior = days.slice(-8, -1).map((d) => d[key] as number);
  const avg = prior.reduce((a, b) => a + b, 0) / prior.length;
  const delta = latest - avg;
  const def = KPI_DEFS[key];
  return {
    latest,
    delta,
    good: def.higherIsBetter ? delta >= 0 : delta <= 0,
  };
}

/** DIO = (average inventory ÷ COGS) × 365; turnover = COGS ÷ average inventory. */
export function dio(avgInventory: number, cogs: number): number {
  return cogs === 0 ? 0 : (avgInventory / cogs) * 365;
}
export function turnover(avgInventory: number, cogs: number): number {
  return avgInventory === 0 ? 0 : cogs / avgInventory;
}
