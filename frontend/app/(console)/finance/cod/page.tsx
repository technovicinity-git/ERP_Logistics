import type { Metadata } from "next";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { HandoverForm } from "@/components/finance/finance-forms";
import { generateDepositSlipAction, matchBankAction, settleCodAction } from "@/app/actions/finance";
import { COD_STATES } from "@/lib/domain/state-machines";
import { fmtDate, fmtDateTime, humanize } from "@/lib/format";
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
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Route · driver</TableHead>
                  <TableHead className="text-right">Expected</TableHead>
                  <TableHead className="text-right">Collected</TableHead>
                  <TableHead>Deltas (categorised)</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="min-w-[22rem]">Checkpoint action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="whitespace-nowrap">{fmtDate(c.date)}</TableCell>
                    <TableCell>
                      {repo.listRoutes({ ...user, scope: { tenantId: user.scope.tenantId } }).find((r) => r.id === c.routeId)?.code ?? c.routeId}
                      <span className="block text-xs text-muted-foreground">{repo.driverName(c.driverId)} · {repo.hubName(c.hubId)}</span>
                    </TableCell>
                    <TableCell className="text-right"><Money value={c.expected} /></TableCell>
                    <TableCell className="text-right"><Money value={c.collected} /></TableCell>
                    <TableCell className="text-xs">
                      {c.deltas.length ? c.deltas.map((d, i) => <span key={i} className="block">{humanize(d.reason)} <Money value={d.amount} /></span>) : <span className="text-muted-foreground">none</span>}
                      {c.discrepancyPhoto && <span className="block text-muted-foreground">discrepancy photo on file</span>}
                    </TableCell>
                    <TableCell><StatusBadge status={c.status} /></TableCell>
                    <TableCell>
                      {["CAPTURED", "ROUTE_CLOSED"].includes(c.status) && hasCap(user, "fin.cod_handover") && <HandoverForm codId={c.id} collected={c.collected} />}
                      {c.status === "BANK_MATCHED" && hasCap(user, "fin.settle") && <ActionButton variant="outline" action={settleCodAction.bind(null, c.id)}>Settle</ActionButton>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        </Section>

        <Section title="Bank deposit slips">
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Slip</TableHead>
                  <TableHead>Hub</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Created by</TableHead>
                  <TableHead>Bank UTR</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {slips.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-mono text-xs">{s.id}<span className="block font-sans text-muted-foreground">{fmtDateTime(s.createdAt)}</span></TableCell>
                    <TableCell>{repo.hubName(s.hubId)}</TableCell>
                    <TableCell className="text-right"><Money value={s.amount} /></TableCell>
                    <TableCell>{s.createdBy}</TableCell>
                    <TableCell className="font-mono text-xs">{s.bankRef ?? "—"}{s.matchedBy && <span className="block font-sans text-muted-foreground">matched by {s.matchedBy}</span>}</TableCell>
                    <TableCell><StatusBadge status={s.status} /></TableCell>
                    <TableCell>
                      {s.status === "DEPOSITED" && hasCap(user, "fin.bank_reconcile") && (
                        <ActionButton action={matchBankAction.bind(null, s.id)} reason={{ title: "Match bank statement line", description: `Enter as "UTR | amount". Slip amount: ${s.amount}.` }}>Match bank</ActionButton>
                      )}
                    </TableCell>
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
