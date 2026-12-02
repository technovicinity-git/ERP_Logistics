import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { DataTable } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Available to promise" };

export default async function AtpPage() {
  const user = await requireCap("oms.view");
  const warehouses = repo.listAllWarehouses();
  const skus = repo.listSkus(user);

  return (
    <>
      <PageHeader
        title="Available to promise (ATP)"
        description="Sellable stock per facility, after subtracting allocated, quarantined and damaged quantities. Sourcing picks the nearest warehouse with enough stock and the fewest order splits."
        reqs={["FR-OMS-005"]}
      />
      <PageBody>
        <Section title="Network ATP by SKU">
          <DataTable
            ariaLabel="Network ATP by SKU"
            minWidth="720px"
            columns={[
              { label: "SKU" },
              { label: "Class" },
              ...warehouses.map((w) => ({ label: w.code, className: "text-right" })),
              { label: "Network ATP", className: "text-right" },
              { label: "Quarantined", className: "text-right" },
            ]}
            rows={skus.map((s) => {
              const atp = repo.atpFor(s.id);
              const total = atp.reduce((a, x) => a + x.atp, 0);
              const q = atp.reduce((a, x) => a + x.quarantined, 0);
              return {
                id: s.id,
                title: s.name,
                cells: [
                  <span key="n">
                    <span className="font-medium">{s.name}</span>
                    <span className="block font-mono text-xs text-muted-foreground">{s.code}</span>
                  </span>,
                  <span key="c">
                    <span className="text-xs">ABC {s.abc} · {s.tempClass.toLowerCase()}</span>
                    {s.hazmat && <StatusBadge status="HAZMAT" tone="warning" label="Hazmat" className="ml-1" />}
                  </span>,
                  ...atp.map((a) => <span key={a.warehouseId} className="tabular-nums">{a.atp || "—"}</span>),
                  <span key="t" className="font-medium tabular-nums">{total}</span>,
                  <span key="q" className="tabular-nums text-muted-foreground">{q || "—"}</span>,
                ],
              };
            })}
          />
        </Section>
      </PageBody>
    </>
  );
}
