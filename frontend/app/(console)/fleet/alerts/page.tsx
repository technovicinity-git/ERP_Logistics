import type { Metadata } from "next";
import { hasAnyCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { acknowledgeAlertAction } from "@/app/actions/fleet";
import { fmtDateTime, humanize } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Telematics alerts" };

export default async function AlertsPage() {
  const user = await requireCap("fleet.view");
  const alerts = repo.listAlerts(user);
  const canAck = hasAnyCap(user, ["fleet.review_dvir", "fleet.manage", "lmd.review_geofence"]);

  return (
    <>
      <PageHeader
        title="Telematics & geofence alerts"
        description="Cold-chain excursions past the grace period, corridor deviation, unauthorised movement and fuel anomalies, delivered over WebSocket, Web Push and SMS. Geofences use dwell-time hysteresis (2 pings or ≥ 60 s) so GPS jitter doesn't cause flapping."
        reqs={["FR-FLT-004", "FR-FLT-005", "FR-FLT-006", "FR-ANA-003"]}
      />
      <PageBody>
        <div className="grid gap-4 xl:grid-cols-3">
          <Section title="Alert feed" className="xl:col-span-2">
            <ul className="divide-y">
              {alerts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0">
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={a.type} tone={a.acknowledged ? "neutral" : a.severity} label={humanize(a.type)} />
                      <span className="text-xs text-muted-foreground">{fmtDateTime(a.at)}</span>
                      {a.acknowledged && <span className="text-xs text-muted-foreground">acknowledged</span>}
                    </p>
                    <p className="text-sm">{a.message}</p>
                  </div>
                  {!a.acknowledged && canAck && <ActionButton variant="outline" action={acknowledgeAlertAction.bind(null, a.id)}>Acknowledge</ActionButton>}
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Geofences" description="GiST-indexed PostGIS ST_DWithin / ST_Contains">
            <ul className="space-y-2 text-sm">
              {repo.listGeofences().map((g) => (
                <li key={g.id}>
                  <span className="font-medium">{g.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {g.kind.toLowerCase()}{g.radiusM ? ` · ${g.radiusM} m radius` : " · polygon (ST_Subdivide)"} · dwell {g.dwellSeconds}s
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </PageBody>
    </>
  );
}
