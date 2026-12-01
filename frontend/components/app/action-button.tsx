"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/auth/dal";

type Variant = "default" | "outline" | "secondary" | "ghost" | "destructive";

/**
 * Invokes a (bound) Server Action and surfaces its RFC 9457-style result.
 * When `reason` is set, collects a mandatory reason / reason code first.
 */
export function ActionButton({
  action,
  children,
  variant = "default",
  size = "sm",
  disabled,
  disabledReason,
  reason,
  confirm,
  className,
}: {
  action: (input?: string) => Promise<ActionResult<unknown>>;
  children: ReactNode;
  variant?: Variant;
  size?: "sm" | "default" | "lg";
  disabled?: boolean;
  disabledReason?: string;
  reason?: { title: string; description?: string; codes?: (string | { value: string; label: string })[]; freeText?: boolean };
  confirm?: { title: string; description: string };
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const opts = (reason?.codes ?? []).map((c) => (typeof c === "string" ? { value: c, label: c } : c));
  const [code, setCode] = useState(opts[0]?.value ?? "");
  const [text, setText] = useState("");

  function run(input?: string) {
    start(async () => {
      const r = await action(input);
      if (r.ok) {
        toast.add({ title: r.message ?? "Done", type: "success" });
        setOpen(false);
      } else {
        toast.add({ title: `${r.status} · ${r.title}`, description: r.detail, type: "error" });
      }
    });
  }

  const needsDialog = !!reason || !!confirm;
  const value = reason ? [reason.codes ? code : "", reason.freeText !== false ? text.trim() : ""].filter(Boolean).join(": ") : undefined;

  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={className}
        disabled={disabled || pending}
        title={disabled ? disabledReason : undefined}
        onClick={() => (needsDialog ? setOpen(true) : run())}
      >
        {pending ? "Working…" : children}
      </Button>
      {needsDialog && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{reason?.title ?? confirm?.title}</DialogTitle>
              <DialogDescription>{reason?.description ?? confirm?.description}</DialogDescription>
            </DialogHeader>
            {reason && (
              <div className="space-y-3">
                {reason.codes && (
                  <div className="space-y-1.5">
                    <Label htmlFor="reason-code">Reason code</Label>
                    <NativeSelect id="reason-code" value={code} onChange={(e) => setCode(e.target.value)} className="w-full">
                      {opts.map((c) => (
                        <NativeSelectOption key={c.value} value={c.value}>
                          {c.label}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                )}
                {reason.freeText !== false && (
                  <div className="space-y-1.5">
                    <Label htmlFor="reason-text">Note{reason.codes ? " (optional)" : ""}</Label>
                    <Textarea id="reason-text" value={text} onChange={(e) => setText(e.target.value)} rows={3} />
                  </div>
                )}
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                variant={variant === "destructive" ? "destructive" : "default"}
                disabled={pending || (!!reason && !value)}
                onClick={() => run(value)}
              >
                {pending ? "Working…" : "Confirm"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
