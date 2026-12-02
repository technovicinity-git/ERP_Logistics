import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, PackagePlusIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { StatTile, Money, EmptyState } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable } from "@/components/app/data-table";
import { When } from "@/components/app/when";
import { requireCustomer } from "@/lib/customer/dal";
import { listCustomerBookings, STATUS_LABEL } from "@/lib/customer/bookings";
import { PARCEL_SERVICES } from "@/lib/domain/retail-tariff";
import { fixedToString, toFixed } from "@/lib/domain/rating";

export const metadata: Metadata = { title: "My parcels" };

export default async function CustomerHomePage() {
  const me = await requireCustomer();
  const items = listCustomerBookings(me.id);
  const active = items.filter((x) => !["DELIVERED", "CANCELLED"].includes(x.status));
  const delivered = items.filter((x) => x.status === "DELIVERED").length;
  const spent = fixedToString(items.filter((x) => x.status !== "CANCELLED").reduce((a, x) => a + toFixed(x.booking.quote.total), 0n));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Hi {me.name.split(" ")[0]}</h1>
          <p className="text-sm text-muted-foreground">Book a pickup, then follow your parcel all the way to the door.</p>
        </div>
        <Link href="/customer/send" className={buttonVariants({ size: "lg" })}>
          <PackagePlusIcon aria-hidden /> Send a parcel
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label="On the way" value={active.length} sub="Booked, picked up or in transit" />
        <StatTile label="Delivered" value={delivered} />
        <StatTile label="Total spent" value={<Money value={spent} />} sub="Including GST" />
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border">
          <EmptyState title="No parcels yet" description="Your shipments will show up here once you book one." />
          <div className="flex justify-center pb-8">
            <Link href="/customer/send" className={buttonVariants()}>
              Book your first pickup <ArrowRightIcon aria-hidden />
            </Link>
          </div>
        </div>
      ) : (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Your shipments</h2>
          <DataTable
            ariaLabel="Your shipments"
            minWidth="880px"
            searchPlaceholder="Search booking, recipient, city, tracking…"
            filters={[{ id: "status", label: "Statuses" }, { id: "service", label: "Services" }]}
            columns={[{ label: "Booking" }, { label: "To" }, { label: "Route" }, { label: "Service" }, { label: "Status" }, { label: "Booked" }, { label: "Price", className: "text-right" }]}
            rows={items.map(({ booking: b, shipment: s, status }) => ({
              id: b.id,
              search: `${b.number} ${b.recipient.name} ${b.recipient.city} ${b.pickup.city} ${s?.trackingCode ?? ""} ${b.parcel.contents}`,
              facets: { status, service: PARCEL_SERVICES[b.service].label },
              title: (
                <span className="flex flex-wrap items-center gap-2">
                  {b.number} <StatusBadge status={status} label={STATUS_LABEL[status]} />
                </span>
              ),
              cells: [
                <Link key="n" href={`/customer/parcels/${b.id}`} className="font-medium text-primary hover:underline">{b.number}</Link>,
                <span key="to">{b.recipient.name}<span className="block text-xs text-muted-foreground">{b.parcel.contents}</span></span>,
                <span key="r" className="text-sm">{b.pickup.city} → {b.recipient.city}</span>,
                PARCEL_SERVICES[b.service].label,
                <StatusBadge key="st" status={status} label={STATUS_LABEL[status]} />,
                <span key="d" className="whitespace-nowrap text-muted-foreground"><When iso={b.createdAt} /></span>,
                <Money key="p" value={b.quote.total} />,
              ],
              details: [
                ["Tracking code", s ? <Link key="t" href={`/track/${s.trackingCode}`} className="font-mono text-primary hover:underline">{s.trackingCode}</Link> : "—"],
                ["Expected delivery", s ? <When key="eta" iso={s.predictedEta} date /> : "—"],
                ["Details", <Link key="o" href={`/customer/parcels/${b.id}`} className={buttonVariants({ size: "sm" })}>Open parcel <ArrowRightIcon aria-hidden /></Link>],
              ],
            }))}
          />
        </section>
      )}
    </div>
  );
}
