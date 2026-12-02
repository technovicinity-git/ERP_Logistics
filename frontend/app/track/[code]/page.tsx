import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TruckIcon } from "lucide-react";
import { getShipmentByTracking } from "@/lib/data/repo";
import { StatusBadge } from "@/components/app/status-badge";
import { TrackForm } from "@/components/public/track-form";
import { fmtDateTime, humanize } from "@/lib/format";

export const metadata: Metadata = { title: "Track shipment", robots: { index: false } };

/**
 * Public tracking. Exposes milestones only: no consignee PII, costs or internal
 * references. Production adds CAPTCHA / bot friction and IP throttling (SEC-004).
 */
export default function TrackPage({ params }: PageProps<"/track/[code]">) {
  return (
    <main className="mx-auto flex min-h-svh max-w-xl flex-col gap-6 px-4 py-8">
      <Link href="/" className="flex w-fit items-center gap-2 font-semibold">
        <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><TruckIcon className="size-5" aria-hidden /></span>
        NexusLogix tracking
      </Link>
      <Suspense fallback={<p className="text-muted-foreground">Looking up shipment…</p>}>
        <Tracking params={params} />
      </Suspense>
    </main>
  );
}

async function Tracking({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Z0-9]{6,20}$/i.test(code)) notFound();
  const s = getShipmentByTracking(code);
  if (!s) notFound();
  const late = Date.parse(s.predictedEta) > Date.parse(s.plannedEta) && s.status !== "DELIVERED";
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="font-mono text-sm text-muted-foreground">{s.trackingCode}</p>
        <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold">
          {humanize(s.status)} <StatusBadge status={late ? "DELAYED" : s.status} />
        </h1>
        <p className="text-muted-foreground">
          {s.status === "DELIVERED" ? "Delivered" : `Estimated arrival ${fmtDateTime(s.predictedEta)}`} · {s.origin} → {s.destination}
        </p>
      </div>
      <ol className="relative space-y-4 border-l pl-5">
        {s.milestones.length === 0 && <li className="text-sm text-muted-foreground">We&apos;ve received your shipment information.</li>}
        {s.milestones.slice().reverse().map((m, i) => (
          <li key={i}>
            <span className={`absolute -left-1.5 mt-1.5 size-3 rounded-full border-2 border-background ${i === 0 ? "bg-primary" : "bg-muted-foreground"}`} aria-hidden />
            <p className="font-medium">{humanize(m.code)}</p>
            <p className="text-sm text-muted-foreground">{fmtDateTime(m.at)} · {m.location}</p>
          </li>
        ))}
      </ol>
      <div className="border-t pt-6">
        <p className="mb-2 text-sm font-medium">Track another order</p>
        <TrackForm size="default" />
      </div>
    </div>
  );
}
