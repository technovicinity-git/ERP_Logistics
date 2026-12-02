"use client";

import { useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, InfoIcon, PackageCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { createBookingAction } from "@/app/actions/customer";
import { PARCEL_LIMITS, PARCEL_SERVICES, quoteParcel, type ParcelService } from "@/lib/domain/retail-tariff";
import { fmtMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

type Address = { name: string; phone: string; line1: string; city: string; postcode: string };
type Form = {
  pickup: Address & { date: string; slot: "MORNING" | "AFTERNOON" };
  recipient: Address;
  parcel: { lengthCm: string; widthCm: string; heightCm: string; weightKg: string; pieces: number; contents: string; declaredValue: string; fragile: boolean };
  service: ParcelService;
  payment: "PAY_AT_PICKUP" | "COD";
  codAmount: string;
};

const STEPS = ["Pickup", "Recipient", "Parcel", "Service & payment", "Review"] as const;
const PHONE = /^\+?[\d\s-]{8,18}$/;
const DEC = /^\d+(\.\d{1,2})?$/;

function stepOf(path: string): number {
  if (path.startsWith("pickup")) return 0;
  if (path.startsWith("recipient")) return 1;
  if (path.startsWith("parcel")) return 2;
  if (["service", "payment", "codAmount"].includes(path)) return 3;
  return 4;
}

function validateAddress(prefix: string, a: Address, e: Record<string, string>) {
  if (a.name.trim().length < 2) e[`${prefix}.name`] = "Name is required";
  if (!PHONE.test(a.phone.trim())) e[`${prefix}.phone`] = "Enter a valid phone number";
  if (a.line1.trim().length < 6) e[`${prefix}.line1`] = "Enter the full street address";
  if (a.city.trim().length < 2) e[`${prefix}.city`] = "City is required";
  if (!/^\d{6}$/.test(a.postcode.trim())) e[`${prefix}.postcode`] = "6-digit PIN code";
}

function validateStep(step: number, f: Form, today: string, maxDate: string): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 0) {
    validateAddress("pickup", f.pickup, e);
    if (!f.pickup.date) e["pickup.date"] = "Choose a pickup date";
    else if (today && (f.pickup.date < today || f.pickup.date > maxDate)) e["pickup.date"] = "Pick a date within the next 7 days";
  }
  if (step === 1) validateAddress("recipient", f.recipient, e);
  if (step === 2) {
    const p = f.parcel;
    for (const [k, label, max] of [["lengthCm", "Length", PARCEL_LIMITS.maxSideCm], ["widthCm", "Width", PARCEL_LIMITS.maxSideCm], ["heightCm", "Height", PARCEL_LIMITS.maxSideCm], ["weightKg", "Weight", PARCEL_LIMITS.maxKg]] as const) {
      if (!DEC.test(p[k]) || Number(p[k]) <= 0 || Number(p[k]) > max) e[`parcel.${k}`] = `${label}: 0–${max}`;
    }
    if (p.contents.trim().length < 3) e["parcel.contents"] = "Describe the contents";
    if (!DEC.test(p.declaredValue) || Number(p.declaredValue) > PARCEL_LIMITS.maxDeclared) e["parcel.declaredValue"] = `Up to ৳${PARCEL_LIMITS.maxDeclared.toLocaleString("en-GB")}`;
  }
  if (step === 3) {
    if (f.service === "SAME_DAY" && f.pickup.city.trim().toLowerCase() !== f.recipient.city.trim().toLowerCase()) e.service = "Same-day only works when pickup and delivery are in the same city";
    if (f.payment === "COD" && (!DEC.test(f.codAmount) || Number(f.codAmount) <= 0 || Number(f.codAmount) > PARCEL_LIMITS.maxCod)) e.codAmount = `Enter ৳1–৳${PARCEL_LIMITS.maxCod.toLocaleString("en-GB")}`;
  }
  return e;
}

