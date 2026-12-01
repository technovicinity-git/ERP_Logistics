import type { Metadata } from "next";
import { Suspense } from "react";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { FieldShell } from "@/components/app/field-shell";
import { PageSkeleton } from "@/components/app/primitives";
import { RfApp, type RfCount, type RfTask } from "@/components/rf/rf-app";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Warehouse RF" };

export default function RfPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RfContent />
    </Suspense>
  );
}

async function RfContent() {
  const user = await requireCap("wms.pick", "wms.cycle_count", "wms.receive");
  const waves = repo.listWaves(user).filter((w) => ["RELEASED", "PICKING"].includes(w.status));
  const tasks: RfTask[] = waves.flatMap((w) =>
    repo.listPickTasks(user, w.id).map((t) => {
      const sku = repo.getSku(user, t.skuId)!;
      return { id: t.id, wave: w.number, bin: repo.binCode(t.binId), sku: sku.code, skuName: sku.name, gtin: sku.gtin, lotNo: repo.getLot(t.lotId)?.lotNo ?? "", qty: t.qty, status: t.status };
    }),
  );
  const counts: RfCount[] = hasCap(user, "wms.cycle_count")
    ? repo.listCycleCounts(user).map((c) => {
        const sku = repo.getSku(user, c.skuId)!;
        return { id: c.id, bin: repo.binCode(c.binId), sku: sku.code, skuName: sku.name, lotNo: repo.getLot(c.lotId)?.lotNo ?? "", status: c.status };
      })
    : [];

  return (
    <FieldShell title="Warehouse RF" subtitle={`${user.name} · ${user.scope.zoneIds ? `zones ${user.scope.zoneIds.map((z) => z.replace("z_", "").toUpperCase()).join("/")}` : repo.warehouseName(user.scope.warehouseIds?.[0] ?? null)}`} backHref={user.activeRole === "floor_operator" ? "/rf" : "/wms"}>
      <RfApp tasks={tasks} counts={counts} canPick={hasCap(user, "wms.pick")} canCount={hasCap(user, "wms.cycle_count")} />
    </FieldShell>
  );
}
