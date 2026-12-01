"use client";

import { useEffect, useState } from "react";
import { MiniMap, type MapPoint } from "@/components/app/mini-map";

type Pos = { id: string; plate: string; status: string; lat: number; lng: number; heading: number; speedKph: number; tempC: number | null; setpointC: number | null; at: string };

/** FR-ANA-002 live fleet & exception map. Polls the scoped snapshot every 5 s (WSS stand-in). */
export function LiveMap({ initial, staticPoints }: { initial: Pos[]; staticPoints: MapPoint[] }) {
  const [vehicles, setVehicles] = useState(initial);
  const [updated, setUpdated] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const r = await fetch("/api/v1/fleet/positions", { cache: "no-store" });
        if (!r.ok) throw new Error();
        const j = (await r.json()) as { vehicles: Pos[] };
        if (!alive) return;
        setVehicles(j.vehicles);
        setUpdated(new Date().toLocaleTimeString("en-GB"));
        setError(false);
      } catch {
        if (alive) setError(true);
      }
    };
    void tick();
    const h = setInterval(tick, 5000);
    return () => {
      alive = false;
      clearInterval(h);
    };
  }, []);

  const points: MapPoint[] = [
    ...staticPoints,
    ...vehicles.map((v) => {
      const coldBreach = v.tempC !== null && v.setpointC !== null && Math.abs(v.tempC - v.setpointC) > 4;
      return {
        id: v.id,
        lat: v.lat,
        lng: v.lng,
        heading: v.heading,
        kind: "vehicle" as const,
        tone: (v.status === "INTERLOCKED" || coldBreach ? "critical" : v.status === "MAINTENANCE" ? "warning" : v.status === "ON_ROUTE" ? "info" : "good") as MapPoint["tone"],
        label: `${v.plate} · ${v.status.toLowerCase()} · ${v.speedKph} km/h${v.tempC !== null ? ` · ${v.tempC} °C` : ""}`,
      };
    }),
  ];

  return (
    <div className="space-y-2">
      <MiniMap points={points} ariaLabel="Live fleet and exception map" height={440} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex flex-wrap gap-3">
          <Legend color="var(--chart-1)" label="On route" />
          <Legend color="var(--status-good)" label="Available" />
          <Legend color="var(--status-warning)" label="Maintenance" />
          <Legend color="var(--status-critical)" label="Interlocked / cold-chain breach" />
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-foreground" aria-hidden /> Warehouse</span>
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-full border-2 border-status-critical" aria-hidden /> Open exception</span>
        </span>
        <span aria-live="polite">{error ? "Live feed interrupted, retrying…" : updated ? `Live · updated ${updated}` : "Connecting…"}</span>
      </div>
      <p className="sr-only">
        {vehicles.map((v) => `${v.plate} ${v.status} ${v.speedKph} km/h`).join(". ")}
      </p>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="size-2.5 rounded-full" style={{ background: color }} aria-hidden />
      {label}
    </span>
  );
}
