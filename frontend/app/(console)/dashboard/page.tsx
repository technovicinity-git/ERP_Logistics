import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { requireCap, hasCap, type SessionUser } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, StatTile } from "@/components/app/primitives";
import { StatusBadge, type Tone } from "@/components/app/status-badge";
import { BarList, LineChart } from "@/components/app/charts";
import { KPI_DEFS, kpiSummary, type KpiKey } from "@/lib/domain/kpi";
import { fmtDateTime, fmtNumber, humanize } from "@/lib/format";
import * as repo from "@/lib/data/repo";
import { ORDER_STATES } from "@/lib/domain/state-machines";

export const metadata: Metadata = { title: "Control Tower" };

const TILE_KEYS: KpiKey[] = ["otif", "otd", "pickAccuracy", "invAccuracy", "dockToStockHrs", "ndrRescue", "freightBillAccuracy", "codMatchRate"];

export default async function DashboardPage() {
  const user = await requireCap("ana.view");
  const kpis = repo.listKpis();
  const exceptions = buildExceptions(user);

  const orders = repo.listOrders(user);
  const byStatus = ORDER_STATES.map((s) => ({ label: humanize(s), value: orders.filter((o) => o.status === s).length })).filter((x) => x.value > 0);
  const ordersToday = kpis[kpis.length - 1].ordersShipped;

  return (
    <>
      <PageHeader
        title="Control Tower"
        description="Standard KPI definitions, filtered to your access scope. Each tile compares today with the average of the previous 7 days."
        reqs={["FR-ANA-001", "FR-ANA-002", "UI-001"]}
        actions={
          hasCap(user, "fleet.view") ? (
            <Link href="/dashboard/map" className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium hover:bg-muted">
              Live map <ArrowRightIcon className="size-4" aria-hidden />
            </Link>
          ) : null
        }
      />
      <PageBody>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {TILE_KEYS.map((k) => {
            const s = kpiSummary(kpis, k);
            const def = KPI_DEFS[k];
            return (
              <StatTile
                key={k}
                label={def.label}
                value={`${s.latest}${def.unit}`}
                trend={{ delta: `${Math.abs(s.delta).toFixed(1)}${def.unit.trim() || ""} vs 7d`, good: s.good }}
                sub={<span title={def.formula} className="truncate">{def.benchmark ?? def.formula}</span>}
              />
            );
          })}
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <Section title="Delivery performance" description="OTIF vs on-time delivery, last 30 days (%)" className="xl:col-span-2">
            <LineChart
              ariaLabel="OTIF and on-time delivery over the last 30 days"
              data={kpis.map((d) => ({ x: d.date, otif: d.otif, otd: d.otd }))}
              series={[
                { key: "otd", label: "On-time delivery", slot: 1 },
                { key: "otif", label: "OTIF", slot: 2 },
              ]}
              unit="%"
            />
          </Section>
          <Section title="Exception feed" description={`${exceptions.length} open items in your scope`}>
            <ul className="-mx-1 max-h-80 space-y-1 overflow-y-auto">
              {exceptions.length === 0 && <li className="px-1 py-6 text-center text-sm text-muted-foreground">No open exceptions.</li>}
              {exceptions.map((e) => (
                <li key={e.id}>
                  <Link href={e.href} className="flex flex-col gap-1 rounded-md px-1 py-1.5 hover:bg-muted">
                    <span className="flex items-center justify-between gap-2">
                      <StatusBadge status={e.kind} tone={e.tone} label={e.kind} />
                      <span className="shrink-0 text-xs text-muted-foreground">{fmtDateTime(e.at)}</span>
                    </span>
                    <span className="line-clamp-2 text-sm">{e.text}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="NDR rescue rate" description="Share of failed deliveries saved by automated outreach (%). Industry average 20–30%, best-in-class 50–65%.">
            <LineChart ariaLabel="NDR rescue rate over the last 30 days" data={kpis.map((d) => ({ x: d.date, v: d.ndrRescue }))} series={[{ key: "v", label: "NDR rescue rate", slot: 1 }]} unit="%" height={180} />
          </Section>
          <Section title="Orders by status" description={`${fmtNumber(orders.length)} orders in scope · ${fmtNumber(ordersToday)} shipped network-wide today`}>
            <BarList items={byStatus} />
          </Section>
        </div>

        <Section title="KPI definitions" description="These formulas are fixed platform-wide, so no team works from its own spreadsheet version (FR-ANA-001).">
          <div className="grid gap-x-6 gap-y-3 text-sm md:grid-cols-2">
            {Object.entries(KPI_DEFS).map(([k, d]) => (
              <div key={k}>
                <p className="font-medium">{d.label}</p>
                <p className="font-mono text-xs text-muted-foreground">{d.formula}</p>
              </div>
            ))}
          </div>
        </Section>
      </PageBody>
    </>
  );
}

type Exception = { id: string; kind: string; tone: Tone; text: string; at: string; href: string };

function buildExceptions(user: SessionUser): Exception[] {
  const out: Exception[] = [];
  if (hasCap(user, "fleet.view")) {
    for (const a of repo.listAlerts(user).filter((x) => !x.acknowledged)) {
      out.push({ id: a.id, kind: humanize(a.type), tone: a.severity, text: a.message, at: a.at, href: "/fleet/alerts" });
    }
  }
  if (hasCap(user, "lmd.view")) {
    for (const n of repo.listNdrs(user).filter((x) => ["OPEN", "OUTREACH_SENT", "ESCALATED"].includes(x.status))) {
      out.push({ id: n.id, kind: n.status === "ESCALATED" ? "NDR escalated" : "NDR open", tone: n.status === "ESCALATED" ? "serious" : "warning", text: `${humanize(n.reason)} · attempt ${n.attempts}${n.highRisk ? " · high-risk COD" : ""}`, at: n.loggedAt, href: "/last-mile/ndr" });
    }
  }
  if (hasCap(user, "fin.audit_invoices")) {
    for (const i of repo.listInvoices(user).filter((x) => x.status === "EXCEPTION" || x.status === "DISPUTED")) {
      out.push({ id: i.id, kind: "Freight audit", tone: "serious", text: `${i.invoiceNumber} → ${humanize(i.queue ?? "EXCEPTION")}`, at: i.receivedAt, href: "/finance/audit" });
    }
  }
  if (hasCap(user, "oms.view")) {
    for (const o of repo.listOrders(user).filter((x) => x.addressException || x.status === "ON_HOLD").slice(0, 6)) {
      out.push({ id: o.id, kind: o.status === "ON_HOLD" ? "Credit hold" : "Address", tone: "warning", text: `${o.number} · ${o.holdReason ?? `geocode confidence ${o.consignee.geocodeConfidence}`}`, at: o.createdAt, href: `/orders/${o.id}` });
    }
  }
  if (hasCap(user, "wms.approve_variance")) {
    for (const c of repo.listCycleCounts(user).filter((x) => x.status === "PENDING_APPROVAL")) {
      out.push({ id: c.id, kind: "Count variance", tone: "warning", text: `Bin ${repo.binCode(c.binId)} awaiting variance approval`, at: c.scheduledFor + "T08:00:00.000Z", href: "/wms/cycle-counts" });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
