"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/app/status-badge";
import { downloadText } from "@/lib/client/peripherals";
import type { AuditEvent } from "@/lib/data/types";
import { fmtDateTime } from "@/lib/format";

export function AuditTable({ events }: { events: AuditEvent[] }) {
  const [q, setQ] = useState("");
  const [tier, setTier] = useState("ALL");
  const [table, setTable] = useState("ALL");
  const tables = Array.from(new Set(events.map((e) => e.table))).sort();
  const n = q.toLowerCase();
  const rows = events.filter((e) => (tier === "ALL" || String(e.tier) === tier) && (table === "ALL" || e.table === table) && (!n || [e.actor, e.summary, e.objectId, e.traceId].some((x) => x.toLowerCase().includes(n))));

  function exportCsv() {
    const esc = (s: string) => `"${s.replaceAll('"', '""')}"`;
    const csv = ["at,actor,active_role,tier,table,action,object_id,summary,ip,trace_id", ...rows.map((e) => [e.at, e.actor, e.activeRole, e.tier, e.table, e.action, e.objectId, e.summary, e.ip, e.traceId].map((x) => esc(String(x))).join(","))].join("\n");
    downloadText(`audit-${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv");
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Actor, summary, object or trace id…" className="w-full sm:w-72" aria-label="Search audit log" />
        <NativeSelect value={tier} onChange={(e) => setTier(e.target.value)} aria-label="Tier">
          <NativeSelectOption value="ALL">All tiers</NativeSelectOption>
          <NativeSelectOption value="1">Tier 1 · pghistory (immutable)</NativeSelectOption>
          <NativeSelectOption value="2">Tier 2 · auditlog diff</NativeSelectOption>
        </NativeSelect>
        <NativeSelect value={table} onChange={(e) => setTable(e.target.value)} aria-label="Table">
          <NativeSelectOption value="ALL">All tables</NativeSelectOption>
          {tables.map((t) => <NativeSelectOption key={t} value={t}>{t}</NativeSelectOption>)}
        </NativeSelect>
        <Button variant="outline" onClick={exportCsv} className="ml-auto">Export CSV</Button>
      </div>
      <div className="max-h-[36rem] overflow-auto rounded-lg border">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">When</th>
              <th className="px-3 py-2 font-medium">Actor · role</th>
              <th className="px-3 py-2 font-medium">Tier</th>
              <th className="px-3 py-2 font-medium">Table · action</th>
              <th className="px-3 py-2 font-medium">Summary</th>
              <th className="px-3 py-2 font-medium">IP · trace</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} className="border-t align-top">
                <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{fmtDateTime(e.at)}</td>
                <td className="px-3 py-2">{e.actor}<span className="block font-mono text-xs text-muted-foreground">{e.activeRole}</span></td>
                <td className="px-3 py-2"><StatusBadge status={`T${e.tier}`} tone={e.tier === 1 ? "info" : "neutral"} label={`Tier ${e.tier}`} /></td>
                <td className="px-3 py-2 font-mono text-xs">{e.table}<span className="block">{e.action}</span></td>
                <td className="px-3 py-2">{e.summary}</td>
                <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">{e.ip}<span className="block">{e.traceId.slice(0, 16)}…</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
