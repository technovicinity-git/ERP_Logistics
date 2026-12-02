import type { Metadata } from "next";
import { requireCustomer } from "@/lib/customer/dal";
import { listCustomerBookings } from "@/lib/customer/bookings";
import { SendWizard } from "@/components/customer/send-wizard";

export const metadata: Metadata = { title: "Send a parcel" };

export default async function SendParcelPage() {
  const me = await requireCustomer();
  // Recent recipients (deduplicated) for one-tap address fill.
  const seen = new Set<string>();
  const recent = listCustomerBookings(me.id)
    .map((x) => x.booking.recipient)
    .filter((r) => {
      const k = `${r.name}|${r.postcode}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 4);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Send a parcel</h1>
        <p className="text-sm text-muted-foreground">Five quick steps. Your price updates as you go.</p>
      </div>
      <SendWizard profile={{ name: me.name, phone: me.phone }} recentRecipients={recent} />
    </div>
  );
}
