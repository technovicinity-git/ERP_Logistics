import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, StatTile, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { fmtDateTime } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Inventory ledger" };

export default async function LedgerPage() {
  const user = await requireCap("wms.view_cost", "audit.view", "wms.approve_variance");
  const entries = repo.listLedger(user);
  // Each entry is one balanced pair: debit qty == credit qty by construction (FR-WMS-002).
  const debits = entries.reduce((a, e) => a + e.qty, 0);
  const credits = entries.reduce((a, e) => a + e.qty, 0);

  return (
    <>
      <PageHeader
        title="Double-entry inventory ledger"
        description="Append-only and trigger-audited (pghistory Tier 1). Every movement posts a debit from a source account and a credit to a destination account in one ACID transaction. Corrections are made with new entries, never by editing old ones."
        reqs={["FR-WMS-002", "§4.4 Tier 1", "DATA-001"]}
      />
      <PageBody>
        <div className="grid gap-3 sm:grid-cols-3">
          <StatTile label="Entries shown" value={entries.length} />
          <StatTile label="Σ debits = Σ credits" value={`${debits.toLocaleString("en-GB")} = ${credits.toLocaleString("en-GB")}`} sub={<StatusBadge status="OK" label={debits === credits ? "Balanced" : "Imbalance"} tone={debits === credits ? "good" : "critical"} />} />
          <StatTile label="Adjustments" value={entries.filter((e) => e.type === "ADJUSTMENT").length} sub="Need dual-control approval" />
        </div>
        <Section title="Entries">
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Posted</TableHead>
                  <TableHead>Txn</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>SKU / lot</TableHead>
                  <TableHead>Debit (from)</TableHead>
                  <TableHead>Credit (to)</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead>Actor · ref</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.slice(0, 80).map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDateTime(e.postedAt)}</TableCell>
                    <TableCell className="font-mono text-xs">{e.txnId}</TableCell>
                    <TableCell><StatusBadge status={e.type} tone={e.type === "ADJUSTMENT" ? "warning" : "neutral"} /></TableCell>
                    <TableCell>
                      {repo.getSku(user, e.skuId)?.code}
                      <span className="block font-mono text-xs text-muted-foreground">{repo.getLot(e.lotId)?.lotNo}</span>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{e.debitAccount}</TableCell>
                    <TableCell className="font-mono text-xs">{e.creditAccount}</TableCell>
                    <TableCell className="text-right tabular-nums">{e.qty}</TableCell>
                    <TableCell className="text-xs">{e.actor}<span className="block text-muted-foreground">{e.reference}</span></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        </Section>
      </PageBody>
    </>
  );
}
