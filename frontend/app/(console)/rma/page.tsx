import type { Metadata } from "next";
import Link from "next/link";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { NewRmaForm } from "@/components/rma/rma-forms";
import { fmtDateTime } from "@/lib/format";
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
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>RMA</TableHead>
                  <TableHead>Order</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Grade</TableHead>
                  <TableHead>Disposition</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Requested</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rmas.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Link href={`/rma/${r.id}`} className="font-medium text-primary hover:underline">{r.number}</Link>
                      {r.mrbEscalated && <StatusBadge status="MRB" tone="critical" label="MRB" className="ml-1" />}
                    </TableCell>
                    <TableCell>{repo.getOrder(user, r.orderId)?.number ?? "—"}</TableCell>
                    <TableCell>{repo.getSku(user, r.lines[0].skuId)?.name} × {r.lines[0].qty}</TableCell>
                    <TableCell className="max-w-48 truncate">{r.reason}</TableCell>
                    <TableCell>{r.grade ?? "—"}</TableCell>
                    <TableCell>{r.disposition?.toLowerCase() ?? "—"}</TableCell>
                    <TableCell><StatusBadge status={r.status} /></TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDateTime(r.requestedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        </Section>
      </PageBody>
    </>
  );
}
