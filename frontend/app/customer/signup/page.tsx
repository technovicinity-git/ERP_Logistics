import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/customer/auth-shell";
import { SignUpForm } from "@/components/customer/auth-forms";

export const metadata: Metadata = { title: "Create account · Send a parcel" };

export default function CustomerSignupPage() {
  return (
    <AuthShell title="Create your account" subtitle="Takes a minute. Then book your first pickup.">
      <Suspense fallback={null}>
        <SignUpForm />
      </Suspense>
    </AuthShell>
  );
}
