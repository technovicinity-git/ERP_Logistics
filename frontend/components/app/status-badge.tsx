import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CircleXIcon,
  ClockIcon,
  OctagonAlertIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { humanize } from "@/lib/format";

export type Tone = "good" | "warning" | "serious" | "critical" | "info" | "neutral" | "pending";

const TONE_CLASS: Record<Tone, string> = {
  good: "bg-status-good/12 text-status-good-text ring-status-good/30",
  warning: "bg-status-warning/15 text-foreground ring-status-warning/50",
  serious: "bg-status-serious/15 text-foreground ring-status-serious/50",
  critical: "bg-status-critical/12 text-status-critical ring-status-critical/35",
  info: "bg-primary/10 text-primary ring-primary/25",
  neutral: "bg-muted text-muted-foreground ring-border",
  pending: "bg-muted text-foreground ring-border",
};

const TONE_ICON: Record<Tone, typeof CircleCheckIcon> = {
  good: CircleCheckIcon,
  warning: TriangleAlertIcon,
  serious: CircleAlertIcon,
  critical: OctagonAlertIcon,
  info: CircleDotIcon,
  neutral: CircleDashedIcon,
  pending: ClockIcon,
};

/** Status mapping shared across modules. Status colour always ships with icon + label. */
const STATUS_TONE: Record<string, Tone> = {
  // generic
  ACTIVE: "good",
  CLEAR: "good",
  OK: "good",
  COMPLETE: "good",
  COMPLETED: "good",
  DELIVERED: "good",
  POSTED: "good",
  MATCHED: "good",
  SETTLED: "good",
  PAID: "good",
  ACCEPTED: "good",
  AUTO_APPROVED: "good",
  APPROVED_FOR_PAYMENT: "good",
  APPROVED: "good",
  RELEASED: "good",
  DISPOSITIONED: "good",
  RESCHEDULED: "good",
  CONSIGNEE_RESPONDED: "info",
  SOLVED: "good",
  AVAILABLE: "good",
  DEPARTED: "neutral",
  BANK_MATCHED: "good",
  // in-flight
  PICKED_UP: "info",
  CONFIRMED: "info",
  ALLOCATED: "info",
  PICKING: "info",
  PACKED: "info",
  DISPATCHED: "info",
  IN_TRANSIT: "info",
  OUT_FOR_DELIVERY: "info",
  OUT: "info",
  ON_ROUTE: "info",
  TENDERED: "pending",
  PENDING: "pending",
  PLANNED: "pending",
  SCHEDULED: "pending",
  QUEUED: "neutral",
  SOLVING: "pending",
  BOOKED: "pending",
  AT_GATE: "info",
  AT_DOOR: "info",
  DRAFT: "neutral",
  REQUESTED: "pending",
  CAPTURED: "pending",
  ROUTE_CLOSED: "info",
  HUB_HANDED_OVER: "info",
  BANK_DEPOSITED: "info",
  DEPOSITED: "info",
  GENERATED: "pending",
  OUTREACH_SENT: "info",
  INSPECTED: "info",
  SUPERSEDED: "neutral",
  CANCELLED: "neutral",
  EXPIRED: "neutral",
  LOADING: "info",
  CLOSED: "neutral",
  // warnings
  ON_HOLD: "warning",
  RECOUNT: "warning",
  PENDING_APPROVAL: "warning",
  PARTIAL: "warning",
  DELAYED: "serious",
  QUARANTINE: "warning",
  RECEIVED_QUARANTINE: "warning",
  MAINTENANCE: "warning",
  OPEN: "serious",
  NDR_OPEN: "serious",
  ESCALATED: "serious",
  EXCEPTION: "serious",
  DISPUTED: "serious",
  NO_SHOW: "serious",
  TIMEOUT: "serious",
  MISMATCH: "critical",
  // critical
  REJECTED: "critical",
  DAMAGED: "critical",
  INTERLOCKED: "critical",
  DEFECT_OPEN: "critical",
  RTO_INITIATED: "critical",
  FAILED: "critical",
  SHORT: "critical",
};

export function toneFor(status: string): Tone {
  return STATUS_TONE[status] ?? "neutral";
}

export function StatusBadge({
  status,
  tone,
  label,
  className,
}: {
  status: string;
  tone?: Tone;
  label?: string;
  className?: string;
}) {
  const t = tone ?? toneFor(status);
  const Icon = status === "REJECTED" || status === "FAILED" ? CircleXIcon : TONE_ICON[t];
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap ring-1 ring-inset",
        TONE_CLASS[t],
        className,
      )}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      {label ?? humanize(status)}
    </span>
  );
}
