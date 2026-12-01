"use client";

import { useId, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Minimal, dependency-free SVG charts.
 * Conventions (dataviz method): one y-axis only, 2px lines, recessive grid,
 * categorical colours in fixed slot order via --chart-N tokens, crosshair +
 * tooltip on hover, a legend whenever there are ≥2 series, and a table view.
 */

export type Series = { key: string; label: string; slot: 1 | 2 | 3 | 4 | 5 };
type Row = { x: string } & Record<string, number | string>;

const W = 640;
const H = 220;
const PAD = { top: 12, right: 16, bottom: 26, left: 40 };

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || 1;
  const step = Math.pow(10, Math.floor(Math.log10(span / count)));
  const err = span / count / step;
  const mult = err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
  const s = step * mult;
  const start = Math.floor(min / s) * s;
  const ticks: number[] = [];
  for (let v = start; v <= max + s * 0.5; v += s) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

export function LineChart({
  data,
  series,
  unit = "",
  yDomain,
  height = H,
  formatX = (x) => x.slice(5),
  ariaLabel,
}: {
  data: Row[];
  series: Series[];
  unit?: string;
  yDomain?: [number, number];
  height?: number;
  formatX?: (x: string) => string;
  ariaLabel: string;
}) {
  const id = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const { ticks, x, y } = useMemo(() => {
    const values = data.flatMap((d) => series.map((s) => Number(d[s.key])));
    const lo = yDomain?.[0] ?? Math.min(...values);
    const hi = yDomain?.[1] ?? Math.max(...values);
    const t = niceTicks(lo, hi);
    const yMin = Math.min(t[0], lo);
    const yMax = Math.max(t[t.length - 1], hi);
    const innerW = W - PAD.left - PAD.right;
    const innerH = height - PAD.top - PAD.bottom;
    return {
      ticks: t.filter((v) => v >= yMin && v <= yMax),
      x: (i: number) => PAD.left + (data.length <= 1 ? 0 : (i / (data.length - 1)) * innerW),
      y: (v: number) => PAD.top + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH,
    };
  }, [data, series, yDomain, height]);

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const innerW = W - PAD.left - PAD.right;
    const i = Math.round(((px - PAD.left) / innerW) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  }

  const hovered = hover !== null ? data[hover] : null;
  const last = data[data.length - 1];

  return (
    <div className="space-y-2">
      {series.length >= 2 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full" style={{ background: `var(--chart-${s.slot})` }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${height}`}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-labelledby={`${id}-t`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <title id={`${id}-t`}>{ariaLabel}</title>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">
                {t}
                {unit}
              </text>
            </g>
          ))}
          <line x1={PAD.left} x2={W - PAD.right} y1={height - PAD.bottom} y2={height - PAD.bottom} stroke="var(--chart-axis)" />
          {data.map((d, i) =>
            i % Math.ceil(data.length / 6) === 0 || i === data.length - 1 ? (
              <text key={d.x} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted-foreground text-[10px]">
                {formatX(d.x)}
              </text>
            ) : null,
          )}
          {series.map((s) => (
            <path
              key={s.key}
              d={data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(Number(d[s.key])).toFixed(1)}`).join("")}
              fill="none"
              stroke={`var(--chart-${s.slot})`}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {/* Selective direct label: final value of each series. */}
          {hover === null &&
            series.length <= 4 &&
            series.map((s) => (
              <circle key={s.key} cx={x(data.length - 1)} cy={y(Number(last[s.key]))} r={4} fill={`var(--chart-${s.slot})`} stroke="var(--card)" strokeWidth={2} />
            ))}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={height - PAD.bottom} stroke="var(--chart-axis)" strokeDasharray="3 3" />
              {series.map((s) => (
                <circle key={s.key} cx={x(hover)} cy={y(Number(data[hover][s.key]))} r={4.5} fill={`var(--chart-${s.slot})`} stroke="var(--card)" strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>
        {hovered && hover !== null && (
          <div
            className="pointer-events-none absolute top-1 z-10 min-w-32 rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-md"
            style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${hover > data.length / 2 ? "calc(-100% - 8px)" : "8px"})` }}
          >
            <p className="mb-1 font-medium">{hovered.x}</p>
            {series.map((s) => (
              <p key={s.key} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="size-2 rounded-full" style={{ background: `var(--chart-${s.slot})` }} aria-hidden />
                  {s.label}
                </span>
                <span className="font-medium tabular-nums">
                  {hovered[s.key]}
                  {unit}
                </span>
              </p>
            ))}
          </div>
        )}
      </div>
      <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setShowTable((v) => !v)}>
        {showTable ? "Hide" : "Show"} data table
      </button>
      {showTable && (
        <div className="max-h-56 overflow-auto rounded-md border">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-muted">
              <tr>
                <th className="px-2 py-1 text-left font-medium">Date</th>
                {series.map((s) => (
                  <th key={s.key} className="px-2 py-1 text-right font-medium">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.x} className="border-t">
                  <td className="px-2 py-1">{d.x}</td>
                  {series.map((s) => (
                    <td key={s.key} className="px-2 py-1 text-right tabular-nums">
                      {d[s.key]}
                      {unit}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Horizontal bars for magnitude comparison, one hue (series slot 1), with hover detail. */
export function BarList({
  items,
  unit = "",
  className,
}: {
  items: { label: string; value: number; detail?: string }[];
  unit?: string;
  className?: string;
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className={cn("space-y-2", className)}>
      {items.map((i) => (
        <li key={i.label} className="group grid grid-cols-[minmax(6rem,9rem)_1fr_auto] items-center gap-3 text-sm" title={i.detail ?? `${i.label}: ${i.value}${unit}`}>
          <span className="truncate text-muted-foreground">{i.label}</span>
          <span className="h-3 rounded-r-[4px] bg-muted">
            <span
              className="block h-3 rounded-r-[4px] transition-opacity group-hover:opacity-80"
              style={{ width: `${(i.value / max) * 100}%`, background: "var(--chart-1)" }}
            />
          </span>
          <span className="w-12 text-right font-medium tabular-nums">
            {i.value}
            {unit}
          </span>
        </li>
      ))}
    </ul>
  );
}
