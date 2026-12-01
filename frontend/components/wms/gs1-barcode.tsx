import { encodeGs1128 } from "@/lib/domain/wms";

/** SVG GS1-128 symbol with ≥10× X-dimension quiet zones (FR-WMS-005). */
export function Gs1Barcode({ data, height = 80, className }: { data: string; height?: number; className?: string }) {
  const modules = encodeGs1128(data);
  const quiet = 10;
  const total = modules.reduce((a, b) => a + b, 0) + quiet * 2;
  let x = quiet;
  const bars: { x: number; w: number }[] = [];
  modules.forEach((w, i) => {
    if (i % 2 === 0) bars.push({ x, w });
    x += w;
  });
  return (
    <svg viewBox={`0 0 ${total} ${height}`} preserveAspectRatio="none" className={className} role="img" aria-label={`GS1-128 barcode ${data}`}>
      <rect width={total} height={height} fill="#fff" />
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={0} width={b.w} height={height} fill="#000" />
      ))}
    </svg>
  );
}
