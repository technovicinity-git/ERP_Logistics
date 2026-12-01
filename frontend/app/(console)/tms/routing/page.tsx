import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { VrpForm } from "@/components/tms/vrp-form";
import { fmtDateTime } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Route optimisation" };

export default async function RoutingPage() {
  const user = await requireCap("tms.plan_routes");
  const jobs = repo.listVrpJobs(user);
  const drivers = repo.listDrivers(user);

  return (
    <>
      <PageHeader
        title="Route optimisation (VRPTW)"
        description="Google OR-Tools runs asynchronously in Celery workers. Stage 1 solves with a usable-volume cap (default 90%). Stage 2 checks 3D load fit after solving and flags stops that don't fit for dispatcher reassignment."
        reqs={["FR-TMS-002", "FR-TMS-003", "FR-TMS-004", "FR-FLT-007", "NFR-PERF-005"]}
      />
      <PageBody>
        <Section title="New optimisation run" description="Target: 500 stops / 40 vehicles in ≤ 30 s; 2,000 stops in ≤ 120 s.">
          <VrpForm />
        </Section>
        <div className="grid gap-4 xl:grid-cols-3">
          <Section title="Jobs" className="xl:col-span-2">
            <TableScroll>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Created</TableHead>
                    <TableHead>Engine</TableHead>
                    <TableHead className="text-right">Stops</TableHead>
                    <TableHead className="text-right">Vehicles</TableHead>
                    <TableHead className="text-right">Solve time</TableHead>
                    <TableHead className="text-right">Dropped</TableHead>
                    <TableHead className="text-right">3D-fit flags</TableHead>
                    <TableHead className="text-right">Distance</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {jobs.map((j) => {
                    const target = j.stops <= 500 ? 30 : 120;
                    return (
                      <TableRow key={j.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDateTime(j.createdAt)}</TableCell>
                        <TableCell>{j.engine.toLowerCase()} · cap {j.volumeCapPct}%</TableCell>
                        <TableCell className="text-right tabular-nums">{j.stops.toLocaleString("en-GB")}</TableCell>
                        <TableCell className="text-right tabular-nums">{j.vehicles}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {j.solveSeconds === null ? "—" : <span className={j.solveSeconds > target ? "text-status-critical" : ""}>{j.solveSeconds}s</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{j.droppedStops}</TableCell>
                        <TableCell className="text-right tabular-nums">{j.stage2Flags}</TableCell>
                        <TableCell className="text-right tabular-nums">{j.distanceKm === null ? "—" : `${j.distanceKm.toLocaleString("en-GB")} km`}</TableCell>
                        <TableCell><StatusBadge status={j.status} /></TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableScroll>
          </Section>
          <Section title="Driver hours of service" description="Drivers with under 2 h of legal driving time left are left out of the next solve.">
            <ul className="space-y-2 text-sm">
              {drivers.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2">
                  <span>{d.name}</span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums text-muted-foreground">{Math.floor(d.hosRemainingMin / 60)}h {d.hosRemainingMin % 60}m</span>
                    {d.hosRemainingMin < 120 ? <StatusBadge status="EXCLUDED" tone="warning" label="Excluded" /> : <StatusBadge status="OK" label="Eligible" />}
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
