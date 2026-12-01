import type { Metadata } from "next";
import Link from "next/link";
import { TriangleAlertIcon } from "lucide-react";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { releaseWaveAction } from "@/app/actions/wms";
import { fmtDateTime, fmtDuration } from "@/lib/format";
import { DEMO_NOW } from "@/lib/data/seed";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Waves & picking" };

const METHOD_HELP: Record<string, string> = {
  WAVE: "Timed to the carrier departure. Locked to changes once released.",
  BATCH: "SKU picks combined across orders, then sorted at the pack station.",
  ZONE: "Each zone picks its part, in parallel or passed zone to zone.",
  CLUSTER: "Several totes on one cart, sorted into orders during a single pass.",
};

export default async function WavesPage() {
  const user = await requireCap("wms.release_wave", "wms.pick");
  const waves = repo.listWaves(user).sort((a, b) => a.carrierCutoff.localeCompare(b.carrierCutoff));
  const canRelease = hasCap(user, "wms.release_wave");

  return (
    <>
      <PageHeader
        title="Waves & picking"
        description="Four picking methods. Pick paths follow the bin pick-path sequence. Stock is allocated FIFO/FEFO and rows are locked in a fixed order, so allocation can't deadlock."
        reqs={["FR-WMS-007", "FR-WMS-008", "FR-WMS-012", "NFR-SAF-001", "DATA-001"]}
        actions={
          hasCap(user, "wms.pick") && (
            <Link href="/rf" className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm font-medium hover:bg-muted">
              Open RF picker
            </Link>
          )
        }
      />
      <PageBody>
        <div className="grid gap-4 lg:grid-cols-2">
          {waves.map((w) => {
            const tasks = repo.listPickTasks(user, w.id);
            const pct = Math.round((w.tasksDone / w.tasksTotal) * 100);
            const cutoffIn = Date.parse(w.carrierCutoff) - Date.parse(DEMO_NOW);
            return (
              <Section
                key={w.id}
                title={`${w.number} · ${w.method.toLowerCase()} picking`}
                description={`${repo.warehouseName(w.warehouseId)} · ${w.orderIds.length} orders · cut-off ${fmtDateTime(w.carrierCutoff)}${cutoffIn > 0 ? ` (in ${fmtDuration(DEMO_NOW, w.carrierCutoff)})` : ""}`}
                actions={
                  <span className="flex items-center gap-2">
                    <StatusBadge status={w.status} />
                    {w.status === "PLANNED" && canRelease && (
                      <ActionButton
                        action={releaseWaveAction.bind(null, w.id)}
                        reason={w.hazmatConflict ? { title: "Hazmat segregation acknowledgement", description: "This wave mixes Li-ion batteries (UN3480) with flammable liquids (UN1219). Confirm the segregation plan for staging and loading.", codes: ["SEPARATE_TOTES_AND_STAGING_LANES", "SPLIT_INTO_TWO_TRAILERS"] } : undefined}
                      >
                        Release wave
                      </ActionButton>
                    )}
                  </span>
                }
              >
                <p className="mb-3 text-xs text-muted-foreground">{METHOD_HELP[w.method]}</p>
                {w.hazmatConflict && (
                  <p className="mb-3 flex items-center gap-2 rounded-md bg-status-warning/15 px-2 py-1.5 text-xs">
                    <TriangleAlertIcon className="size-3.5" aria-hidden /> Incompatible hazmat classes in this wave (NFR-SAF-001)
                  </p>
                )}
                <div className="mb-3">
                  <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                    <span>Pick progress</span>
                    <span className="tabular-nums">{w.tasksDone}/{w.tasksTotal} tasks · {pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${w.number} progress`}>
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                {tasks.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-sm font-medium">Pick path ({tasks.length} tasks, aisle sequence)</summary>
                    <ol className="mt-2 space-y-1 text-sm">
                      {tasks.map((t) => {
                        const sku = repo.getSku(user, t.skuId);
                        return (
                          <li key={t.id} className="flex items-center justify-between gap-2 rounded-md px-1 py-0.5 hover:bg-muted">
                            <span className="min-w-0">
                              <span className="font-mono text-xs">{repo.binCode(t.binId)}</span> · {t.qty} × {sku?.code}
                              <span className="ml-1 font-mono text-xs text-muted-foreground">lot {repo.getLot(t.lotId)?.lotNo}</span>
                            </span>
                            <StatusBadge status={t.status} />
                          </li>
                        );
                      })}
                    </ol>
                  </details>
                )}
              </Section>
            );
          })}
        </div>
      </PageBody>
    </>
  );
}
