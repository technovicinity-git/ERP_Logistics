import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { CheckIcon, PackageSearchIcon, TruckIcon } from "lucide-react";
import { TrackForm } from "@/components/public/track-form";
import { When } from "@/components/app/when";
import { normaliseReference, resolveTracking } from "@/lib/tracking";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Track your order", robots: { index: false } };

/** Resolves /track?id=<order | booking | tracking | shipment number>. */
export default function TrackSearchPage({ searchParams }: PageProps<"/track">) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-3xl items-center px-4">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <TruckIcon className="size-4" aria-hidden />
            </span>
            NexusLogix tracking
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-8">
        <Suspense fallback={<p className="text-muted-foreground">Looking up your order…</p>}>
          <Result searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

// SEC-004: throttle public lookups per IP so order numbers can't be bulk-enumerated.
const hits = new Map<string, { n: number; reset: number }>();
async function overLimit(): Promise<boolean> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.reset < now) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    return false;
  }
  h.n += 1;
  return h.n > 30;
}

async function Result({ searchParams }: { searchParams: PageProps<"/track">["searchParams"] }) {
  const { id } = await searchParams;
  // Lookups read live data and the clock (rate limit), so they run at request time.
  await connection();
  const raw = typeof id === "string" ? id : "";
  const ref = normaliseReference(raw);

  if (!raw) {
    return (
      <Shell>
        <h1 className="text-2xl font-semibold">Track your order</h1>
        <TrackForm />
      </Shell>
    );
  }
  if (await overLimit()) {
    return (
      <Shell>
        <Message title="Too many lookups" text="Please wait a minute and try again." />
        <TrackForm defaultValue={raw} />
      </Shell>
    );
  }
  const result = ref ? resolveTracking(ref) : { kind: "not_found" as const };
  if (result.kind === "shipment") redirect(`/track/${result.trackingCode}`);

  if (result.kind === "not_found") {
    return (
      <Shell>
        <Message
          title={`We couldn't find "${raw.slice(0, 30)}"`}
          text="Check the number and try again. Order numbers look like SO-2648100, parcel bookings like NXP-260001, and tracking codes like NX9400000IN."
        />
        <TrackForm defaultValue={raw} />
      </Shell>
    );
  }

  const o = result.order;
  return (
    <Shell>
      <div className="space-y-1">
        <p className="font-mono text-sm text-muted-foreground">Order {o.number}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{o.headline}</h1>
        <p className="text-muted-foreground">{o.detail}</p>
        <p className="text-sm text-muted-foreground">
          Delivering to {o.city} · updated <When iso={o.updatedAt} />
        </p>
      </div>
      {o.stage !== "CANCELLED" && (
        <ol className="grid grid-cols-4 gap-2" aria-label="Order progress">
          {o.steps.map((s) => (
            <li key={s.label} className="space-y-2">
              <div className={cn("h-1.5 rounded-full", s.done ? "bg-primary" : "bg-muted")} />
              <p className={cn("flex items-center gap-1 text-xs sm:text-sm", s.done ? "font-medium" : "text-muted-foreground")}>
                {s.done && <CheckIcon className="size-3.5 text-primary" aria-hidden />}
                {s.label}
              </p>
            </li>
          ))}
        </ol>
      )}
      <div className="border-t pt-6">
        <p className="mb-2 text-sm font-medium">Track another order</p>
        <TrackForm size="default" />
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="space-y-6">{children}</div>;
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex gap-3 rounded-xl border p-4">
      <PackageSearchIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
      <div>
        <h1 className="font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}
