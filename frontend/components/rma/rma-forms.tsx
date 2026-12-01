"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "@/components/ui/toast";
import { createRmaAction, inspectRmaAction, type CreateRmaState } from "@/app/actions/rma";
import { scanError, scanOk } from "@/lib/client/scan-feedback";

export function NewRmaForm({ deliveredOrders }: { deliveredOrders: string[] }) {
  const [state, action, pending] = useActionState<CreateRmaState, FormData>(createRmaAction, null);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_6rem_2fr_auto] sm:items-end">
      <div className="space-y-1">
        <Label htmlFor="orderNumber">Order number</Label>
        <Input id="orderNumber" name="orderNumber" list="delivered-orders" required placeholder="SO-26…" />
        <datalist id="delivered-orders">
          {deliveredOrders.map((o) => <option key={o} value={o} />)}
        </datalist>
      </div>
      <div className="space-y-1">
        <Label htmlFor="qty">Qty</Label>
        <Input id="qty" name="qty" type="number" min={1} defaultValue={1} required />
      </div>
      <div className="space-y-1">
        <Label htmlFor="reason">Return reason</Label>
        <Input id="reason" name="reason" required placeholder="e.g. Damaged on arrival" />
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Checking…" : "Request return"}</Button>
      {state?.error && (
        <Alert variant="destructive" className="sm:col-span-4">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
    </form>
  );
}

export function InspectionForm({ rmaId, gtin, serial, lot, perishable }: { rmaId: string; gtin: string; serial: string | null; lot: string | null; perishable: boolean }) {
  const [scan, setScan] = useState("");
  const [serialScan, setSerialScan] = useState("");
  const [photos, setPhotos] = useState(0);
  const [grade, setGrade] = useState<"A" | "B" | "C" | "D">("B");
  const [tempAbuse, setTempAbuse] = useState(false);
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await inspectRmaAction(rmaId, { scan, serial: serialScan, photos, grade, tempAbuse });
          if (!r.ok) {
            scanError();
            toast.add({ title: r.title, description: r.detail, type: "error" });
          } else {
            scanOk();
            toast.add({ title: r.message ?? "Inspected", type: "success" });
          }
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="rscan">Scan item GS1-128</Label>
          <Input id="rscan" value={scan} onChange={(e) => setScan(e.target.value)} className="font-mono" placeholder={`(01)${gtin}${lot ? `(10)${lot}` : ""}`} />
          <button type="button" className="text-xs text-primary hover:underline" onClick={() => setScan(`(01)${gtin}${lot ? `(10)${lot}` : ""}`)}>Use the shipped item&apos;s barcode (demo)</button>
        </div>
        {serial && (
          <div className="space-y-1">
            <Label htmlFor="rserial">Serial number</Label>
            <Input id="rserial" value={serialScan} onChange={(e) => setSerialScan(e.target.value)} className="font-mono" />
            <button type="button" className="text-xs text-primary hover:underline" onClick={() => setSerialScan(serial)}>Use the shipped serial (demo)</button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm">Photos attached: {photos}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => setPhotos(photos + 1)}>+ Add photo</Button>
        <span className="text-xs text-muted-foreground">Required: front/back exterior, tracking barcode, any damage or broken seals</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="grade">Condition grade</Label>
          <NativeSelect id="grade" value={grade} onChange={(e) => setGrade(e.target.value as typeof grade)} className="w-full">
            <NativeSelectOption value="A">A · Sealed / new</NativeSelectOption>
            <NativeSelectOption value="B">B · Open box / minor wear</NativeSelectOption>
            <NativeSelectOption value="C">C · Repairable / refurbishable</NativeSelectOption>
            <NativeSelectOption value="D">D · Defective / expired / unidentified</NativeSelectOption>
          </NativeSelect>
        </div>
        {perishable && (
          <label className="flex items-center gap-2 self-end text-sm">
            <Checkbox checked={tempAbuse} onCheckedChange={(v) => setTempAbuse(!!v)} /> Suspected cold-chain abuse or not enough shelf life left
          </label>
        )}
      </div>
      <Button type="submit" disabled={pending || !scan}>Record inspection</Button>
    </form>
  );
}
