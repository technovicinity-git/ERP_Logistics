import type { Metadata } from "next";
import Link from "next/link";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section, StatTile } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { fixedToString, toFixed } from "@/lib/domain/rating";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Finance" };

export default async function FinancePage() {
  const user = await requireCap("fin.audit_invoices", "fin.view_margin");
  const invoices = repo.listInvoices(user);
  const shipments = repo.listShipments(user);
  const fraud = repo.listFraudSignals(user).sort((a, b) => b.score - a.score);
  const cod = repo.listCod(user);
  const sum = (xs: string[]) => fixedToString(xs.reduce((a, x) => a + toFixed(x), 0n));
  const exceptionValue = sum(invoices.filter((i) => i.status === "EXCEPTION" || i.status === "DISPUTED").map((i) => fixedToString(toFixed(i.invoiced) - toFixed(i.expected))));
  const marginVisible = hasCap(user, "fin.view_margin");
  const revenue = sum(shipments.filter((s) => s.sellPrice !== undefined).map((s) => s.sellPrice));
  const cost = sum(shipments.filter((s) => s.buyCost !== undefined).map((s) => s.buyCost));

  return (
    <>
      <PageHeader title="Finance overview" description="Margin protection: freight-bill leakage, the doorstep-to-bank COD pipeline and fraud-risk signals." reqs={["FR-FIN-003", "FR-FIN-005", "FR-FIN-008"]} />
      <PageBody>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Freight variance under review" value={<Money value={exceptionValue} />} sub={<Link href="/finance/audit" className="text-primary hover:underline">Open audit queues</Link>} />
          <StatTile label="Invoices auto-approved" value={`${invoices.filter((i) => ["AUTO_APPROVED", "APPROVED_FOR_PAYMENT", "PAID"].includes(i.status)).length}/${invoices.length}`} />
          <StatTile label="COD awaiting bank match" value={<Money value={sum(cod.filter((c) => ["HUB_HANDED_OVER", "BANK_DEPOSITED"].includes(c.status)).map((c) => c.collected))} />} />
          {marginVisible ? (
            <StatTile label="Transport gross margin" value={<Money value={fixedToString(toFixed(revenue) - toFixed(cost))} />} sub={`sell ${revenue} − buy ${cost}`} />
          ) : (
            <StatTile label="Transport gross margin" value="—" sub="Hidden for your role" />
          )}
        </div>
        <Section title="Fraud-risk signals" description="Rolling scores for short collections and false-NDR ratios (drivers), repeated deposit discrepancies (cashiers), and refund/RTO spikes (merchants).">
          {fraud.length === 0 ? (
            <p className="text-sm text-muted-foreground">Fraud scores are hidden for your role.</p>
          ) : (
            <ul className="divide-y">
              {fraud.map((f) => (
                <li key={f.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-medium">{f.name} <span className="text-xs font-normal text-muted-foreground">{f.subjectType.toLowerCase()}</span></p>
                    <p className="text-sm text-muted-foreground">{f.reason}</p>
                  </div>
                  <StatusBadge status="RISK" tone={f.score >= 70 ? "critical" : f.score >= 50 ? "serious" : "warning"} label={`Risk ${f.score}`} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </PageBody>
    </>
  );
}
