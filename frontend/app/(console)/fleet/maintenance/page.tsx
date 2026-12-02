import type { Metadata } from "next";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { When } from "@/components/app/when";
import { DataTable } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { completePmAction, resolveDvirAction } from "@/app/actions/fleet";
import { humanize } from "@/lib/format";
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
          <DataTable
            ariaLabel="Driver vehicle inspection reports"
            searchPlaceholder="Search vehicle, driver, defect, work order…"
            filters={[{ id: "status", label: "Statuses" }, { id: "type", label: "Types" }, { id: "vehicle", label: "Vehicles" }]}
            minWidth="980px"
            columns={[{ label: "Submitted" }, { label: "Vehicle" }, { label: "Type" }, { label: "Driver" }, { label: "Defects" }, { label: "Work order" }, { label: "Status" }, { label: "Action", srOnly: true }]}
            rows={dvirs.map((d) => ({
              id: d.id,
              search: `${plate(d.vehicleId)} ${repo.driverName(d.driverId)} ${d.workOrderId ?? ""} ${d.defects.map((x) => `${x.item} ${x.note}`).join(" ")}`,
              facets: { status: d.status, type: d.type, vehicle: plate(d.vehicleId) },
              title: `${humanize(d.type)} · ${plate(d.vehicleId)}`,
              cells: [
                <span key="s" className="whitespace-nowrap text-muted-foreground"><When iso={d.submittedAt} /></span>,
                <span key="v" className="font-mono">{plate(d.vehicleId)}</span>,
                humanize(d.type),
                repo.driverName(d.driverId),
                <span key="df" className="text-sm">
                  {d.defects.length === 0 ? <span className="text-muted-foreground">None</span> : d.defects.map((x) => (
                    <span key={x.item} className="block">
                      <StatusBadge status={x.severity} tone={x.severity === "CRITICAL" ? "critical" : "warning"} label={x.severity.toLowerCase()} /> {x.item}: {x.note}
                    </span>
                  ))}
                </span>,
                <span key="w" className="font-mono text-xs">{d.workOrderId ?? "—"}</span>,
                <StatusBadge key="st" status={d.status} />,
                d.status === "DEFECT_OPEN" && hasCap(user, "fleet.review_dvir") ? (
                  <ActionButton key="a" action={resolveDvirAction.bind(null, d.id)} reason={{ title: "Close work order", description: "Enter the mechanic sign-off. The interlock lifts only once nothing else blocks the vehicle." }}>
                    Resolve
                  </ActionButton>
                ) : null,
              ],
              details: [["Odometer", `${d.odometerKm.toLocaleString("en-GB")} km`]],
            }))}
          />
        </Section>
        <Section title="Preventive maintenance schedules">
          <DataTable
            ariaLabel="Preventive maintenance schedules"
            searchPlaceholder="Search service or vehicle…"
            filters={[{ id: "due", label: "Due states" }, { id: "vehicle", label: "Vehicles" }, { id: "basis", label: "Bases" }, { id: "blocks", label: "Dispatch impact" }]}
            minWidth="900px"
            columns={[{ label: "Vehicle" }, { label: "Service" }, { label: "Basis" }, { label: "Interval used", className: "w-64" }, { label: "Blocks dispatch" }, { label: "Action", srOnly: true }]}
            rows={pms.map((p) => {
              const pct = Math.round((p.sinceLast / p.interval) * 100);
              const tone = pct >= 100 ? "bg-status-critical" : pct >= 90 ? "bg-status-warning" : "bg-primary";
              return {
                id: p.id,
                search: `${p.service} ${plate(p.vehicleId)}`,
                facets: { due: pct >= 100 ? "Overdue" : pct >= 90 ? "Due soon" : "OK", vehicle: plate(p.vehicleId), basis: p.basis, blocks: p.blocksDispatch ? "Blocks dispatch" : "Does not block" },
                title: `${p.service} · ${plate(p.vehicleId)}`,
                cells: [
                  <span key="v" className="font-mono">{plate(p.vehicleId)}</span>,
                  p.service,
                  <span key="b" className="text-xs">every {p.interval.toLocaleString("en-GB")} {UNIT[p.basis]}</span>,
                  <span key="pc" className="block">
                    <span className="flex items-center gap-2">
                      <span className="h-2 flex-1 rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.service} interval used`}>
                        <span className={`block h-2 rounded-full ${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
                      </span>
                      <span className="w-12 text-right text-xs tabular-nums">{pct}%</span>
                    </span>
                    {pct >= 100 ? <span className="text-xs text-status-critical">Overdue</span> : pct >= 90 ? <span className="text-xs">Due soon (≥ 90%)</span> : null}
                  </span>,
                  p.blocksDispatch ? "Yes (safety)" : "No",
                  pct >= 90 && hasCap(user, "fleet.manage") ? (
                    <ActionButton key="a" variant="outline" action={completePmAction.bind(null, p.id)} confirm={{ title: `Record ${p.service}?`, description: "Resets the interval counter for this service." }}>
                      Mark serviced
                    </ActionButton>
                  ) : null,
                ],
                details: [["Used since last service", `${p.sinceLast.toLocaleString("en-GB")} ${UNIT[p.basis]}`]],
              };
            })}
          />
        </Section>
      </PageBody>
    </>
  );
}
