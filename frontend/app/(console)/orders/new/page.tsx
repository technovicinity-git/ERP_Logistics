import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NewOrderForm } from "@/components/oms/new-order-form";
import { CsvImport } from "@/components/oms/csv-import";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "New order" };

export default async function NewOrderPage() {
  const user = await requireCap("oms.create");
  const merchants = repo.listMerchants(user).map((m) => ({ id: m.id, name: m.name }));
  const skus = repo.listSkus(user).map((s) => ({
    id: s.id,
    label: `${s.code} · ${s.name}`,
    merchantId: s.merchantId,
    price: s.unitPrice,
    atp: repo.atpFor(s.id).reduce((a, x) => a + x.atp, 0),
  }));

  return (
    <>
      <PageHeader
        title="New order"
        description="Orders start as drafts. Before an order can be confirmed, the address is geocoded and the credit/COD risk check is applied."
        reqs={["FR-OMS-001", "FR-OMS-002", "FR-OMS-003", "FR-OMS-004", "INT-API-002"]}
      />
      <PageBody>
        <Tabs defaultValue="single">
          <TabsList>
            <TabsTrigger value="single">Single order</TabsTrigger>
            <TabsTrigger value="bulk">Bulk CSV import</TabsTrigger>
          </TabsList>
          <TabsContent value="single">
            <Section title="Order details">
              <NewOrderForm merchants={merchants} skus={skus} fixedMerchant={user.scope.merchantId} />
            </Section>
          </TabsContent>
          <TabsContent value="bulk">
            <Section title="Bulk import">
              <CsvImport sampleSku={repo.listSkus(user)[0]?.code ?? "SKU-10010"} />
            </Section>
          </TabsContent>
        </Tabs>
      </PageBody>
    </>
  );
}
