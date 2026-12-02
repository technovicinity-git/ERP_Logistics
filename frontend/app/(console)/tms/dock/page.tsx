import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { DataTable } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { dockEventAction } from "@/app/actions/tms";
import { fmtDuration, fmtTime } from "@/lib/format";
import { DEMO_NOW } from "@/lib/data/seed";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Dock & yard" };

const FREE_DWELL_MIN = 120; // detention starts after 2h free time

export default async function DockPage() {
  const user = await requireCap("tms.dock");
  const appts = repo.listDock(user).sort((a, b) => a.slotStart.localeCompare(b.slotStart));

  return (
    <>
      <PageHeader
        title="Dock & yard"
        description={`Dock-door appointments, gate-in/gate-out times and yard slots. Detention dwell is counted after ${FREE_DWELL_MIN} minutes of free time from gate-in.`}
        reqs={["FR-TMS-008"]}
      />
      <PageBody>
        <Section title="Today's appointments">
          <DataTable
            ariaLabel="Dock appointments"
            minWidth="960px"
            columns={[{ label: "Slot" }, { label: "Door" }, { label: "Direction" }, { label: "Carrier · trailer" }, { label: "Gate in / out" }, { label: "Dwell" }, { label: "Status" }, { label: "Next event", sortable: false }]}
            rows={appts.map((a) => {
              const end = a.gateOut ?? DEMO_NOW;
              const dwellMin = a.gateIn ? Math.round((Date.parse(end) - Date.parse(a.gateIn)) / 60000) : 0;
              const detention = Math.max(0, dwellMin - FREE_DWELL_MIN);
              const next = ({ BOOKED: "GATE_IN", AT_GATE: "AT_DOOR", AT_DOOR: "GATE_OUT" } as const)[a.status as "BOOKED" | "AT_GATE" | "AT_DOOR"];
              return {
                id: a.id,
                title: `${a.door} · ${a.trailer}`,
                cells: [
                  <span key="sl" className="whitespace-nowrap tabular-nums">{fmtTime(a.slotStart)}–{fmtTime(a.slotEnd)}</span>,
                  <span key="d" className="font-mono">{a.door}</span>,
                  a.direction.toLowerCase(),
                  <span key="c">
                    {repo.carrierName(a.carrierId)}
                    <span className="block font-mono text-xs text-muted-foreground">{a.trailer}{a.yardSlot ? ` · yard ${a.yardSlot}` : ""}</span>
                  </span>,
                  <span key="g" className="whitespace-nowrap tabular-nums text-muted-foreground">{a.gateIn ? fmtTime(a.gateIn) : "—"} / {a.gateOut ? fmtTime(a.gateOut) : "—"}</span>,
                  <span key="dw" className="whitespace-nowrap">
                    {a.gateIn ? fmtDuration(a.gateIn, end) : "—"}
                    {detention > 0 && <span className="block text-xs text-status-critical">detention {detention} min</span>}
                  </span>,
                  <StatusBadge key="st" status={a.status} />,
                  next ? <ActionButton key="n" variant="outline" action={dockEventAction.bind(null, a.id, next)}>{next.replace("_", " ").toLowerCase()}</ActionButton> : null,
                ],
                details: [["Warehouse", repo.warehouseName(a.warehouseId)]],
              };
            })}
          />
        </Section>
      </PageBody>
    </>
  );
}
