import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { MiniMap } from "@/components/app/mini-map";
import { fmtTime } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Routes & ePOD" };

export default async function LastMilePage() {
  const user = await requireCap("lmd.view");
  const routes = repo.listRoutes(user);

  return (
    <>
      <PageHeader
        title="Routes & ePOD"
        description="Today's last-mile manifests. Proof of delivery is checked against a PostGIS geofence (ST_DWithin, 150 m default). Completions outside the radius need an override reason and are flagged as exceptions."
        reqs={["FR-LMD-003", "FR-LMD-004", "FR-LMD-005", "FR-ANA-002"]}
      />
      <PageBody>
        {routes.map((r) => {
          const stops = repo.listStops(user, r.id);
          const done = stops.filter((s) => ["DELIVERED", "PARTIAL"].includes(s.status)).length;
          const vehicle = repo.listVehicles(user).find((v) => v.id === r.vehicleId);
          const codDue = stops.reduce((a, s) => a + Math.round(Number(s.codAmount) * 100), 0);
          const codGot = stops.reduce((a, s) => a + Math.round(Number(s.codCollected ?? 0) * 100), 0);
          return (
            <Section
              key={r.id}
              title={`${r.code} · ${repo.driverName(r.driverId)}`}
              description={`${repo.hubName(r.hubId)} · ${vehicle?.plate ?? "—"} · ${done}/${stops.length} stops completed${r.delayedMin ? ` · running ${r.delayedMin} min late` : ""}`}
              actions={<StatusBadge status={r.delayedMin > 30 ? "DELAYED" : r.status} />}
            >
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                <MiniMap
                  ariaLabel={`Stops for route ${r.code}`}
                  height={260}
                  points={[
                    ...stops.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: `Stop ${s.seq} · ${s.consigneeName} · ${s.status}`, kind: "stop" as const, tone: (s.status === "DELIVERED" ? "good" : s.status === "NDR_OPEN" ? "critical" : s.status === "PARTIAL" ? "warning" : "info") as "good" | "critical" | "warning" | "info" })),
                    ...(vehicle ? [{ id: vehicle.id, lat: vehicle.lat, lng: vehicle.lng, label: `${vehicle.plate} · ${vehicle.speedKph} km/h`, kind: "vehicle" as const, tone: "info" as const, heading: vehicle.heading }] : []),
                  ]}
                  paths={[{ id: r.id, coords: stops.map((s) => [s.lat, s.lng] as [number, number]) }]}
                />
                <div className="min-w-0">
                  <ol className="divide-y text-sm">
                    {stops.map((s) => (
                      <li key={s.id} className="flex items-start justify-between gap-3 py-2">
                        <span className="min-w-0">
                          <span className="font-medium">{s.seq}. {s.consigneeName}</span>
                          <span className="block truncate text-xs text-muted-foreground">{s.address}</span>
                          <span className="block text-xs text-muted-foreground">
                            window {fmtTime(s.windowStart)}–{fmtTime(s.windowEnd)} · evidence: {s.evidenceRules.join(", ").toLowerCase()}
                          </span>
                          {s.epod && (
                            <span className="block text-xs">
                              ePOD: signed {s.epod.signedBy} · {s.epod.photos} photo(s){s.epod.otpVerified ? " · OTP ✓" : ""}
                              {s.epod.tempC !== null ? ` · ${s.epod.tempC} °C` : ""} ·{" "}
                              <span className={s.epod.distanceM > 150 ? "font-medium text-status-critical" : ""}>{s.epod.distanceM} m from pin</span>
                              {s.epod.geofenceOverride && <span className="text-muted-foreground"> (override: {s.epod.geofenceOverride})</span>}
                              {s.epod.rejectedQty > 0 && <span className="text-status-critical"> · {s.epod.rejectedQty} rejected ({s.epod.rejectionReason})</span>}
                            </span>
                          )}
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <StatusBadge status={s.status} />
                          {Number(s.codAmount) > 0 && <span className="text-xs"><Money value={s.codAmount} /></span>}
                        </span>
                      </li>
                    ))}
                  </ol>
                  <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
                    COD collected {(codGot / 100).toFixed(2)} of {(codDue / 100).toFixed(2)} expected
                  </p>
                </div>
              </div>
            </Section>
          );
        })}
      </PageBody>
    </>
  );
}
