/* NexusLogix field service worker (FR-LMD-001/002, NFR-REL-004).
 *
 * - Precaches the field app shells so /driver and /rf open in dead zones.
 * - Network-first for navigations, falling back to the last cached copy.
 * - Background Sync ("nx-sync"): replays the IndexedDB sync queue written by
 *   lib/client/offline-queue.ts, in UUIDv7 order, even with no page open.
 *
 * Production builds can swap this for Serwist (@serwist/turbopack) with the
 * same cache names and sync tag.
 */
const SHELL_CACHE = "nx-shell-v1";
const RUNTIME_CACHE = "nx-runtime-v1";
const SHELL = ["/driver", "/rf", "/offline"];
const DB_NAME = "nexuslogix-field";
const QUEUE = "sync_queue";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((c) => Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { credentials: "same-origin" })))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL_CACHE, RUNTIME_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // never cache API responses

  // Static build assets: cache-first.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(RUNTIME_CACHE).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
    return;
  }

  // Field app navigations: network-first, cache fallback.
  if (req.mode === "navigate" && (url.pathname.startsWith("/driver") || url.pathname.startsWith("/rf"))) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(() => caches.match(url.pathname).then((hit) => hit || caches.match("/offline"))),
    );
  }
});

function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(QUEUE)) db.createObjectStore(QUEUE, { keyPath: "id" });
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function store(db, mode) {
  return db.transaction(QUEUE, mode).objectStore(QUEUE);
}

async function replayQueue() {
  const db = await idb();
  const events = await new Promise((res, rej) => {
    const r = store(db, "readonly").getAll();
    r.onsuccess = () => res(r.result.sort((a, b) => (a.id < b.id ? -1 : 1)));
    r.onerror = () => rej(r.error);
  });
  if (!events.length) return;
  const resp = await fetch("/api/v1/last-mile/sync", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "Idempotency-Key": events[0].id },
    body: JSON.stringify({ events }),
  });
  if (!resp.ok) throw new Error("sync failed " + resp.status); // keep queue; browser retries with backoff
  const { results } = await resp.json();
  await new Promise((res, rej) => {
    const s = store(db, "readwrite");
    for (const r of results) if (r.ok || !r.retryable) s.delete(r.id);
    s.transaction.oncomplete = res;
    s.transaction.onerror = () => rej(s.transaction.error);
  });
  const clients = await self.clients.matchAll();
  clients.forEach((c) => c.postMessage({ type: "nx-sync-done", results }));
}

self.addEventListener("sync", (event) => {
  if (event.tag === "nx-sync") event.waitUntil(replayQueue());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "nx-flush") event.waitUntil(replayQueue().catch(() => {}));
});

// FR-ANA-003: Web Push (VAPID) alerts for field users.
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : { title: "NexusLogix", body: "New alert" };
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: "/icons/icon.svg", data: data.url }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  if (event.notification.data) event.waitUntil(self.clients.openWindow(event.notification.data));
});
