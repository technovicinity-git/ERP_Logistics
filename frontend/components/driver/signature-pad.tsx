"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

/** Touch / pen signature capture (FR-LMD-003a). Emits a PNG data URL. */
export function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const hasInk = useRef(false);

  useEffect(() => {
    const c = ref.current!;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#111";
  }, []);

  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  }

  return (
    <div className="space-y-2">
      <canvas
        ref={ref}
        className="h-40 w-full touch-none rounded-lg border-2 border-dashed bg-white"
        aria-label="Signature area. Sign with finger or stylus."
        onPointerDown={(e) => {
          drawing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const ctx = e.currentTarget.getContext("2d")!;
          ctx.beginPath();
          ctx.moveTo(...pos(e));
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const ctx = e.currentTarget.getContext("2d")!;
          ctx.lineTo(...pos(e));
          ctx.stroke();
          hasInk.current = true;
        }}
        onPointerUp={(e) => {
          drawing.current = false;
          onChange(hasInk.current ? e.currentTarget.toDataURL("image/png") : null);
        }}
      />
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          const c = ref.current!;
          c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
          hasInk.current = false;
          onChange(null);
        }}
      >
        Clear signature
      </Button>
    </div>
  );
}
