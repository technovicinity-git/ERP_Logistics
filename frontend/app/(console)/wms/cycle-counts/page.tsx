import type { Metadata } from "next";
import { EyeOffIcon } from "lucide-react";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { When } from "@/components/app/when";
import { DataTable } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { BlindCountInput } from "@/components/wms/cycle-count-row";
import { approveVarianceAction } from "@/app/actions/wms";
import { COUNT_CADENCE_DAYS } from "@/lib/domain/wms";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Cycle counts" };

export default async function CycleCountsPage() {
  const user = await requireCap("wms.cycle_count", "wms.approve_variance");
  const counts = repo.listCycleCounts(user);
  const canCount = hasCap(user, "wms.cycle_count");
  const canApprove = hasCap(user, "wms.approve_variance");
  const blind = !canApprove;

  return (
    <>
      <PageHeader
        title="ABC cycle counts"
        description={`Counts are blind, and a mismatch triggers an automatic recount. Variances above the threshold need Warehouse Manager approval before they post. Count frequency: A every ${COUNT_CADENCE_DAYS.A} days, B every ${COUNT_CADENCE_DAYS.B}, C every ${COUNT_CADENCE_DAYS.C}.`}
        reqs={["FR-WMS-011", "RBAC-006 (SSD 3)"]}
      />
      <PageBody>
        {blind && (
          <p className="flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
            <EyeOffIcon className="size-4" aria-hidden /> Blind mode: the system doesn&apos;t send book quantities to counters.
          </p>
        )}
        <Section title="Count tasks">
          <DataTable
            ariaLabel="Cycle count tasks"
            minWidth="980px"
            columns={[
              { label: "Bin" },
              { label: "SKU / lot" },
              { label: "ABC" },
              { label: "Scheduled" },
              { label: "System", className: "text-right" },
              { label: "Count 1", className: "text-right" },
              { label: "Recount", className: "text-right" },
              { label: "Status" },
              { label: "Action", sortable: false },
            ]}
            rows={counts.map((c) => {
              const sku = repo.getSku(user, c.skuId);
              const final = c.recountQty ?? c.countedQty;
              const variance = c.systemQty >= 0 && final !== null ? final - c.systemQty : null;
              return {
                id: c.id,
                title: `${repo.binCode(c.binId)} · ${sku?.name ?? ""}`,
                cells: [
                  <span key="b" className="font-mono text-xs">{repo.binCode(c.binId)}</span>,
                  <span key="s">
                    {sku?.name}
                    <span className="block font-mono text-xs text-muted-foreground">lot {repo.getLot(c.lotId)?.lotNo}</span>
                  </span>,
                  c.abc,
                  <When key="dt" iso={c.scheduledFor} date />,
                  <span key="sys" className="tabular-nums">{c.systemQty < 0 ? <span className="text-muted-foreground">hidden</span> : c.systemQty}</span>,
                  <span key="c1" className="tabular-nums">{c.countedQty ?? "—"}</span>,
                  <span key="rc" className="tabular-nums">
                    {c.recountQty ?? "—"}
                    {variance !== null && variance !== 0 && <span className="block text-xs text-status-critical">Δ {variance > 0 ? "+" : ""}{variance}</span>}
                  </span>,
                  <span key="st">
                    <StatusBadge status={c.status} />
                    {c.approvedBy && <span className="block text-xs text-muted-foreground">by {c.approvedBy}</span>}
                  </span>,
                  <span key="act">
                    {canCount && ["SCHEDULED", "RECOUNT"].includes(c.status) && <BlindCountInput countId={c.id} recount={c.status === "RECOUNT"} />}
                    {canApprove && c.status === "PENDING_APPROVAL" && (
                      <ActionButton
                        action={approveVarianceAction.bind(null, c.id)}
                        reason={{ title: "Variance decision", description: `Counted by ${c.countedBy}. Approving posts an ADJUSTMENT entry to the ledger. You can't approve a count you made yourself.`, codes: ["APPROVE_SHRINKAGE", "APPROVE_FOUND_STOCK", "REJECT_RECOUNT"], freeText: false }}
                      >
                        Review variance
                      </ActionButton>
                    )}
                  </span>,
                ],
                details: [["Counted by", c.countedBy ?? "—"]],
              };
            })}
          />
        </Section>
      </PageBody>
    </>
  );
}
