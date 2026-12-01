"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2Icon, ClipboardCheckIcon, PackageSearchIcon, ScanBarcodeIcon } from "lucide-react";
import { useOffline } from "next/offline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { confirmPickAction, submitCountAction } from "@/app/actions/wms";
import { scanError, scanOk } from "@/lib/client/scan-feedback";

export type RfTask = { id: string; wave: string; bin: string; sku: string; skuName: string; gtin: string; lotNo: string; qty: number; status: string };
export type RfCount = { id: string; bin: string; sku: string; skuName: string; lotNo: string; status: string };

export function RfApp({ tasks, counts, canPick, canCount }: { tasks: RfTask[]; counts: RfCount[]; canPick: boolean; canCount: boolean }) {
  const [mode, setMode] = useState<"pick" | "count">(canPick ? "pick" : "count");
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {canPick && (
          <Button size="lg" className="h-14 text-base" variant={mode === "pick" ? "default" : "outline"} onClick={() => setMode("pick")}>
            <PackageSearchIcon aria-hidden /> Pick
          </Button>
        )}
        {canCount && (
          <Button size="lg" className="h-14 text-base" variant={mode === "count" ? "default" : "outline"} onClick={() => setMode("count")}>
            <ClipboardCheckIcon aria-hidden /> Count
          </Button>
        )}
      </div>
      {mode === "pick" ? <PickFlow tasks={tasks} /> : <CountFlow counts={counts} />}
    </div>
  );
}

function PickFlow({ tasks }: { tasks: RfTask[] }) {
  const open = tasks.filter((t) => t.status === "OPEN");
  const [done, setDone] = useState<Set<string>>(new Set());
  const queue = open.filter((t) => !done.has(t.id));
  const task = queue[0];
  const [step, setStep] = useState<"bin" | "item">("bin");
  const [value, setValue] = useState("");
  const [binScan, setBinScan] = useState("");
  const [pending, start] = useTransition();
  const offline = useOffline();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), [step, task?.id]);

  if (!task) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border p-8 text-center">
        <CheckCircle2Icon className="size-10 text-status-good" aria-hidden />
        <p className="text-lg font-semibold">No open pick tasks</p>
        <p className="text-sm text-muted-foreground">Wave complete for your zones.</p>
      </div>
    );
  }

  function submit() {
    const v = value.trim();
    if (!v) return;
    if (step === "bin") {
      if (v.toUpperCase() !== task.bin.toUpperCase()) {
        scanError();
        toast.add({ title: "Wrong bin", description: `Go to ${task.bin}`, type: "error" });
        setValue("");
        return;
      }
      scanOk();
      setBinScan(v);
      setStep("item");
      setValue("");
      return;
    }
    start(async () => {
      const r = await confirmPickAction({ taskId: task.id, binScan, itemScan: v });
      setValue("");
      if (!r.ok) {
        scanError();
        toast.add({ title: r.title, description: r.detail, type: "error" });
        return;
      }
      scanOk();
      toast.add({ title: r.message ?? "Picked", type: "success" });
      setDone(new Set(done).add(task.id));
      setStep("bin");
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {task.wave} · task {open.length - queue.length + 1} of {open.length} · aisle sequence
      </p>
      <div className="space-y-1 rounded-xl border-2 border-primary/40 p-4">
        <p className="text-sm text-muted-foreground">{step === "bin" ? "Go to bin" : "Pick"}</p>
        <p className="font-mono text-3xl font-bold tracking-tight">{step === "bin" ? task.bin : `${task.qty} ×`}</p>
        <p className="text-lg font-medium">{task.skuName}</p>
        <p className="font-mono text-sm text-muted-foreground">{task.sku} · lot {task.lotNo}</p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-2"
      >
        <label htmlFor="rf-scan" className="flex items-center gap-2 text-sm font-medium">
          <ScanBarcodeIcon className="size-4" aria-hidden /> {step === "bin" ? "Scan bin label" : "Scan item (GS1-128)"}
        </label>
        <Input id="rf-scan" ref={inputRef} value={value} onChange={(e) => setValue(e.target.value)} className="h-14 font-mono text-lg" autoComplete="off" inputMode="none" />
        <Button type="submit" size="lg" className="h-14 w-full text-base" disabled={pending || offline}>
          {offline ? "Offline: scans need Wi-Fi" : step === "bin" ? "Confirm bin" : "Confirm pick"}
        </Button>
      </form>
      <details className="rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer text-muted-foreground">Demo scan values</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setValue(task.bin)}>Bin {task.bin}</Button>
          <Button type="button" variant="outline" onClick={() => setValue(`(01)${task.gtin}(10)${task.lotNo}`)}>Correct item + lot</Button>
          <Button type="button" variant="outline" onClick={() => setValue(`(01)${task.gtin}(10)WRONGLOT`)}>Wrong lot</Button>
        </div>
      </details>
    </div>
  );
}

function CountFlow({ counts }: { counts: RfCount[] }) {
  const open = counts.filter((c) => ["SCHEDULED", "RECOUNT"].includes(c.status));
  const [idx, setIdx] = useState(0);
  const [qty, setQty] = useState("");
  const [pending, start] = useTransition();
  const c = open[idx];
  if (!c) return <p className="rounded-xl border p-8 text-center text-muted-foreground">No count tasks assigned.</p>;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await submitCountAction(c.id, qty);
          setQty("");
          if (!r.ok) {
            scanError();
            toast.add({ title: r.title, description: r.detail, type: "error" });
            return;
          }
          if (r.message?.startsWith("Count matches")) scanOk();
          else scanError();
          toast.add({ title: r.message ?? "Saved", type: r.message?.startsWith("Count matches") ? "success" : "warning" });
          setIdx(idx + 1);
        });
      }}
    >
      <div className="space-y-1 rounded-xl border-2 border-primary/40 p-4">
        <p className="text-sm text-muted-foreground">{c.status === "RECOUNT" ? "Blind recount" : "Blind count"} · {idx + 1} of {open.length}</p>
        <p className="font-mono text-3xl font-bold">{c.bin}</p>
        <p className="text-lg font-medium">{c.skuName}</p>
        <p className="font-mono text-sm text-muted-foreground">{c.sku} · lot {c.lotNo}</p>
        <p className="pt-1 text-xs text-muted-foreground">Book quantity is hidden (FR-WMS-011).</p>
      </div>
      <Input value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Units counted" className="h-14 text-center text-2xl" aria-label="Units counted" />
      <Button type="submit" size="lg" className="h-14 w-full text-base" disabled={pending || qty === ""}>Submit count</Button>
    </form>
  );
}