const noop = () => () => {};
const isoDay = (offsetDays: number) => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function SendWizard({ profile, recentRecipients }: { profile: { name: string; phone: string }; recentRecipients: Address[] }) {
  // Dates come from the browser clock (client-only snapshot avoids hydration mismatch).
  const today = useSyncExternalStore(noop, () => isoDay(0), () => "");
  const maxDate = useSyncExternalStore(noop, () => isoDay(7), () => "");

  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [pending, start] = useTransition();
  const key = useRef<string | null>(null);
  const [f, setF] = useState<Form>({
    pickup: { name: profile.name, phone: profile.phone, line1: "", city: "", postcode: "", date: "", slot: "MORNING" },
    recipient: { name: "", phone: "", line1: "", city: "", postcode: "" },
    parcel: { lengthCm: "30", widthCm: "20", heightCm: "15", weightKg: "1.5", pieces: 1, contents: "", declaredValue: "1000", fragile: false },
    service: "STANDARD",
    payment: "PAY_AT_PICKUP",
    codAmount: "",
  });

  const quoteFor = (service: ParcelService) => quoteParcel({ service, ...f.parcel, payment: f.payment, codAmount: f.codAmount || "0" });
  const quote = quoteFor(f.service);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const setIn = <K extends "pickup" | "recipient" | "parcel">(k: K, patch: Partial<Form[K]>) => setF((p) => ({ ...p, [k]: { ...p[k], ...patch } }));

  function next() {
    const e = validateStep(step, f, today, maxDate);
    setErrors(e);
    if (Object.keys(e).length === 0) setStep(step + 1);
  }

  function submit() {
    // Re-validate every step before sending; the server validates again.
    for (let s = 0; s < 4; s++) {
      const e = validateStep(s, f, today, maxDate);
      if (Object.keys(e).length) {
        setErrors(e);
        setStep(s);
        return;
      }
    }
    key.current ??= crypto.randomUUID();
    setServerError(null);
    start(async () => {
      const r = await createBookingAction({ ...f, idempotencyKey: key.current, prohibitedConfirmed: agree });
      // On success the action redirects to the new parcel page.
      if (r?.error) {
        setServerError(r.error);
        const fe = r.fieldErrors ?? {};
        setErrors(fe);
        const first = Object.keys(fe)[0];
        if (first) setStep(stepOf(first));
      }
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-6">
        <ol className="flex flex-wrap gap-2" aria-label="Booking steps">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => i < step && setStep(i)}
                disabled={i > step}
                aria-current={i === step ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
                  i === step && "border-primary bg-primary/10 font-medium text-primary",
                  i < step && "hover:bg-muted",
                  i > step && "text-muted-foreground",
                )}
              >
                <span className={cn("grid size-5 place-items-center rounded-full text-xs", i < step ? "bg-primary text-primary-foreground" : i === step ? "bg-primary text-primary-foreground" : "bg-muted")}>
                  {i < step ? <CheckIcon className="size-3" aria-hidden /> : i + 1}
                </span>
                {s}
              </button>
            </li>
          ))}
        </ol>

        <div className="rounded-xl border p-4 sm:p-6">
          {step === 0 && (
            <Step title="Where should we pick it up?" description="Our courier will collect the parcel from this address.">
              <AddressFields prefix="pickup" value={f.pickup} onChange={(p) => setIn("pickup", p)} errors={errors} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Pickup date" id="pickup.date" error={errors["pickup.date"]}>
                  <Input id="pickup.date" type="date" min={today || undefined} max={maxDate || undefined} value={f.pickup.date} onChange={(e) => setIn("pickup", { date: e.target.value })} />
                </Field>
                <fieldset className="space-y-1.5">
                  <legend className="text-sm font-medium">Time slot</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {([["MORNING", "9 am – 1 pm"], ["AFTERNOON", "2 pm – 6 pm"]] as const).map(([v, l]) => (
                      <label key={v} className={cn("flex cursor-pointer items-center justify-center rounded-lg border px-3 py-2 text-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50", f.pickup.slot === v && "border-primary bg-primary/5 font-medium")}>
                        <input type="radio" name="slot" value={v} checked={f.pickup.slot === v} onChange={() => setIn("pickup", { slot: v })} className="sr-only" />
                        {l}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
            </Step>
          )}

          {step === 1 && (
            <Step title="Who is it going to?" description="We'll text the recipient their tracking link.">
              {recentRecipients.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Recent:</span>
                  {recentRecipients.map((r) => (
                    <Button key={`${r.name}-${r.postcode}`} type="button" variant="outline" size="sm" onClick={() => setIn("recipient", r)}>
                      {r.name} · {r.city}
                    </Button>
                  ))}
                </div>
              )}
              <AddressFields prefix="recipient" value={f.recipient} onChange={(p) => setIn("recipient", p)} errors={errors} />
            </Step>
          )}

          {step === 2 && (
            <Step title="What are you sending?" description="Measure the packed box. Price is based on whichever is higher: actual weight or size (L×W×H ÷ 5000).">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {([["lengthCm", "Length (cm)"], ["widthCm", "Width (cm)"], ["heightCm", "Height (cm)"], ["weightKg", "Weight (kg)"]] as const).map(([k, l]) => (
                  <Field key={k} label={l} id={`parcel.${k}`} error={errors[`parcel.${k}`]}>
                    <Input id={`parcel.${k}`} inputMode="decimal" value={f.parcel[k]} onChange={(e) => setIn("parcel", { [k]: e.target.value } as Partial<Form["parcel"]>)} />
                  </Field>
                ))}
              </div>
              <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
                <Field label="Boxes" id="parcel.pieces" error={errors["parcel.pieces"]}>
                  <Input id="parcel.pieces" type="number" min={1} max={PARCEL_LIMITS.maxPieces} value={f.parcel.pieces} onChange={(e) => setIn("parcel", { pieces: Math.min(PARCEL_LIMITS.maxPieces, Math.max(1, Number(e.target.value) || 1)) })} />
                </Field>
                <Field label="Contents" id="parcel.contents" error={errors["parcel.contents"]}>
                  <Input id="parcel.contents" placeholder="e.g. Books, clothes, documents" value={f.parcel.contents} onChange={(e) => setIn("parcel", { contents: e.target.value })} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
                <Field label="Declared value (৳)" id="parcel.declaredValue" error={errors["parcel.declaredValue"]} hint="Above ৳5,000 we add transit cover at 0.5%.">
                  <Input id="parcel.declaredValue" inputMode="decimal" value={f.parcel.declaredValue} onChange={(e) => setIn("parcel", { declaredValue: e.target.value })} />
                </Field>
                <label className="flex items-center gap-2 pb-2 text-sm">
                  <Checkbox checked={f.parcel.fragile} onCheckedChange={(v) => setIn("parcel", { fragile: !!v })} /> Fragile (+৳40 careful handling)
                </label>
              </div>
            </Step>
          )}

          {step === 3 && (
            <Step title="Choose a service" description="Prices include fuel surcharge; GST is added at checkout.">
              <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Service">
                {(Object.keys(PARCEL_SERVICES) as ParcelService[]).map((s) => {
                  const q = quoteFor(s);
                  return (
                    <label key={s} className={cn("flex cursor-pointer flex-col gap-1 rounded-xl border p-4 has-focus-visible:ring-3 has-focus-visible:ring-ring/50", f.service === s ? "border-primary bg-primary/5" : "hover:bg-muted/50")}>
                      <input type="radio" name="service" value={s} checked={f.service === s} onChange={() => set("service", s)} className="sr-only" />
                      <span className="font-medium">{PARCEL_SERVICES[s].label}</span>
                      <span className="text-xs text-muted-foreground">{PARCEL_SERVICES[s].eta}</span>
                      <span className="mt-2 text-lg font-semibold tabular-nums">{fmtMoney(q.total)}</span>
                    </label>
                  );
                })}
              </div>
              {errors.service && <p className="text-sm text-status-critical">{errors.service}</p>}
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Payment</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className={cn("flex cursor-pointer flex-col rounded-lg border p-3 text-sm", f.payment === "PAY_AT_PICKUP" && "border-primary bg-primary/5")}>
                    <input type="radio" name="payment" checked={f.payment === "PAY_AT_PICKUP"} onChange={() => set("payment", "PAY_AT_PICKUP")} className="sr-only" />
                    <span className="font-medium">I&apos;ll pay at pickup</span>
                    <span className="text-xs text-muted-foreground">Cash or UPI to the courier</span>
                  </label>
                  <label className={cn("flex cursor-pointer flex-col rounded-lg border p-3 text-sm", f.payment === "COD" && "border-primary bg-primary/5")}>
                    <input type="radio" name="payment" checked={f.payment === "COD"} onChange={() => set("payment", "COD")} className="sr-only" />
                    <span className="font-medium">Collect cash from recipient (COD)</span>
                    <span className="text-xs text-muted-foreground">We collect it and pay you out. Fee 1.75%, minimum ৳35.</span>
                  </label>
                </div>
                {f.payment === "COD" && (
                  <Field label="Amount to collect from recipient (৳)" id="codAmount" error={errors.codAmount}>
                    <Input id="codAmount" inputMode="decimal" value={f.codAmount} onChange={(e) => set("codAmount", e.target.value)} className="sm:max-w-xs" />
                  </Field>
                )}
              </fieldset>
            </Step>
          )}

          {step === 4 && (
            <Step title="Review and confirm" description="Check the details. You can still cancel for free until the parcel is picked up.">
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <Summary title="Pickup" onEdit={() => setStep(0)}>
                  {f.pickup.name} · {f.pickup.phone}
                  <br />
                  {f.pickup.line1}, {f.pickup.city} {f.pickup.postcode}
                  <br />
                  {f.pickup.date} · {f.pickup.slot === "MORNING" ? "9 am – 1 pm" : "2 pm – 6 pm"}
                </Summary>
                <Summary title="Deliver to" onEdit={() => setStep(1)}>
                  {f.recipient.name} · {f.recipient.phone}
                  <br />
                  {f.recipient.line1}, {f.recipient.city} {f.recipient.postcode}
                </Summary>
                <Summary title="Parcel" onEdit={() => setStep(2)}>
                  {f.parcel.pieces} × {f.parcel.lengthCm}×{f.parcel.widthCm}×{f.parcel.heightCm} cm, {f.parcel.weightKg} kg
                  <br />
                  {f.parcel.contents} · declared {fmtMoney(Number(f.parcel.declaredValue || 0).toFixed(2))}
                  {f.parcel.fragile && " · fragile"}
                </Summary>
                <Summary title="Service & payment" onEdit={() => setStep(3)}>
                  {PARCEL_SERVICES[f.service].label} ({PARCEL_SERVICES[f.service].eta})
                  <br />
                  {f.payment === "COD" ? `COD: collect ${fmtMoney(Number(f.codAmount || 0).toFixed(2))} from recipient` : "Pay at pickup"}
                </Summary>
              </dl>
              <div className="flex gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
                <InfoIcon className="size-4 shrink-0" aria-hidden />
                Not allowed: cash or valuables, batteries and other dangerous goods, flammables, liquids over 1 L, perishables, weapons, illegal items.
              </div>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={agree} onCheckedChange={(v) => setAgree(!!v)} className="mt-0.5" />
                <span>I confirm this parcel contains no prohibited items, and the details above are correct.</span>
              </label>
              {errors.prohibitedConfirmed && <p className="text-sm text-status-critical">{errors.prohibitedConfirmed}</p>}
            </Step>
          )}

          {serverError && (
            <Alert variant="destructive" className="mt-4">
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}

          <div className="mt-6 flex items-center justify-between gap-2 border-t pt-4">
            <Button type="button" variant="ghost" onClick={() => setStep(step - 1)} disabled={step === 0 || pending}>
              <ChevronLeftIcon aria-hidden /> Back
            </Button>
            {step < 4 ? (
              <Button type="button" onClick={next}>
                Continue <ChevronRightIcon aria-hidden />
              </Button>
            ) : (
              <Button type="button" size="lg" onClick={submit} disabled={!agree || pending}>
                <PackageCheckIcon aria-hidden /> {pending ? "Booking…" : `Confirm & book · ${fmtMoney(quote.total)}`}
              </Button>
            )}
          </div>
        </div>
      </div>

      <aside className="h-fit space-y-3 rounded-xl border p-4 lg:sticky lg:top-20" aria-label="Price summary" aria-live="polite">
        <p className="font-medium">Price estimate</p>
        <p className="text-xs text-muted-foreground">
          {PARCEL_SERVICES[f.service].label} · chargeable {quote.chargeableKg} kg ({quote.basis === "VOLUMETRIC" ? "by size" : "by weight"})
        </p>
        <table className="w-full text-sm">
          <tbody>
            {quote.lines.map((l) => (
              <tr key={l.label}>
                <td className="py-1 pr-2 text-muted-foreground">{l.label}</td>
                <td className="py-1 text-right tabular-nums">{fmtMoney(l.amount)}</td>
              </tr>
            ))}
            <tr>
              <td className="py-1 pr-2 text-muted-foreground">GST 18%</td>
              <td className="py-1 text-right tabular-nums">{fmtMoney(quote.gst)}</td>
            </tr>
            <tr className="border-t font-semibold">
              <td className="pt-2">Total</td>
              <td className="pt-2 text-right tabular-nums">{fmtMoney(quote.total)}</td>
            </tr>
          </tbody>
        </table>
        <p className="text-xs text-muted-foreground">The final price is confirmed on our server when you book. It only changes if the courier measures a different size or weight.</p>
      </aside>
    </div>
  );
}

function Step({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Field({ label, id, error, hint, children }: { label: string; id: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-status-critical">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function AddressFields({ prefix, value, onChange, errors }: { prefix: string; value: Address; onChange: (p: Partial<Address>) => void; errors: Record<string, string> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Full name" id={`${prefix}.name`} error={errors[`${prefix}.name`]}>
        <Input id={`${prefix}.name`} autoComplete="name" value={value.name} onChange={(e) => onChange({ name: e.target.value })} />
      </Field>
      <Field label="Mobile number" id={`${prefix}.phone`} error={errors[`${prefix}.phone`]}>
        <Input id={`${prefix}.phone`} type="tel" autoComplete="tel" value={value.phone} onChange={(e) => onChange({ phone: e.target.value })} />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Street address" id={`${prefix}.line1`} error={errors[`${prefix}.line1`]}>
          <Textarea id={`${prefix}.line1`} rows={2} autoComplete="street-address" placeholder="Flat / house no., building, street, landmark" value={value.line1} onChange={(e) => onChange({ line1: e.target.value })} />
        </Field>
      </div>
      <Field label="City" id={`${prefix}.city`} error={errors[`${prefix}.city`]}>
        <Input id={`${prefix}.city`} autoComplete="address-level2" value={value.city} onChange={(e) => onChange({ city: e.target.value })} />
      </Field>
      <Field label="PIN code" id={`${prefix}.postcode`} error={errors[`${prefix}.postcode`]}>
        <Input id={`${prefix}.postcode`} inputMode="numeric" maxLength={6} autoComplete="postal-code" value={value.postcode} onChange={(e) => onChange({ postcode: e.target.value.replace(/\D/g, "") })} />
      </Field>
    </div>
  );
}

function Summary({ title, onEdit, children }: { title: string; onEdit: () => void; children: ReactNode }) {
  return (
    <div className="space-y-1 rounded-lg border p-3">
      <div className="flex items-center justify-between">
        <dt className="font-medium">{title}</dt>
        <button type="button" onClick={onEdit} className="text-xs text-primary hover:underline">
          Edit
        </button>
      </div>
      <dd className="text-muted-foreground">{children}</dd>
    </div>
  );
}
