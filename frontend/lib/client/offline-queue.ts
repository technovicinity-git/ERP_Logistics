"use client";

/**
 * Offline-first persistence for field PWAs (FR-LMD-001/002, UI-004, NFR-REL-004).
 * IndexedDB is the active field store; the server is synchronised by an ordered
 * queue keyed by client-generated UUIDv7 (time-ordered ⇒ causal replay order).
 * The same DB/store names are used by public/sw.js for Background Sync.
 */

export const DB_NAME = "nexuslogix-field";
const DB_VERSION = 1;
export const QUEUE = "sync_queue";
const KV = "kv";

export type QueuedEvent = {
  id: string; // UUIDv7, also the Idempotency-Key
  type: "ARRIVED" | "POD_CAPTURED" | "COD_COLLECTED" | "NDR_LOGGED" | "DVIR_SUBMITTED" | "PICK_CONFIRMED";
  stopId?: string;
  payload: Record<string, unknown>;
  deviceAt: string;
  attempts: number;
  lastError?: string;
};

/** RFC 9562 UUIDv7: 48-bit unix ms timestamp + version/variant + random. */
export function uuidv7(): string {
  const ms = BigInt(Date.now());
  const rand = crypto.getRandomValues(new Uint8Array(10));
  const b = new Uint8Array(16);
  for (let i = 0; i < 6; i++) b[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  b.set(rand, 6);
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(QUEUE)) db.createObjectStore(QUEUE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const r = fn(t.objectStore(store));
    t.oncomplete = () => resolve(r ? (r as IDBRequest<T>).result : undefined);
    t.onerror = () => reject(t.error);
  });
}

const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}
export function subscribeQueue(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function kvSet(key: string, value: unknown) {
  await tx(KV, "readwrite", (s) => s.put(value, key));
}
export async function kvGet<T>(key: string): Promise<T | undefined> {
  return tx<T>(KV, "readonly", (s) => s.get(key) as IDBRequest<T>);
}

export async function enqueue(e: Omit<QueuedEvent, "id" | "attempts" | "deviceAt">): Promise<QueuedEvent> {
  const ev: QueuedEvent = { ...e, id: uuidv7(), attempts: 0, deviceAt: new Date().toISOString() };
  await tx(QUEUE, "readwrite", (s) => s.put(ev));
  emit();
  // Ask the service worker for a Background Sync; fall back to an immediate flush attempt.
  try {
    const reg = await navigator.serviceWorker?.ready;
    await (reg as unknown as { sync?: { register(tag: string): Promise<void> } })?.sync?.register("nx-sync");
  } catch {}
  if (navigator.onLine) void flushQueue();
  return ev;
}

export async function listQueue(): Promise<QueuedEvent[]> {
  const all = (await tx<QueuedEvent[]>(QUEUE, "readonly", (s) => s.getAll() as IDBRequest<QueuedEvent[]>)) ?? [];
  return all.sort((a, b) => a.id.localeCompare(b.id));
}

let flushing: Promise<FlushResult> | null = null;
export type FlushResult = { sent: number; failed: number; results: { id: string; ok: boolean; detail?: string }[] };

/** Replays the queue in UUIDv7 order. Stops at the first transport failure to preserve causality. */
export function flushQueue(): Promise<FlushResult> {
  flushing ??= (async () => {
    const out: FlushResult = { sent: 0, failed: 0, results: [] };
    try {
      const events = await listQueue();
      if (!events.length) return out;
      const res = await fetch("/api/v1/last-mile/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": events[0].id },
        credentials: "same-origin",
        body: JSON.stringify({ events }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { results: { id: string; ok: boolean; retryable?: boolean; detail?: string }[] };
      for (const r of body.results) {
        out.results.push(r);
        if (r.ok || !r.retryable) {
          await tx(QUEUE, "readwrite", (s) => s.delete(r.id));
          if (r.ok) out.sent++;
          else out.failed++;
        }
      }
    } catch (err) {
      const events = await listQueue();
      await tx(QUEUE, "readwrite", (s) => {
        for (const e of events) s.put({ ...e, attempts: e.attempts + 1, lastError: (err as Error).message });
      });
    } finally {
      emit();
    }
    return out;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Compress a camera photo to ≤1280px JPEG before queueing (keeps the queue small). */
export async function compressImage(file: File, max = 1280, quality = 0.7): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}
