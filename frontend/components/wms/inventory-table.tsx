"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { StatusBadge } from "@/components/app/status-badge";
import { When } from "@/components/app/when";
import { Restricted } from "@/components/app/primitives";
import { DataTable } from "@/components/app/data-table";
import { fmtMoney } from "@/lib/format";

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
      <DataTable
        ariaLabel="Stock balances"
        minWidth="900px"
        empty="No balances match these filters."
        columns={[
          { label: "Bin" },
          { label: "SKU" },
          { label: "Lot / expiry" },
          { label: "Status" },
          { label: "On hand", className: "text-right" },
          { label: "Allocated", className: "text-right" },
          { label: "Available", className: "text-right" },
          { label: "Unit cost", className: "text-right" },
        ]}
        rows={filtered.map((r) => ({
          id: r.id,
          title: `${r.skuName} · ${r.bin}`,
          cells: [
            <span key="b">
              <span className="font-mono text-xs">{r.bin}</span>
              <span className="block text-xs text-muted-foreground">{r.warehouse} · {r.zoneTemp.toLowerCase()}</span>
            </span>,
            <span key="s">
              {r.skuName}
              <span className="block font-mono text-xs text-muted-foreground">{r.sku} · ABC {r.abc}</span>
            </span>,
            <span key="l">
              <span className="font-mono text-xs">{r.lotNo}</span>
              {r.expiry && (
                <span className={`block text-xs ${r.daysToExpiry !== null && r.daysToExpiry < 14 ? "text-status-critical" : "text-muted-foreground"}`}>
                  exp <When iso={r.expiry} date /> ({r.daysToExpiry}d)
                </span>
              )}
            </span>,
            <StatusBadge key="st" status={r.lotStatus} />,
            <span key="oh" className="tabular-nums">{r.onHand}</span>,
            <span key="al" className="tabular-nums text-muted-foreground">{r.allocated}</span>,
            <span key="av" className="font-medium tabular-nums">{r.lotStatus === "RELEASED" ? r.onHand - r.allocated : 0}</span>,
            r.unitCost === undefined ? <Restricted key="c" /> : fmtMoney(r.unitCost),
          ],
        }))}
      />
    </div>
  );
}
