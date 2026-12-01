"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { StatusBadge } from "@/components/app/status-badge";
import { Restricted } from "@/components/app/primitives";
import { fmtDate, fmtMoney } from "@/lib/format";

export type InventoryRow = {
  id: string;
  warehouse: string;
  bin: string;
  zoneTemp: string;
  sku: string;
  skuName: string;
  abc: string;
  lotNo: string;
  expiry: string | null;
  lotStatus: string;
  onHand: number;
  allocated: number;
  unitCost: string | undefined;
  daysToExpiry: number | null;
};

export function InventoryTable({ rows, warehouses }: { rows: InventoryRow[]; warehouses: string[] }) {
  const [q, setQ] = useState("");
  const [wh, setWh] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (wh === "ALL" || r.warehouse === wh) &&
        (status === "ALL" || r.lotStatus === status) &&
        (!n || [r.sku, r.skuName, r.bin, r.lotNo].some((x) => x.toLowerCase().includes(n))),
    );
  }, [rows, q, wh, status]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="SKU, bin or lot…" className="w-full sm:w-64" aria-label="Search inventory" />
        <NativeSelect value={wh} onChange={(e) => setWh(e.target.value)} aria-label="Warehouse">
          <NativeSelectOption value="ALL">All warehouses</NativeSelectOption>
          {warehouses.map((w) => <NativeSelectOption key={w} value={w}>{w}</NativeSelectOption>)}
        </NativeSelect>
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Lot status">
          <NativeSelectOption value="ALL">All lot statuses</NativeSelectOption>
          <NativeSelectOption value="RELEASED">Released</NativeSelectOption>
          <NativeSelectOption value="QUARANTINE">Quarantine</NativeSelectOption>
          <NativeSelectOption value="DAMAGED">Damaged</NativeSelectOption>
        </NativeSelect>
        <span className="self-center text-sm text-muted-foreground">{filtered.length} balances</span>
      </div>
      <div className="max-h-[32rem] overflow-auto rounded-lg border">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="sticky top-0 z-10 bg-muted text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Bin</th>
              <th className="px-3 py-2 font-medium">SKU</th>
              <th className="px-3 py-2 font-medium">Lot / expiry</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 text-right font-medium">On hand</th>
              <th className="px-3 py-2 text-right font-medium">Allocated</th>
              <th className="px-3 py-2 text-right font-medium">Available</th>
              <th className="px-3 py-2 text-right font-medium">Unit cost</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-3 py-2">
                  <span className="font-mono text-xs">{r.bin}</span>
                  <span className="block text-xs text-muted-foreground">{r.warehouse} · {r.zoneTemp.toLowerCase()}</span>
                </td>
                <td className="px-3 py-2">
                  {r.skuName}
                  <span className="block font-mono text-xs text-muted-foreground">{r.sku} · ABC {r.abc}</span>
                </td>
                <td className="px-3 py-2">
                  <span className="font-mono text-xs">{r.lotNo}</span>
                  {r.expiry && (
                    <span className={`block text-xs ${r.daysToExpiry !== null && r.daysToExpiry < 14 ? "text-status-critical" : "text-muted-foreground"}`}>
                      exp {fmtDate(r.expiry)} ({r.daysToExpiry}d)
                    </span>
                  )}
                </td>
                <td className="px-3 py-2"><StatusBadge status={r.lotStatus} /></td>
                <td className="px-3 py-2 text-right tabular-nums">{r.onHand}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{r.allocated}</td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">{r.lotStatus === "RELEASED" ? r.onHand - r.allocated : 0}</td>
                <td className="px-3 py-2 text-right">{r.unitCost === undefined ? <Restricted /> : fmtMoney(r.unitCost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
