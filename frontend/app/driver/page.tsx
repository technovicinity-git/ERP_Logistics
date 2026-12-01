import type { Metadata } from "next";
import { Suspense } from "react";
import { requireCap } from "@/lib/auth/dal";
import { FieldShell } from "@/components/app/field-shell";
import { PageSkeleton } from "@/components/app/primitives";
import { DriverApp, type DriverManifest } from "@/components/driver/driver-app";
import { stopOtp } from "@/lib/data/lmd-sync";
import { fmtTime } from "@/lib/format";
import { DEMO_NOW } from "@/lib/data/seed";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Driver" };

export default function DriverPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DriverContent />
    </Suspense>
  );
}

async function DriverContent() {
  const user = await requireCap("lmd.execute_stop");
  const route = repo.listRoutes(user)[0];
  const driver = repo.listDrivers(user)[0];
  if (!route || !driver) {
    return (
      <FieldShell title="Driver" subtitle={user.name} backHref="/driver">
        <p className="text-center text-muted-foreground">No route assigned for today.</p>
      </FieldShell>
    );
  }
  const vehicle = repo.listVehicles(user).find((v) => v.id === route.vehicleId) ?? null;
  const today = DEMO_NOW.slice(0, 10);
  const preTripCleared = repo.listDvirs(user).some((d) => d.vehicleId === route.vehicleId && d.type === "PRE_TRIP" && d.status === "CLEAR" && d.submittedAt.slice(0, 10) === today);

  const manifest: DriverManifest = {
    routeCode: route.code,
    date: route.date,
    hub: repo.hubName(route.hubId),
    vehicle: vehicle ? { id: vehicle.id, plate: vehicle.plate, odometerKm: vehicle.odometerKm, reefer: vehicle.reefer } : null,
    preTripCleared,
    interlocked: vehicle ? repo.dispatchInterlock(vehicle.id) : [],
    wallet: { cashInHand: driver.cashInHand, floatCap: driver.floatCap },
    stops: repo.listStops(user, route.id).map((s) => {
      const o = repo.getOrder({ ...user, scope: { tenantId: user.scope.tenantId } }, s.orderId);
      return {
        id: s.id,
        seq: s.seq,
        consignee: s.consigneeName,
        address: s.address,
        lat: s.lat,
        lng: s.lng,
        window: `${fmtTime(s.windowStart)}–${fmtTime(s.windowEnd)}`,
        status: s.status,
        cod: s.codAmount,
        instructions: s.instructions,
        evidence: s.evidenceRules,
        items: o?.lines.reduce((a, l) => a + l.qty, 0) ?? 1,
        demoOtp: stopOtp(s.id),
      };
    }),
  };

  return (
    <FieldShell title={`Route ${route.code}`} subtitle={`${user.name} · ${manifest.hub}`} backHref="/driver">
      <DriverApp manifest={manifest} />
    </FieldShell>
  );
}
