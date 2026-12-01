import { Suspense } from "react";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { AppSidebar } from "@/components/app/app-sidebar";
import { UserMenu } from "@/components/app/user-menu";
import { ConnectivityBadge } from "@/components/app/connectivity-badge";
import { PageSkeleton } from "@/components/app/primitives";
import { requireUser } from "@/lib/auth/dal";
import { NAV } from "@/lib/nav";
import { ROLES, dsdConflict } from "@/lib/rbac/model";

/**
 * Console shell. The session read happens inside <Suspense> (Cache Components
 * rule: request-time APIs never block the static shell).
 */
export default function ConsoleLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const groups = NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => i.caps.some((c) => user.capabilities.includes(c))),
  })).filter((g) => g.items.length > 0);

  const roles = user.roles.map((slug) => ({
    slug,
    name: ROLES[slug].name,
    conflict: dsdConflict(user.activeRole, slug)?.name ?? null,
  }));

  return (
    <SidebarProvider>
      <AppSidebar
        groups={groups}
        footer={
          <UserMenu
            name={user.name}
            email={user.email}
            activeRole={user.activeRole}
            activeRoleName={user.activeRoleName}
            roles={roles}
            mfaVerified={user.mfaVerified}
          />
        }
      />
      <SidebarInset>
        <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur md:px-4">
          <SidebarTrigger aria-label="Toggle navigation" />
          <Separator orientation="vertical" className="h-4" />
          <span className="truncate text-sm text-muted-foreground">
            Acme 3PL <span className="hidden sm:inline">· tenant {user.scope.tenantId}</span>
          </span>
          <span className="ml-auto flex items-center gap-2">
            <span className="hidden rounded-md bg-muted px-2 py-1 font-mono text-[11px] text-muted-foreground lg:inline" title="Active role header sent to the API">
              X-Active-Role-Id: {user.activeRole}
            </span>
            <ConnectivityBadge />
          </span>
        </header>
        <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
      </SidebarInset>
    </SidebarProvider>
  );
}

function ShellFallback() {
  return (
    <div className="flex min-h-svh">
      <div className="hidden w-64 flex-col gap-3 border-r p-3 md:flex">
        <Skeleton className="h-8 w-40" />
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-7" />
        ))}
      </div>
      <div className="flex-1">
        <div className="h-12 border-b" />
        <PageSkeleton />
      </div>
    </div>
  );
}
