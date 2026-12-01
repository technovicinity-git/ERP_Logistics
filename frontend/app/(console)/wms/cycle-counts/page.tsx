import type { Metadata } from "next";
import { EyeOffIcon } from "lucide-react";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { BlindCountInput } from "@/components/wms/cycle-count-row";
import { approveVarianceAction } from "@/app/actions/wms";
import { COUNT_CADENCE_DAYS } from "@/lib/domain/wms";
import { fmtDate } from "@/lib/format";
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
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Bin</TableHead>
                  <TableHead>SKU / lot</TableHead>
                  <TableHead>ABC</TableHead>
                  <TableHead>Scheduled</TableHead>
                  <TableHead className="text-right">System</TableHead>
                  <TableHead className="text-right">Count 1</TableHead>
                  <TableHead className="text-right">Recount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {counts.map((c) => {
                  const sku = repo.getSku(user, c.skuId);
                  const final = c.recountQty ?? c.countedQty;
                  const variance = c.systemQty >= 0 && final !== null ? final - c.systemQty : null;
                  return (
                    <TableRow key={c.id}>
                      <TableCell className="font-mono text-xs">{repo.binCode(c.binId)}</TableCell>
                      <TableCell>
                        {sku?.name}
                        <span className="block font-mono text-xs text-muted-foreground">lot {repo.getLot(c.lotId)?.lotNo}</span>
                      </TableCell>
                      <TableCell>{c.abc}</TableCell>
                      <TableCell>{fmtDate(c.scheduledFor)}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.systemQty < 0 ? <span className="text-muted-foreground">hidden</span> : c.systemQty}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.countedQty ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {c.recountQty ?? "—"}
                        {variance !== null && variance !== 0 && <span className="block text-xs text-status-critical">Δ {variance > 0 ? "+" : ""}{variance}</span>}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={c.status} />
                        {c.approvedBy && <span className="block text-xs text-muted-foreground">by {c.approvedBy}</span>}
                      </TableCell>
                      <TableCell>
                        {canCount && ["SCHEDULED", "RECOUNT"].includes(c.status) && <BlindCountInput countId={c.id} recount={c.status === "RECOUNT"} />}
                        {canApprove && c.status === "PENDING_APPROVAL" && (
                          <ActionButton
                            action={approveVarianceAction.bind(null, c.id)}
                            reason={{ title: "Variance decision", description: `Counted by ${c.countedBy}. Approving posts an ADJUSTMENT entry to the ledger. You can't approve a count you made yourself.`, codes: ["APPROVE_SHRINKAGE", "APPROVE_FOUND_STOCK", "REJECT_RECOUNT"], freeText: false }}
                          >
                            Review variance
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
