import "server-only";
import { buildSeed, type Db } from "./seed";

/**
 * In-memory demo store, persisted on globalThis so it survives HMR in dev.
 * Stands in for PostgreSQL behind the Django API; mutations here model the
 * server-side behaviour (state machines, ledgers, idempotency) the UI expects.
 */
const g = globalThis as unknown as { __nexuslogixDb?: Db };

export function db(): Db {
  if (!g.__nexuslogixDb) g.__nexuslogixDb = buildSeed();
  return g.__nexuslogixDb;
}

export function resetDb(): void {
  g.__nexuslogixDb = buildSeed();
}
