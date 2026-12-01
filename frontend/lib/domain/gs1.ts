/**
 * GS1 utilities — FR-WMS-003, FR-WMS-004, FR-WMS-005, INT-HW-002.
 * Pure functions: safe on server and client.
 */

/** GS1 Mod 10 check digit: weights 3,1,3,1… applied right-to-left over the data digits. */
export function gs1CheckDigit(digits: string): number {
  if (!/^\d+$/.test(digits)) throw new Error("GS1 data must be numeric");
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const d = Number(digits[digits.length - 1 - i]);
    sum += d * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidGs1(full: string): boolean {
  if (!/^\d{2,}$/.test(full)) return false;
  return gs1CheckDigit(full.slice(0, -1)) === Number(full.at(-1));
}

/**
 * Build an SSCC-18: extension digit (1) + company prefix (4–12) + serial
 * reference (pad to 16 total) + Mod 10 check digit.
 */
export function buildSscc(extension: number, companyPrefix: string, serial: number | string): string {
  if (extension < 0 || extension > 9) throw new Error("Extension digit must be 0–9");
  if (!/^\d{4,12}$/.test(companyPrefix)) throw new Error("GS1 Company Prefix must be 4–12 digits");
  const serialLen = 16 - companyPrefix.length;
  const serialStr = String(serial).padStart(serialLen, "0");
  if (serialStr.length > serialLen) throw new Error("Serial reference overflow for this prefix length");
  const body = `${extension}${companyPrefix}${serialStr}`;
  return body + gs1CheckDigit(body);
}

export const GS = "\u001d"; // ASCII 29 group separator emitted for FNC1 by DataWedge

type AiSpec = { ai: string; label: string; fixed?: number; max?: number; decimals?: boolean; kind?: "date" | "number" };

const AI_SPECS: AiSpec[] = [
  { ai: "00", label: "SSCC", fixed: 18 },
  { ai: "01", label: "GTIN", fixed: 14 },
  { ai: "02", label: "Content GTIN", fixed: 14 },
  { ai: "10", label: "Batch / Lot", max: 20 },
  { ai: "11", label: "Production date", fixed: 6, kind: "date" },
  { ai: "15", label: "Best before", fixed: 6, kind: "date" },
  { ai: "17", label: "Expiry date", fixed: 6, kind: "date" },
  { ai: "21", label: "Serial number", max: 20 },
  { ai: "37", label: "Count of trade items", max: 8, kind: "number" },
  { ai: "310", label: "Net weight (kg)", fixed: 6, decimals: true },
  { ai: "400", label: "Customer PO", max: 30 },
];

export type Gs1Element = {
  ai: string;
  label: string;
  raw: string;
  value: string;
  valid: boolean;
  note?: string;
};

export type Gs1ParseResult = {
  elements: Gs1Element[];
  errors: string[];
  gtin?: string;
  sscc?: string;
  lot?: string;
  expiry?: string; // ISO date
  serial?: string;
  netWeightKg?: number;
};

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** YYMMDD → ISO date. Day "00" means last day of the month (FR-WMS-003). */
export function gs1DateToIso(yymmdd: string): { iso: string; note?: string } | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  let dd = Number(yymmdd.slice(4, 6));
  if (mm < 1 || mm > 12) return null;
  // GS1 general spec: century chosen within a sliding window; 2000-based is
  // correct for all realistic logistics dates in scope.
  const year = 2000 + yy;
  let note: string | undefined;
  if (dd === 0) {
    dd = lastDayOfMonth(year, mm);
    note = "Day 00 → last day of month";
  }
  if (dd > lastDayOfMonth(year, mm)) return null;
  return { iso: `${year}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`, note };
}

function specFor(data: string, pos: number): AiSpec | undefined {
  // 4-digit AIs with decimal indicator (310n) first, then 3 and 2-digit AIs.
  for (const len of [3, 2]) {
    const candidate = data.slice(pos, pos + len);
    const spec = AI_SPECS.find((s) => s.ai === candidate);
    if (spec) return spec;
  }
  return undefined;
}

/**
 * Normalise scanner output: accepts raw DataWedge strings with GS (\x1d)
 * separators, a leading symbology identifier "]C1", or human-readable
 * "(01)…(10)…" text. Returns a GS-delimited element string.
 */
export function normaliseScan(input: string): string {
  let s = input.trim().replace(/^\]C1/, "");
  if (s.startsWith("(")) {
    // Human readable: "(01)09506000134352(17)270500(10)LOT42"
    const parts = [...s.matchAll(/\((\d{2,4})\)([^(]*)/g)];
    s = parts.map(([, ai, v]) => ai + v.trim()).join(GS);
  }
  return s.replace(/<GS>|\{GS\}|\|/g, GS);
}

