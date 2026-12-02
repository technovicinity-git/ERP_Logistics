import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/customer/auth-shell";
import { SignInForm } from "@/components/customer/auth-forms";
import { DEMO_CUSTOMER } from "@/lib/data/demo-customer";

export const metadata: Metadata = { title: "Sign in · Send a parcel" };

export default function CustomerLoginPage() {
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to book pickups and track your parcels.">
      <Suspense fallback={null}>
        <SignInForm demo={DEMO_CUSTOMER} />
      </Suspense>
    </AuthShell>
  );
}
