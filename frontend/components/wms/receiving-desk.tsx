"use client";

import { useMemo, useState, useTransition } from "react";
import { ArrowRightLeftIcon, CheckCircle2Icon, ScanLineIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/app/status-badge";
import { parseGs1 } from "@/lib/domain/gs1";
import { confirmPutawayAction, receiveScanAction, type ReceiveResult } from "@/app/actions/wms";
import { scanError, scanOk } from "@/lib/client/scan-feedback";

export function ReceivingDesk({
  warehouses,
  asns,
  samples,
  canPutaway,
}: {
  warehouses: { id: string; name: string }[];
  asns: { ref: string; supplier: string; lines: number }[];
  samples: { label: string; scan: string }[];
  canPutaway: boolean;
}) {
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id);
  const [asn, setAsn] = useState(asns[0]?.ref);
  const [scan, setScan] = useState("");
  const [qty, setQty] = useState(24);
  const [quality, setQuality] = useState<"RELEASED" | "QUARANTINE" | "DAMAGED">("RELEASED");
  const [received, setReceived] = useState<ReceiveResult | null>(null);
  const [binScan, setBinScan] = useState("");
  const [huScan, setHuScan] = useState("");
  const [pending, start] = useTransition();

  const preview = useMemo(() => (scan.trim() ? parseGs1(scan) : null), [scan]);

  function receive() {
    start(async () => {
      const r = await receiveScanAction({ scan, qty, asn, warehouseId, status: quality });
      if (!r.ok) {
        scanError();
        toast.add({ title: r.title, description: r.detail, type: "error" });
        return;
      }
      scanOk();
      setReceived(r.data!);
      setScan("");
      toast.add({ title: r.message ?? "Received", type: "success" });
    });
  }

  function putaway() {
    const target = received!.recommendations[0];
    start(async () => {
      const r = await confirmPutawayAction({ lotId: received!.lotId, skuId: received!.skuId, qty: received!.qty, warehouseId, binCodeScanned: binScan, expectedBinId: target.binId, sscc: received!.sscc, ssccScanned: huScan });
      if (!r.ok) {
        scanError();
        toast.add({ title: r.title, description: r.detail, type: "error" });
        return;
      }
      scanOk();
      toast.add({ title: r.message ?? "Put away", type: "success" });
      setReceived(null);
      setBinScan("");
      setHuScan("");
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="wh">Warehouse</Label>
            <NativeSelect id="wh" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="w-full">
              {warehouses.map((w) => <NativeSelectOption key={w.id} value={w.id}>{w.name}</NativeSelectOption>)}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="asn">ASN / PO (EDI 856)</Label>
            <NativeSelect id="asn" value={asn} onChange={(e) => setAsn(e.target.value)} className="w-full">
              {asns.map((a) => <NativeSelectOption key={a.ref} value={a.ref}>{a.ref} · {a.supplier} · {a.lines} lines</NativeSelectOption>)}
            </NativeSelect>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="scan">GS1-128 scan</Label>
          <div className="relative">
            <ScanLineIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              id="scan"
              autoFocus
              value={scan}
              onChange={(e) => setScan(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && preview && !preview.errors.length && receive()}
              placeholder="Scan or paste, e.g. (01)…(17)…(10)…"
              className="pl-8 font-mono"
              autoComplete="off"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Accepts DataWedge keyboard-wedge input with FNC1 group separators (ASCII 29), &quot;]C1&quot; symbology prefixes, or human-readable AIs.
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {samples.map((s) => (
              <button key={s.label} type="button" onClick={() => setScan(s.scan)} className="rounded-md border px-2 py-1 text-xs hover:bg-muted">
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="qty">Quantity (each)</Label>
            <Input id="qty" type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quality">Quality status</Label>
            <NativeSelect id="quality" value={quality} onChange={(e) => setQuality(e.target.value as typeof quality)} className="w-full">
              <NativeSelectOption value="RELEASED">Released</NativeSelectOption>
              <NativeSelectOption value="QUARANTINE">Quarantine</NativeSelectOption>
              <NativeSelectOption value="DAMAGED">Damaged</NativeSelectOption>
            </NativeSelect>
          </div>
        </div>
        <Button onClick={receive} disabled={pending || !preview || preview.errors.length > 0}>
          {pending ? "Posting receipt…" : "Receive (post ledger)"}
        </Button>
      </div>

      <div className="space-y-4">
        <div className="rounded-lg border p-3">
          <p className="mb-2 text-sm font-medium">Decoded Application Identifiers</p>
          {!preview && <p className="text-sm text-muted-foreground">Waiting for scan…</p>}
          {preview && (
            <table className="w-full text-sm">
              <tbody>
                {preview.elements.map((el, i) => (
                  <tr key={i} className="border-t first:border-0">
                    <td className="py-1.5 pr-2 font-mono text-xs">({el.ai})</td>
                    <td className="py-1.5 pr-2 text-muted-foreground">{el.label}</td>
                    <td className="py-1.5 font-mono text-xs break-all">
                      {el.value}
                      {el.note && <span className="ml-1 font-sans text-muted-foreground">· {el.note}</span>}
                    </td>
                    <td className="py-1.5 text-right">{el.valid ? <StatusBadge status="OK" label="Valid" /> : <StatusBadge status="REJECTED" label="Invalid" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {preview?.errors.map((e) => <p key={e} className="mt-2 text-xs text-status-critical">{e}</p>)}
        </div>

        {received && (
          <div className="space-y-3 rounded-lg border border-primary/40 bg-primary/5 p-3">
            <p className="flex items-center gap-2 text-sm font-medium">
              <CheckCircle2Icon className="size-4 text-status-good" aria-hidden /> Pallet SSCC <span className="font-mono">{received.sscc}</span>
            </p>
            {received.crossDock ? (
              <p className="flex items-center gap-2 text-sm">
                <ArrowRightLeftIcon className="size-4" aria-hidden /> Cross-dock: matches urgent order {received.crossDock.orderNumber}. Send straight to outbound staging,
                no rack put-away (FR-WMS-009).
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Directed put-away recommendations (velocity, temperature/hazmat, free capacity, lot grouping):</p>
            )}
            <ol className="space-y-1 text-sm">
              {received.recommendations.map((r, i) => (
                <li key={r.binId} className="flex items-center justify-between gap-2 rounded-md bg-background px-2 py-1">
                  <span>
                    {i + 1}. <span className="font-mono">{r.code}</span>
                    {r.sameLot && <span className="ml-1 text-xs text-muted-foreground">· same lot already here</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">{r.freeKg} kg free</span>
                </li>
              ))}
            </ol>
            {canPutaway && received.recommendations[0] && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="hu">Scan pallet SSCC</Label>
                  <Input id="hu" value={huScan} onChange={(e) => setHuScan(e.target.value)} placeholder={`(00)${received.sscc}`} className="font-mono" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bin">Scan bin</Label>
                  <Input id="bin" value={binScan} onChange={(e) => setBinScan(e.target.value)} placeholder={received.recommendations[0].code} className="font-mono" />
                </div>
                <Button className="sm:col-span-2" onClick={putaway} disabled={pending || !binScan || !huScan}>
                  Confirm put-away
                </Button>
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  Tip: copy the SSCC and bin code shown above. A wrong scan plays the error buzz and flashes the screen red.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
