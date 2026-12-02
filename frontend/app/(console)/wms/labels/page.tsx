import type { Metadata } from "next";
import { DataTable } from "@/components/app/data-table";
import { When } from "@/components/app/when";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { LabelStation } from "@/components/wms/label-station";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Packing & labels" };

export default async function LabelsPage() {
  const user = await requireCap("wms.print_label");
  const packable = repo
    .listOrders(user)
    .filter((o) => ["PICKING", "PACKED", "ALLOCATED"].includes(o.status) && o.warehouseId)
    .map((o) => {
      const shp = o.shipmentId ? repo.getShipment(user, o.shipmentId) : undefined;
      return {
        id: o.id,
        number: o.number,
        consignee: [o.consignee.name, o.consignee.line1, `${o.consignee.city} ${o.consignee.postcode}`],
        carrier: shp?.carrierId ? repo.carrierName(shp.carrierId) : "MetroDash Courier",
        service: o.serviceTier.replace("_", " "),
        warehouseId: o.warehouseId!,
        items: o.lines.map((l) => {
          const s = repo.getSku(user, l.skuId)!;
          return { sku: s.code, gtin: s.gtin, qty: l.qty };
        }),
      };
    });
  const shipFrom = Object.fromEntries(repo.listAllWarehouses().map((w) => [w.id, ["Acme 3PL", w.name, w.city]]));
  const hus = repo.listHandlingUnits(user);

  return (
    <>
      <PageHeader
        title="Packing & GS1 labels"
        description="Pack-station checks, SSCC-18 licence plates (GS1 Mod 10, never reused) and 4×6 GS1-128 labels in vector ZPL II at 203/300/600 dpi, with a PDF fallback."
        reqs={["FR-WMS-004", "FR-WMS-005", "FR-WMS-010", "INT-HW-001", "INT-HW-003"]}
      />
      <PageBody>
        <Section title="Pack station">
          <LabelStation orders={packable} shipFrom={shipFrom} />
        </Section>
        <Section title="Recent handling units" description="Parent/child genealogy: cartons roll up to pallets">
          <DataTable
            ariaLabel="Recent handling units"
            minWidth="760px"
            columns={[{ label: "SSCC-18" }, { label: "Type" }, { label: "Parent" }, { label: "Order" }, { label: "Weight", className: "text-right" }, { label: "Created" }]}
            rows={hus.map((h) => ({
              id: h.sscc,
              title: `SSCC ${h.sscc}`,
              cells: [
                <span key="s" className="font-mono text-xs">{h.sscc}</span>,
                h.type.toLowerCase(),
                <span key="p" className="font-mono text-xs">{h.parentSscc ?? "—"}</span>,
                h.orderId ? repo.getOrder(user, h.orderId)?.number ?? "—" : "—",
                <span key="w" className="tabular-nums">{h.weightKg} kg</span>,
                <span key="c" className="text-muted-foreground"><When iso={h.createdAt} /></span>,
              ],
              details: [["Dimensions (L×W×H cm)", `${h.dims.l} × ${h.dims.w} × ${h.dims.h}`]],
            }))}
          />
        </Section>
      </PageBody>
    </>
  );
}
