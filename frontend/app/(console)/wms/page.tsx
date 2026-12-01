import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, StatTile } from "@/components/app/primitives";
import { InventoryTable, type InventoryRow } from "@/components/wms/inventory-table";
import { BarList } from "@/components/app/charts";
import { DEMO_NOW } from "@/lib/data/seed";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Inventory" };

export default async function WmsPage() {
  const user = await requireCap("wms.view");
  const balances = repo.listBalances(user);
  const now = Date.parse(DEMO_NOW);
  const warehouses = repo.listWarehouses(user);

  const rows: InventoryRow[] = balances.map((b) => ({
    id: b.id,
    warehouse: warehouses.find((w) => w.id === b.warehouseId)?.code ?? b.warehouseId,
    bin: b.bin.code,
    zoneTemp: b.bin.tempClass,
    sku: b.sku.code,
    skuName: b.sku.name,
    abc: b.sku.abc,
    lotNo: b.lot.lotNo,
    expiry: b.lot.expiry,
    lotStatus: b.lot.status,
    onHand: b.qtyOnHand,
    allocated: b.qtyAllocated,
    unitCost: b.sku.unitCost,
    daysToExpiry: b.lot.expiry ? Math.round((Date.parse(b.lot.expiry) - now) / 86_400_000) : null,
  }));

  const units = rows.reduce((a, r) => a + r.onHand, 0);
  const quarantined = rows.filter((r) => r.lotStatus !== "RELEASED").reduce((a, r) => a + r.onHand, 0);
  const nearExpiry = rows.filter((r) => r.daysToExpiry !== null && r.daysToExpiry < 14 && r.lotStatus === "RELEASED").length;

  const zoneUtil = repo.listWarehouses(user).flatMap((w) =>
    repo.listZones(w.id).map((z) => {
      const bins = repo.listBins(user, w.id).filter((b) => b.zoneId === z.id);
      const used = bins.reduce((a, b) => a + b.usedKg, 0);
      const cap = bins.reduce((a, b) => a + b.capacityKg, 0) || 1;
      return { label: `${w.code} · ${z.code} ${z.tempClass.toLowerCase()}`, value: Math.round((used / cap) * 100) };
    }),
  );

  return (
    <>
      <PageHeader
        title="Inventory"
        description="Bin balances come from an immutable double-entry ledger: balances can't go negative and debits always equal credits. Warehouse > Zone > Aisle > Rack > Bay > Level > Bin."
        reqs={["FR-WMS-001", "FR-WMS-002", "FR-WMS-007", "DATA-001"]}
      />
      <PageBody>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Units on hand" value={units.toLocaleString("en-GB")} sub={`${rows.length} bin/lot balances`} />
          <StatTile label="Quarantined / damaged" value={quarantined.toLocaleString("en-GB")} sub="Excluded from ATP" />
          <StatTile label="Lots expiring < 14 days" value={nearExpiry} sub="Prioritised by FEFO" />
          <StatTile label="Handling units (SSCC)" value={repo.listHandlingUnits(user).length} />
        </div>
        <div className="grid gap-4 xl:grid-cols-3">
          <Section title="Stock balances" className="xl:col-span-2">
            <InventoryTable rows={rows} warehouses={warehouses.map((w) => w.code)} />
          </Section>
          <Section title="Zone utilisation" description="Weight used ÷ weight capacity (%)">
            <BarList items={zoneUtil.filter((z) => z.value > 0)} unit="%" />
          </Section>
        </div>
      </PageBody>
    </>
  );
}
