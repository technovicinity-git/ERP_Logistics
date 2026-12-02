"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOutIcon, PackageIcon, PackagePlusIcon, UserIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { signOutAction } from "@/app/actions/customer";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/customer", label: "My parcels" },
  { href: "/customer/send", label: "Send a parcel" },
  { href: "/customer/account", label: "Account" },
];

export function CustomerHeader({ name, email }: { name: string; email: string }) {
  const pathname = usePathname();
  const active = (href: string) => (href === "/customer" ? pathname === "/customer" || pathname.startsWith("/customer/parcels") : pathname.startsWith(href));
  const initials = name.split(" ").map((s) => s[0]).join("").slice(0, 2).toUpperCase();

  return (
    <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
        <Link href="/customer" className="flex items-center gap-2 font-semibold">
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <PackageIcon className="size-4" aria-hidden />
          </span>
          <span className="hidden sm:inline">NexusLogix Send</span>
        </Link>
        <nav className="flex items-center gap-1 overflow-x-auto" aria-label="Customer">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
              className={cn("rounded-md px-3 py-1.5 text-sm whitespace-nowrap hover:bg-muted", active(n.href) ? "bg-muted font-medium text-foreground" : "text-muted-foreground")}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/customer/send" className={cn(buttonVariants({ size: "sm" }), "hidden md:inline-flex")}>
            <PackagePlusIcon aria-hidden /> New shipment
          </Link>
          <ThemeToggle />
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="rounded-full" aria-label="Account menu" />}>
              <span className="grid size-8 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56">
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  <span className="block font-medium text-foreground">{name}</span>
                  <span className="block text-xs font-normal">{email}</span>
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href="/customer/account" />}>
                <UserIcon aria-hidden /> Account settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => signOutAction()}>
                <LogOutIcon aria-hidden /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
