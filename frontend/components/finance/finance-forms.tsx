"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import { submitCarrierInvoiceAction, verifyHandoverAction } from "@/app/actions/finance";

const DENOMS = [2000, 500, 200, 100, 50, 20, 10];

export function CarrierInvoiceForm({ shipments }: { shipments: string[] }) {
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
      action={(fd) =>
        start(async () => {
          const r = await submitCarrierInvoiceAction(fd);
          toast.add(r.ok ? { title: r.message ?? "Submitted", type: "success" } : { title: r.title, description: r.detail, type: "error" });
        })
      }
    >
      <div className="space-y-1">
        <Label htmlFor="ci-s">Shipment</Label>
        <NativeSelect id="ci-s" name="shipment" className="w-full">
          {shipments.map((s) => <NativeSelectOption key={s} value={s}>{s}</NativeSelectOption>)}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ci-n">Invoice number</Label>
        <Input id="ci-n" name="invoiceNumber" required placeholder="INV-…" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ci-a">Amount (INR)</Label>
        <Input id="ci-a" name="amount" required inputMode="decimal" placeholder="0.00" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ci-w">Billed weight (kg)</Label>
        <Input id="ci-w" name="billedWeightKg" inputMode="decimal" />
      </div>
      <Button type="submit" disabled={pending}>Submit invoice</Button>
    </form>
  );
}

export function HandoverForm({ codId, collected }: { codId: string; collected: string }) {
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [photo, setPhoto] = useState(false);
  const [pending, start] = useTransition();
  const total = DENOMS.reduce((a, d) => a + d * (counts[d] ?? 0), 0);
  const delta = total - Number(collected);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await verifyHandoverAction(codId, counts, photo);
          toast.add(r.ok ? { title: r.message ?? "Verified", type: "success" } : { title: r.title, description: r.detail, type: "error" });
        });
      }}
    >
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
        {DENOMS.map((d) => (
          <label key={d} className="space-y-0.5 text-xs">
            <span className="text-muted-foreground">₹{d}</span>
            <Input className="h-7" inputMode="numeric" value={counts[d] ?? ""} onChange={(e) => setCounts({ ...counts, [d]: Number(e.target.value.replace(/\D/g, "")) || 0 })} aria-label={`${d} rupee notes`} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <span className={`font-medium tabular-nums ${delta < 0 ? "text-status-critical" : delta > 0 ? "" : "text-status-good-text"}`}>
          Counted ₹{total.toLocaleString("en-IN")} · Δ {delta >= 0 ? "+" : ""}{delta.toFixed(2)}
        </span>
        {delta < 0 && (
          <label className="flex items-center gap-1.5">
            <Checkbox checked={photo} onCheckedChange={(v) => setPhoto(!!v)} /> Discrepancy photo captured
          </label>
        )}
        <button type="button" className="text-primary hover:underline" onClick={() => setCounts({ 500: Math.floor(Number(collected) / 500), 10: Math.round((Number(collected) % 500) / 10) })}>
          Demo: fill exact count
        </button>
        <Button type="submit" size="sm" disabled={pending || total === 0} className="ml-auto">Verify handover</Button>
      </div>
    </form>
  );
}
