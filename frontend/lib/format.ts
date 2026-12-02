/**
 * Formatting helpers. NFR-CMP-001: all timestamps are stored and rendered from
 * UTC with a fixed locale so server and client output match (no hydration
 * mismatch). Per-user timezone rendering can be layered on later.
 */

const LOCALE = "en-GB";

const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
});
const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });

export const fmtDate = (iso: string) => dateFmt.format(new Date(iso));
export const fmtDateTime = (iso: string) => `${dateTimeFmt.format(new Date(iso))} UTC`;
export const fmtTime = (iso: string) => timeFmt.format(new Date(iso));

/** Money arrives as decimal strings (DRF Decimal); format without float math on totals. */
export function fmtMoney(amount: string | undefined | null, currency = "BDT"): string {
  if (amount === undefined || amount === null) return "—";
  const [int, frac = "00"] = amount.replace("-", "").split(".");
  const neg = amount.startsWith("-");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const symbol = currency === "BDT" ? "৳" : currency === "USD" ? "$" : currency === "EUR" ? "€" : `${currency} `;
  return `${neg ? "−" : ""}${symbol}${grouped}.${frac.padEnd(2, "0").slice(0, 2)}`;
}

export function fmtNumber(n: number, dp = 0): string {
  return n.toLocaleString(LOCALE, { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

export function fmtPct(n: number, dp = 1): string {
  return `${n.toFixed(dp)}%`;
}

export function humanize(s: string): string {
  return s
    .toLowerCase()
    .split("_")
    .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** Relative duration between two ISO timestamps, e.g. "3h 20m". */
export function fmtDuration(fromIso: string, toIso: string): string {
  const mins = Math.max(0, Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
