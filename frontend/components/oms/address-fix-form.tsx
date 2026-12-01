"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { fixAddressAction } from "@/app/actions/orders";

export function AddressFixForm({ orderId, line1, city, postcode }: { orderId: string; line1: string; city: string; postcode: string }) {
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-2 sm:grid-cols-[1fr_8rem_7rem_auto] sm:items-end"
      action={(fd) =>
        start(async () => {
          const r = await fixAddressAction(orderId, fd);
          toast.add(r.ok ? { title: r.message ?? "Saved", type: "success" } : { title: r.title, description: r.detail, type: "error" });
        })
      }
    >
      <div className="space-y-1">
        <Label htmlFor={`l1-${orderId}`}>Street address</Label>
        <Input id={`l1-${orderId}`} name="line1" defaultValue={line1} required />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`c-${orderId}`}>City</Label>
        <Input id={`c-${orderId}`} name="city" defaultValue={city} required />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`p-${orderId}`}>PIN</Label>
        <Input id={`p-${orderId}`} name="postcode" defaultValue={postcode} inputMode="numeric" pattern="\d{6}" required />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Geocoding…" : "Re-geocode"}
      </Button>
    </form>
  );
}
