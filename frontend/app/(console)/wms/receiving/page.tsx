import type { Metadata } from "next";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { ReceivingDesk } from "@/components/wms/receiving-desk";
import { GS } from "@/lib/domain/gs1";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Receiving" };

function yymmdd(iso: string) {
  return iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10);
}

export default async function ReceivingPage() {
  const user = await requireCap("wms.receive");
  const skus = repo.listSkus(user);
  const yogurt = skus.find((s) => s.perishable && s.tempClass === "CHILLED") ?? skus[0];
  const earbuds = skus.find((s) => !s.perishable) ?? skus[0];
  const insulin = skus.find((s) => s.name.startsWith("Insulin")) ?? skus[0];

  const samples = [
    { label: `${yogurt.name} (FEFO, expiry)`, scan: `(01)${yogurt.gtin}(17)270115(10)L2701Y` },
    { label: `${earbuds.name} (serial, raw GS)`, scan: `01${earbuds.gtin}21SN884410${GS}10L2612E` },
    { label: `${insulin.name} (day 00 → end of month)`, scan: `(01)${insulin.gtin}(11)${yymmdd("2026-10-01")}(17)270600(10)INS-77` },
    { label: "Bad check digit", scan: `(01)${earbuds.gtin.slice(0, 13)}${(Number(earbuds.gtin.at(-1)) + 1) % 10}(10)X` },
  ];
  const asns = [
    { ref: "ASN-5521", supplier: "Lumen Electronics Ltd", lines: 6 },
    { ref: "ASN-5522", supplier: "Verde Dairy Co-op", lines: 3 },
    { ref: "PO-88310", supplier: "Apex Pharma (direct)", lines: 2 },
  ];

  return (
    <>
      <PageHeader
        title="Receiving & put-away"
        description="Receive against an ASN or PO with a single GS1-128 scan. GTIN, lot, production and expiry dates, serial and net weight are captured in one go, and the ledger posts each receipt as a balanced debit/credit pair."
        reqs={["FR-WMS-003", "FR-WMS-004", "FR-WMS-006", "FR-WMS-009", "INT-HW-002", "UI-003"]}
      />
      <PageBody>
        <Section title="Inbound dock">
          <ReceivingDesk warehouses={repo.listWarehouses(user).map((w) => ({ id: w.id, name: w.name }))} asns={asns} samples={samples} canPutaway={hasCap(user, "wms.putaway")} />
        </Section>
      </PageBody>
    </>
  );
}
