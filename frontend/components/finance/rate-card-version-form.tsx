"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { draftRateCardVersionAction } from "@/app/actions/finance";

export function RateCardVersionForm({ cardId, fscPct, minCharge }: { cardId: string; fscPct: string; minCharge: string }) {
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      action={(fd) =>
        start(async () => {
          const r = await draftRateCardVersionAction(cardId, fd);
          toast.add(r.ok ? { title: r.message ?? "Draft created", type: "success" } : { title: r.title, description: r.detail, type: "error" });
        })
      }
    >
      <div className="space-y-1">
        <Label htmlFor={`fsc-${cardId}`} className="text-xs">FSC %</Label>
        <Input id={`fsc-${cardId}`} name="fscPct" defaultValue={fscPct} className="h-7 w-20" inputMode="decimal" />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`min-${cardId}`} className="text-xs">Min charge</Label>
        <Input id={`min-${cardId}`} name="minCharge" defaultValue={minCharge} className="h-7 w-24" inputMode="decimal" />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`eff-${cardId}`} className="text-xs">Effective from</Label>
        <Input id={`eff-${cardId}`} name="effectiveFrom" type="date" required className="h-7 w-36" />
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>New version</Button>
    </form>
  );
}
