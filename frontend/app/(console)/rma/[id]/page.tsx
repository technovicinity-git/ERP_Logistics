import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ThermometerSnowflakeIcon } from "lucide-react";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { KeyValue, PageBody, PageHeader, Section } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { InspectionForm } from "@/components/rma/rma-forms";
import { approveRmaAction, disposeRmaAction, receiveRmaAction } from "@/app/actions/rma";
import { RMA_GRADES, RMA_STATES } from "@/lib/domain/state-machines";
import { fmtDateTime } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Return" };

const DISPOSITION_OPTS = [
  { value: "RESTOCK", label: "Restock (QA release Quarantine → Released)" },
  { value: "REFURBISH", label: "Refurbish / rework (+ secondary QC gate)" },
  { value: "LIQUIDATE", label: "Downgrade / liquidate (primary channels blocked)" },
  { value: "RTV", label: "Return to vendor (RTV)" },
  { value: "SCRAP", label: "Scrap / destruction (witness required)" },
];

export default async function RmaDetailPage({ params }: PageProps<"/rma/[id]">) {
  const user = await requireCap("rma.view");
  const { id } = await params;
  const r = repo.getRma(user, id);
  if (!r) notFound();
  const sku = repo.getSku(user, r.lines[0].skuId)!;
  const awaitingWitness = r.status === "INSPECTED" && r.disposition === "SCRAP";
  const step = RMA_STATES.indexOf(r.status);

  return (
    <>
      <PageHeader
        title={r.number}
        description={`${sku.name} × ${r.lines[0].qty} · ${r.reason}`}
        reqs={["FR-RMA-001", "FR-RMA-002", "FR-RMA-003", "FR-RMA-004", "FR-RMA-005", "RBAC-006 (SSD 4)"]}
        actions={
          <>
            <StatusBadge status={r.status} className="h-7 px-3 text-sm" />
            {r.status === "REQUESTED" && hasCap(user, "rma.approve") && (
              <ActionButton action={approveRmaAction.bind(null, r.id)} reason={{ title: "RMA decision", codes: ["APPROVE", "REJECT_OUTSIDE_POLICY"], freeText: false }}>Decide</ActionButton>
            )}
            {r.status === "APPROVED" && hasCap(user, "rma.receive") && <ActionButton action={receiveRmaAction.bind(null, r.id)}>Receive into quarantine</ActionButton>}
            {r.status === "INSPECTED" && !awaitingWitness && hasCap(user, "rma.dispose") && (
              <ActionButton action={disposeRmaAction.bind(null, r.id)} reason={{ title: "Choose disposition", description: r.coldChainBreach ? "Restock is blocked: suspected cold-chain abuse (MRB review)." : `Grade ${r.grade}: ${RMA_GRADES[r.grade!]}`, codes: DISPOSITION_OPTS, freeText: false }}>
                Disposition
              </ActionButton>
            )}
            {awaitingWitness && hasCap(user, "rma.witness_scrap") && (
              <ActionButton action={disposeRmaAction.bind(null, r.id, "SCRAP")} confirm={{ title: "Witness destruction", description: "Confirm you witnessed destruction and attached the disposal certificate. The receiving operator can't witness (SSD)." }}>
                Confirm witness
              </ActionButton>
            )}
          </>
        }
      />
      <PageBody>
        <ol className="flex flex-wrap gap-2 text-xs" aria-label="RMA lifecycle">
          {RMA_STATES.filter((s) => s !== "REJECTED").map((s, i) => (
            <li key={s} className={`rounded-full px-3 py-1 ring-1 ring-inset ${i <= step && r.status !== "REJECTED" ? "bg-primary/10 text-primary ring-primary/30" : "text-muted-foreground ring-border"}`}>
              {i + 1}. {s.replaceAll("_", " ").toLowerCase()}
            </li>
          ))}
        </ol>
        {r.coldChainBreach && (
          <p className="flex items-center gap-2 rounded-lg border border-status-critical/40 bg-status-critical/10 px-3 py-2 text-sm">
            <ThermometerSnowflakeIcon className="size-4 text-status-critical" aria-hidden /> Suspected cold-chain abuse. Restock is blocked and this RMA is escalated to the MRB / QA Manager.
          </p>
        )}
        {awaitingWitness && <p className="rounded-lg border border-status-warning/50 bg-status-warning/10 px-3 py-2 text-sm">Scrap recorded. Waiting for an independent destruction witness.</p>}
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Return details">
            <KeyValue
              items={[
                ["Order", repo.getOrder(user, r.orderId)?.number ?? "—"],
                ["Merchant", repo.merchantName(r.merchantId)],
                ["SKU", `${sku.code} · GTIN ${sku.gtin}`],
                ["Serial", r.lines[0].serial ?? "—"],
                ["Lot", r.lines[0].lot ?? "—"],
                ["Requested", fmtDateTime(r.requestedAt)],
                ["Received by", r.receiver ?? "—"],
                ["Inspected by", r.inspector ?? "—"],
                ["Witness", r.witness ?? "—"],
                ["Photos", String(r.photos)],
                ["Scan verified", r.scanVerified ? "Yes: matches outbound history" : "No"],
                ["Grade", r.grade ? `${r.grade} · ${RMA_GRADES[r.grade]}` : "—"],
                ["Disposition", r.disposition ?? "—"],
                ["Credit / billing event", r.creditIssued ? "Published (outbox)" : "Pending"],
              ]}
            />
          </Section>
          {r.status === "RECEIVED_QUARANTINE" && hasCap(user, "rma.inspect") && (
            <Section title="Quarantine inspection">
              <InspectionForm rmaId={r.id} gtin={sku.gtin} serial={r.lines[0].serial} lot={r.lines[0].lot} perishable={r.perishable} />
            </Section>
          )}
        </div>
      </PageBody>
    </>
  );
}
