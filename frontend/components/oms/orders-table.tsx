"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRightIcon, SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/app/status-badge";
import { When } from "@/components/app/when";
import { Restricted } from "@/components/app/primitives";
import { DataTable, type DataColumn, type DataRow } from "@/components/app/data-table";
import { bulkConfirmAction } from "@/app/actions/orders";
import { fmtMoney, humanize } from "@/lib/format";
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
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [pay, setPay] = useState("ALL");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  const [pending, start] = useTransition();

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

  function toggle(id: string, shift: boolean) {
    const idx = filtered.findIndex((r) => r.id === id);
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

  const columns: DataColumn[] = [
    ...(canConfirm ? [{ label: "Select", srOnly: true, hideInDetails: true, className: "w-10" }] : []),
    { label: "Order" },
    ...(showMerchant ? [{ label: "Merchant" }] : []),
    { label: "Consignee" },
    { label: "Status" },
    { label: "Payment" },
    { label: "Total", className: "text-right" },
    { label: "Risk", className: "text-right" },
    { label: "Created" },
  ];

  const tableRows: DataRow[] = filtered.map((r) => ({
    id: r.id,
    title: (
      <span className="flex flex-wrap items-center gap-2">
        {r.number} <StatusBadge status={r.status} />
      </span>
    ),
    cells: [
      ...(canConfirm
        ? [
            <Checkbox
              key="sel"
              checked={selected.has(r.id)}
              onCheckedChange={() => toggle(r.id, false)}
              onClick={(e) => {
                if (e.shiftKey) {
                  e.preventDefault();
                  toggle(r.id, true);
                }
              }}
              aria-label={`Select ${r.number}`}
              tabIndex={-1}
            />,
          ]
        : []),
      <span key="num">
        <span className="font-medium text-primary">{r.number}</span>
        <span className="block text-xs text-muted-foreground">{humanize(r.channel)}</span>
      </span>,
      ...(showMerchant ? [r.merchant] : []),
      <span key="con">
        {r.consignee}
        <span className="block text-xs text-muted-foreground">
          {r.city}
          {r.addressException && <span className="ml-1 text-status-critical">· address unverified</span>}
        </span>
      </span>,
      <StatusBadge key="st" status={r.status} />,
      r.paymentMode === "COD" ? `COD ${fmtMoney(r.cod)}` : "Prepaid",
      <span key="tot" className="tabular-nums">{r.total === undefined ? <Restricted /> : fmtMoney(r.total)}</span>,
      <span key="risk" className="tabular-nums">
        {r.risk < 0 ? <Restricted label="—" /> : <span className={cn(r.risk > 70 && "font-medium text-status-critical")}>{r.risk}</span>}
      </span>,
      <span key="cr" className="whitespace-nowrap text-muted-foreground"><When iso={r.createdAt} /></span>,
    ],
    details: [
      ["Risk flags", r.flags.length ? r.flags.map(humanize).join(", ") : "None"],
      [
        "",
        <Link key="open" href={`/orders/${r.id}`} className={buttonVariants({ size: "sm" })}>
          Open full order <ArrowRightIcon aria-hidden />
        </Link>,
      ],
    ],
  }));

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
        Click a row (or press Enter) to see its details · ↑ ↓ move between rows{canConfirm ? " · Space selects · Shift+click selects a range · Ctrl+A selects all filtered" : ""}
      </p>
      <DataTable
        columns={columns}
        rows={tableRows}
        minWidth="900px"
        empty="No orders match these filters."
        ariaLabel="Orders"
        rowClassName={(row) => (selected.has(row.id) ? "bg-primary/5" : undefined)}
        onRowKeyDown={(e, row) => {
          if (!canConfirm) return;
          if (e.key === " ") {
            e.preventDefault();
            toggle(row.id, e.shiftKey);
          } else if ((e.key === "a" || e.key === "A") && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            setSelected(new Set(filtered.map((r) => r.id)));
          }
        }}
      />
    </div>
  );
}
