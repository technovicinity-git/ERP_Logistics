import type { Metadata } from "next";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { When } from "@/components/app/when";
import { DataTable } from "@/components/app/data-table";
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
          <DataTable
            ariaLabel="Divisor reference"
            columns={[{ label: "Mode" }, { label: "Divisor D", className: "text-right" }, { label: "Rounding step" }, { label: "Rule" }]}
            rows={Object.entries(MODE_DEFAULTS).map(([k, m]) => ({
              id: k,
              title: m.label,
              cells: [m.label, <span key="d" className="tabular-nums">{m.divisor.toLocaleString("en-GB")}</span>, m.step, <span key="b" className="font-mono text-xs">{m.basis}</span>],
            }))}
          />
        </Section>
        <Section title="Rate card versions">
          <DataTable
            ariaLabel="Rate card versions"
            searchPlaceholder="Search card, lane, carrier or merchant…"
            filters={[{ id: "kind", label: "Kinds" }, { id: "status", label: "Statuses" }, { id: "mode", label: "Modes" }, { id: "party", label: "Carriers / merchants" }]}
            minWidth="1100px"
            columns={[
              { label: "Card" },
              { label: "Kind" },
              { label: "Lane · tier" },
              { label: "Effective" },
              { label: "Breaks (per kg)" },
              { label: "FSC · min" },
              { label: "Status" },
              ...(canEdit ? [{ label: "Change", sortable: false }] : []),
            ]}
            rows={cards.map((c) => ({
              id: c.id,
              search: `${c.name} ${c.lane} ${c.serviceTier} ${c.carrierId ? repo.carrierName(c.carrierId) : repo.merchantName(c.merchantId ?? "")}`,
              facets: { kind: c.kind === "BUY" ? "Carrier buy" : "Shipper sell", status: c.status, mode: MODE_DEFAULTS[c.mode].label, party: c.carrierId ? repo.carrierName(c.carrierId) : repo.merchantName(c.merchantId ?? "") },
              title: `${c.name} v${c.version}`,
              cells: [
                <span key="n">
                  <span className="font-medium">{c.name}</span> <span className="text-muted-foreground">v{c.version}</span>
                  <span className="block text-xs text-muted-foreground">{c.carrierId ? repo.carrierName(c.carrierId) : repo.merchantName(c.merchantId ?? "")}</span>
                </span>,
                c.kind === "BUY" ? "Carrier buy" : "Shipper sell",
                <span key="l" className="text-xs">{c.lane}<span className="block text-muted-foreground">{c.serviceTier}</span></span>,
                <span key="e" className="whitespace-nowrap text-xs"><When iso={c.effectiveFrom} date /> → {c.effectiveTo ? fmtDate(c.effectiveTo) : "open"}</span>,
                <span key="b" className="font-mono text-xs">{c.breaks.map((b) => `≥${b.minKg}: ${b.ratePerKg}`).join(" · ")}</span>,
                <span key="f" className="text-xs">{c.fscPct}% · {c.minCharge} {c.currency}</span>,
                <StatusBadge key="st" status={c.status} />,
                ...(canEdit
                  ? [
                      c.status === "DRAFT" ? (
                        <ActionButton key="a" action={activateRateCardAction.bind(null, c.id)} confirm={{ title: `Activate v${c.version}?`, description: "The current active version is superseded from the day before. History stays immutable." }}>Activate</ActionButton>
                      ) : c.status === "ACTIVE" ? (
                        <RateCardVersionForm key="v" cardId={c.id} fscPct={c.fscPct} minCharge={c.minCharge} />
                      ) : null,
                    ]
                  : []),
              ],
              details: [
                ["Mode", MODE_DEFAULTS[c.mode].label],
                ["Divisor · step", `${c.divisor} · ${c.step}`],
                ["Accessorials", c.accessorials.map((a) => `${a.code.replaceAll("_", " ").toLowerCase()} ${a.amount}`).join(" · ") || "—"],
              ],
            }))}
          />
        </Section>
      </PageBody>
    </>
  );
}
