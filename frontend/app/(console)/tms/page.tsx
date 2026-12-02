import type { Metadata } from "next";
import Link from "next/link";
import { requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section, StatTile } from "@/components/app/primitives";
import { When } from "@/components/app/when";
import { DataTable } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { fmtDuration, humanize } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Shipments" };

export default async function TmsPage() {
  const user = await requireCap("tms.view");
  const shipments = repo.listShipments(user).sort((a, b) => a.plannedEta.localeCompare(b.plannedEta));
  const delayed = shipments.filter((s) => Date.parse(s.predictedEta) > Date.parse(s.plannedEta) && s.status !== "DELIVERED");
  const showBuy = shipments.some((s) => s.buyCost !== undefined);
  const showSell = shipments.some((s) => s.sellPrice !== undefined);

  return (
    <>
      <PageHeader
        title={user.scope.carrierId ? "My tendered shipments" : "Shipments"}
        description="Multi-leg itineraries (pickup, linehaul, cross-dock, air/ocean main carriage, last mile). Each leg tracks its carrier, Incoterms 2020, AWB/BOL/PRO reference, and planned vs predicted ETA."
        reqs={["FR-TMS-001", "FR-TMS-007", "§8.1"]}
      />
      <PageBody>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="In transit" value={shipments.filter((s) => s.status === "IN_TRANSIT").length} />
          <StatTile label="Awaiting tender response" value={shipments.filter((s) => s.status === "TENDERED").length} />
          <StatTile label="Predicted late" value={delayed.length} sub="Live ETA from EDI 214 / webhooks" />
          <StatTile label="Planned (untendered)" value={shipments.filter((s) => s.status === "PLANNED").length} />
        </div>
        <Section title="Shipments">
          <DataTable
            ariaLabel="Shipments"
            searchPlaceholder="Search shipment, lane, tracking code…"
            filters={[{ id: "status", label: "Statuses" }, { id: "mode", label: "Modes" }, { id: "carrier", label: "Carriers" }, { id: "eta", label: "ETA states" }]}
            minWidth="1000px"
            columns={[
              { label: "Shipment" },
              { label: "Lane" },
              { label: "Mode" },
              { label: "Carrier" },
              { label: "Status" },
              { label: "Planned ETA" },
              { label: "Predicted" },
              ...(showBuy ? [{ label: "Buy cost", className: "text-right" }] : []),
              ...(showSell ? [{ label: "Sell price", className: "text-right" }] : []),
            ]}
            rows={shipments.map((s) => {
              const late = Date.parse(s.predictedEta) - Date.parse(s.plannedEta);
              return {
                id: s.id,
                search: `${s.number} ${s.origin} ${s.destination} ${s.trackingCode} ${repo.carrierName(s.carrierId)}`,
                facets: { status: s.status, mode: s.mode, carrier: repo.carrierName(s.carrierId), eta: late > 0 && s.status !== "DELIVERED" ? "Predicted late" : "On time" },
                title: `${s.number} · ${s.origin} → ${s.destination}`,
                cells: [
                  <span key="n">
                    <Link href={`/tms/${s.id}`} prefetch className="font-medium text-primary hover:underline">{s.number}</Link>
                    <span className="block text-xs text-muted-foreground">{s.legs.length} legs · {s.incoterm}{s.hazmat ? " · hazmat" : ""}</span>
                  </span>,
                  <span key="l" className="text-sm">{s.origin} → {s.destination}</span>,
                  humanize(s.mode),
                  repo.carrierName(s.carrierId),
                  <StatusBadge key="st" status={s.status} />,
                  <span key="pe" className="whitespace-nowrap text-muted-foreground"><When iso={s.plannedEta} /></span>,
                  <span key="pr" className="whitespace-nowrap">
                    {late > 0 && s.status !== "DELIVERED" ? <span className="text-status-critical">+{fmtDuration(s.plannedEta, s.predictedEta)}</span> : <span className="text-muted-foreground">on time</span>}
                  </span>,
                  ...(showBuy ? [<Money key="b" value={s.buyCost} />] : []),
                  ...(showSell ? [<Money key="se" value={s.sellPrice} />] : []),
                ],
                details: [
                  ["Tracking code", <span key="tc" className="font-mono text-xs">{s.trackingCode}</span>],
                  ["Weight", `${s.weightKg.toLocaleString("en-GB")} kg`],
                  ["Legs", s.legs.map((l) => `${l.seq}. ${humanize(l.type)} (${l.reference})`).join(" · ")],
                ],
              };
            })}
          />
        </Section>
      </PageBody>
    </>
  );
}
