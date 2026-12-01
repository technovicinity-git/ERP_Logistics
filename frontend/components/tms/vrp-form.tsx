"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import { runVrpAction } from "@/app/actions/tms";

export function VrpForm() {
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
      action={(fd) =>
        start(async () => {
          const r = await runVrpAction(fd);
          toast.add(r.ok ? { title: r.message ?? "Solved", type: "success" } : { title: r.title, description: r.detail, type: "error" });
        })
      }
    >
      <div className="space-y-1">
        <Label htmlFor="stops">Stops</Label>
        <Input id="stops" name="stops" type="number" defaultValue={500} min={2} max={5000} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="vehicles">Vehicles</Label>
        <Input id="vehicles" name="vehicles" type="number" defaultValue={40} min={1} max={500} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="volumeCap">Usable volume cap (%)</Label>
        <Input id="volumeCap" name="volumeCap" type="number" defaultValue={90} min={50} max={100} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="engine">OD matrix engine</Label>
        <NativeSelect id="engine" name="engine" defaultValue="VALHALLA" className="w-full">
          <NativeSelectOption value="VALHALLA">Valhalla (truck / hazmat)</NativeSelectOption>
          <NativeSelectOption value="OSRM">OSRM (courier, fast CH)</NativeSelectOption>
        </NativeSelect>
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Queued in Celery…" : "Run VRPTW"}</Button>
    </form>
  );
}
