"use client";

import { useTransition } from "react";
import { CheckIcon, ChevronsUpDownIcon, LogOutIcon, MoonIcon, ShieldCheckIcon, SunIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { toast } from "@/components/ui/toast";
import { logoutAction, switchRoleAction } from "@/app/actions/auth";
import type { RoleSlug } from "@/lib/rbac/model";

export type UserMenuProps = {
  name: string;
  email: string;
  activeRole: RoleSlug;
  roles: { slug: RoleSlug; name: string; conflict: string | null }[];
  activeRoleName: string;
  mfaVerified: boolean;
};

function toggleTheme() {
  const dark = !document.documentElement.classList.contains("dark");
  document.documentElement.classList.toggle("dark", dark);
  try {
    localStorage.setItem("nx-theme", dark ? "dark" : "light");
  } catch {}
}

export function UserMenu(p: UserMenuProps) {
  const [pending, start] = useTransition();
  const initials = p.name
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2);

  function switchTo(role: RoleSlug) {
    start(async () => {
      const r = await switchRoleAction(role);
      if (!r.ok) toast.add({ title: "Role switch blocked", description: r.error, type: "error" });
      else toast.add({ title: "Active role changed", description: "Permissions refreshed for this session (DSD).", type: "success" });
    });
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent" />}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">
              {initials}
            </span>
            <span className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{p.name}</span>
              <span className="truncate text-xs text-muted-foreground">{p.activeRoleName}</span>
            </span>
            <ChevronsUpDownIcon className="ml-auto size-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="min-w-64">
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                <span className="block font-medium text-foreground">{p.name}</span>
                <span className="block text-xs font-normal">{p.email}</span>
                {p.mfaVerified && (
                  <span className="mt-1 inline-flex items-center gap-1 text-xs font-normal text-status-good-text">
                    <ShieldCheckIcon className="size-3" aria-hidden /> MFA verified
                  </span>
                )}
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            {p.roles.length > 1 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Active role (one per session)</DropdownMenuLabel>
                  {p.roles.map((r) => (
                    <DropdownMenuItem key={r.slug} disabled={pending || r.slug === p.activeRole} onClick={() => switchTo(r.slug)}>
                      {r.slug === p.activeRole ? <CheckIcon aria-hidden /> : <span className="size-4" />}
                      <span className="flex flex-col">
                        <span>{r.name}</span>
                        {r.conflict && r.slug !== p.activeRole && (
                          <span className="text-xs text-muted-foreground">Deactivates current role · {r.conflict}</span>
                        )}
                      </span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={toggleTheme}>
              <SunIcon className="hidden dark:block" aria-hidden />
              <MoonIcon className="dark:hidden" aria-hidden />
              Toggle light / dark
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => start(() => logoutAction())}>
              <LogOutIcon aria-hidden />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
