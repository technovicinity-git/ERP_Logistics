import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-[60svh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">404 · Not found</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        This record doesn&apos;t exist, or it&apos;s outside your data scope. Both return the same response, so record IDs can&apos;t be probed.
      </p>
      <Link href="/dashboard" className={buttonVariants({ variant: "outline" })}>
        Back to start
      </Link>
    </main>
  );
}
