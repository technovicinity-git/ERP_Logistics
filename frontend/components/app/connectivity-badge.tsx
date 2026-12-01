"use client";

import { useOffline } from "next/offline";
import { WifiIcon, WifiOffIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** UI-004: persistent Online / Offline badge. */
export function ConnectivityBadge({ className }: { className?: string }) {
  const offline = useOffline();
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
        offline ? "bg-status-critical/12 text-status-critical ring-status-critical/35" : "bg-status-good/12 text-status-good-text ring-status-good/30",
        className,
      )}
    >
      {offline ? <WifiOffIcon className="size-3.5" aria-hidden /> : <WifiIcon className="size-3.5" aria-hidden />}
      {offline ? "Offline" : "Online"}
    </span>
  );
}
