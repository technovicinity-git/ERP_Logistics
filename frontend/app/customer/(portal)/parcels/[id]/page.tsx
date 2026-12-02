import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, CheckIcon, CircleCheckBigIcon, ExternalLinkIcon } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { When } from "@/components/app/when";
import { Gs1Barcode } from "@/components/wms/gs1-barcode";
import { CancelBookingButton, CopyButton, PrintLabelButton } from "@/components/customer/parcel-actions";
import { requireCustomer } from "@/lib/customer/dal";
import { getCustomerBooking, JOURNEY, STATUS_LABEL } from "@/lib/customer/bookings";
import { PARCEL_SERVICES } from "@/lib/domain/retail-tariff";
import { fmtMoney, humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Parcel" };

export default async function ParcelPage({ params, searchParams }: PageProps<"/customer/parcels/[id]">) {
  const me = await requireCustomer();
  const { id } = await params;
  const { booked } = await searchParams;
  const found = getCustomerBooking(me.id, id);
  if (!found) notFound();
  const { booking: b, shipment: s, status } = found;
  const stepIdx = JOURNEY.indexOf(status as (typeof JOURNEY)[number]);
  const svc = PARCEL_SERVICES[b.service];

  return (
    <div className="space-y-6">
      <Link href="/customer" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeftIcon className="size-4" aria-hidden /> My parcels
      </Link>

      {booked && status === "BOOKED" && (
        <div className="flex items-start gap-3 rounded-xl border border-status-good/40 bg-status-good/10 p-4 print:hidden" role="status">
          <CircleCheckBigIcon className="mt-0.5 size-5 shrink-0 text-status-good-text" aria-hidden />
          <div className="text-sm">
            <p className="font-medium">Booking confirmed</p>
            <p className="text-muted-foreground">
              We&apos;ve texted the details to {b.pickup.phone}. Print the label (or write the tracking code on the box) and keep it ready for pickup on {b.pickup.date}.
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div className="space-y-1">
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight">
            {b.number} <StatusBadge status={status} label={STATUS_LABEL[status]} className="h-7 px-3 text-sm" />
          </h1>
          <p className="text-sm text-muted-foreground">
            {b.pickup.city} → {b.recipient.city} · {svc.label} · booked <When iso={b.createdAt} />
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {status !== "CANCELLED" && <PrintLabelButton />}
          {status === "BOOKED" && <CancelBookingButton bookingId={b.id} number={b.number} />}
        </div>
      </div>

      {status !== "CANCELLED" ? (
        <ol className="grid grid-cols-4 gap-2 print:hidden" aria-label="Delivery progress">
          {JOURNEY.map((j, i) => {
            const done = stepIdx >= i || status === "DELIVERED";
            return (
              <li key={j} className="space-y-2">
                <div className={cn("h-1.5 rounded-full", done ? "bg-primary" : "bg-muted")} />
                <p className={cn("flex items-center gap-1 text-xs sm:text-sm", done ? "font-medium" : "text-muted-foreground")}>
                  {done && <CheckIcon className="size-3.5 text-primary" aria-hidden />}
                  {STATUS_LABEL[j].split(",")[0]}
                </p>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="rounded-xl bg-muted p-4 text-sm print:hidden">This booking was cancelled{b.cancelledAt ? <> on <When iso={b.cancelledAt} /></> : null}. You haven&apos;t been charged.</p>
      )}

      <div className="grid gap-4 lg:grid-cols-3 print:hidden">
        <section className="space-y-3 rounded-xl border p-4 lg:col-span-2">
          <h2 className="font-semibold">Tracking</h2>
          {s && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Tracking code</span>
              <span className="font-mono font-medium">{s.trackingCode}</span>
              <CopyButton value={s.trackingCode} label="Copy tracking code" />
              <Link href={`/track/${s.trackingCode}`} target="_blank" className="inline-flex items-center gap-1 text-primary hover:underline">
                Public tracking page <ExternalLinkIcon className="size-3.5" aria-hidden />
              </Link>
            </div>
          )}
          {s && status !== "CANCELLED" && (
            <p className="text-sm">
              {status === "DELIVERED" ? "Delivered" : "Expected delivery"}: <span className="font-medium"><When iso={status === "DELIVERED" ? s.milestones.at(-1)?.at ?? s.predictedEta : s.predictedEta} date /></span>
            </p>
          )}
          <ol className="relative space-y-4 border-l pl-5">
            {(s?.milestones ?? []).slice().reverse().map((m, i) => (
              <li key={i}>
                <span className={cn("absolute -left-1.5 mt-1.5 size-3 rounded-full border-2 border-background", i === 0 ? "bg-primary" : "bg-muted-foreground")} aria-hidden />
                <p className="text-sm font-medium">{humanize(m.code)}</p>
                <p className="text-xs text-muted-foreground"><When iso={m.at} /> · {m.location}</p>
              </li>
            ))}
            <li>
              <span className="absolute -left-1.5 mt-1.5 size-3 rounded-full border-2 border-background bg-muted-foreground" aria-hidden />
              <p className="text-sm font-medium">Booked online</p>
              <p className="text-xs text-muted-foreground"><When iso={b.createdAt} /> · pickup {b.pickup.date}, {b.pickup.slot === "MORNING" ? "9 am – 1 pm" : "2 pm – 6 pm"}</p>
            </li>
          </ol>
        </section>

        <section className="space-y-2 rounded-xl border p-4">
          <h2 className="font-semibold">Price</h2>
          <table className="w-full text-sm">
            <tbody>
              {b.quote.lines.map((l) => (
                <tr key={l.label}>
                  <td className="py-1 pr-2 text-muted-foreground">{l.label}</td>
                  <td className="py-1 text-right tabular-nums">{fmtMoney(l.amount)}</td>
                </tr>
              ))}
              <tr>
                <td className="py-1 pr-2 text-muted-foreground">GST 18%</td>
                <td className="py-1 text-right tabular-nums">{fmtMoney(b.quote.gst)}</td>
              </tr>
              <tr className="border-t font-semibold">
                <td className="pt-2">Total</td>
                <td className="pt-2 text-right tabular-nums">{fmtMoney(b.quote.total)}</td>
              </tr>
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">
            {b.payment === "COD" ? `Pay at pickup. We'll collect ${fmtMoney(b.codAmount)} from the recipient and pay it out to you.` : "Pay the courier at pickup (cash or UPI)."}
          </p>
        </section>

        <section className="space-y-2 rounded-xl border p-4">
          <h2 className="font-semibold">Pickup from</h2>
          <Address a={b.pickup} />
        </section>
        <section className="space-y-2 rounded-xl border p-4">
          <h2 className="font-semibold">Deliver to</h2>
          <Address a={b.recipient} />
        </section>
        <section className="space-y-2 rounded-xl border p-4">
          <h2 className="font-semibold">Parcel</h2>
          <p className="text-sm">
            {b.parcel.pieces} × {b.parcel.lengthCm}×{b.parcel.widthCm}×{b.parcel.heightCm} cm · {b.parcel.weightKg} kg
            <br />
            <span className="text-muted-foreground">
              {b.parcel.contents} · declared {fmtMoney(b.parcel.declaredValue)} · charged on {b.quote.chargeableKg} kg{b.parcel.fragile ? " · fragile" : ""}
            </span>
          </p>
        </section>
      </div>

      {status !== "CANCELLED" && (
        <section className="space-y-3 print:space-y-0">
          <h2 className="font-semibold print:hidden">Shipping label</h2>
          <div id="parcel-label" className="mx-auto aspect-[4/6] w-full max-w-[22rem] rounded-md border bg-white p-4 text-[11px] leading-tight text-black shadow-sm print:shadow-none">
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-black pb-2">
                <span className="text-sm font-bold">NexusLogix</span>
                <span className="rounded bg-black px-2 py-0.5 text-xs font-bold text-white">{svc.label.toUpperCase()}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 border-b border-black py-2">
                <div>
                  <p className="font-bold">FROM</p>
                  <p>{b.pickup.name}</p>
                  <p>{b.pickup.city} {b.pickup.postcode}</p>
                </div>
                <div>
                  <p className="font-bold">TO</p>
                  <p className="font-semibold">{b.recipient.name}</p>
                  <p>{b.recipient.line1}</p>
                  <p className="font-semibold">{b.recipient.city} {b.recipient.postcode}</p>
                  <p>{b.recipient.phone}</p>
                </div>
              </div>
              <div className="border-b border-black py-2">
                <p>BOOKING {b.number} · {b.parcel.pieces} PC · {b.parcel.weightKg} KG</p>
                {b.payment === "COD" && <p className="text-sm font-bold">COLLECT CASH: {fmtMoney(b.codAmount)}</p>}
                {b.parcel.fragile && <p className="font-bold">FRAGILE · HANDLE WITH CARE</p>}
                {s && <p className="mt-1 font-mono text-sm font-bold">{s.trackingCode}</p>}
              </div>
              <div className="mt-auto">
                <Gs1Barcode data={`00${b.sscc}`} className="w-full" height={70} />
                <p className="mt-1 text-center font-mono text-xs">(00) {b.sscc}</p>
              </div>
            </div>
          </div>
          <style>{`@media print { header, footer, nav { display: none !important; } body * { visibility: hidden; } #parcel-label, #parcel-label * { visibility: visible; } #parcel-label { position: fixed; inset: 0; width: 4in; height: 6in; border: 0; } }`}</style>
        </section>
      )}
    </div>
  );
}

function Address({ a }: { a: { name: string; phone: string; line1: string; city: string; postcode: string } }) {
  return (
    <p className="text-sm">
      <span className="font-medium">{a.name}</span> · {a.phone}
      <br />
      <span className="text-muted-foreground">
        {a.line1}, {a.city} {a.postcode}
      </span>
    </p>
  );
}
