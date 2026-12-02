import type { ReactNode } from "react";
import Link from "next/link";
import { PackageIcon, ShieldCheckIcon, TruckIcon, MapPinnedIcon } from "lucide-react";
import { ThemeToggle } from "@/components/app/theme-toggle";

/** Split-screen frame for customer sign-in / sign-up. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="grid min-h-svh lg:grid-cols-2">
      <section className="hidden flex-col justify-between bg-primary p-10 text-primary-foreground lg:flex">
        <Link href="/customer" className="flex items-center gap-2 font-semibold">
          <span className="grid size-9 place-items-center rounded-lg bg-primary-foreground/15">
            <PackageIcon className="size-5" aria-hidden />
          </span>
          NexusLogix Send
        </Link>
        <div className="max-w-md space-y-6">
          <h2 className="text-3xl font-semibold tracking-tight">Ship a parcel in a few minutes.</h2>
          <ul className="space-y-4 text-primary-foreground/90">
            <li className="flex gap-3"><TruckIcon className="mt-0.5 size-5 shrink-0" aria-hidden /> Doorstep pickup, delivered by our own network.</li>
            <li className="flex gap-3"><MapPinnedIcon className="mt-0.5 size-5 shrink-0" aria-hidden /> Live tracking from pickup to delivery.</li>
            <li className="flex gap-3"><ShieldCheckIcon className="mt-0.5 size-5 shrink-0" aria-hidden /> Clear price up front, with optional transit cover.</li>
          </ul>
        </div>
        <p className="text-xs text-primary-foreground/70">Your password is stored securely hashed and never shared.</p>
      </section>
      <section className="relative flex items-center justify-center p-4 py-10 sm:p-10">
        <ThemeToggle className="absolute top-3 right-3" />
        <div className="w-full max-w-sm space-y-6">
          <Link href="/customer" className="flex items-center gap-2 font-semibold lg:hidden">
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <PackageIcon className="size-4" aria-hidden />
            </span>
            NexusLogix Send
          </Link>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}
