import type { Metadata } from "next";
import Link from "next/link";
import { requireCap } from "@/lib/auth/dal";
import { EmptyState, PageBody, PageHeader, Section } from "@/components/app/primitives";
import { AddressFixForm } from "@/components/oms/address-fix-form";
import { fmtDateTime } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Address exceptions" };

export default async function AddressExceptionsPage() {
  const user = await requireCap("oms.view_all_merchants");
  const queue = repo.listOrders(user).filter((o) => o.addressException && !["CANCELLED", "DELIVERED"].includes(o.status));

  return (
    <>
      <PageHeader
        title="Address verification exceptions"
        description="Addresses that are unstructured or geocoded below 0.80 confidence wait here. They can't be released to a warehouse wave until they're fixed."
        reqs={["FR-OMS-002"]}
      />
      <PageBody>
        <Section title={`${queue.length} orders waiting`}>
          {queue.length === 0 ? (
            <EmptyState title="Queue is clear" description="Every open order has a verified, geocoded address." />
          ) : (
            <ul className="divide-y">
              {queue.map((o) => (
                <li key={o.id} className="space-y-2 py-4 first:pt-0">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <Link href={`/orders/${o.id}`} className="font-medium text-primary hover:underline">{o.number}</Link>
                    <span>{o.consignee.name}</span>
                    <span className="text-muted-foreground">{repo.merchantName(o.merchantId)}</span>
                    <span className="text-muted-foreground">confidence {o.consignee.geocodeConfidence}</span>
                    <span className="text-xs text-muted-foreground">{fmtDateTime(o.createdAt)}</span>
                  </p>
                  <AddressFixForm orderId={o.id} line1={o.consignee.line1} city={o.consignee.city} postcode={o.consignee.postcode} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </PageBody>
    </>
  );
}
