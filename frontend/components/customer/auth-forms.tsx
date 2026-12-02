"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { signInAction, signUpAction, type AuthFormState } from "@/app/actions/customer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";

function FieldError({ errors }: { errors?: string[] }) {
  return errors?.length ? <p className="text-xs text-status-critical">{errors[0]}</p> : null;
}

function PasswordInput({ id, name, autoComplete, invalid }: { id: string; name: string; autoComplete: string; invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} name={name} type={show ? "text" : "password"} autoComplete={autoComplete} required minLength={name === "current" ? 1 : 12} aria-invalid={invalid || undefined} className="pr-10" />
      <button type="button" onClick={() => setShow(!show)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label={show ? "Hide password" : "Show password"}>
        {show ? <EyeOffIcon className="size-4" aria-hidden /> : <EyeIcon className="size-4" aria-hidden />}
      </button>
    </div>
  );
}

export function SignInForm({ demo }: { demo: { email: string; password: string } }) {
  const next = useSearchParams().get("next") ?? "";
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signInAction, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.email ?? ""} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <PasswordInput id="password" name="password" autoComplete="current-password" />
      </div>
      {state?.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        New here?{" "}
        <Link href={`/customer/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
      <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
        Demo account: <span className="font-mono">{demo.email}</span> / <span className="font-mono">{demo.password}</span>
      </p>
    </form>
  );
}

export function SignUpForm() {
  const next = useSearchParams().get("next") ?? "";
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signUpAction, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="space-y-1.5">
        <Label htmlFor="name">Full name</Label>
        <Input id="name" name="name" autoComplete="name" required aria-invalid={!!fe.name || undefined} />
        <FieldError errors={fe.name} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.email ?? ""} aria-invalid={!!fe.email || undefined} />
        <FieldError errors={fe.email} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="phone">Mobile number</Label>
        <Input id="phone" name="phone" type="tel" autoComplete="tel" required placeholder="+91 98xxx xxxxx" aria-invalid={!!fe.phone || undefined} />
        <FieldError errors={fe.phone} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <PasswordInput id="password" name="password" autoComplete="new-password" invalid={!!fe.password} />
        {fe.password ? <FieldError errors={fe.password} /> : <p className="text-xs text-muted-foreground">At least 12 characters. A short phrase works well.</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm">Confirm password</Label>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" invalid={!!fe.confirm} />
        <FieldError errors={fe.confirm} />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <Checkbox name="terms" value="on" className="mt-0.5" />
        <span>I agree to the shipping terms and the list of prohibited items.</span>
      </label>
      <FieldError errors={fe.terms} />
      {state?.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href={`/customer/login${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
