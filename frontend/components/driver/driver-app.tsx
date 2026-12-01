"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { CameraIcon, ChevronLeftIcon, MapPinIcon, PackageCheckIcon, PackageXIcon, ShieldAlertIcon, WalletIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/app/status-badge";
import { compressImage, enqueue, flushQueue, kvGet, kvSet } from "@/lib/client/offline-queue";
import { scanError, scanOk } from "@/lib/client/scan-feedback";
import { SignaturePad } from "./signature-pad";

export type DriverStop = {
  id: string;
  seq: number;
  consignee: string;
  address: string;
  lat: number;
  lng: number;
  window: string;
  status: string;
  cod: string;
  instructions: string;
  evidence: ("SIGNATURE" | "PHOTO" | "OTP" | "TEMP")[];
  items: number;
  demoOtp: string;
};

export type DriverManifest = {
  routeCode: string;
  date: string;
  hub: string;
  vehicle: { id: string; plate: string; odometerKm: number; reefer: boolean } | null;
  preTripCleared: boolean;
  interlocked: string[];
  wallet: { cashInHand: string; floatCap: string };
  stops: DriverStop[];
};

const NDR_REASONS = ["CUSTOMER_UNAVAILABLE", "INCORRECT_ADDRESS", "PREMISES_CLOSED", "COD_REFUSED", "PHONE_UNREACHABLE", "RESCHEDULE_REQUESTED"];
const DVIR_ITEMS = ["Brakes", "Tyres", "Steering", "Lights & indicators", "Horn & mirrors", "Reefer unit", "Load securing", "Fluid leaks"];
const CRITICAL_ITEMS = new Set(["Brakes", "Tyres", "Steering", "Reefer unit"]);
const DENOMS = [2000, 500, 200, 100, 50, 20, 10];

