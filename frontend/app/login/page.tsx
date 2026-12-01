import type { Metadata } from "next";
import { TruckIcon } from "lucide-react";
import { DEMO_USERS, ROLES } from "@/lib/rbac/model";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  const personas = DEMO_USERS.map((u) => ({
    id: u.id,
    name: u.name,
    title: u.title,
    persona: u.persona,
    interface: u.interface,
    mfa: ROLES[u.roles[0]].mfaRequired,
    roles: u.roles.map((r) => ROLES[r].name),
  }));

  return (
    <main className="grid min-h-svh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <section className="flex flex-col justify-between gap-8 bg-sidebar p-6 md:p-10">
        <div className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground">
            <TruckIcon className="size-4" aria-hidden />
          </span>
          <span className="font-semibold">NexusLogix</span>
        </div>
        <div className="max-w-md space-y-3">
          <h1 className="text-2xl font-semibold tracking-tight">Enterprise logistics execution</h1>
          <p className="text-sm text-muted-foreground">
            Orders, warehouses, transport, last-mile, fleet, returns and finance in one platform. What you see depends on your
            role, and the server checks every action again.
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          Demo environment · SRS-LOG-2026-001 v1.0. Sessions are held in HttpOnly cookies; tokens never touch browser storage.
        </p>
      </section>
      <section className="flex items-start justify-center p-4 md:p-10">
        <LoginForm personas={personas} />
      </section>
    </main>
  );
}
