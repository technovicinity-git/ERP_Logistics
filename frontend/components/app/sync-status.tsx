"use client";

import { useEffect, useState, useTransition } from "react";
import { RefreshCwIcon } from "lucide-react";
import { useOffline } from "next/offline";
import { Button } from "@/components/ui/button";
import { flushQueue, listQueue, subscribeQueue } from "@/lib/client/offline-queue";
import { ConnectivityBadge } from "./connectivity-badge";

/** UI-004: persistent connectivity badge + pending-mutation count + manual "Retry Sync Now". */
export function SyncStatus() {
  const [pending, setPending] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | undefined>();
  const [busy, start] = useTransition();
  const offline = useOffline();

  useEffect(() => {
    let alive = true;
    const load = () =>
      listQueue()
        .then((q) => {
          if (!alive) return;
          setPending(q.length);
          setLastError(q.find((e) => e.lastError)?.lastError);
        })
        .catch(() => alive && setPending(0));
    load();
    const unsub = subscribeQueue(load);
    const onOnline = () => void flushQueue();
    const onMsg = (e: MessageEvent) => e.data?.type === "nx-sync-done" && load();
    window.addEventListener("online", onOnline);
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => {
      alive = false;
      unsub();
      window.removeEventListener("online", onOnline);
      navigator.serviceWorker?.removeEventListener("message", onMsg);
    };
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ConnectivityBadge />
      <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums" aria-live="polite">
        {pending === null ? "…" : pending} pending sync
      </span>
      <Button variant="outline" size="sm" disabled={busy || !pending || offline} onClick={() => start(async () => void (await flushQueue()))} title={lastError ? `Last error: ${lastError}` : undefined}>
        <RefreshCwIcon className={busy ? "animate-spin" : ""} aria-hidden /> Retry sync now
      </Button>
    </div>
  );
}
