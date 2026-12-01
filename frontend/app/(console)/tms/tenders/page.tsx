import type { Metadata } from "next";
import Link from "next/link";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { respondTenderAction } from "@/app/actions/tms";
import { fmtDateTime } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Carrier tenders" };

export default async function TendersPage() {
  const user = await requireCap("tms.tender", "tms.respond_tender", "tms.approve_tender");
  const tenders = repo.listTenders(user).sort((a, b) => (a.status === "PENDING" ? -1 : 1) - (b.status === "PENDING" ? -1 : 1) || b.sentAt.localeCompare(a.sentAt));
  const isCarrier = !!user.scope.carrierId;

  return (
    <>
      <PageHeader
        title={isCarrier ? "Load tenders for you" : "Carrier tenders"}
        description={isCarrier ? "Accept or reject load tenders (EDI 990). If you reject or miss the deadline, the tender goes to the next ranked carrier." : "Tenders go out as EDI 204 or carrier API calls, in routing-guide rank order. A reject or SLA timeout cascades to the next carrier."}
        reqs={["FR-TMS-005", "FR-TMS-006", "RBAC (carrier_id = $carrier)"]}
      />
      <PageBody>
        <Section title={`${tenders.filter((t) => t.status === "PENDING").length} awaiting response`}>
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Shipment</TableHead>
                  {!isCarrier && <TableHead>Carrier</TableHead>}
                  <TableHead>Rank</TableHead>
                  <TableHead>EDI ref</TableHead>
                  <TableHead>Sent</TableHead>
                  <TableHead>Respond by</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {tenders.map((t) => {
                  const s = repo.getShipment(user, t.shipmentId);
                  return (
                    <TableRow key={t.id}>
                      <TableCell>
                        {s ? <Link href={`/tms/${s.id}`} className="font-medium text-primary hover:underline">{s.number}</Link> : "—"}
                        {s && <span className="block text-xs text-muted-foreground">{s.origin} → {s.destination}</span>}
                      </TableCell>
                      {!isCarrier && <TableCell>{repo.carrierName(t.carrierId)}</TableCell>}
                      <TableCell>#{t.rank}</TableCell>
                      <TableCell className="font-mono text-xs">{t.ediRef}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDateTime(t.sentAt)}</TableCell>
                      <TableCell className="whitespace-nowrap">{fmtDateTime(t.respondBy)}</TableCell>
                      <TableCell className="text-right"><Money value={t.quotedCost} /></TableCell>
                      <TableCell><StatusBadge status={t.status} /></TableCell>
                      <TableCell>
                        {t.status === "PENDING" && hasCap(user, "tms.respond_tender") && (
                          <ActionButton action={respondTenderAction.bind(null, t.id)} reason={{ title: "Respond to load tender (EDI 990)", codes: ["ACCEPT", "REJECT_NO_CAPACITY", "REJECT_RATE"], freeText: false }}>
                            Respond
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
