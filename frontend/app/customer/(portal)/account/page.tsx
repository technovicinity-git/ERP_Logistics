import type { Metadata } from "next";
import { requireCustomer } from "@/lib/customer/dal";
import { PasswordForm, ProfileForm } from "@/components/customer/account-forms";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const me = await requireCustomer();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Account settings</h1>
        <p className="text-sm text-muted-foreground">Your details are used to fill in pickup addresses and for delivery updates.</p>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="space-y-4 rounded-xl border p-4 sm:p-6">
          <h2 className="font-semibold">Profile</h2>
          <ProfileForm name={me.name} phone={me.phone} email={me.email} />
        </section>
        <section className="space-y-4 rounded-xl border p-4 sm:p-6">
          <h2 className="font-semibold">Password</h2>
          <PasswordForm />
        </section>
      </div>
    </div>
  );
}
