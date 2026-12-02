"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CopyIcon, PrinterIcon, XCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { cancelBookingAction } from "@/app/actions/customer";

export function CancelBookingButton({ bookingId, number }: { bookingId: string; number: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        <XCircleIcon aria-hidden /> Cancel booking
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel {number}?</DialogTitle>
            <DialogDescription>Free until the courier picks it up. You can&apos;t undo this.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Keep booking</Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await cancelBookingAction(bookingId);
                  if (r.ok) {
                    toast.add({ title: "Booking cancelled", type: "success" });
                    setOpen(false);
                    router.refresh();
                  } else toast.add({ title: "Couldn't cancel", description: r.error, type: "error" });
                })
              }
            >
              {pending ? "Cancelling…" : "Yes, cancel"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PrintLabelButton() {
  return (
    <Button variant="outline" onClick={() => window.print()}>
      <PrinterIcon aria-hidden /> Print label
    </Button>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          toast.add({ title: "Copied", description: value, type: "success" });
        } catch {
          toast.add({ title: "Copy failed", type: "error" });
        }
      }}
    >
      <CopyIcon aria-hidden />
    </Button>
  );
}
