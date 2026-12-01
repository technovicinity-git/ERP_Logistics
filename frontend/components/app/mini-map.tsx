/**
 * Lightweight schematic map (equirectangular projection of WGS84 lon/lat).
 * Production uses a tile map (MapLibre + self-hosted OSM tiles) fed by the
 * Channels WebSocket; this SVG keeps the demo dependency- and network-free.
 */
export type MapPoint = { id: string; lat: number; lng: number; label: string; kind: "vehicle" | "stop" | "warehouse" | "alert"; tone?: "good" | "warning" | "critical" | "info"; heading?: number };

const TONE: Record<string, string> = { good: "var(--status-good)", warning: "var(--status-warning)", critical: "var(--status-critical)", info: "var(--chart-1)" };

export function MiniMap({ points, paths = [], height = 360, ariaLabel }: { points: MapPoint[]; paths?: { id: string; coords: [number, number][]; tone?: string }[]; height?: number; ariaLabel: string }) {
  const lats = points.map((p) => p.lat).concat(paths.flatMap((p) => p.coords.map((c) => c[0])));
  const lngs = points.map((p) => p.lng).concat(paths.flatMap((p) => p.coords.map((c) => c[1])));
  const pad = 0.02;
  const minLat = Math.min(...lats) - pad;
  const maxLat = Math.max(...lats) + pad;
  const minLng = Math.min(...lngs) - pad;
  const maxLng = Math.max(...lngs) + pad;
  const W = 800;
  const H = height;
  const x = (lng: number) => ((lng - minLng) / (maxLng - minLng || 1)) * W;
  const y = (lat: number) => H - ((lat - minLat) / (maxLat - minLat || 1)) * H;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full rounded-lg border bg-muted/40" role="img" aria-label={ariaLabel}>
      <g stroke="var(--chart-grid)" strokeWidth={1} aria-hidden>
        {Array.from({ length: Math.ceil(W / 40) }, (_, i) => <line key={`v${i}`} x1={i * 40} x2={i * 40} y1={0} y2={H} />)}
        {Array.from({ length: Math.ceil(H / 40) }, (_, i) => <line key={`h${i}`} x1={0} x2={W} y1={i * 40} y2={i * 40} />)}
      </g>
      {paths.map((p) => (
        <polyline key={p.id} points={p.coords.map(([la, ln]) => `${x(ln)},${y(la)}`).join(" ")} fill="none" stroke={p.tone ?? "var(--chart-1)"} strokeWidth={2} strokeDasharray="5 4" opacity={0.7} />
      ))}
      {points.map((p) => {
        const cx = x(p.lng);
        const cy = y(p.lat);
        const color = TONE[p.tone ?? "info"];
        return (
          <g key={p.id}>
            <title>{p.label}</title>
            {p.kind === "warehouse" && <rect x={cx - 7} y={cy - 7} width={14} height={14} rx={3} fill="var(--foreground)" stroke="var(--card)" strokeWidth={2} />}
            {p.kind === "vehicle" && (
              <g transform={`translate(${cx} ${cy}) rotate(${p.heading ?? 0})`}>
                <circle r={9} fill={color} stroke="var(--card)" strokeWidth={2} />
                <path d="M0 -6 L4 3 L0 1 L-4 3 Z" fill="var(--card)" />
              </g>
            )}
            {p.kind === "stop" && <circle cx={cx} cy={cy} r={5} fill={color} stroke="var(--card)" strokeWidth={2} />}
            {p.kind === "alert" && <circle cx={cx} cy={cy} r={14} fill="none" stroke={color} strokeWidth={2.5} />}
            {(p.kind === "vehicle" || p.kind === "warehouse") && (
              <text x={cx + 12} y={cy + 4} className="fill-foreground text-[11px] font-medium">
                {p.label.split(" · ")[0]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
