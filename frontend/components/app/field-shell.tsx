import type { ReactNode } from "react";
import Link from "next/link";
import { TruckIcon } from "lucide-react";
import { SyncStatus } from "./sync-status";
import { ServiceWorkerRegister } from "./sw-register";

/** Mobile/handheld chrome for field PWAs: big touch targets (UI-002) + sync transparency (UI-004). */
export function FieldShell({ title, subtitle, children, backHref }: { title: string; subtitle?: string; children: ReactNode; backHref?: string }) {
  return (
    <div className="pwa-surface mx-auto flex min-h-svh w-full max-w-xl flex-col text-base">
      <ServiceWorkerRegister />
      <header className="sticky top-0 z-20 space-y-2 border-b bg-background/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <Link href={backHref ?? "/dashboard"} className="flex items-center gap-2 font-semibold">
            <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
              <TruckIcon className="size-5" aria-hidden />
            </span>
            <div className="leading-tight">
              <h1 className="text-base font-semibold">{title}</h1>
              {subtitle && <p className="text-xs font-normal text-muted-foreground">{subtitle}</p>}
            </div>
          </Link>
        </div>
        <SyncStatus />
      </header>
      <main className="flex-1 px-4 py-4">{children}</main>
    </div>
  );
}
