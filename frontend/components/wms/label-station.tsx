"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { DownloadIcon, PrinterIcon, ScaleIcon, TagIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/toast";
import { generateSsccAction } from "@/app/actions/wms";
import { buildZpl } from "@/lib/domain/gs1";
import { chargeableWeight } from "@/lib/domain/rating";
import { downloadText, printZplViaWebUsb, readScaleKg, webSerialSupported, webUsbSupported } from "@/lib/client/peripherals";
import { Gs1Barcode } from "./gs1-barcode";

type PackOrder = { id: string; number: string; consignee: string[]; carrier: string; service: string; warehouseId: string; items: { sku: string; gtin: string; qty: number }[] };

const noop = () => () => {};

export function LabelStation({ orders, shipFrom }: { orders: PackOrder[]; shipFrom: Record<string, string[]> }) {
  // Hardware capability is client-only; server snapshot is "unsupported" to avoid hydration mismatch.
  const usbOk = useSyncExternalStore(noop, webUsbSupported, () => false);
  const serialOk = useSyncExternalStore(noop, webSerialSupported, () => false);
  const [orderId, setOrderId] = useState(orders[0]?.id ?? "");
  const [dims, setDims] = useState({ l: 40, w: 30, h: 25 });
  const [weight, setWeight] = useState("4.2");
  const [palletised, setPalletised] = useState(false);
  const [verified, setVerified] = useState<Record<string, boolean>>({});
  const [dpi, setDpi] = useState<203 | 300 | 600>(203);
  const [barHeight, setBarHeight] = useState(1.25);
  const [sscc, setSscc] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const order = orders.find((o) => o.id === orderId);
  const allVerified = !!order && order.items.every((i) => verified[`${order.id}:${i.gtin}`]);
  // Palletised: add pallet tare (~25 kg) and ~15 cm pallet height before rating (FR-WMS-010).
  const effHeight = dims.h + (palletised ? 15 : 0);
  const effWeight = (Number(weight) || 0) + (palletised ? 25 : 0);
  const cw = useMemo(
    () => chargeableWeight({ mode: "EXPRESS_AIR", lengthCm: String(dims.l), widthCm: String(dims.w), heightCm: String(effHeight), grossKg: effWeight.toFixed(2), pieces: 1 }),
    [dims.l, dims.w, effHeight, effWeight],
  );

  const zpl = order && sscc ? buildZpl({ sscc, shipFrom: shipFrom[order.warehouseId] ?? ["Acme 3PL"], shipTo: order.consignee, carrier: order.carrier, service: order.service, orderRef: order.number, weightKg: effWeight, dpi, barHeightIn: barHeight }) : null;

  function issue() {
    if (!order) return;
    start(async () => {
      const r = await generateSsccAction({ extension: palletised ? 1 : 0, orderId: order.id, type: palletised ? "PALLET" : "CARTON", warehouseId: order.warehouseId, weightKg: effWeight, dims: { ...dims, h: effHeight } });
      if (!r.ok) return void toast.add({ title: r.title, description: r.detail, type: "error" });
      setSscc(r.data!.sscc);
      toast.add({ title: r.message ?? "SSCC issued", type: "success" });
    });
  }

  async function printUsb() {
    if (!zpl) return;
    try {
      // Dual print: shipping label + packing slip in one job.
      const slip = `^XA^CI28^FO40,40^A0N,40,40^FDPACKING SLIP ${order!.number}^FS${order!.items.map((i, k) => `^FO40,${110 + k * 40}^A0N,28,28^FD${i.qty} x ${i.sku}^FS`).join("")}^XZ`;
      const name = await printZplViaWebUsb(zpl + "\n" + slip);
      toast.add({ title: `Sent to ${name}`, description: "Label + packing slip printed silently", type: "success" });
    } catch (e) {
      toast.add({ title: "WebUSB print failed", description: (e as Error).message, type: "error" });
    }
  }

  async function readScale() {
    try {
      const kg = await readScaleKg();
      setWeight(kg.toFixed(3));
      toast.add({ title: `Scale: ${kg} kg`, type: "success" });
    } catch (e) {
      toast.add({ title: "Scale read failed", description: (e as Error).message, type: "error" });
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div className="space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="order">Order at pack station</Label>
          <NativeSelect id="order" value={orderId} onChange={(e) => { setOrderId(e.target.value); setSscc(null); }} className="w-full">
            {orders.map((o) => <NativeSelectOption key={o.id} value={o.id}>{o.number} · {o.consignee[0]}</NativeSelectOption>)}
          </NativeSelect>
        </div>

        {order && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">1 · Item-to-carton verification</legend>
            {order.items.map((i) => {
              const k = `${order.id}:${i.gtin}`;
              return (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={!!verified[k]} onCheckedChange={(v) => setVerified((s) => ({ ...s, [k]: !!v }))} />
                  {i.qty} × {i.sku} <span className="font-mono text-xs text-muted-foreground">GTIN {i.gtin}</span>
                </label>
              );
            })}
            <p className="text-xs text-muted-foreground">On RF devices this step is a scan of each item barcode.</p>
          </fieldset>
        )}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">2 · Sealed dimensions & gross weight</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(["l", "w", "h"] as const).map((k) => (
              <div key={k} className="space-y-1">
                <Label htmlFor={`d-${k}`}>{k.toUpperCase()} (cm)</Label>
                <Input id={`d-${k}`} type="number" min={1} value={dims[k]} onChange={(e) => setDims({ ...dims, [k]: Number(e.target.value) })} />
              </div>
            ))}
            <div className="space-y-1">
              <Label htmlFor="wt">Gross (kg)</Label>
              <Input id="wt" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={palletised} onCheckedChange={(v) => setPalletised(!!v)} /> Palletised (+25 kg tare, +15 cm height)
            </label>
            <Button type="button" variant="outline" size="sm" onClick={readScale} disabled={!serialOk} title={serialOk ? "" : "WebSerial not supported in this browser"}>
              <ScaleIcon aria-hidden /> Read bench scale
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Express-air rating: volumetric {cw.volumetric} kg vs actual {cw.actual} kg, so chargeable <strong>{cw.chargeable} kg</strong> ({cw.basis.toLowerCase()}).
          </p>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">3 · Label settings</legend>
          <div className="flex flex-wrap gap-3">
            <NativeSelect value={dpi} onChange={(e) => setDpi(Number(e.target.value) as 203 | 300 | 600)} aria-label="Printer resolution">
              <NativeSelectOption value={203}>203 dpi</NativeSelectOption>
              <NativeSelectOption value={300}>300 dpi</NativeSelectOption>
              <NativeSelectOption value={600}>600 dpi</NativeSelectOption>
            </NativeSelect>
            <NativeSelect value={barHeight} onChange={(e) => setBarHeight(Number(e.target.value))} aria-label="Bar height">
              <NativeSelectOption value={1.25}>1.25&quot; bar (GS1 standard)</NativeSelectOption>
              <NativeSelectOption value={1}>1.00&quot; bar</NativeSelectOption>
              <NativeSelectOption value={0.75}>0.75&quot; bar (retailer guide)</NativeSelectOption>
            </NativeSelect>
          </div>
        </fieldset>

        <div className="flex flex-wrap gap-2">
          <Button onClick={issue} disabled={pending || !allVerified || !(Number(weight) > 0)} title={allVerified ? "" : "Verify every item first"}>
            <TagIcon aria-hidden /> {sscc ? "Issue new SSCC" : "Issue SSCC & build label"}
          </Button>
          <Button variant="outline" onClick={printUsb} disabled={!zpl || !usbOk} title={usbOk ? "" : "WebUSB not supported. Use QZ Tray or PDF."}>
            <PrinterIcon aria-hidden /> Silent print (WebUSB)
          </Button>
          <Button variant="outline" onClick={() => zpl && downloadText(`${sscc}.zpl`, zpl)} disabled={!zpl}>
            <DownloadIcon aria-hidden /> ZPL file
          </Button>
          <Button variant="outline" onClick={() => window.print()} disabled={!zpl}>
            PDF fallback
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-sm font-medium">4&quot; × 6&quot; label preview</p>
        <div id="label-print" className="mx-auto aspect-[4/6] w-full max-w-[22rem] rounded-md border bg-white p-4 font-sans text-[11px] leading-tight text-black shadow-sm">
          {order && sscc ? (
            <div className="flex h-full flex-col">
              <div className="grid grid-cols-2 gap-2 border-b border-black pb-2">
                <div>
                  <p className="font-bold">FROM</p>
                  {(shipFrom[order.warehouseId] ?? []).map((l) => <p key={l}>{l}</p>)}
                </div>
                <div>
                  <p className="font-bold">TO</p>
                  {order.consignee.map((l) => <p key={l} className="font-semibold">{l}</p>)}
                </div>
              </div>
              <div className="border-b border-black py-2">
                <p className="text-sm font-bold">{order.carrier} · {order.service}</p>
                <p>ORDER {order.number} · WT {effWeight.toFixed(1)} KG</p>
              </div>
              <div className="py-2">
                <p className="font-bold">SSCC</p>
                <p className="font-mono text-sm">(00) {sscc}</p>
              </div>
              <div className="mt-auto">
                <Gs1Barcode data={`00${sscc}`} className="w-full" height={barHeight * 64} />
                <p className="mt-1 text-center font-mono text-xs">(00) {sscc}</p>
              </div>
            </div>
          ) : (
            <p className="grid h-full place-items-center text-center text-neutral-500">Verify items and issue an SSCC to preview the label</p>
          )}
        </div>
        {zpl && (
          <details className="rounded-md border p-2">
            <summary className="cursor-pointer text-xs text-muted-foreground">ZPL II source ({dpi} dpi)</summary>
            <pre className="mt-2 max-h-60 overflow-auto font-mono text-[10px]">{zpl}</pre>
          </details>
        )}
      </div>
      <style>{`@media print { body * { visibility: hidden; } #label-print, #label-print * { visibility: visible; } #label-print { position: fixed; inset: 0; width: 4in; height: 6in; border: 0; box-shadow: none; } }`}</style>
    </div>
  );
}
