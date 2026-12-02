import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { CustomerHeader } from "@/components/customer/customer-header";
import { requireCustomer } from "@/lib/customer/dal";

/** Customer portal shell. The session read sits inside <Suspense> (Cache Components rule). */
export default function CustomerPortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PortalFallback />}>
      <Portal>{children}</Portal>
    </Suspense>
  );
}

async function Portal({ children }: { children: React.ReactNode }) {
  const me = await requireCustomer();
  return (
    <div className="flex min-h-svh flex-col">
      <CustomerHeader name={me.name} email={me.email} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:py-8">
        <Suspense fallback={<ContentFallback />}>{children}</Suspense>
      </main>
      <footer className="border-t py-4 text-center text-xs text-muted-foreground">NexusLogix Send · Need help? Call 1800-000-0000 (demo)</footer>
    </div>
  );
}

function ContentFallback() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-24" />
      <Skeleton className="h-64" />
    </div>
  );
}

function PortalFallback() {
  return (
    <div className="flex min-h-svh flex-col">
      <div className="h-14 border-b" />
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <ContentFallback />
      </div>
    </div>
  );
}
