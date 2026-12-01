import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, StatTile } from "@/components/app/primitives";
import { buttonVariants } from "@/components/ui/button";
import { OrdersTable, type OrderRow } from "@/components/oms/orders-table";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Orders" };

export default async function OrdersPage() {
  const user = await requireCap("oms.view");
  const orders = repo.listOrders(user);
  const rows: OrderRow[] = orders.map((o) => ({
    id: o.id,
    number: o.number,
    merchant: repo.merchantName(o.merchantId),
    consignee: o.consignee.name,
    city: o.consignee.city,
    status: o.status,
    channel: o.channel,
    paymentMode: o.paymentMode,
    total: o.total,
    cod: o.codAmountExpected,
    risk: o.riskScore,
    flags: o.riskFlags,
    createdAt: o.createdAt,
    addressException: o.addressException,
  }));

  const count = (f: (o: (typeof orders)[number]) => boolean) => orders.filter(f).length;

  return (
    <>
      <PageHeader
        title={user.scope.merchantId ? "My orders" : "Orders"}
        description="Orders from the portal, REST API, CSV/XLSX upload and EDI 940, all checked through one pipeline before release to the warehouse."
        reqs={["FR-OMS-001", "FR-OMS-002", "FR-OMS-003", "FR-OMS-007", "UI-001"]}
        actions={
          hasCap(user, "oms.create") && (
            <Link href="/orders/new" className={buttonVariants()}>
              <PlusIcon aria-hidden /> New order
            </Link>
          )
        }
      />
      <PageBody>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Drafts awaiting confirmation" value={count((o) => o.status === "DRAFT")} />
          <StatTile label="Address exceptions" value={count((o) => o.addressException)} sub="Blocked from wave release" />
          <StatTile label="On credit hold" value={count((o) => o.status === "ON_HOLD")} />
          <StatTile label="In fulfilment" value={count((o) => ["CONFIRMED", "ALLOCATED", "PICKING", "PACKED"].includes(o.status))} />
        </div>
        <OrdersTable rows={rows} canConfirm={hasCap(user, "oms.confirm")} showMerchant={!user.scope.merchantId} />
      </PageBody>
    </>
  );
}
