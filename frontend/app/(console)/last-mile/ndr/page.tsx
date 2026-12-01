import type { Metadata } from "next";
import Link from "next/link";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { Money, PageBody, PageHeader, Section, StatTile } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { convertRtoAction, escalateNdrAction, rescheduleNdrAction, sendRescueAction } from "@/app/actions/lmd";
import { fmtDateTime, fmtDuration, humanize } from "@/lib/format";
import { DEMO_NOW } from "@/lib/data/seed";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "NDR rescue" };

export default async function NdrPage() {
  const user = await requireCap("lmd.view", "lmd.rescue_ndr");
  const ndrs = repo.listNdrs(user);
  const open = ndrs.filter((n) => !["RESCHEDULED", "RTO_INITIATED"].includes(n.status));
  const rescued = ndrs.filter((n) => n.status === "RESCHEDULED").length;
  const rto = ndrs.filter((n) => n.status === "RTO_INITIATED").length;
  const canRescue = hasCap(user, "lmd.rescue_ndr");

  return (
    <>
      <PageHeader
        title="NDR rescue queue"
        description="Outreach goes out within 5 minutes of a failed delivery. NDRs still open after 36 hours usually turn into RTOs, which cost about 1.8–2.5× the forward shipping, so high-risk COD cases are escalated to CS within 2–4 hours."
        reqs={["FR-LMD-006", "FR-LMD-007", "FR-LMD-008", "§8.1"]}
      />
      <PageBody>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Open NDRs" value={open.length} />
          <StatTile label="Rescued (rescheduled)" value={rescued} />
          <StatTile label="Converted to RTO" value={rto} />
          <StatTile label="Rescue rate" value={`${Math.round((rescued / Math.max(1, rescued + rto)) * 100)}%`} sub="Target 50–65% (world-class)" />
        </div>
        <Section title="Queue" description="Sorted newest first. The timer shows time since the NDR was logged, against the 36-hour RTO window.">
          <ul className="divide-y">
            {ndrs.map((n) => {
              const order = repo.getOrder(user, n.orderId);
              const ageH = (Date.parse(DEMO_NOW) - Date.parse(n.loggedAt)) / 3_600_000;
              const pct = Math.min(100, (ageH / 36) * 100);
              const closed = ["RESCHEDULED", "RTO_INITIATED"].includes(n.status);
              return (
                <li key={n.id} className="grid gap-3 py-4 first:pt-0 lg:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="min-w-0 space-y-1.5">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <StatusBadge status={n.status} />
                      <span className="font-medium">{humanize(n.reason)}</span>
                      {order && <Link href={`/orders/${order.id}`} className="text-primary hover:underline">{order.number}</Link>}
                      <span className="text-muted-foreground">attempt {n.attempts}</span>
                      {n.highRisk && <StatusBadge status="HIGH_RISK" tone="serious" label="High-risk COD" />}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {order?.consignee.name} · logged {fmtDateTime(n.loggedAt)} · COD <Money value={n.codValue} />
                      {n.rescheduledFor && <> · re-attempt {fmtDateTime(n.rescheduledFor)}</>}
                    </p>
                    {!closed && (
                      <div className="flex max-w-sm items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Time in RTO window">
                          <div className={`h-1.5 rounded-full ${ageH > 24 ? "bg-status-critical" : ageH > 4 ? "bg-status-warning" : "bg-primary"}`} style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-xs tabular-nums text-muted-foreground">{fmtDuration(n.loggedAt, DEMO_NOW)} / 36h</span>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Outreach: {n.outreach.length ? n.outreach.map((o) => `${o.channel.toLowerCase()} ${o.status.toLowerCase()}`).join(" · ") : "none yet"}
                      {canRescue && (
                        <>
                          {" · "}
                          <Link href={`/rescue/${n.rescueToken}`} className="text-primary hover:underline" target="_blank">consignee link</Link>
                        </>
                      )}
                    </p>
                    {n.notes.map((t, i) => <p key={i} className="text-xs">{t}</p>)}
                  </div>
                  {!closed && canRescue && (
                    <div className="flex flex-wrap items-start gap-2">
                      <ActionButton variant="outline" action={sendRescueAction.bind(null, n.id)} reason={{ title: "Send rescue link", codes: ["WHATSAPP", "SMS", "EMAIL", "IVR"], freeText: false }}>Send link</ActionButton>
                      <ActionButton variant="outline" action={rescheduleNdrAction.bind(null, n.id)} reason={{ title: "Reschedule re-attempt", codes: ["TOMORROW_AM: 09:00–13:00", "TOMORROW_PM: 14:00–19:00", "DAY_AFTER: any time"], freeText: false }}>Reschedule</ActionButton>
                      {n.status !== "ESCALATED" && <ActionButton variant="outline" action={escalateNdrAction.bind(null, n.id)}>Escalate</ActionButton>}
                      <ActionButton variant="destructive" action={convertRtoAction.bind(null, n.id)} reason={{ title: "Convert to RTO", description: "Allowed only after the attempt cap or the 24–36 h SLA has passed.", codes: ["ATTEMPTS_EXHAUSTED", "SLA_EXPIRED", "CONSIGNEE_CANCELLED"], freeText: false }}>RTO</ActionButton>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      </PageBody>
    </>
  );
}
