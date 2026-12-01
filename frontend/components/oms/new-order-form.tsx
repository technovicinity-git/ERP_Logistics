"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { createOrderAction, type CreateOrderState } from "@/app/actions/orders";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { fmtMoney } from "@/lib/format";

type SkuOpt = { id: string; label: string; merchantId: string; price: string; atp: number };

export function NewOrderForm({ merchants, skus, fixedMerchant }: { merchants: { id: string; name: string }[]; skus: SkuOpt[]; fixedMerchant?: string }) {
  const [state, formAction, pending] = useActionState<CreateOrderState, FormData>(createOrderAction, null);
  const [merchantId, setMerchantId] = useState(fixedMerchant ?? merchants[0]?.id);
  const [lines, setLines] = useState<{ skuId: string; qty: number }[]>([]);
  const [payment, setPayment] = useState<"COD" | "PREPAID">("COD");
  // One Idempotency-Key per logical submission; reused if the user retries after a network error.
  const keyRef = useRef<string | null>(null);

  const merchantSkus = useMemo(() => skus.filter((s) => s.merchantId === merchantId), [skus, merchantId]);
  const effectiveLines = lines.length ? lines : merchantSkus[0] ? [{ skuId: merchantSkus[0].id, qty: 1 }] : [];
  const totalPaise = effectiveLines.reduce((sum, l) => {
    const s = skus.find((x) => x.id === l.skuId);
    return s ? sum + Math.round(Number(s.price) * 100) * l.qty : sum;
  }, 0);
  const fe = state?.fieldErrors ?? {};

  function submit(fd: FormData) {
    keyRef.current ??= crypto.randomUUID();
    fd.set("idempotencyKey", keyRef.current);
    formAction(fd);
  }

  function setLine(i: number, patch: Partial<{ skuId: string; qty: number }>) {
    const base = lines.length ? lines : effectiveLines;
    setLines(base.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  }

  return (
    <form action={submit} className="space-y-6">
      <fieldset className="grid gap-4 md:grid-cols-3">
        <legend className="mb-2 text-sm font-medium">Merchant & service</legend>
        {!fixedMerchant && (
          <div className="space-y-1.5">
            <Label htmlFor="merchantId">Merchant</Label>
            <NativeSelect id="merchantId" name="merchantId" value={merchantId} onChange={(e) => { setMerchantId(e.target.value); setLines([]); }} className="w-full">
              {merchants.map((m) => (
                <NativeSelectOption key={m.id} value={m.id}>{m.name}</NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="serviceTier">Service tier</Label>
          <NativeSelect id="serviceTier" name="serviceTier" defaultValue="STANDARD" className="w-full">
            <NativeSelectOption value="STANDARD">Standard</NativeSelectOption>
            <NativeSelectOption value="EXPRESS">Express</NativeSelectOption>
            <NativeSelectOption value="SAME_DAY">Same day</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="paymentMode">Payment</Label>
          <NativeSelect id="paymentMode" name="paymentMode" value={payment} onChange={(e) => setPayment(e.target.value as "COD" | "PREPAID")} className="w-full">
            <NativeSelectOption value="COD">Cash on delivery</NativeSelectOption>
            <NativeSelectOption value="PREPAID">Prepaid</NativeSelectOption>
          </NativeSelect>
        </div>
      </fieldset>

      <fieldset className="grid gap-4 md:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Consignee</legend>
        <Field id="consigneeName" label="Full name" errors={fe.consigneeName}><Input id="consigneeName" name="consigneeName" required autoComplete="name" /></Field>
        <Field id="phone" label="Mobile" errors={fe.phone}><Input id="phone" name="phone" required inputMode="tel" placeholder="+91 98xxx xxxxx" autoComplete="tel" /></Field>
        <Field id="line1" label="Street address" errors={fe.line1} className="md:col-span-2"><Input id="line1" name="line1" required placeholder="Flat / house no., building, street" autoComplete="street-address" /></Field>
        <Field id="city" label="City" errors={fe.city}><Input id="city" name="city" required autoComplete="address-level2" /></Field>
        <Field id="postcode" label="PIN code" errors={fe.postcode} hint="Known demo PINs: 400050, 400069, 400601, 411038, 400703"><Input id="postcode" name="postcode" required inputMode="numeric" pattern="\d{6}" autoComplete="postal-code" /></Field>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-medium">Lines</legend>
        {effectiveLines.map((l, i) => {
          const sku = skus.find((s) => s.id === l.skuId);
          return (
            <div key={i} className="grid grid-cols-[1fr_6rem_auto] items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor={`sku-${i}`} className="sr-only">SKU</Label>
                <NativeSelect id={`sku-${i}`} name="skuId" value={l.skuId} onChange={(e) => setLine(i, { skuId: e.target.value })} className="w-full">
                  {merchantSkus.map((s) => (
                    <NativeSelectOption key={s.id} value={s.id}>{s.label} · ATP {s.atp}</NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`qty-${i}`} className="sr-only">Quantity</Label>
                <Input id={`qty-${i}`} name="qty" type="number" min={1} max={999} value={l.qty} onChange={(e) => setLine(i, { qty: Math.max(1, Number(e.target.value)) })} />
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label="Remove line" disabled={effectiveLines.length === 1} onClick={() => setLines(effectiveLines.filter((_, k) => k !== i))}>
                <Trash2Icon aria-hidden />
              </Button>
              {sku && l.qty > sku.atp && <p className="col-span-3 text-xs text-status-critical">Qty exceeds network ATP. The order may split or backorder.</p>}
            </div>
          );
        })}
        <Button type="button" variant="outline" size="sm" onClick={() => setLines([...effectiveLines, { skuId: merchantSkus[0]?.id, qty: 1 }])} disabled={!merchantSkus.length}>
          <PlusIcon aria-hidden /> Add line
        </Button>
        {fe.lines && <p className="text-xs text-status-critical">{fe.lines.join(" ")}</p>}
      </fieldset>

      <div className="flex flex-wrap items-end gap-4 rounded-lg border bg-muted/40 p-3">
        <div className="text-sm">
          <span className="block text-muted-foreground">Order total</span>
          <span className="text-lg font-semibold tabular-nums">{fmtMoney((totalPaise / 100).toFixed(2))}</span>
        </div>
        {payment === "COD" && (
          <div className="space-y-1">
            <Label htmlFor="prepaidDeposit">Verified prepaid deposit</Label>
            <Input id="prepaidDeposit" name="prepaidDeposit" inputMode="decimal" defaultValue="0" pattern="\d+(\.\d{1,2})?" className="w-36" />
          </div>
        )}
        <p className="max-w-md text-xs text-muted-foreground">
          The COD amount (total minus verified prepaid) is locked at confirmation. After that it changes only through a financial adjustment
          reason code (FR-OMS-004). High-risk COD orders trigger a WhatsApp/SMS buyer confirmation before dispatch.
        </p>
      </div>

      {state?.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Validating & geocoding…" : "Create draft order"}
      </Button>
    </form>
  );
}

function Field({ id, label, errors, hint, className, children }: { id: string; label: string; errors?: string[]; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !errors && <p className="text-xs text-muted-foreground">{hint}</p>}
      {errors && <p className="text-xs text-status-critical">{errors.join(" ")}</p>}
    </div>
  );
}
