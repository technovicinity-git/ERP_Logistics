"use client";

import { useActionState } from "react";
import { changePasswordAction, updateProfileAction, type AuthFormState } from "@/app/actions/customer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

function Err({ e }: { e?: string[] }) {
  return e?.length ? <p className="text-xs text-status-critical">{e[0]}</p> : null;
}

export function ProfileForm({ name, phone, email }: { name: string; phone: string; email: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(updateProfileAction, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" value={email} disabled readOnly />
        <p className="text-xs text-muted-foreground">Your email is your sign-in and can&apos;t be changed here.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="name">Full name</Label>
        <Input id="name" name="name" defaultValue={name} autoComplete="name" />
        <Err e={fe.name} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="phone">Mobile number</Label>
        <Input id="phone" name="phone" type="tel" defaultValue={phone} autoComplete="tel" />
        <Err e={fe.phone} />
      </div>
      {state?.saved && <p className="text-sm text-status-good-text" role="status">Profile saved.</p>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save profile"}</Button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(changePasswordAction, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="current">Current password</Label>
        <Input id="current" name="current" type="password" autoComplete="current-password" />
        <Err e={fe.current} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="new">New password</Label>
        <Input id="new" name="password" type="password" autoComplete="new-password" minLength={12} />
        <Err e={fe.password} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm">Confirm new password</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" />
        <Err e={fe.confirm} />
      </div>
      {state?.saved && <p className="text-sm text-status-good-text" role="status">Password updated.</p>}
      {state?.error && !state.fieldErrors && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" variant="outline" disabled={pending}>{pending ? "Updating…" : "Change password"}</Button>
    </form>
  );
}
