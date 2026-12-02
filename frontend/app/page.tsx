import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BellRingIcon, MapPinnedIcon, PackageCheckIcon, PackagePlusIcon, TruckIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { TrackForm } from "@/components/public/track-form";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Track your order",
  description: "Track any NexusLogix order or parcel with your order, booking or tracking number.",
};

/** Public home page: order tracking for anyone, plus entry points for customers and staff. */
export default function Home() {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <TruckIcon className="size-4" aria-hidden />
            </span>
            NexusLogix
          </Link>
          <nav className="ml-auto flex min-w-0 items-center gap-1 text-sm" aria-label="Main">
            <Link href="/customer/send" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "hidden sm:inline-flex")}>
              Send a parcel
            </Link>
            <Link href="/customer/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              <span className="sm:hidden">Sign in</span>
              <span className="hidden sm:inline">Customer sign in</span>
            </Link>
            <Link href="/login" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Staff
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b bg-gradient-to-b from-primary/10 to-background">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:py-20">
            <div className="space-y-6 text-center lg:text-left">
              <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Where&apos;s my order?</h1>
              <p className="mx-auto max-w-xl text-muted-foreground sm:text-lg lg:mx-0">
                Enter your order number, parcel booking number or tracking code to see the latest status.
              </p>
              <TrackForm className="mx-auto max-w-xl text-left lg:mx-0" />
              <p className="text-xs text-muted-foreground">
                You&apos;ll find the number in your order confirmation SMS or email, or on the parcel label.
              </p>
            </div>
            <Image
              src="/images/hero-delivery.svg"
              alt="A NexusLogix delivery van loaded with parcels heading to its destination, with a phone showing the tracking steps"
              width={640}
              height={480}
              priority
              className="mx-auto h-auto w-full max-w-xl drop-shadow-sm"
            />
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-4 py-12 sm:grid-cols-3">
          {[
            { icon: MapPinnedIcon, title: "Live status", text: "See every step, from the warehouse to your door." },
            { icon: BellRingIcon, title: "Missed a delivery?", text: "We'll send you an SMS link to pick a new time." },
            { icon: PackageCheckIcon, title: "No sign-in needed", text: "Just your order number. Personal details are never shown." },
          ].map((f) => (
            <div key={f.title} className="space-y-2 rounded-xl border p-5">
              <f.icon className="size-5 text-primary" aria-hidden />
              <h2 className="font-medium">{f.title}</h2>
              <p className="text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16">
          <div className="grid items-center gap-6 overflow-hidden rounded-2xl bg-primary p-6 text-primary-foreground sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:p-8">
            <Image src="/images/parcel-send.svg" alt="" width={320} height={220} className="mx-auto h-auto w-48 sm:w-56" />
            <div className="text-center sm:text-left">
              <h2 className="text-xl font-semibold">Need to send something?</h2>
              <p className="text-sm text-primary-foreground/80">Book a doorstep pickup in a few minutes, and see the price before you confirm.</p>
            </div>
            <Link href="/customer/send" className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "justify-self-center")}>
              <PackagePlusIcon aria-hidden /> Send a parcel
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">NexusLogix · Help line 16XXX (demo)</footer>
    </div>
  );
}
