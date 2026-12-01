"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import { requestJitAction } from "@/app/actions/rbac";

export function JitRequestForm({ roles }: { roles: { slug: string; name: string }[] }) {
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3 md:grid-cols-[1fr_8rem]"
      action={(fd) =>
        start(async () => {
          const r = await requestJitAction(fd);
          toast.add(r.ok ? { title: r.message ?? "Requested", type: "success" } : { title: r.title, description: r.detail, type: "error" });
        })
      }
    >
      <div className="space-y-1">
        <Label htmlFor="jit-role">Elevate to role</Label>
        <NativeSelect id="jit-role" name="role" className="w-full">
          {roles.map((r) => <NativeSelectOption key={r.slug} value={r.slug}>{r.name}</NativeSelectOption>)}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="jit-h">Hours (≤ 24)</Label>
        <Input id="jit-h" name="hours" type="number" min={1} max={24} defaultValue={4} />
      </div>
      <div className="space-y-1 md:col-span-2">
        <Label htmlFor="jit-j">Justification</Label>
        <Textarea id="jit-j" name="justification" rows={2} required minLength={15} placeholder="Ticket reference and reason" />
      </div>
      <Button type="submit" disabled={pending} className="md:w-fit">Request elevation</Button>
    </form>
  );
}
