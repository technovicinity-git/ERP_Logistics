import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Slot</TableHead>
                  <TableHead>Door</TableHead>
                  <TableHead>Direction</TableHead>
                  <TableHead>Carrier · trailer</TableHead>
                  <TableHead>Gate in / out</TableHead>
                  <TableHead>Dwell</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Next event</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {appts.map((a) => {
                  const end = a.gateOut ?? DEMO_NOW;
                  const dwellMin = a.gateIn ? Math.round((Date.parse(end) - Date.parse(a.gateIn)) / 60000) : 0;
                  const detention = Math.max(0, dwellMin - FREE_DWELL_MIN);
                  const next = ({ BOOKED: "GATE_IN", AT_GATE: "AT_DOOR", AT_DOOR: "GATE_OUT" } as const)[a.status as "BOOKED" | "AT_GATE" | "AT_DOOR"];
                  return (
                    <TableRow key={a.id}>
                      <TableCell className="whitespace-nowrap tabular-nums">{fmtTime(a.slotStart)}–{fmtTime(a.slotEnd)}</TableCell>
                      <TableCell className="font-mono">{a.door}</TableCell>
                      <TableCell>{a.direction.toLowerCase()}</TableCell>
                      <TableCell>
                        {repo.carrierName(a.carrierId)}
                        <span className="block font-mono text-xs text-muted-foreground">{a.trailer}{a.yardSlot ? ` · yard ${a.yardSlot}` : ""}</span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">{a.gateIn ? fmtTime(a.gateIn) : "—"} / {a.gateOut ? fmtTime(a.gateOut) : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {a.gateIn ? fmtDuration(a.gateIn, end) : "—"}
                        {detention > 0 && <span className="block text-xs text-status-critical">detention {detention} min</span>}
                      </TableCell>
                      <TableCell><StatusBadge status={a.status} /></TableCell>
                      <TableCell>
                        {next && <ActionButton variant="outline" action={dockEventAction.bind(null, a.id, next)}>{next.replace("_", " ").toLowerCase()}</ActionButton>}
                      </TableCell>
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