function fmt(amount: string | number) {
  const n = typeof amount === "string" ? Number(amount) : amount;
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

async function showResults() {
  const r = await flushQueue();
  for (const x of r.results) {
    toast.add({ title: x.ok ? "Synced" : "Rejected by server", description: x.detail, type: x.ok ? "success" : "error" });
    if (!x.ok) scanError();
  }
}

export function DriverApp({ manifest: serverManifest }: { manifest: DriverManifest }) {
  const [manifest, setManifest] = useState(serverManifest);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [preTrip, setPreTrip] = useState(serverManifest.preTripCleared);
  const [openStop, setOpenStop] = useState<string | null>(null);

  // FR-LMD-001: precache the day's manifest; on an offline reload, local state wins.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await kvSet("manifest", serverManifest);
        const saved = await kvGet<{ overrides: Record<string, string>; preTrip: boolean; date: string }>("driver-local");
        if (alive && saved && saved.date === serverManifest.date) {
          setOverrides(saved.overrides);
          setPreTrip((p) => p || saved.preTrip);
        }
      } catch {
        const cached = await kvGet<DriverManifest>("manifest").catch(() => undefined);
        if (alive && cached) setManifest(cached);
      }
    })();
    return () => {
      alive = false;
    };
  }, [serverManifest]);

  function persist(nextOverrides: Record<string, string>, nextPreTrip = preTrip) {
    setOverrides(nextOverrides);
    void kvSet("driver-local", { overrides: nextOverrides, preTrip: nextPreTrip, date: manifest.date });
  }

  const stops = useMemo(() => manifest.stops.map((s) => ({ ...s, status: overrides[s.id] ?? s.status })), [manifest.stops, overrides]);
  const current = stops.find((s) => s.id === openStop);
  const done = stops.filter((s) => ["DELIVERED", "PARTIAL"].includes(s.status)).length;

  if (manifest.interlocked.length) {
    return (
      <div className="space-y-3 rounded-xl border border-status-critical/40 bg-status-critical/10 p-4">
        <p className="flex items-center gap-2 text-lg font-semibold text-status-critical">
          <ShieldAlertIcon aria-hidden /> Dispatch blocked
        </p>
        {manifest.interlocked.map((r) => <p key={r}>{r}</p>)}
        <p className="text-sm">Contact your fleet manager. You can&apos;t start this route until maintenance clears the vehicle.</p>
      </div>
    );
  }

  if (!preTrip && manifest.vehicle) {
    return <PreTripDvir vehicle={manifest.vehicle} onDone={(clear) => { setPreTrip(clear); persist(overrides, clear); }} />;
  }

  if (current) {
    return (
      <StopScreen
        stop={current}
        onBack={() => setOpenStop(null)}
        onStatus={(st) => {
          persist({ ...overrides, [current.id]: st });
          setOpenStop(null);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border p-3">
          <p className="text-xs text-muted-foreground">Route {manifest.routeCode}</p>
          <p className="text-2xl font-semibold tabular-nums">{done}/{stops.length}</p>
          <p className="text-xs text-muted-foreground">stops done · {manifest.vehicle?.plate}</p>
        </div>
        <div className="rounded-xl border p-3">
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><WalletIcon className="size-3" aria-hidden /> Cash in hand</p>
          <p className={`text-2xl font-semibold tabular-nums ${Number(manifest.wallet.cashInHand) > Number(manifest.wallet.floatCap) ? "text-status-critical" : ""}`}>{fmt(manifest.wallet.cashInHand)}</p>
          <p className="text-xs text-muted-foreground">float cap {fmt(manifest.wallet.floatCap)}</p>
        </div>
      </div>
      <ol className="space-y-2">
        {stops.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => setOpenStop(s.id)}
              className="flex w-full items-start gap-3 rounded-xl border p-3 text-left active:bg-muted"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-lg font-semibold tabular-nums">{s.seq}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{s.consignee}</span>
                  <StatusBadge status={s.status} />
                </span>
                <span className="block truncate text-sm text-muted-foreground">{s.address}</span>
                <span className="block text-xs text-muted-foreground">
                  {s.window}
                  {Number(s.cod) > 0 && ` · COD ${fmt(s.cod)}`}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function PreTripDvir({ vehicle, onDone }: { vehicle: NonNullable<DriverManifest["vehicle"]>; onDone: (clear: boolean) => void }) {
  const items = DVIR_ITEMS.filter((i) => i !== "Reefer unit" || vehicle.reefer);
  const [defects, setDefects] = useState<Record<string, string>>({});
  const [odo, setOdo] = useState(String(vehicle.odometerKm));
  const [pending, start] = useTransition();
  const critical = Object.keys(defects).some((k) => CRITICAL_ITEMS.has(k));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          await enqueue({
            type: "DVIR_SUBMITTED",
            payload: { vehicleId: vehicle.id, kind: "PRE_TRIP", odometerKm: Number(odo), defects: Object.entries(defects).map(([item, note]) => ({ item, note, severity: CRITICAL_ITEMS.has(item) ? "CRITICAL" : "MINOR" })) },
          });
          if (critical) {
            scanError();
            toast.add({ title: "Critical defect reported", description: "Dispatch interlock applied. A work order is opened once this syncs.", type: "error" });
          } else {
            scanOk();
            toast.add({ title: "Pre-trip inspection saved", description: "Queued for sync. Route unlocked.", type: "success" });
          }
          onDone(!critical);
          void showResults();
        });
      }}
    >
      <div>
        <h2 className="text-lg font-semibold">Pre-trip inspection · {vehicle.plate}</h2>
        <p className="text-sm text-muted-foreground">Tick anything that&apos;s defective. Brakes, tyres, steering or reefer defects block dispatch (FR-FLT-002).</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="odo">Odometer (km)</Label>
        <Input id="odo" inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value)} />
      </div>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item} className="rounded-xl border p-3">
            <label className="flex items-center gap-3 text-base">
              <Checkbox className="size-6" checked={item in defects} onCheckedChange={(v) => setDefects((d) => { const n = { ...d }; if (v) n[item] = ""; else delete n[item]; return n; })} />
              {item} defective
              {CRITICAL_ITEMS.has(item) && <span className="ml-auto text-xs text-muted-foreground">critical</span>}
            </label>
            {item in defects && <Input className="mt-2" placeholder="Describe the defect" value={defects[item]} onChange={(e) => setDefects({ ...defects, [item]: e.target.value })} />}
          </li>
        ))}
      </ul>
      <Button type="submit" size="lg" className="h-14 w-full text-base" variant={critical ? "destructive" : "default"} disabled={pending}>
        {critical ? "Report defect & lock vehicle" : "Vehicle OK. Start route"}
      </Button>
    </form>
  );
}

type GpsMode = "device" | "destination" | "far";

