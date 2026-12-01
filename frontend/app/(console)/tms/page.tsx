import type { Metadata } from "next";
import Link from "next/link";
import { requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section, StatTile, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { fmtDateTime, fmtDuration, humanize } from "@/lib/format";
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
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Shipment</TableHead>
                  <TableHead>Lane</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead>Carrier</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Planned ETA</TableHead>
                  <TableHead>Predicted</TableHead>
                  {showBuy && <TableHead className="text-right">Buy cost</TableHead>}
                  {showSell && <TableHead className="text-right">Sell price</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {shipments.map((s) => {
                  const late = Date.parse(s.predictedEta) - Date.parse(s.plannedEta);
                  return (
                    <TableRow key={s.id}>
                      <TableCell>
                        <Link href={`/tms/${s.id}`} prefetch className="font-medium text-primary hover:underline">{s.number}</Link>
                        <span className="block text-xs text-muted-foreground">{s.legs.length} legs · {s.incoterm}{s.hazmat ? " · hazmat" : ""}</span>
                      </TableCell>
                      <TableCell className="text-sm">{s.origin} → {s.destination}</TableCell>
                      <TableCell>{humanize(s.mode)}</TableCell>
                      <TableCell>{repo.carrierName(s.carrierId)}</TableCell>
                      <TableCell><StatusBadge status={s.status} /></TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDateTime(s.plannedEta)}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {late > 0 && s.status !== "DELIVERED" ? <span className="text-status-critical">+{fmtDuration(s.plannedEta, s.predictedEta)}</span> : <span className="text-muted-foreground">on time</span>}
                      </TableCell>
                      {showBuy && <TableCell className="text-right"><Money value={s.buyCost} /></TableCell>}
                      {showSell && <TableCell className="text-right"><Money value={s.sellPrice} /></TableCell>}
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
