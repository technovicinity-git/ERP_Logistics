import type { Metadata } from "next";
import Link from "next/link";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { When } from "@/components/app/when";
import { DataTable } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { NewRmaForm } from "@/components/rma/rma-forms";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Returns" };

export default async function RmaPage() {
  const user = await requireCap("rma.view");
  const rmas = repo.listRmas(user);
  const delivered = repo.listOrders(user).filter((o) => o.status === "DELIVERED").map((o) => o.number);

  return (
    <>
      <PageHeader
        title="Returns (RMA)"
        description="Every return is received into quarantine, verified by scan, graded A–D, and sent to one of five dispositions. Restock needs QA release, Scrap needs a witness, and suspected cold-chain abuse goes to the Material Review Board."
        reqs={["FR-RMA-001", "FR-RMA-002", "FR-RMA-004", "FR-RMA-005", "FR-RMA-006", "§8.1"]}
      />
      <PageBody>
        {hasCap(user, "rma.create") && (
          <Section title="Request a return" description="We check the original order, the 30-day return window and the eligible quantity.">
            <NewRmaForm deliveredOrders={delivered} />
          </Section>
        )}
        <Section title="Returns">
          <DataTable
            ariaLabel="Returns"
            searchPlaceholder="Search RMA, order, item, reason…"
            filters={[{ id: "status", label: "Statuses" }, { id: "grade", label: "Grades" }, { id: "disposition", label: "Dispositions" }, { id: "merchant", label: "Merchants" }]}
            minWidth="960px"
            columns={[{ label: "RMA" }, { label: "Order" }, { label: "Item" }, { label: "Reason" }, { label: "Grade" }, { label: "Disposition" }, { label: "Status" }, { label: "Requested" }]}
            rows={rmas.map((r) => ({
              id: r.id,
              search: `${r.number} ${repo.getOrder(user, r.orderId)?.number ?? ""} ${repo.getSku(user, r.lines[0].skuId)?.name ?? ""} ${r.reason}`,
              facets: { status: r.status, grade: r.grade ? `Grade ${r.grade}` : "Not graded", disposition: r.disposition ?? "Pending", merchant: repo.merchantName(r.merchantId) },
              title: (
                <span className="flex flex-wrap items-center gap-2">
                  {r.number} <StatusBadge status={r.status} />
                </span>
              ),
              cells: [
                <span key="n">
                  <Link href={`/rma/${r.id}`} className="font-medium text-primary hover:underline">{r.number}</Link>
                  {r.mrbEscalated && <StatusBadge status="MRB" tone="critical" label="MRB" className="ml-1" />}
                </span>,
                repo.getOrder(user, r.orderId)?.number ?? "—",
                `${repo.getSku(user, r.lines[0].skuId)?.name} × ${r.lines[0].qty}`,
                <span key="re" className="block max-w-48 truncate">{r.reason}</span>,
                r.grade ?? "—",
                r.disposition?.toLowerCase() ?? "—",
                <StatusBadge key="st" status={r.status} />,
                <span key="rq" className="whitespace-nowrap text-muted-foreground"><When iso={r.requestedAt} /></span>,
              ],
              details: [
                ["Full reason", r.reason],
                ["Cold-chain breach", r.coldChainBreach ? "Yes, Restock blocked (MRB)" : "No"],
                ["Open", <Link key="o" href={`/rma/${r.id}`} className="text-primary hover:underline">Open the full return workflow →</Link>],
              ],
            }))}
          />
        </Section>
      </PageBody>
    </>
  );
}
