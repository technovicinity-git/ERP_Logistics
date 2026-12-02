import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { readCustomerSession } from "./session";
import { db } from "@/lib/data/store";

export type CurrentCustomer = { id: string; name: string; email: string; phone: string };

/** Customer DAL: every portal page and action resolves the customer here. */
export const getCurrentCustomer = cache(async (): Promise<CurrentCustomer | null> => {
  const claims = await readCustomerSession();
  if (!claims) return null;
  const c = db().customers.find((x) => x.id === claims.cid);
  // Deleted / unknown accounts fail closed.
  if (!c) return null;
  return { id: c.id, name: c.name, email: c.email, phone: c.phone };
});

export async function requireCustomer(): Promise<CurrentCustomer> {
  const c = await getCurrentCustomer();
  if (!c) redirect("/customer/login");
  return c;
}
