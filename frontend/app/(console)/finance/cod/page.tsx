import type { Metadata } from "next";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section } from "@/components/app/primitives";
import { When } from "@/components/app/when";
import { DataTable } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { HandoverForm } from "@/components/finance/finance-forms";
import { generateDepositSlipAction, matchBankAction, settleCodAction } from "@/app/actions/finance";
import { COD_STATES } from "@/lib/domain/state-machines";
import { humanize, fmtDate } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "COD reconciliation" };

export default async function CodPage() {
  const user = await requireCap("fin.cod_handover", "fin.bank_reconcile", "fin.settle", "fin.bank_deposit_slip");
  const records = repo.listCod(user);
  const slips = repo.listDepositSlips(user);
  const drivers = repo.listDrivers(user);

  return (
    <>
      <PageHeader
        title="COD closed-loop reconciliation"
        description="Five checkpoints: 1. COD locked at booking. 2. Doorstep capture (denominations, OTP, geofence). 3. Route-close wallet. 4. Hub cashier handover and bundled deposit slip. 5. Bank match, which releases merchant payables. The cashier and the reconciler are always different people (SSD)."
        reqs={["FR-FIN-005", "FR-FIN-006", "RBAC-006 (SSD 1)", "DATA-002", "§8.1"]}
      />
      <PageBody>
        <ol className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6" aria-label="COD pipeline">
          {COD_STATES.map((s, i) => (
            <li key={s} className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Step {i + 1}</p>
              <p className="text-sm font-medium">{humanize(s)}</p>
              <p className="text-2xl font-semibold tabular-nums">{records.filter((r) => r.status === s).length}</p>
            </li>
          ))}
        </ol>

        {drivers.length > 0 && (
          <Section title="Driver cash-in-hand vs float cap" description="Drivers over their unremitted COD cap are flagged to the hub cashier and dispatcher. New COD assignments can optionally be blocked.">
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {drivers.map((d) => {
                const pct = Math.round((Number(d.cashInHand) / Number(d.floatCap)) * 100);
                return (
                  <li key={d.id} className="space-y-1 rounded-lg border p-3 text-sm">
                    <p className="flex items-center justify-between"><span className="font-medium">{d.name}</span>{pct > 100 && <StatusBadge status="OVER_CAP" tone="critical" label="Over cap" />}</p>
                    <p className="tabular-nums"><Money value={d.cashInHand} /> / <Money value={d.floatCap} /></p>
                    <div className="h-1.5 rounded-full bg-muted"><div className={`h-1.5 rounded-full ${pct > 100 ? "bg-status-critical" : pct > 80 ? "bg-status-warning" : "bg-primary"}`} style={{ width: `${Math.min(100, pct)}%` }} /></div>
                  </li>
                );
              })}
            </ul>
          </Section>
        )}

        <Section
          title="Route COD batches"
          actions={hasCap(user, "fin.bank_deposit_slip") ? <ActionButton action={generateDepositSlipAction} confirm={{ title: "Generate bundled deposit slip?", description: "Bundles every handed-over batch at your hub into one bank deposit slip." }}>Generate deposit slip</ActionButton> : undefined}
        >
          <DataTable
            ariaLabel="Route COD batches"
            minWidth="1100px"
            columns={[
              { label: "Date" },
              { label: "Route · driver" },
              { label: "Expected", className: "text-right" },
              { label: "Collected", className: "text-right" },
              { label: "Deltas (categorised)" },
              { label: "Status" },
              { label: "Checkpoint action", className: "min-w-[22rem]", sortable: false },
            ]}
            rows={records.map((c) => {
              const routeCode = repo.listRoutes({ ...user, scope: { tenantId: user.scope.tenantId } }).find((r) => r.id === c.routeId)?.code ?? c.routeId;
              return {
                id: c.id,
                title: `COD ${routeCode} · ${fmtDate(c.date)}`,
                cells: [
                  <span key="d" className="whitespace-nowrap"><When iso={c.date} date /></span>,
                  <span key="r">
                    {routeCode}
                    <span className="block text-xs text-muted-foreground">{repo.driverName(c.driverId)} · {repo.hubName(c.hubId)}</span>
                  </span>,
                  <Money key="e" value={c.expected} />,
                  <Money key="c" value={c.collected} />,
                  <span key="dl" className="text-xs">
                    {c.deltas.length ? c.deltas.map((d, i) => <span key={i} className="block">{humanize(d.reason)} <Money value={d.amount} /></span>) : <span className="text-muted-foreground">none</span>}
                    {c.discrepancyPhoto && <span className="block text-muted-foreground">discrepancy photo on file</span>}
                  </span>,
                  <StatusBadge key="st" status={c.status} />,
                  <span key="a" className="block">
                    {["CAPTURED", "ROUTE_CLOSED"].includes(c.status) && hasCap(user, "fin.cod_handover") && <HandoverForm codId={c.id} collected={c.collected} />}
                    {c.status === "BANK_MATCHED" && hasCap(user, "fin.settle") && <ActionButton variant="outline" action={settleCodAction.bind(null, c.id)}>Settle</ActionButton>}
                  </span>,
                ],
                details: [
                  ["Denominations", Object.keys(c.denominations).length ? Object.entries(c.denominations).map(([d, n]) => `৳${d} × ${n}`).join(" · ") : "—"],
                  ["Handover by", c.handoverBy ?? "—"],
                  ["Deposit slip", c.depositSlipId ?? "—"],
                ],
              };
            })}
          />
        </Section>

        <Section title="Bank deposit slips">
          <DataTable
            ariaLabel="Bank deposit slips"
            minWidth="900px"
            columns={[{ label: "Slip" }, { label: "Hub" }, { label: "Amount", className: "text-right" }, { label: "Created by" }, { label: "Bank UTR" }, { label: "Status" }, { label: "Action", srOnly: true }]}
            rows={slips.map((s) => ({
              id: s.id,
              title: `Deposit slip ${s.id}`,
              cells: [
                <span key="i" className="font-mono text-xs">{s.id}<span className="block font-sans text-muted-foreground"><When iso={s.createdAt} /></span></span>,
                repo.hubName(s.hubId),
                <Money key="a" value={s.amount} />,
                s.createdBy,
                <span key="u" className="font-mono text-xs">{s.bankRef ?? "—"}{s.matchedBy && <span className="block font-sans text-muted-foreground">matched by {s.matchedBy}</span>}</span>,
                <StatusBadge key="st" status={s.status} />,
                s.status === "DEPOSITED" && hasCap(user, "fin.bank_reconcile") ? (
                  <ActionButton key="m" action={matchBankAction.bind(null, s.id)} reason={{ title: "Match bank statement line", description: `Enter as "UTR | amount". Slip amount: ${s.amount}.` }}>Match bank</ActionButton>
                ) : null,
              ],
              details: [
                ["Bank credited", s.bankAmount ? <Money key="b" value={s.bankAmount} /> : "—"],
                ["COD batches", s.codIds.join(", ")],
              ],
            }))}
          />
        </Section>
      </PageBody>
    </>
  );
}
