"use client";

import { useActionState, useState } from "react";
import { KeyRoundIcon } from "lucide-react";
import { loginAction, type LoginState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";

type Persona = {
  id: string;
  name: string;
  title: string;
  persona: string;
  roles: string[];
};

export function LoginForm({ personas }: { personas: Persona[] }) {
  const [selected, setSelected] = useState(personas[1].id);
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  const current = personas.find((p) => p.id === selected)!;

  return (
    <form action={action} className="w-full max-w-md space-y-6">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Sign in</h2>
        <p className="text-sm text-muted-foreground">
          Choose a demo user. Password <code className="rounded bg-muted px-1 font-mono">nexus-demo-2026</code>.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="userId">Demo user</Label>
        <NativeSelect id="userId" name="userId" value={selected} onChange={(e) => setSelected(e.target.value)} className="w-full">
          {personas.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.persona} · {p.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <p className="text-xs text-muted-foreground">
          {current.title}
          {current.roles.length > 1 && ` · Roles: ${current.roles.join(", ")}`}
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" defaultValue="nexus-demo-2026" minLength={12} required />
      </div>

      {state.error && state.userId === selected && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}

      <Button type="submit" size="lg" disabled={pending} className="w-full">
        <KeyRoundIcon aria-hidden />
        {pending ? "Signing in…" : `Sign in as ${current.name}`}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Want to send a parcel?{" "}
        <a href="/customer/login" className="font-medium text-primary hover:underline">
          Customer sign in / sign up
        </a>
      </p>
    </form>
  );
}
