"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/app/status-badge";
import { Restricted } from "@/components/app/primitives";
import { bulkConfirmAction } from "@/app/actions/orders";
import { fmtDateTime, fmtMoney, humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

export type OrderRow = {
  id: string;
  number: string;
  merchant: string;
  consignee: string;
  city: string;
  status: string;
  channel: string;
  paymentMode: string;
  total: string | undefined;
  cod: string;
  risk: number;
  flags: string[];
  createdAt: string;
  addressException: boolean;
};

export function OrdersTable({ rows, canConfirm, showMerchant }: { rows: OrderRow[]; canConfirm: boolean; showMerchant: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [pay, setPay] = useState("ALL");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const bodyRef = useRef<HTMLTableSectionElement>(null);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (status === "ALL" || r.status === status) &&
        (pay === "ALL" || r.paymentMode === pay) &&
        (!needle || [r.number, r.consignee, r.city, r.merchant].some((f) => f.toLowerCase().includes(needle))),
    );
  }, [rows, q, status, pay]);

  const statuses = Array.from(new Set(rows.map((r) => r.status)));
  const selectableDrafts = filtered.filter((r) => r.status === "DRAFT");
  const selectedIds = [...selected].filter((id) => filtered.some((r) => r.id === id));

  function toggle(idx: number, shift: boolean) {
    const id = filtered[idx].id;
    setSelected((prev) => {
      const next = new Set(prev);
      if (shift && anchor !== null) {
        const [a, b] = [Math.min(anchor, idx), Math.max(anchor, idx)];
        const on = !prev.has(id);
        for (let i = a; i <= b; i++) {
          if (on) next.add(filtered[i].id);
          else next.delete(filtered[i].id);
        }
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setAnchor(idx);
  }

  function onRowKey(e: React.KeyboardEvent<HTMLTableRowElement>, idx: number) {
    const rowsEl = bodyRef.current?.querySelectorAll<HTMLTableRowElement>("tr[data-row]");
    if (e.key === "ArrowDown") rowsEl?.[Math.min(idx + 1, filtered.length - 1)]?.focus();
    else if (e.key === "ArrowUp") rowsEl?.[Math.max(idx - 1, 0)]?.focus();
    else if (e.key === "Enter") router.push(`/orders/${filtered[idx].id}`);
    else if (e.key === " ") toggle(idx, e.shiftKey);
    else if ((e.key === "a" || e.key === "A") && (e.ctrlKey || e.metaKey)) setSelected(new Set(filtered.map((r) => r.id)));
    else return;
    e.preventDefault();
  }

  function confirmSelected() {
    start(async () => {
      const r = await bulkConfirmAction(selectedIds);
      if (!r.ok) {
        toast.add({ title: r.title, description: r.detail, type: "error" });
        return;
      }
      const { confirmed, failed } = r.data!;
      toast.add({
        title: `${confirmed} order(s) confirmed`,
        description: failed.length ? `${failed.length} blocked: ${failed.slice(0, 3).join("; ")}` : "COD amounts are now locked.",
        type: failed.length ? "warning" : "success",
      });
      setSelected(new Set());
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order, consignee, city…" className="pl-8" aria-label="Search orders" />
        </div>
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <NativeSelectOption value="ALL">All statuses</NativeSelectOption>
          {statuses.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {humanize(s)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect value={pay} onChange={(e) => setPay(e.target.value)} aria-label="Filter by payment">
          <NativeSelectOption value="ALL">COD + prepaid</NativeSelectOption>
          <NativeSelectOption value="COD">COD</NativeSelectOption>
          <NativeSelectOption value="PREPAID">Prepaid</NativeSelectOption>
        </NativeSelect>
        <span className="text-sm text-muted-foreground">{filtered.length} orders</span>
        {canConfirm && (
          <div className="ml-auto flex items-center gap-2">
            {selectableDrafts.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => setSelected(new Set(selectableDrafts.map((r) => r.id)))}>
                Select drafts ({selectableDrafts.length})
              </Button>
            )}
            <Button size="sm" disabled={!selectedIds.length || pending} onClick={confirmSelected}>
              {pending ? "Confirming…" : `Confirm selected (${selectedIds.length})`}
            </Button>
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Keyboard: ↑ ↓ to move between rows · Enter to open · Space to select · Shift+Space to select a range · Ctrl+A to select all
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
            <tr>
              {canConfirm && <th className="w-10 px-3 py-2"><span className="sr-only">Select</span></th>}
              <th className="px-3 py-2 font-medium">Order</th>
              {showMerchant && <th className="px-3 py-2 font-medium">Merchant</th>}
              <th className="px-3 py-2 font-medium">Consignee</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Payment</th>
              <th className="px-3 py-2 text-right font-medium">Total</th>
              <th className="px-3 py-2 text-right font-medium">Risk</th>
              <th className="px-3 py-2 font-medium">Created</th>
            </tr>
          </thead>
          <tbody ref={bodyRef}>
            {filtered.map((r, idx) => (
              <tr
                key={r.id}
                data-row
                tabIndex={0}
                aria-selected={selected.has(r.id)}
                onKeyDown={(e) => onRowKey(e, idx)}
                className={cn("border-t outline-none focus-visible:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset", selected.has(r.id) && "bg-primary/5")}
              >
                {canConfirm && (
                  <td className="px-3 py-2">
                    <Checkbox
                      checked={selected.has(r.id)}
                      onCheckedChange={() => toggle(idx, false)}
                      onClick={(e) => e.shiftKey && (e.preventDefault(), toggle(idx, true))}
                      aria-label={`Select ${r.number}`}
                      tabIndex={-1}
                    />
                  </td>
                )}
                <td className="px-3 py-2">
                  <Link href={`/orders/${r.id}`} className="font-medium text-primary hover:underline" tabIndex={-1}>
                    {r.number}
                  </Link>
                  <span className="block text-xs text-muted-foreground">{humanize(r.channel)}</span>
                </td>
                {showMerchant && <td className="px-3 py-2">{r.merchant}</td>}
                <td className="px-3 py-2">
                  {r.consignee}
                  <span className="block text-xs text-muted-foreground">
                    {r.city}
                    {r.addressException && <span className="ml-1 text-status-critical">· address unverified</span>}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <StatusBadge status={r.status} />
                </td>
                <td className="px-3 py-2">
                  {r.paymentMode === "COD" ? `COD ${fmtMoney(r.cod)}` : "Prepaid"}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{r.total === undefined ? <Restricted /> : fmtMoney(r.total)}</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {r.risk < 0 ? <Restricted label="—" /> : <span className={cn(r.risk > 70 && "font-medium text-status-critical")}>{r.risk}</span>}
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{fmtDateTime(r.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No orders match these filters.</p>}
      </div>
    </div>
  );
}
