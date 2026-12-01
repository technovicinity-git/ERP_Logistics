import Link from "next/link";
import { ShieldXIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export default function Forbidden() {
  return (
    <main className="flex min-h-[60svh] flex-col items-center justify-center gap-3 p-6 text-center">
      <ShieldXIcon className="size-10 text-status-critical" aria-hidden />
      <h1 className="text-xl font-semibold">403 · Not permitted for your active role</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        Your current role doesn&apos;t include the permission this page needs. If you hold another role, switch to it from your
        profile menu, or ask a Tenant Admin for just-in-time access.
      </p>
      <Link href="/dashboard" className={buttonVariants({ variant: "outline" })}>
        Back to start
      </Link>
    </main>
  );
}
