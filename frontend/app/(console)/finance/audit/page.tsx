import type { Metadata } from "next";
import { CheckIcon, XIcon } from "lucide-react";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section, StatTile } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { CarrierInvoiceForm } from "@/components/finance/finance-forms";
import { approveInvoiceAction, disputeInvoiceAction, runAuditAction } from "@/app/actions/finance";
import { AUDIT_QUEUES, DEFAULT_TOLERANCE, withinTolerance } from "@/lib/domain/finance";
import { fmtDateTime, humanize } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Freight audit" };

export default async function AuditPage() {
  const user = await requireCap("fin.audit_invoices", "fin.submit_invoice");
  const invoices = repo.listInvoices(user);
  const isCarrier = !!user.scope.carrierId;
  const myShipments = isCarrier ? repo.listShipments(user).filter((s) => s.carrierId === user.scope.carrierId).map((s) => s.number) : [];

  return (
    <>
      <PageHeader
        title={isCarrier ? "Invoices & disputes" : "3-way freight audit"}
        description={`Each carrier invoice is matched against the effective contract rate card plus the published FSC, and against execution evidence (BOL/AWB/ePOD, scale weight, accessorial timestamps). Auto-approve tolerance: variance ≤ min(৳${DEFAULT_TOLERANCE.absolute}, ${DEFAULT_TOLERANCE.percent}%).`}
        reqs={["FR-FIN-003", "FR-FIN-004", "RBAC-006 (SSD 2)", "SEC (UNIQUE carrier_id, invoice_number)"]}
      />
      <PageBody>
        {isCarrier ? (
          <Section title="Submit invoice">
            <CarrierInvoiceForm shipments={myShipments} />
          </Section>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatTile label="Auto-approved" value={invoices.filter((i) => i.status === "AUTO_APPROVED").length} />
            {AUDIT_QUEUES.map((q) => (
              <StatTile key={q} label={humanize(q)} value={invoices.filter((i) => i.queue === q && ["EXCEPTION", "DISPUTED"].includes(i.status)).length} />
            ))}
          </div>
        )}
        <Section title="Invoices">
          <ul className="divide-y">
            {invoices.map((inv) => {
              const t = withinTolerance(inv.invoiced, inv.expected);
              const weightOk = inv.evidence.billedWeightKg <= inv.evidence.scaleWeightKg * 1.02;
              return (
                <li key={inv.id} className="grid gap-3 py-4 first:pt-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto]">
                  <div className="space-y-1 text-sm">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{inv.invoiceNumber}</span>
                      <StatusBadge status={inv.status} />
                      {inv.queue && <StatusBadge status={inv.queue} tone="serious" label={humanize(inv.queue)} />}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {repo.carrierName(inv.carrierId)} · {inv.source.replace("_", " ")} · {fmtDateTime(inv.receivedAt)} · {repo.getShipment(user, inv.shipmentId)?.number}
                    </p>
                    {inv.disputeNote && <p className="text-xs">Dispute: {inv.disputeNote}</p>}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-md border p-2">
                      <p className="text-muted-foreground">1 · Invoice</p>
                      <p className="font-medium"><Money value={inv.invoiced} /></p>
                    </div>
                    <div className="rounded-md border p-2">
                      <p className="text-muted-foreground">2 · Contract + FSC</p>
                      <p className="font-medium"><Money value={inv.expected} /></p>
                      <p className={t.pass ? "text-status-good-text" : "text-status-critical"}>Δ {t.variance} (limit {t.threshold})</p>
                    </div>
                    <div className="rounded-md border p-2">
                      <p className="text-muted-foreground">3 · Evidence</p>
                      <p className="flex items-center gap-1">{inv.evidence.bol ? <CheckIcon className="size-3 text-status-good" aria-label="present" /> : <XIcon className="size-3 text-status-critical" aria-label="missing" />} BOL</p>
                      <p className="flex items-center gap-1">{inv.evidence.epod ? <CheckIcon className="size-3 text-status-good" aria-label="present" /> : <XIcon className="size-3 text-status-critical" aria-label="missing" />} ePOD / accessorial proof</p>
                      <p className={weightOk ? "" : "text-status-critical"}>{inv.evidence.billedWeightKg} kg billed / {inv.evidence.scaleWeightKg} kg scale</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-start gap-2 lg:flex-col">
                    {hasCap(user, "fin.audit_invoices") && <ActionButton variant="outline" action={runAuditAction.bind(null, inv.id)}>Re-run audit</ActionButton>}
                    {hasCap(user, "fin.approve_invoice_payment") && ["AUTO_APPROVED", "EXCEPTION", "DISPUTED"].includes(inv.status) && (
                      <ActionButton action={approveInvoiceAction.bind(null, inv.id)} reason={inv.status === "AUTO_APPROVED" ? undefined : { title: "Approve exception for payment", description: "Record how the exception was resolved." }}>
                        Approve pay
                      </ActionButton>
                    )}
                    {hasCap(user, "fin.dispute_invoice") && inv.status === "EXCEPTION" && (
                      <ActionButton variant="destructive" action={disputeInvoiceAction.bind(null, inv.id)} reason={{ title: "Open carrier dispute", description: "Cite the contract clause and attach BOL / dimensioner evidence." }}>
                        Dispute
                      </ActionButton>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      </PageBody>
    </>
  );
}
