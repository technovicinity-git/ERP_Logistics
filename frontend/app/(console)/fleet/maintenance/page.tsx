import type { Metadata } from "next";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { completePmAction, resolveDvirAction } from "@/app/actions/fleet";
import { fmtDateTime, humanize } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "DVIR & maintenance" };

const UNIT = { DAYS: "days", KM: "km", HOURS: "engine h" } as const;

export default async function MaintenancePage() {
  const user = await requireCap("fleet.view");
  const vehicles = repo.listVehicles(user);
  const plate = (id: string) => vehicles.find((v) => v.id === id)?.plate ?? id;
  const dvirs = repo.listDvirs(user);
  const pms = repo.listPm(user).sort((a, b) => b.sinceLast / b.interval - a.sinceLast / a.interval);

  return (
    <>
      <PageHeader
        title="DVIR & preventive maintenance"
        description="A critical defect on a pre- or post-trip inspection blocks dispatch for that vehicle and opens a work order. PM is driven by calendar, odometer or engine hours. Alerts fire at 90% of the interval, and overdue safety services block dispatch."
        reqs={["FR-FLT-002", "FR-FLT-003", "NFR-SAF-001"]}
      />
      <PageBody>
        <Section title="Driver vehicle inspection reports">
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Driver</TableHead>
                  <TableHead>Defects</TableHead>
                  <TableHead>Work order</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {dvirs.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDateTime(d.submittedAt)}</TableCell>
                    <TableCell className="font-mono">{plate(d.vehicleId)}</TableCell>
                    <TableCell>{humanize(d.type)}</TableCell>
                    <TableCell>{repo.driverName(d.driverId)}</TableCell>
                    <TableCell className="text-sm">
                      {d.defects.length === 0 ? <span className="text-muted-foreground">None</span> : d.defects.map((x) => (
                        <span key={x.item} className="block">
                          <StatusBadge status={x.severity} tone={x.severity === "CRITICAL" ? "critical" : "warning"} label={x.severity.toLowerCase()} /> {x.item}: {x.note}
                        </span>
                      ))}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{d.workOrderId ?? "—"}</TableCell>
                    <TableCell><StatusBadge status={d.status} /></TableCell>
                    <TableCell>
                      {d.status === "DEFECT_OPEN" && hasCap(user, "fleet.review_dvir") && (
                        <ActionButton action={resolveDvirAction.bind(null, d.id)} reason={{ title: "Close work order", description: "Enter the mechanic sign-off. The interlock lifts only once nothing else blocks the vehicle." }}>
                          Resolve
                        </ActionButton>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        </Section>
        <Section title="Preventive maintenance schedules">
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Service</TableHead>
                  <TableHead>Basis</TableHead>
                  <TableHead className="w-64">Interval used</TableHead>
                  <TableHead>Blocks dispatch</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {pms.map((p) => {
                  const pct = Math.round((p.sinceLast / p.interval) * 100);
                  const tone = pct >= 100 ? "bg-status-critical" : pct >= 90 ? "bg-status-warning" : "bg-primary";
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono">{plate(p.vehicleId)}</TableCell>
                      <TableCell>{p.service}</TableCell>
                      <TableCell className="text-xs">every {p.interval.toLocaleString("en-GB")} {UNIT[p.basis]}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.service} interval used`}>
                            <div className={`h-2 rounded-full ${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
                          </div>
                          <span className="w-12 text-right text-xs tabular-nums">{pct}%</span>
                        </div>
                        {pct >= 100 ? <span className="text-xs text-status-critical">Overdue</span> : pct >= 90 ? <span className="text-xs">Due soon (≥ 90%)</span> : null}
                      </TableCell>
                      <TableCell>{p.blocksDispatch ? "Yes (safety)" : "No"}</TableCell>
                      <TableCell>
                        {pct >= 90 && hasCap(user, "fleet.manage") && (
                          <ActionButton variant="outline" action={completePmAction.bind(null, p.id)} confirm={{ title: `Record ${p.service}?`, description: "Resets the interval counter for this service." }}>
                            Mark serviced
                          </ActionButton>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableScroll>
        </Section>
      </PageBody>
    </>
  );
}
