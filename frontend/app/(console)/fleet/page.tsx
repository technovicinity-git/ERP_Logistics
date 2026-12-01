import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, StatTile, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { DEMO_NOW } from "@/lib/data/seed";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Vehicles" };

export default async function FleetPage() {
  const user = await requireCap("fleet.view");
  const vehicles = repo.listVehicles(user);
  const soon = (iso: string) => (Date.parse(iso) - Date.parse(DEMO_NOW)) / 86_400_000;

  return (
    <>
      <PageHeader
        title="Fleet asset registry"
        description="VIN, payload and tare, internal cargo dimensions, hazmat eligibility, reefer setpoints, compliance expiry and the bound GPS/OBD-II device for each vehicle."
        reqs={["FR-FLT-001", "FR-FLT-002", "NFR-SAF-001"]}
      />
      <PageBody>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="On route" value={vehicles.filter((v) => v.status === "ON_ROUTE").length} />
          <StatTile label="Dispatch interlocked" value={vehicles.filter((v) => repo.dispatchInterlock(v.id).length).length} sub="Critical DVIR or overdue safety PM" />
          <StatTile label="Insurance expiring ≤ 30d" value={vehicles.filter((v) => soon(v.insuranceExpiry) <= 30).length} />
          <StatTile label="Reefer units" value={vehicles.filter((v) => v.reefer).length} />
        </div>
        <Section title="Vehicles">
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Class</TableHead>
                  <TableHead className="text-right">Payload / tare</TableHead>
                  <TableHead>Cargo L×W×H (cm)</TableHead>
                  <TableHead>Capabilities</TableHead>
                  <TableHead>Compliance</TableHead>
                  <TableHead>Telematics</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {vehicles.map((v) => {
                  const blocks = repo.dispatchInterlock(v.id);
                  const insDays = soon(v.insuranceExpiry);
                  return (
                    <TableRow key={v.id}>
                      <TableCell>
                        <span className="font-mono font-medium">{v.plate}</span>
                        <span className="block font-mono text-xs text-muted-foreground">VIN {v.vin}</span>
                      </TableCell>
                      <TableCell>{v.vehicleClass}</TableCell>
                      <TableCell className="text-right tabular-nums">{v.payloadKg.toLocaleString("en-GB")} / {v.tareKg.toLocaleString("en-GB")} kg</TableCell>
                      <TableCell className="tabular-nums">{v.cargoDims.l}×{v.cargoDims.w}×{v.cargoDims.h}</TableCell>
                      <TableCell className="text-xs">
                        {[v.hazmatEligible && "hazmat", v.reefer && `reefer ${v.setpointC} °C`].filter(Boolean).join(" · ") || "general"}
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className={insDays < 0 ? "text-status-critical" : insDays <= 30 ? "text-foreground" : "text-muted-foreground"}>
                          Insurance {fmtDate(v.insuranceExpiry)}{insDays < 0 ? " (expired)" : ""}
                        </span>
                        <span className="block text-muted-foreground">Fitness {fmtDate(v.fitnessExpiry)}</span>
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-mono">{v.deviceId}</span>
                        <span className="block text-muted-foreground">
                          {v.odometerKm.toLocaleString("en-GB")} km · {v.engineHours.toLocaleString("en-GB")} h · fuel {v.fuelPct}%
                        </span>
                        <span className="block text-muted-foreground">ping {fmtDateTime(v.lastPingAt)}</span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={blocks.length ? "INTERLOCKED" : v.status} />
                        {blocks.map((b) => <span key={b} className="mt-1 block max-w-56 text-xs text-status-critical">{b}</span>)}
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
