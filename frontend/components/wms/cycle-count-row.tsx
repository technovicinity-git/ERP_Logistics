"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { submitCountAction } from "@/app/actions/wms";
import { scanError, scanOk } from "@/lib/client/scan-feedback";

/** Blind count entry: the system quantity is never sent to this component (FR-WMS-011). */
export function BlindCountInput({ countId, recount }: { countId: string; recount: boolean }) {
  const [qty, setQty] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await submitCountAction(countId, qty);
          if (!r.ok) {
            scanError();
            toast.add({ title: r.title, description: r.detail, type: "error" });
          } else {
            if (r.message?.startsWith("Count matches")) scanOk();
            else scanError();
            toast.add({ title: r.message ?? "Saved", type: r.message?.startsWith("Count matches") ? "success" : "warning" });
            setQty("");
          }
        });
      }}
    >
      <Input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="numeric" pattern="\d+" required placeholder={recount ? "Recount qty" : "Counted qty"} className="h-8 w-28" aria-label={recount ? "Recount quantity" : "Counted quantity"} />
      <Button type="submit" size="sm" disabled={pending || !qty}>
        {recount ? "Submit recount" : "Submit"}
      </Button>
    </form>
  );
}
