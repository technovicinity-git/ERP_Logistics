import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { LiveMap } from "@/components/fleet/live-map";
import type { MapPoint } from "@/components/app/mini-map";
import { fmtDateTime, humanize } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Live map" };

export default async function LiveMapPage() {
  const user = await requireCap("fleet.view");
  const vehicles = repo.listVehicles(user);
  const alerts = repo.listAlerts(user).filter((a) => !a.acknowledged);
  const ndrStops = repo.listRoutes(user).flatMap((r) => repo.listStops(user, r.id)).filter((s) => s.status === "NDR_OPEN");

  const staticPoints: MapPoint[] = [
    ...repo.listAllWarehouses().filter((w) => w.regionId === "reg_west").map((w) => ({ id: w.id, lat: w.lat, lng: w.lng, kind: "warehouse" as const, label: `${w.code} · ${w.name}` })),
    ...ndrStops.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, kind: "alert" as const, tone: "critical" as const, label: `NDR · ${s.consigneeName}` })),
    ...alerts.filter((a) => a.vehicleId).map((a) => {
      const v = vehicles.find((x) => x.id === a.vehicleId);
      return v ? { id: `al-${a.id}`, lat: v.lat, lng: v.lng, kind: "alert" as const, tone: (a.severity === "critical" ? "critical" : "warning") as MapPoint["tone"], label: a.message } : null;
    }).filter((p): p is NonNullable<typeof p> => p !== null),
  ];

  return (
    <>
      <PageHeader
        title="Fleet & exception control map"
        description="Live vehicle markers, geofence events, delayed routes, cold-chain alerts and unresolved NDRs, limited to your RBAC scope."
        reqs={["FR-ANA-002", "FR-FLT-004", "INT-API-003", "NFR-PERF-004"]}
      />
      <PageBody>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <Section title="Live map">
            <LiveMap
              initial={vehicles.map((v) => ({ id: v.id, plate: v.plate, status: v.status, lat: v.lat, lng: v.lng, heading: v.heading, speedKph: v.speedKph, tempC: v.tempC, setpointC: v.setpointC, at: v.lastPingAt }))}
              staticPoints={staticPoints}
            />
          </Section>
          <Section title={`Open exceptions (${alerts.length + ndrStops.length})`}>
            <ul className="space-y-3 text-sm">
              {alerts.map((a) => (
                <li key={a.id} className="space-y-1">
                  <span className="flex items-center justify-between gap-2">
                    <StatusBadge status={a.type} tone={a.severity} label={humanize(a.type)} />
                    <span className="text-xs text-muted-foreground">{fmtDateTime(a.at)}</span>
                  </span>
                  <p className="text-sm">{a.message}</p>
                </li>
              ))}
              {ndrStops.map((s) => (
                <li key={s.id} className="space-y-1">
                  <StatusBadge status="NDR_OPEN" />
                  <p>{s.consigneeName} · {s.address}</p>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </PageBody>
    </>
  );
}
