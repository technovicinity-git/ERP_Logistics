import type { ReactNode } from "react";
import { LockIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtMoney } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function PageHeader({
  title,
  description,
  actions,
  reqs,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** SRS requirement IDs implemented on this page (traceability, §8.2). */
  reqs?: string[];
}) {
  return (
    <div className="flex flex-col gap-3 border-b px-4 py-4 sm:flex-row sm:items-end sm:justify-between md:px-6">
      <div className="min-w-0 space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>}
        {reqs && reqs.length > 0 && (
          <p className="flex flex-wrap gap-1 pt-0.5">
            {reqs.map((r) => (
              <span key={r} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                {r}
              </span>
            ))}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PageBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-4 p-4 md:gap-6 md:p-6", className)}>{children}</div>;
}

/** Field stripped by RoleFieldAccessMixin (anti-BOPLA): render a neutral marker, never the value. */
export function Restricted({ label = "Restricted" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="Hidden for your role (field-level RBAC)">
      <LockIcon className="size-3" aria-hidden />
      {label}
    </span>
  );
}

export function Money({ value, currency }: { value: string | undefined | null; currency?: string }) {
  if (value === undefined) return <Restricted />;
  return <span className="tabular-nums">{fmtMoney(value, currency)}</span>;
}

export function StatTile({
  label,
  value,
  sub,
  trend,
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  trend?: { delta: string; good: boolean };
  className?: string;
}) {
  return (
    <Card size="sm" className={className}>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums">{value}</CardTitle>
      </CardHeader>
      {(sub || trend) && (
        <CardContent className="flex items-center gap-2 text-xs text-muted-foreground">
          {trend && (
            <span className={cn("font-medium tabular-nums", trend.good ? "text-status-good-text" : "text-status-critical")}>
              {trend.good ? "▲" : "▼"} {trend.delta}
            </span>
          )}
          {sub}
        </CardContent>
      )}
    </Card>
  );
}

export function Section({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {actions && <div className="col-start-2 row-span-2 row-start-1 self-start justify-self-end">{actions}</div>}
      </CardHeader>
      <CardContent className="min-w-0">{children}</CardContent>
    </Card>
  );
}

export function TableScroll({ children }: { children: ReactNode }) {
  return <div className="-mx-(--card-spacing) overflow-x-auto px-(--card-spacing)">{children}</div>;
}

export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4 p-4 md:p-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-7 w-64" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}

export function KeyValue({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 py-10 text-center">
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}
