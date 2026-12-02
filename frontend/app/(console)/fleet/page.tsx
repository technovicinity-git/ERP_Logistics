import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, StatTile } from "@/components/app/primitives";
import { When } from "@/components/app/when";
import { DataTable } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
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
          <DataTable
            ariaLabel="Vehicles"
            searchPlaceholder="Search plate, VIN, device…"
            filters={[{ id: "status", label: "Statuses" }, { id: "class", label: "Classes" }, { id: "capability", label: "Capabilities" }, { id: "branch", label: "Branches" }]}
            minWidth="1100px"
            columns={[
              { label: "Vehicle" },
              { label: "Class" },
              { label: "Payload / tare", className: "text-right" },
              { label: "Cargo L×W×H (cm)" },
              { label: "Capabilities" },
              { label: "Compliance" },
              { label: "Telematics" },
              { label: "Status" },
            ]}
            rows={vehicles.map((v) => {
              const blocks = repo.dispatchInterlock(v.id);
              const insDays = soon(v.insuranceExpiry);
              return {
                id: v.id,
                search: `${v.plate} ${v.vin} ${v.deviceId} ${v.vehicleClass} ${repo.driverName(v.driverId)}`,
                facets: { status: blocks.length ? "INTERLOCKED" : v.status, class: v.vehicleClass, capability: v.hazmatEligible ? "Hazmat" : v.reefer ? "Reefer" : "General", branch: v.branchId === "br_pun" ? "Pune" : "Mumbai" },
                title: `${v.plate} · ${v.vehicleClass}`,
                cells: [
                  <span key="p">
                    <span className="font-mono font-medium">{v.plate}</span>
                    <span className="block font-mono text-xs text-muted-foreground">VIN {v.vin}</span>
                  </span>,
                  v.vehicleClass,
                  <span key="w" className="tabular-nums">{v.payloadKg.toLocaleString("en-GB")} / {v.tareKg.toLocaleString("en-GB")} kg</span>,
                  <span key="d" className="tabular-nums">{v.cargoDims.l}×{v.cargoDims.w}×{v.cargoDims.h}</span>,
                  <span key="c" className="text-xs">{[v.hazmatEligible && "hazmat", v.reefer && `reefer ${v.setpointC} °C`].filter(Boolean).join(" · ") || "general"}</span>,
                  <span key="co" className="text-xs">
                    <span className={insDays < 0 ? "text-status-critical" : insDays <= 30 ? "text-foreground" : "text-muted-foreground"}>
                      Insurance <When iso={v.insuranceExpiry} date />{insDays < 0 ? " (expired)" : ""}
                    </span>
                    <span className="block text-muted-foreground">Fitness <When iso={v.fitnessExpiry} date /></span>
                  </span>,
                  <span key="t" className="text-xs">
                    <span className="font-mono">{v.deviceId}</span>
                    <span className="block text-muted-foreground">{v.odometerKm.toLocaleString("en-GB")} km · {v.engineHours.toLocaleString("en-GB")} h · fuel {v.fuelPct}%</span>
                    <span className="block text-muted-foreground">ping <When iso={v.lastPingAt} /></span>
                  </span>,
                  <span key="st">
                    <StatusBadge status={blocks.length ? "INTERLOCKED" : v.status} />
                    {blocks.map((b) => <span key={b} className="mt-1 block max-w-56 text-xs text-status-critical">{b}</span>)}
                  </span>,
                ],
                details: [
                  ["Driver", repo.driverName(v.driverId)],
                  ["Reefer temperature", v.tempC !== null ? `${v.tempC} °C (setpoint ${v.setpointC} °C)` : "—"],
                ],
              };
            })}
          />
        </Section>
      </PageBody>
    </>
  );
}
