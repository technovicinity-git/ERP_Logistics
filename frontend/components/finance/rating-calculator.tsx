"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { chargeableWeight, rateQuote, MODE_DEFAULTS } from "@/lib/domain/rating";
import { fmtMoney } from "@/lib/format";
import type { RateCard } from "@/lib/data/types";

export function RatingCalculator({ cards }: { cards: RateCard[] }) {
  const active = cards.filter((c) => c.status === "ACTIVE");
  const [cardId, setCardId] = useState(active[0]?.id ?? "");
  const card = active.find((c) => c.id === cardId);
  const [dims, setDims] = useState({ l: "60", w: "40", h: "40" });
  const [gross, setGross] = useState("12.5");
  const [pieces, setPieces] = useState(2);
  const [acc, setAcc] = useState<Record<string, boolean>>({});

  const result = card ? quote(card, dims, gross, pieces, acc) : null;

  if (!card) return <p className="text-sm text-muted-foreground">No active rate cards visible to your role.</p>;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="card">Rate card (active version)</Label>
          <NativeSelect id="card" value={cardId} onChange={(e) => { setCardId(e.target.value); setAcc({}); }} className="w-full">
            {active.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.kind} · {c.name} v{c.version} · {MODE_DEFAULTS[c.mode].label}</NativeSelectOption>)}
          </NativeSelect>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(["l", "w", "h"] as const).map((k) => (
            <div key={k} className="space-y-1">
              <Label htmlFor={`rc-${k}`}>{k.toUpperCase()} (cm)</Label>
              <Input id={`rc-${k}`} inputMode="decimal" value={dims[k]} onChange={(e) => setDims({ ...dims, [k]: e.target.value })} />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="rc-g">Gross weight / piece (kg)</Label>
            <Input id="rc-g" inputMode="decimal" value={gross} onChange={(e) => setGross(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rc-p">Pieces</Label>
            <Input id="rc-p" type="number" min={1} value={pieces} onChange={(e) => setPieces(Math.max(1, Number(e.target.value)))} />
          </div>
        </div>
        {card.accessorials.length > 0 && (
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Accessorials</legend>
            {card.accessorials.map((a) => (
              <label key={a.code} className="flex items-center gap-2 text-sm">
                <Checkbox checked={!!acc[a.code]} onCheckedChange={(v) => setAcc({ ...acc, [a.code]: !!v })} />
                {a.code.replaceAll("_", " ").toLowerCase()} · {fmtMoney(a.amount, card.currency)}
              </label>
            ))}
          </fieldset>
        )}
      </div>
      <div className="space-y-3">
        {result ? (
          <>
            <div className="rounded-lg border p-3 text-sm">
              <p className="mb-1 font-medium">Chargeable weight</p>
              <p className="text-2xl font-semibold tabular-nums">
                {result.cw.chargeable} <span className="text-base font-normal">{result.cw.unit}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                Basis: {result.cw.basis.toLowerCase()} · actual {result.cw.actual} · volumetric {result.cw.volumetric} · {result.cw.cbm} CBM
              </p>
              <p className="mt-2 font-mono text-[11px] text-muted-foreground">{result.cw.formula}</p>
            </div>
            <div className="rounded-lg border p-3 text-sm">
              <p className="mb-2 font-medium">Quote · {card.kind === "BUY" ? "carrier buy rate" : "shipper sell rate"}</p>
              <table className="w-full">
                <tbody>
                  {result.q.lines.map((l) => (
                    <tr key={l.label} className="border-t first:border-0">
                      <td className="py-1 pr-2 text-muted-foreground">{l.label}</td>
                      <td className="py-1 text-right tabular-nums">{fmtMoney(l.amount, card.currency)}</td>
                    </tr>
                  ))}
                  <tr className="border-t font-semibold">
                    <td className="py-1">Total</td>
                    <td className="py-1 text-right tabular-nums">{fmtMoney(result.q.total, card.currency)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-2 text-xs text-muted-foreground">Fixed-point decimal arithmetic (NUMERIC(18,4)). No IEEE-754 floats are used (FR-FIN-002).</p>
            </div>
          </>
        ) : (
          <p className="text-sm text-status-critical">Enter valid decimal dimensions and weight.</p>
        )}
      </div>
    </div>
  );
}

function quote(card: RateCard, dims: { l: string; w: string; h: string }, gross: string, pieces: number, acc: Record<string, boolean>) {
  try {
    const cw = chargeableWeight({ mode: card.mode, lengthCm: dims.l || "0", widthCm: dims.w || "0", heightCm: dims.h || "0", grossKg: gross || "0", pieces, divisor: card.divisor, step: card.step });
    const q = rateQuote({ chargeable: cw.chargeable, breaks: card.breaks, minCharge: card.minCharge, fscPct: card.fscPct, accessorials: card.accessorials.filter((a) => acc[a.code]) });
    return { cw, q };
  } catch {
    return null;
  }
}
