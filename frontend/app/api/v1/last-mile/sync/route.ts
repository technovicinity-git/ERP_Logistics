import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser, hasCap } from "@/lib/auth/dal";
import { applyEvents } from "@/lib/data/lmd-sync";

/**
 * POST /api/v1/last-mile/sync — ordered offline batch replay (FR-LMD-002, INT-API-002).
 * A Route Handler (not a Server Action) so the Service Worker's Background Sync
 * can call it without a page. Authenticates via the session cookie and the DAL
 * (never trusts proxy.ts). Errors use RFC 9457 problem+json.
 */

const eventSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(["ARRIVED", "POD_CAPTURED", "COD_COLLECTED", "NDR_LOGGED", "DVIR_SUBMITTED"]),
  stopId: z.string().optional(),
  payload: z.record(z.string(), z.unknown()),
  deviceAt: z.string(),
});
const bodySchema = z.object({ events: z.array(eventSchema).min(1).max(500) });

function problemJson(status: number, title: string, detail: string) {
  return NextResponse.json({ type: "about:blank", title, status, detail }, { status, headers: { "Content-Type": "application/problem+json" } });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return problemJson(401, "Unauthorized", "Session expired. Sign in again to sync.");
  if (!hasCap(user, "lmd.execute_stop") && !hasCap(user, "fleet.submit_dvir")) return problemJson(403, "Forbidden", "Your role can't sync field events.");

  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 2 * 1024 * 1024) return problemJson(413, "Payload too large", "Max 2 MB per batch (SEC-004). Sync more often.");

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return problemJson(400, "Bad request", "Body must be JSON.");
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return problemJson(422, "Validation failed", parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));

  const results = applyEvents(user, parsed.data.events);
  return NextResponse.json({ results });
}
