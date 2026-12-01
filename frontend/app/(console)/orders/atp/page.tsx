import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>Class</TableHead>
                  {warehouses.map((w) => (
                    <TableHead key={w.id} className="text-right">{w.code}</TableHead>
                  ))}
                  <TableHead className="text-right">Network ATP</TableHead>
                  <TableHead className="text-right">Quarantined</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {skus.map((s) => {
                  const atp = repo.atpFor(s.id);
                  const total = atp.reduce((a, x) => a + x.atp, 0);
                  const q = atp.reduce((a, x) => a + x.quarantined, 0);
                  return (
                    <TableRow key={s.id}>
                      <TableCell>
                        <span className="font-medium">{s.name}</span>
                        <span className="block font-mono text-xs text-muted-foreground">{s.code}</span>
                      </TableCell>
                      <TableCell>
                        <span className="text-xs">ABC {s.abc} · {s.tempClass.toLowerCase()}</span>
                        {s.hazmat && <StatusBadge status="HAZMAT" tone="warning" label="Hazmat" className="ml-1" />}
                      </TableCell>
                      {atp.map((a) => (
                        <TableCell key={a.warehouseId} className="text-right tabular-nums">{a.atp || "—"}</TableCell>
                      ))}
                      <TableCell className="text-right font-medium tabular-nums">{total}</TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">{q || "—"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableScroll>
        </Section>
      </PageBody>
    </>
  );
}
