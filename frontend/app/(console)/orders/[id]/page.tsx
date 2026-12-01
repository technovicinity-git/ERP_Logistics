import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LockIcon } from "lucide-react";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { KeyValue, Money, PageBody, PageHeader, Restricted, Section } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { AddressFixForm } from "@/components/oms/address-fix-form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { transitionOrderAction, splitOrderAction } from "@/app/actions/orders";
import { ORDER_TRANSITIONS, nextTransitions, orderIsLocked } from "@/lib/domain/state-machines";
import { fmtDateTime, fmtMoney, humanize } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Order" };

export default async function OrderDetailPage({ params }: PageProps<"/orders/[id]">) {
  const user = await requireCap("oms.view");
  const { id } = await params;
  const o = repo.getOrder(user, id);
  if (!o) notFound();

  const transitions = nextTransitions(ORDER_TRANSITIONS, o.status, user.capabilities);
  const shipment = o.shipmentId ? repo.getShipment(user, o.shipmentId) : undefined;
  const locked = orderIsLocked(o.status);
  const canFixAddress = !locked && (hasCap(user, "oms.create") || hasCap(user, "oms.confirm"));

  return (
    <>
      <PageHeader
        title={o.number}
        description={
          <>
            {repo.merchantName(o.merchantId)} · {humanize(o.channel)} intake · {humanize(o.serviceTier)} · created {fmtDateTime(o.createdAt)}
          </>
        }
        reqs={["FR-OMS-002", "FR-OMS-003", "FR-OMS-004", "FR-OMS-006", "FR-OMS-007", "§8.1"]}
        actions={
          <>
            <StatusBadge status={o.status} className="h-7 px-3 text-sm" />
            {transitions.map((t) =>
              t.to === "CANCELLED" ? (
                <ActionButton
                  key={t.to}
                  variant="destructive"
                  disabled={!t.allowed}
                  disabledReason={`Requires ${t.capability}`}
                  action={transitionOrderAction.bind(null, o.id, t.to)}
                  reason={{ title: `Cancel ${o.number}?`, description: t.guard, codes: ["CUSTOMER_REQUEST", "DUPLICATE_ORDER", "FRAUD_SUSPECTED", "OUT_OF_STOCK"] }}
                >
                  {t.action}
                </ActionButton>
              ) : (
                <ActionButton
                  key={t.to}
                  disabled={!t.allowed}
                  disabledReason={`Requires ${t.capability}`}
                  action={transitionOrderAction.bind(null, o.id, t.to)}
                  reason={o.status === "ON_HOLD" ? { title: "Override credit hold", description: t.guard, codes: ["MANAGEMENT_APPROVAL", "PAYMENT_RECEIVED", "STRATEGIC_ACCOUNT"] } : undefined}
                >
                  {t.action}
                </ActionButton>
              ),
            )}
            {["DRAFT", "CONFIRMED"].includes(o.status) && o.lines.length > 1 && hasCap(user, "oms.confirm") && (
              <ActionButton variant="outline" action={splitOrderAction.bind(null, o.id)} confirm={{ title: "Split order?", description: "Moves the second half of the lines into a backorder (FR-OMS-006). Merchant policy must allow backorders." }}>
                Split order
              </ActionButton>
            )}
          </>
        }
      />
      <PageBody>
        {locked && o.status !== "CANCELLED" && (
          <p className="flex items-center gap-2 rounded-lg border border-status-warning/50 bg-status-warning/10 px-3 py-2 text-sm">
            <LockIcon className="size-4" aria-hidden />
            Packed or dispatched: lines can&apos;t be edited or cancelled here. Use supervisor intercept or the RMA workflow (FR-OMS-007).
          </p>
        )}
        {o.holdReason && (
          <p className="rounded-lg border border-status-warning/50 bg-status-warning/10 px-3 py-2 text-sm">{o.holdReason}</p>
        )}
        <div className="grid gap-4 lg:grid-cols-3">
          <Section title="Lines" className="lg:col-span-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>Lot</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit price</TableHead>
                  <TableHead className="text-right">ATP (sourced WH)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {o.lines.map((l, i) => {
                  const sku = repo.getSku(user, l.skuId);
                  const atp = repo.atpFor(l.skuId).find((a) => a.warehouseId === (o.warehouseId ?? "wh_mum"));
                  return (
                    <TableRow key={i}>
                      <TableCell>
                        <span className="font-medium">{sku?.name}</span>
                        <span className="block font-mono text-xs text-muted-foreground">
                          {sku?.code} · GTIN {sku?.gtin}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{repo.getLot(l.lotId)?.lotNo ?? "Allocated at wave"}</TableCell>
                      <TableCell className="text-right tabular-nums">{l.qty}</TableCell>
                      <TableCell className="text-right">{o.total === undefined ? <Restricted /> : fmtMoney(l.unitPrice)}</TableCell>
                      <TableCell className="text-right tabular-nums">{atp?.atp ?? "—"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Section>

          <Section title="Payment & COD">
            <KeyValue
              items={[
                ["Mode", o.paymentMode],
                ["Order total", <Money key="t" value={o.total} />],
                ["Verified prepaid", <Money key="p" value={o.prepaid} />],
                [
                  "COD expected",
                  <span key="c" className="inline-flex items-center gap-1.5">
                    {fmtMoney(o.codAmountExpected)}
                    {o.codLocked && (
                      <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground" title="Locked at booking (FR-OMS-004)">
                        <LockIcon className="size-3" aria-hidden /> locked
                      </span>
                    )}
                  </span>,
                ],
                ["Risk score", o.riskScore < 0 ? <Restricted key="r" /> : `${o.riskScore} / 100`],
                ["Risk flags", o.riskFlags.length ? o.riskFlags.map(humanize).join(", ") : "None"],
              ]}
            />
          </Section>

          <Section title="Consignee">
            <KeyValue
              items={[
                ["Name", o.consignee.name],
                ["Phone", o.consignee.phone],
                ["Address", `${o.consignee.line1}, ${o.consignee.city} ${o.consignee.postcode}`],
                [
                  "Geocode",
                  o.consignee.lat !== null ? (
                    <span key="g" className="font-mono text-xs">
                      {o.consignee.lat.toFixed(5)}, {o.consignee.lng!.toFixed(5)} (SRID 4326) · confidence {o.consignee.geocodeConfidence}
                    </span>
                  ) : (
                    <StatusBadge key="g" status="EXCEPTION" label={`Unresolved · confidence ${o.consignee.geocodeConfidence}`} />
                  ),
                ],
              ]}
            />
            {o.addressException && canFixAddress && (
              <div className="mt-4 border-t pt-4">
                <p className="mb-2 text-sm font-medium">Fix address (verification exception queue)</p>
                <AddressFixForm orderId={o.id} line1={o.consignee.line1} city={o.consignee.city} postcode={o.consignee.postcode} />
              </div>
            )}
          </Section>

          <Section title="Fulfilment">
            <KeyValue
              items={[
                ["Warehouse", repo.warehouseName(o.warehouseId)],
                ["Wave", o.waveId ?? "—"],
                ["Shipment", shipment ? <Link key="s" href={`/tms/${shipment.id}`} className="text-primary hover:underline">{shipment.number}</Link> : "—"],
                ["Tracking", shipment ? <Link key="tr" href={`/track/${shipment.trackingCode}`} className="font-mono text-xs text-primary hover:underline">{shipment.trackingCode}</Link> : "—"],
                ["Split from", o.splitFrom ?? "—"],
                ["Idempotency-Key", <span key="k" className="font-mono text-xs break-all">{o.idempotencyKey}</span>],
              ]}
            />
          </Section>

          <Section title="Lifecycle">
            <ol className="relative space-y-3 border-l pl-4">
              {o.history.map((h, i) => (
                <li key={i} className="text-sm">
                  <span className="absolute -left-1.5 mt-1 size-3 rounded-full border-2 border-background bg-primary" aria-hidden />
                  <span className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={h.status} />
                    <span className="text-xs text-muted-foreground">{fmtDateTime(h.at)}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {h.actor}
                    {h.note ? ` · ${h.note}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
        </div>
      </PageBody>
    </>
  );
}
