import type { Metadata } from "next";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section } from "@/components/app/primitives";
import { When } from "@/components/app/when";
import { DataTable } from "@/components/app/data-table";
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
          <DataTable
            ariaLabel="Settlement statements"
            minWidth="1200px"
            columns={[
              ...(!user.scope.merchantId ? [{ label: "Merchant" }] : []),
              { label: "Period end" },
              { label: "Cycle · payout" },
              { label: "Gross COD", className: "text-right" },
              { label: "Delivery", className: "text-right" },
              { label: "COD fee", className: "text-right" },
              { label: "RTO fees", className: "text-right" },
              { label: "WHT", className: "text-right" },
              { label: "Clawbacks", className: "text-right" },
              { label: "Net payout", className: "text-right" },
              { label: "Status" },
              { label: "Action", srOnly: true },
            ]}
            rows={rows.map((s) => ({
              id: s.id,
              title: `${repo.merchantName(s.merchantId)} · period ending ${fmtDate(s.periodEnd)}`,
              cells: [
                ...(!user.scope.merchantId ? [repo.merchantName(s.merchantId)] : []),
                <When key="dt" iso={s.periodEnd} date />,
                <span key="c" className="whitespace-nowrap">{s.cycle} · <When iso={s.payoutDate} date /></span>,
                <Money key="g" value={s.gross} />,
                <Money key="d" value={`-${s.deliveryFees}`} />,
                <Money key="cf" value={`-${s.codFees}`} />,
                <Money key="r" value={`-${s.rtoFees}`} />,
                <Money key="w" value={`-${s.wht}`} />,
                s.clawbacks === "0.00" ? "—" : <Money key="cb" value={`-${s.clawbacks}`} />,
                <span key="n" className="font-semibold"><Money value={s.net} /></span>,
                <StatusBadge key="st" status={s.status} />,
                s.status === "DRAFT" && hasCap(user, "fin.settle") ? <ActionButton key="a" variant="outline" action={approveSettlementAction.bind(null, s.id)}>Approve</ActionButton> : null,
              ],
            }))}
          />
        </Section>
      </PageBody>
    </>
  );
}
