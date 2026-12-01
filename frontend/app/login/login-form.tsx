"use client";

import { useActionState, useState } from "react";
import { KeyRoundIcon, ShieldCheckIcon } from "lucide-react";
import { loginAction, type LoginState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

type Persona = {
  id: string;
  name: string;
  title: string;
  persona: string;
  interface: string;
  mfa: boolean;
  roles: string[];
};

export function LoginForm({ personas }: { personas: Persona[] }) {
  const [selected, setSelected] = useState(personas[1].id);
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, { step: "credentials" });
  const current = personas.find((p) => p.id === selected)!;
  const mfaStep = state.step === "mfa" && state.userId === selected;

  return (
    <form action={action} className="w-full max-w-3xl space-y-6">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Sign in</h2>
        <p className="text-sm text-muted-foreground">
          Choose a demo persona. Password <code className="rounded bg-muted px-1 font-mono">nexus-demo-2026</code>; roles marked MFA
          use the demo TOTP <code className="rounded bg-muted px-1 font-mono">246810</code>.
        </p>
      </div>

      <fieldset className="space-y-2">
        <legend className="sr-only">Persona</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {personas.map((p) => (
            <label
              key={p.id}
              className={cn(
                "flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 text-sm transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                selected === p.id ? "border-primary bg-primary/5" : "hover:bg-muted",
              )}
            >
              <input
                type="radio"
                name="userId"
                value={p.id}
                checked={selected === p.id}
                onChange={() => setSelected(p.id)}
                className="sr-only"
              />
              <span className="flex items-center justify-between gap-2 font-medium">
                {p.persona}
                {p.mfa && (
                  <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                    <ShieldCheckIcon className="size-3" aria-hidden /> MFA
                  </span>
                )}
              </span>
              <span className="text-muted-foreground">
                {p.name} · {p.interface}
              </span>
              {p.roles.length > 1 && <span className="text-xs text-muted-foreground">Roles: {p.roles.join(", ")}</span>}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input id="password" name="password" type="password" autoComplete="current-password" defaultValue="nexus-demo-2026" minLength={12} required />
        </div>
        {(mfaStep || current.mfa) && (
          <div className="space-y-1.5">
            <Label htmlFor="otp">Authenticator code {mfaStep ? "" : "(asked after password)"}</Label>
            <Input
              id="otp"
              name="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              placeholder="6-digit TOTP"
              disabled={!mfaStep}
              autoFocus={mfaStep}
            />
          </div>
        )}
      </div>

      {state.error && state.userId === selected && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}

      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">
        <KeyRoundIcon aria-hidden />
        {pending ? "Verifying…" : mfaStep ? "Verify and sign in" : `Sign in as ${current.name}`}
      </Button>
    </form>
  );
}
