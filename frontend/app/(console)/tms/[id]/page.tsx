import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { KeyValue, Money, PageBody, PageHeader, Section } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { dispatchShipmentAction, pushMilestoneAction, respondTenderAction, tenderShipmentAction } from "@/app/actions/tms";
import { fmtDateTime, humanize } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Shipment" };

export default async function ShipmentPage({ params }: PageProps<"/tms/[id]">) {
  const user = await requireCap("tms.view");
  const { id } = await params;
  const s = repo.getShipment(user, id);
  if (!s) notFound();
  const tenders = repo.listTenders(user).filter((t) => t.shipmentId === s.id).sort((a, b) => a.rank - b.rank);
  const vehicles = hasCap(user, "tms.tender") ? repo.listVehicles(user) : [];
  const vehicleOpts = vehicles.map((v) => {
    const blocks = repo.dispatchInterlock(v.id);
    return { value: v.id, label: `${v.plate} · ${v.vehicleClass}${blocks.length ? " · INTERLOCKED" : ""}${s.hazmat && !v.hazmatEligible ? " · not hazmat" : ""}` };
  });

  return (
    <>
      <PageHeader
        title={s.number}
        description={`${s.origin} → ${s.destination} · ${humanize(s.mode)} · ${s.weightKg.toLocaleString("en-GB")} kg${s.hazmat ? " · hazmat" : ""}`}
        reqs={["FR-TMS-001", "FR-TMS-005", "FR-TMS-006", "FR-TMS-007", "NFR-SAF-001"]}
        actions={
          <>
            <StatusBadge status={s.status} className="h-7 px-3 text-sm" />
            {s.status === "PLANNED" && hasCap(user, "tms.tender") && <ActionButton action={tenderShipmentAction.bind(null, s.id)}>Tender (EDI 204)</ActionButton>}
            {s.status === "ACCEPTED" && hasCap(user, "tms.tender") && (
              <ActionButton
                action={dispatchShipmentAction.bind(null, s.id)}
                reason={{ title: "Dispatch: assign vehicle", description: "Dispatch is blocked for any vehicle with an open critical DVIR defect or an overdue safety service.", codes: vehicleOpts, freeText: false }}
              >
                Dispatch
              </ActionButton>
            )}
            {hasCap(user, "tms.push_milestone") && ["ACCEPTED", "IN_TRANSIT", "EXCEPTION"].includes(s.status) && (
              <ActionButton
                variant="outline"
                action={pushMilestoneAction.bind(null, s.id)}
                reason={{ title: "Push status (EDI 214)", description: "Carrier status codes are mapped to standard milestones, and the ETA is recalculated.", codes: ["AF: picked up", "X6: in transit", "SD: delayed (weather)", "X1: arrived terminal", "D1: delivered"], freeText: false }}
              >
                Push milestone
              </ActionButton>
            )}
          </>
        }
      />
      <PageBody>
        <div className="grid gap-4 lg:grid-cols-3">
          <Section title="Transport legs" className="lg:col-span-2">
            <ol className="space-y-3">
              {s.legs.map((l) => (
                <li key={l.seq} className="grid gap-1 rounded-lg border p-3 text-sm sm:grid-cols-[auto_1fr_auto] sm:items-center sm:gap-4">
                  <span className="grid size-8 place-items-center rounded-full bg-muted font-medium tabular-nums">{l.seq}</span>
                  <span>
                    <span className="font-medium">{humanize(l.type)}</span> · {repo.carrierName(l.carrierId)} · {l.mode.toLowerCase()}
                    <span className="block text-xs text-muted-foreground">{l.from} → {l.to}</span>
                    <span className="block font-mono text-xs text-muted-foreground">{l.reference}</span>
                  </span>
                  <span className="text-right text-xs">
                    <StatusBadge status={l.status} />
                    <span className="mt-1 block text-muted-foreground">plan {fmtDateTime(l.plannedEta)}</span>
                    {l.actualEta && <span className="block">actual {fmtDateTime(l.actualEta)}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
          <Section title="Commercials">
            <KeyValue
              items={[
                ["Carrier", repo.carrierName(s.carrierId)],
                ["Incoterm", s.incoterm],
                ["Planned ETA", fmtDateTime(s.plannedEta)],
                ["Predicted ETA", fmtDateTime(s.predictedEta)],
                ["Buy cost", <Money key="b" value={s.buyCost} />],
                ["Sell price", <Money key="s" value={s.sellPrice} />],
                ["Tracking", <Link key="t" href={`/track/${s.trackingCode}`} className="font-mono text-xs text-primary hover:underline">{s.trackingCode}</Link>],
                ["Orders", s.orderIds.length ? s.orderIds.map((o) => repo.getOrder(user, o)?.number ?? "—").join(", ") : "—"],
              ]}
            />
          </Section>
          <Section title="Tender cascade (routing guide)" className="lg:col-span-2">
            {tenders.length === 0 ? (
              <p className="text-sm text-muted-foreground">Not tendered yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {tenders.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-medium">#{t.rank} {repo.carrierName(t.carrierId)}</span>
                      <span className="block font-mono text-xs text-muted-foreground">EDI {t.ediRef} · respond by {fmtDateTime(t.respondBy)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Money value={t.quotedCost} />
                      <StatusBadge status={t.status} />
                      {t.status === "PENDING" && hasCap(user, "tms.respond_tender") && (
                        <ActionButton action={respondTenderAction.bind(null, t.id)} reason={{ title: "Respond to load tender (EDI 990)", codes: ["ACCEPT", "REJECT_NO_CAPACITY", "REJECT_RATE"], freeText: false }}>
                          Respond
                        </ActionButton>
                      )}
                      {t.status === "PENDING" && hasCap(user, "tms.tender") && !user.scope.carrierId && (
                        <ActionButton variant="outline" action={respondTenderAction.bind(null, t.id, "TIMEOUT")} confirm={{ title: "Mark SLA timeout?", description: "Marks the tender as timed out and cascades to the next ranked carrier." }}>
                          Timeout → cascade
                        </ActionButton>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Milestones">
            {s.milestones.length === 0 ? (
              <p className="text-sm text-muted-foreground">No carrier events yet.</p>
            ) : (
              <ol className="space-y-2 text-sm">
                {s.milestones.slice().reverse().map((m, i) => (
                  <li key={i}>
                    <span className="font-medium">{humanize(m.code)}</span>
                    <span className="ml-1 font-mono text-xs text-muted-foreground">({m.carrierCode})</span>
                    <span className="block text-xs text-muted-foreground">{fmtDateTime(m.at)} · {m.location}</span>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>
      </PageBody>
    </>
  );
}