export function parseGs1(input: string): Gs1ParseResult {
  const data = normaliseScan(input);
  const result: Gs1ParseResult = { elements: [], errors: [] };
  let pos = 0;
  while (pos < data.length) {
    if (data[pos] === GS) {
      pos++;
      continue;
    }
    const spec = specFor(data, pos);
    if (!spec) {
      result.errors.push(`Unknown Application Identifier at position ${pos}: "${data.slice(pos, pos + 4)}"`);
      break;
    }
    let aiLen = spec.ai.length;
    let decimals = 0;
    if (spec.decimals) {
      decimals = Number(data[pos + aiLen]);
      aiLen += 1;
    }
    const start = pos + aiLen;
    let raw: string;
    if (spec.fixed) {
      raw = data.slice(start, start + spec.fixed);
      pos = start + spec.fixed;
    } else {
      const end = data.indexOf(GS, start);
      raw = end === -1 ? data.slice(start) : data.slice(start, end);
      pos = end === -1 ? data.length : end + 1;
      if (spec.max && raw.length > spec.max) {
        result.errors.push(`AI (${spec.ai}) exceeds ${spec.max} characters`);
      }
    }
    const aiCode = spec.decimals ? `${spec.ai}${decimals}` : spec.ai;
    const el: Gs1Element = { ai: aiCode, label: spec.label, raw, value: raw, valid: true };

    if (spec.fixed && raw.length !== spec.fixed) {
      el.valid = false;
      el.note = `Expected ${spec.fixed} digits`;
    } else if (spec.ai === "00" || spec.ai === "01" || spec.ai === "02") {
      el.valid = isValidGs1(raw);
      if (!el.valid) el.note = "Check digit mismatch";
    } else if (spec.kind === "date") {
      const d = gs1DateToIso(raw);
      if (!d) {
        el.valid = false;
        el.note = "Invalid date";
      } else {
        el.value = d.iso;
        el.note = d.note;
      }
    } else if (spec.decimals) {
      const n = Number(raw) / 10 ** decimals;
      el.value = n.toFixed(decimals);
    }

    result.elements.push(el);
    if (spec.ai === "00") result.sscc = raw;
    if (spec.ai === "01") result.gtin = raw;
    if (spec.ai === "10") result.lot = raw;
    if (spec.ai === "17" && el.valid) result.expiry = el.value;
    if (spec.ai === "21") result.serial = raw;
    if (spec.ai === "310" && el.valid) result.netWeightKg = Number(el.value);
    if (!el.valid) result.errors.push(`AI (${aiCode}) ${el.note ?? "invalid"}`);
  }
  return result;
}

export type LabelInput = {
  sscc: string;
  shipFrom: string[];
  shipTo: string[];
  carrier: string;
  service: string;
  orderRef: string;
  weightKg: number;
  dpi: 203 | 300 | 600;
  /** Bar height in inches: 1.25 standard, down to 0.75 for retailer guides. */
  barHeightIn?: number;
};

/**
 * Vector ZPL II for a 4" × 6" GS1 logistics label (FR-WMS-005, INT-HW-001).
 * ">;>8" selects Code 128 subset C with FNC1 so the symbol is GS1-128.
 */
export function buildZpl(l: LabelInput): string {
  const dots = (inches: number) => Math.round(inches * l.dpi);
  const barH = dots(l.barHeightIn ?? 1.25);
  const xDim = l.dpi === 203 ? 3 : l.dpi === 300 ? 4 : 8;
  const quiet = xDim * 10; // ≥10× X-dimension quiet zone
  const lines = [
    "^XA",
    `^PW${dots(4)}`,
    `^LL${dots(6)}`,
    "^CI28",
    `^FO${dots(0.15)},${dots(0.15)}^A0N,${dots(0.12)},${dots(0.12)}^FDFROM:^FS`,
    ...l.shipFrom.map(
      (t, i) => `^FO${dots(0.15)},${dots(0.3 + i * 0.16)}^A0N,${dots(0.14)},${dots(0.14)}^FD${t}^FS`,
    ),
    `^FO${dots(2.1)},${dots(0.15)}^A0N,${dots(0.12)},${dots(0.12)}^FDTO:^FS`,
    ...l.shipTo.map(
      (t, i) => `^FO${dots(2.1)},${dots(0.3 + i * 0.16)}^A0N,${dots(0.16)},${dots(0.16)}^FD${t}^FS`,
    ),
    `^FO0,${dots(1.15)}^GB${dots(4)},2,2^FS`,
    `^FO${dots(0.15)},${dots(1.3)}^A0N,${dots(0.2)},${dots(0.2)}^FD${l.carrier} · ${l.service}^FS`,
    `^FO${dots(0.15)},${dots(1.6)}^A0N,${dots(0.14)},${dots(0.14)}^FDORDER ${l.orderRef}   WT ${l.weightKg.toFixed(1)} KG^FS`,
    `^FO0,${dots(1.9)}^GB${dots(4)},2,2^FS`,
    `^FO${dots(0.15)},${dots(2.05)}^A0N,${dots(0.14)},${dots(0.14)}^FDSSCC^FS`,
    `^FO${dots(0.15)},${dots(2.25)}^A0N,${dots(0.22)},${dots(0.22)}^FD(00) ${l.sscc}^FS`,
    `^BY${xDim},3,${barH}`,
    `^FO${quiet},${dots(3.6)}^BCN,${barH},N,N,N,D^FD>;>800${l.sscc}^FS`,
    `^FO${dots(0.6)},${dots(3.65) + barH}^A0N,${dots(0.18)},${dots(0.18)}^FD(00) ${l.sscc}^FS`,
    "^XZ",
  ];
  return lines.join("\n");
}
