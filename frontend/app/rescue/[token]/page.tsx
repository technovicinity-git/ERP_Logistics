import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { TruckIcon } from "lucide-react";
import { getNdrByToken, getStop } from "@/lib/data/repo";
import { db } from "@/lib/data/store";
import { RescueForm } from "./rescue-form";

export const metadata: Metadata = { title: "Reschedule your delivery", robots: { index: false } };

export default function RescuePage({ params }: PageProps<"/rescue/[token]">) {
  return (
    <main className="pwa-surface mx-auto flex min-h-svh max-w-md flex-col gap-6 px-4 py-8">
      <div className="flex items-center gap-2 font-semibold">
        <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><TruckIcon className="size-5" aria-hidden /></span>
        NexusLogix delivery
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading your delivery…</p>}>
        <Rescue params={params} />
      </Suspense>
    </main>
  );
}

async function Rescue({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ndr = getNdrByToken(token);
  if (!ndr) notFound();
  const stop = getStop(ndr.stopId);
  const order = db().orders.find((o) => o.id === ndr.orderId);
  const first = order?.consignee.name.split(" ")[0] ?? "there";
  const reason = ndr.reason.replaceAll("_", " ").toLowerCase();

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Hi {first}, we missed you</h1>
        <p className="text-muted-foreground">
          We tried to deliver order {order?.number} but couldn&apos;t ({reason}). Choose what you&apos;d like us to do next.
          {Number(ndr.codValue) > 0 && ` Please keep ৳${ndr.codValue} ready for cash on delivery.`}
        </p>
        {stop && <p className="text-sm text-muted-foreground">Delivery address: {stop.address.replace(/^\d+,\s*/, "•• ")}</p>}
      </div>
      {["RESCHEDULED", "RTO_INITIATED"].includes(ndr.status) ? (
        <p className="rounded-xl bg-muted p-4">
          {ndr.status === "RESCHEDULED" ? "Your re-delivery is already scheduled." : "This order is being returned to the seller."}
        </p>
      ) : (
        <RescueForm token={token} />
      )}
    </div>
  );
}
