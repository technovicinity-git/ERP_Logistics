import type { Metadata } from "next";
import Link from "next/link";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section } from "@/components/app/primitives";
import { When } from "@/components/app/when";
import { DataTable } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { respondTenderAction } from "@/app/actions/tms";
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
          <DataTable
            ariaLabel="Tenders"
            minWidth="960px"
            columns={[
              { label: "Shipment" },
              ...(!isCarrier ? [{ label: "Carrier" }] : []),
              { label: "Rank" },
              { label: "EDI ref" },
              { label: "Sent" },
              { label: "Respond by" },
              { label: "Rate", className: "text-right" },
              { label: "Status" },
              { label: "Action", srOnly: true },
            ]}
            rows={tenders.map((t) => {
              const s = repo.getShipment(user, t.shipmentId);
              return {
                id: t.id,
                title: `Tender ${t.ediRef}${s ? ` · ${s.number}` : ""}`,
                cells: [
                  <span key="s">
                    {s ? <Link href={`/tms/${s.id}`} className="font-medium text-primary hover:underline">{s.number}</Link> : "—"}
                    {s && <span className="block text-xs text-muted-foreground">{s.origin} → {s.destination}</span>}
                  </span>,
                  ...(!isCarrier ? [repo.carrierName(t.carrierId)] : []),
                  `#${t.rank}`,
                  <span key="e" className="font-mono text-xs">{t.ediRef}</span>,
                  <span key="se" className="whitespace-nowrap text-muted-foreground"><When iso={t.sentAt} /></span>,
                  <span key="rb" className="whitespace-nowrap"><When iso={t.respondBy} /></span>,
                  <Money key="r" value={t.quotedCost} />,
                  <StatusBadge key="st" status={t.status} />,
                  t.status === "PENDING" && hasCap(user, "tms.respond_tender") ? (
                    <ActionButton key="a" action={respondTenderAction.bind(null, t.id)} reason={{ title: "Respond to load tender (EDI 990)", codes: ["ACCEPT", "REJECT_NO_CAPACITY", "REJECT_RATE"], freeText: false }}>
                      Respond
                    </ActionButton>
                  ) : null,
                ],
              };
            })}
          />
        </Section>
      </PageBody>
    </>
  );
}
