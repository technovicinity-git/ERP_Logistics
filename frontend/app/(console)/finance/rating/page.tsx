import type { Metadata } from "next";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { RatingCalculator } from "@/components/finance/rating-calculator";
import { RateCardVersionForm } from "@/components/finance/rate-card-version-form";
import { activateRateCardAction } from "@/app/actions/finance";
import { MODE_DEFAULTS } from "@/lib/domain/rating";
import { fmtDate } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Rate cards" };

export default async function RatingPage() {
  const user = await requireCap("fin.view_buy_rates", "fin.view_sell_rates");
  const cards = repo.listRateCards(user).sort((a, b) => a.name.localeCompare(b.name) || b.version - a.version);
  const canEdit = hasCap(user, "fin.edit_rate_cards");

  return (
    <>
      <PageHeader
        title="Rate cards & quoting"
        description="Rate cards are effective-dated and immutable, with carrier buy rates and shipper sell rates kept apart. Chargeable weight is the higher of actual and volumetric weight (L×W×H ÷ D), rounded up to the tariff step. Ocean LCL uses W/M = max(CBM, tonnes)."
        reqs={["FR-FIN-001", "FR-FIN-002", "RBAC-012 (buy rates stripped for shippers)"]}
      />
      <PageBody>
        <Section title="Quote calculator">
          <RatingCalculator cards={cards} />
        </Section>
        <Section title="Divisor reference">
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mode</TableHead>
                  <TableHead className="text-right">Divisor D</TableHead>
                  <TableHead>Rounding step</TableHead>
                  <TableHead>Rule</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {Object.entries(MODE_DEFAULTS).map(([k, m]) => (
                  <TableRow key={k}>
                    <TableCell>{m.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.divisor.toLocaleString("en-GB")}</TableCell>
                    <TableCell>{m.step}</TableCell>
                    <TableCell className="font-mono text-xs">{m.basis}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        </Section>
        <Section title="Rate card versions">
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Card</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Lane · tier</TableHead>
                  <TableHead>Effective</TableHead>
                  <TableHead>Breaks (per kg)</TableHead>
                  <TableHead>FSC · min</TableHead>
                  <TableHead>Status</TableHead>
                  {canEdit && <TableHead>Change</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {cards.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <span className="font-medium">{c.name}</span> <span className="text-muted-foreground">v{c.version}</span>
                      <span className="block text-xs text-muted-foreground">{c.carrierId ? repo.carrierName(c.carrierId) : repo.merchantName(c.merchantId ?? "")}</span>
                    </TableCell>
                    <TableCell>{c.kind === "BUY" ? "Carrier buy" : "Shipper sell"}</TableCell>
                    <TableCell className="text-xs">{c.lane}<span className="block text-muted-foreground">{c.serviceTier}</span></TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{fmtDate(c.effectiveFrom)} → {c.effectiveTo ? fmtDate(c.effectiveTo) : "open"}</TableCell>
                    <TableCell className="font-mono text-xs">{c.breaks.map((b) => `≥${b.minKg}: ${b.ratePerKg}`).join(" · ")}</TableCell>
                    <TableCell className="text-xs">{c.fscPct}% · {c.minCharge} {c.currency}</TableCell>
                    <TableCell><StatusBadge status={c.status} /></TableCell>
                    {canEdit && (
                      <TableCell>
                        {c.status === "DRAFT" ? (
                          <ActionButton action={activateRateCardAction.bind(null, c.id)} confirm={{ title: `Activate v${c.version}?`, description: "The current active version is superseded from the day before. History stays immutable." }}>Activate</ActionButton>
                        ) : c.status === "ACTIVE" ? (
                          <RateCardVersionForm cardId={c.id} fscPct={c.fscPct} minCharge={c.minCharge} />
                        ) : null}
                      </TableCell>
                    )}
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
