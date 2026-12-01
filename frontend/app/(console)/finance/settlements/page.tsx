import type { Metadata } from "next";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { approveSettlementAction } from "@/app/actions/finance";
import { fmtDate } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Settlements" };

export default async function SettlementsPage() {
  const user = await requireCap("fin.settle", "fin.view_own_payouts");
  const rows = repo.listSettlements(user).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd));

  return (
    <>
      <PageHeader
        title={user.scope.merchantId ? "COD payouts" : "Merchant COD settlements"}
        description="T+1 and T+2 statements: gross COD minus delivery charges, COD % fee, RTO fees and withholding tax. Returns after payout appear as clawbacks in the next cycle, so settled history never changes."
        reqs={["FR-FIN-007"]}
      />
      <PageBody>
        <Section title="Statements">
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  {!user.scope.merchantId && <TableHead>Merchant</TableHead>}
                  <TableHead>Period end</TableHead>
                  <TableHead>Cycle · payout</TableHead>
                  <TableHead className="text-right">Gross COD</TableHead>
                  <TableHead className="text-right">Delivery</TableHead>
                  <TableHead className="text-right">COD fee</TableHead>
                  <TableHead className="text-right">RTO fees</TableHead>
                  <TableHead className="text-right">WHT</TableHead>
                  <TableHead className="text-right">Clawbacks</TableHead>
                  <TableHead className="text-right">Net payout</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((s) => (
                  <TableRow key={s.id}>
                    {!user.scope.merchantId && <TableCell>{repo.merchantName(s.merchantId)}</TableCell>}
                    <TableCell>{fmtDate(s.periodEnd)}</TableCell>
                    <TableCell className="whitespace-nowrap">{s.cycle} · {fmtDate(s.payoutDate)}</TableCell>
                    <TableCell className="text-right"><Money value={s.gross} /></TableCell>
                    <TableCell className="text-right"><Money value={`-${s.deliveryFees}`} /></TableCell>
                    <TableCell className="text-right"><Money value={`-${s.codFees}`} /></TableCell>
                    <TableCell className="text-right"><Money value={`-${s.rtoFees}`} /></TableCell>
                    <TableCell className="text-right"><Money value={`-${s.wht}`} /></TableCell>
                    <TableCell className="text-right">{s.clawbacks === "0.00" ? "—" : <Money value={`-${s.clawbacks}`} />}</TableCell>
                    <TableCell className="text-right font-semibold"><Money value={s.net} /></TableCell>
                    <TableCell><StatusBadge status={s.status} /></TableCell>
                    <TableCell>{s.status === "DRAFT" && hasCap(user, "fin.settle") && <ActionButton variant="outline" action={approveSettlementAction.bind(null, s.id)}>Approve</ActionButton>}</TableCell>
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