function StopScreen({ stop, onBack, onStatus }: { stop: DriverStop; onBack: () => void; onStatus: (status: string) => void }) {
  const [mode, setMode] = useState<"deliver" | "ndr">("deliver");
  const [signedBy, setSignedBy] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [otp, setOtp] = useState("");
  const [temp, setTemp] = useState("");
  const [rejected, setRejected] = useState(0);
  const [rejectReason, setRejectReason] = useState("DAMAGED_IN_TRANSIT");
  const [gpsMode, setGpsMode] = useState<GpsMode>("destination");
  const [override, setOverride] = useState("");
  const [denoms, setDenoms] = useState<Record<number, number>>({});
  const [ndrReason, setNdrReason] = useState(NDR_REASONS[0]);
  const [ndrNote, setNdrNote] = useState("");
  const [pending, start] = useTransition();

  const delivered = stop.items - rejected;
  const codDue = Number(stop.cod) > 0 ? (Number(stop.cod) * delivered) / stop.items : 0;
  const cashCounted = DENOMS.reduce((a, d) => a + d * (denoms[d] ?? 0), 0);
  const finished = ["DELIVERED", "PARTIAL", "NDR_OPEN", "RTO_INITIATED"].includes(stop.status);

  async function position(): Promise<{ lat: number; lng: number }> {
    if (gpsMode === "destination") return { lat: stop.lat + 0.0003, lng: stop.lng + 0.0002 };
    if (gpsMode === "far") return { lat: stop.lat + 0.0038, lng: stop.lng };
    return new Promise((res) =>
      navigator.geolocation.getCurrentPosition(
        (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => res({ lat: stop.lat, lng: stop.lng }),
        { enableHighAccuracy: true, timeout: 8000 },
      ),
    );
  }

  function deliver() {
    start(async () => {
      const pos = await position();
      await enqueue({ type: "ARRIVED", stopId: stop.id, payload: pos });
      await enqueue({
        type: "POD_CAPTURED",
        stopId: stop.id,
        payload: { signedBy, signature, photos, otp, tempC: temp === "" ? null : Number(temp), ...pos, override, deliveredQty: delivered, rejectedQty: rejected, rejectionReason: rejected ? rejectReason : undefined },
      });
      if (codDue > 0) await enqueue({ type: "COD_COLLECTED", stopId: stop.id, payload: { amount: cashCounted.toFixed(2), denominations: denoms } });
      scanOk();
      toast.add({ title: "ePOD saved on device", description: navigator.onLine ? "Syncing…" : "Offline: it will sync when you're back online.", type: "success" });
      onStatus(rejected ? "PARTIAL" : "DELIVERED");
      void showResults();
    });
  }

  function logNdr() {
    start(async () => {
      const pos = await position();
      await enqueue({ type: "ARRIVED", stopId: stop.id, payload: pos });
      await enqueue({ type: "NDR_LOGGED", stopId: stop.id, payload: { reason: ndrReason, note: ndrNote, photo: photos[0] ?? null, ...pos } });
      scanError();
      toast.add({ title: "NDR logged", description: "Consignee rescue outreach starts automatically.", type: "warning" });
      onStatus("NDR_OPEN");
      void showResults();
    });
  }

  const needs = new Set(stop.evidence);
  const deliverReady =
    (!needs.has("SIGNATURE") || (signature && signedBy.trim())) &&
    (!needs.has("PHOTO") || photos.length > 0) &&
    (!needs.has("OTP") || /^\d{6}$/.test(otp)) &&
    (!needs.has("TEMP") || temp !== "") &&
    (gpsMode !== "far" || override.trim()) &&
    (codDue === 0 || cashCounted > 0);

  return (
    <div className="space-y-4">
      <Button variant="ghost" onClick={onBack} className="-ml-2">
        <ChevronLeftIcon aria-hidden /> All stops
      </Button>
      <div className="rounded-xl border p-3">
        <p className="flex items-center justify-between gap-2 text-lg font-semibold">
          {stop.seq}. {stop.consignee} <StatusBadge status={stop.status} />
        </p>
        <p className="text-sm">{stop.address}</p>
        <p className="text-sm text-muted-foreground">{stop.window} · {stop.items} item(s) · {stop.instructions}</p>
        {Number(stop.cod) > 0 && <p className="mt-1 text-base font-semibold">Collect COD {fmt(codDue)}</p>}
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${stop.lat},${stop.lng}`} target="_blank" rel="noreferrer" role="button" className="mt-2 inline-flex items-center gap-1 rounded-lg border px-3 text-sm font-medium">
          <MapPinIcon className="size-4" aria-hidden /> Navigate
        </a>
      </div>

      {finished ? (
        <p className="rounded-xl bg-muted p-4 text-center">This stop is complete.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" className="h-14" variant={mode === "deliver" ? "default" : "outline"} onClick={() => setMode("deliver")}>
              <PackageCheckIcon aria-hidden /> Deliver
            </Button>
            <Button size="lg" className="h-14" variant={mode === "ndr" ? "destructive" : "outline"} onClick={() => setMode("ndr")}>
              <PackageXIcon aria-hidden /> Can&apos;t deliver
            </Button>
          </div>

          <fieldset className="space-y-2 rounded-xl border p-3">
            <legend className="px-1 text-sm font-medium">GPS position</legend>
            <NativeSelect value={gpsMode} onChange={(e) => setGpsMode(e.target.value as GpsMode)} className="w-full" aria-label="GPS source">
              <NativeSelectOption value="destination">Demo: at the destination (within 150 m)</NativeSelectOption>
              <NativeSelectOption value="far">Demo: about 420 m away (needs override)</NativeSelectOption>
              <NativeSelectOption value="device">Use this device&apos;s GPS</NativeSelectOption>
            </NativeSelect>
            {gpsMode === "far" && mode === "deliver" && <Input placeholder="Override reason, e.g. gated society, delivered at main gate" value={override} onChange={(e) => setOverride(e.target.value)} />}
          </fieldset>

          <fieldset className="space-y-2 rounded-xl border p-3">
            <legend className="px-1 text-sm font-medium">Photos {needs.has("PHOTO") && mode === "deliver" ? "(required)" : "(optional)"}</legend>
            <label className="flex h-14 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed text-base">
              <CameraIcon aria-hidden /> Take photo ({photos.length})
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhotos([...photos, await compressImage(f)]); }} />
            </label>
          </fieldset>

          {mode === "deliver" ? (
            <>
              {needs.has("SIGNATURE") && (
                <fieldset className="space-y-2 rounded-xl border p-3">
                  <legend className="px-1 text-sm font-medium">Signature (required)</legend>
                  <SignaturePad onChange={setSignature} />
                  <Input placeholder="Signatory name (typed)" value={signedBy} onChange={(e) => setSignedBy(e.target.value)} autoComplete="off" />
                </fieldset>
              )}
              {needs.has("OTP") && (
                <fieldset className="space-y-2 rounded-xl border p-3">
                  <legend className="px-1 text-sm font-medium">Consignee OTP</legend>
                  <Input inputMode="numeric" maxLength={6} placeholder="6-digit code from the consignee" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} className="text-center text-xl tracking-[0.4em]" />
                  <p className="text-xs text-muted-foreground">Demo code: {stop.demoOtp}</p>
                </fieldset>
              )}
              {needs.has("TEMP") && (
                <fieldset className="space-y-2 rounded-xl border p-3">
                  <legend className="px-1 text-sm font-medium">Probe temperature (°C)</legend>
                  <Input inputMode="decimal" value={temp} onChange={(e) => setTemp(e.target.value)} placeholder="e.g. 4.5" />
                </fieldset>
              )}
              <fieldset className="space-y-2 rounded-xl border p-3">
                <legend className="px-1 text-sm font-medium">Partial delivery / doorstep rejection</legend>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" onClick={() => setRejected(Math.max(0, rejected - 1))} aria-label="Fewer rejected">−</Button>
                  <span className="min-w-28 text-center text-base">{rejected} rejected</span>
                  <Button type="button" variant="outline" onClick={() => setRejected(Math.min(stop.items - 1, rejected + 1))} aria-label="More rejected">+</Button>
                </div>
                {rejected > 0 && (
                  <NativeSelect value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} className="w-full" aria-label="Rejection reason">
                    {["DAMAGED_IN_TRANSIT", "WRONG_ITEM", "CUSTOMER_REFUSED_ITEM", "QUALITY_ISSUE"].map((r) => <NativeSelectOption key={r} value={r}>{r.replaceAll("_", " ").toLowerCase()}</NativeSelectOption>)}
                  </NativeSelect>
                )}
              </fieldset>
              {codDue > 0 && (
                <fieldset className="space-y-2 rounded-xl border p-3">
                  <legend className="px-1 text-sm font-medium">Cash collected: by denomination</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {DENOMS.map((d) => (
                      <label key={d} className="flex items-center gap-2 text-sm">
                        <span className="w-14 tabular-nums">₹{d} ×</span>
                        <Input inputMode="numeric" value={denoms[d] ?? ""} onChange={(e) => setDenoms({ ...denoms, [d]: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
                      </label>
                    ))}
                  </div>
                  <p className={`text-sm font-medium ${Math.abs(cashCounted - codDue) > 0.5 ? "text-status-critical" : "text-status-good-text"}`}>
                    Counted {fmt(cashCounted)} of {fmt(codDue)}
                  </p>
                </fieldset>
              )}
              <Button size="lg" className="h-14 w-full text-base" disabled={pending || !deliverReady} onClick={deliver}>
                Complete delivery
              </Button>
            </>
          ) : (
            <>
              <fieldset className="space-y-2 rounded-xl border p-3">
                <legend className="px-1 text-sm font-medium">Reason (required)</legend>
                {NDR_REASONS.map((r) => (
                  <label key={r} className="flex min-h-12 items-center gap-3 rounded-lg px-2 text-base has-checked:bg-muted">
                    <input type="radio" name="ndr" value={r} checked={ndrReason === r} onChange={() => setNdrReason(r)} className="size-5" />
                    {r.replaceAll("_", " ").toLowerCase()}
                  </label>
                ))}
                <Input placeholder="Note (optional)" value={ndrNote} onChange={(e) => setNdrNote(e.target.value)} />
              </fieldset>
              <Button size="lg" variant="destructive" className="h-14 w-full text-base" disabled={pending} onClick={logNdr}>
                Log failed attempt (NDR)
              </Button>
            </>
          )}
        </>
      )}
    </div>
  );
}
