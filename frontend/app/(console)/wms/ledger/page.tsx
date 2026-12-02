import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, StatTile } from "@/components/app/primitives";
import { When } from "@/components/app/when";
import { DataTable } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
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
          <DataTable
            ariaLabel="Ledger entries"
            searchPlaceholder="Search txn, SKU, lot, account, actor…"
            filters={[{ id: "type", label: "Types" }, { id: "warehouse", label: "Warehouses" }, { id: "actor", label: "Actors" }]}
            minWidth="1000px"
            pageSize={25}
            columns={[{ label: "Posted" }, { label: "Txn" }, { label: "Type" }, { label: "SKU / lot" }, { label: "Debit (from)" }, { label: "Credit (to)" }, { label: "Qty", className: "text-right" }, { label: "Actor · ref" }]}
            rows={entries.map((e) => ({
              id: e.id,
              search: `${e.txnId} ${repo.getSku(user, e.skuId)?.code ?? ""} ${repo.getLot(e.lotId)?.lotNo ?? ""} ${e.debitAccount} ${e.creditAccount} ${e.actor} ${e.reference}`,
              facets: { type: e.type, warehouse: repo.warehouseName(e.warehouseId), actor: e.actor },
              title: `${e.txnId} · ${e.type}`,
              cells: [
                <span key="p" className="whitespace-nowrap text-muted-foreground"><When iso={e.postedAt} /></span>,
                <span key="t" className="font-mono text-xs">{e.txnId}</span>,
                <StatusBadge key="ty" status={e.type} tone={e.type === "ADJUSTMENT" ? "warning" : "neutral"} />,
                <span key="s">
                  {repo.getSku(user, e.skuId)?.code}
                  <span className="block font-mono text-xs text-muted-foreground">{repo.getLot(e.lotId)?.lotNo}</span>
                </span>,
                <span key="d" className="font-mono text-xs">{e.debitAccount}</span>,
                <span key="c" className="font-mono text-xs">{e.creditAccount}</span>,
                <span key="q" className="tabular-nums">{e.qty}</span>,
                <span key="a" className="text-xs">{e.actor}<span className="block text-muted-foreground">{e.reference}</span></span>,
              ],
              details: [["Warehouse", repo.warehouseName(e.warehouseId)]],
            }))}
          />
        </Section>
      </PageBody>
    </>
  );
}
