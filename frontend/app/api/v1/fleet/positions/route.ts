import { NextResponse } from "next/server";
import { getCurrentUser, hasCap } from "@/lib/auth/dal";
import { listVehicles } from "@/lib/data/repo";

/**
 * GET /api/v1/fleet/positions — hot `vehicle_latest_state` snapshot (FR-FLT-004),
 * filtered by RBAC scope (FR-ANA-002). Production pushes the same payload over
 * wss://…/ws/v1/fleet (first-message auth, Origin allowlist, per-message RBAC —
 * INT-API-003); the map polls this endpoint as a dependency-free stand-in.
 * Moving vehicles get a deterministic time-based drift to simulate telemetry.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ title: "Unauthorized", status: 401 }, { status: 401 });
  if (!hasCap(user, "fleet.view") && !hasCap(user, "ana.view")) return NextResponse.json({ title: "Forbidden", status: 403 }, { status: 403 });
  const t = Date.now() / 1000;
  const vehicles = listVehicles(user).map((v, i) => {
    const moving = v.status === "ON_ROUTE";
    const phase = t / 45 + i;
    return {
      id: v.id,
      plate: v.plate,
      status: v.status,
      lat: moving ? v.lat + Math.sin(phase) * 0.004 : v.lat,
      lng: moving ? v.lng + Math.cos(phase) * 0.004 : v.lng,
      heading: moving ? Math.round(((phase * 180) / Math.PI + 90) % 360) : v.heading,
      speedKph: moving ? Math.max(0, Math.round(v.speedKph + Math.sin(phase * 3) * 8)) : 0,
      tempC: v.tempC,
      setpointC: v.setpointC,
      at: new Date().toISOString(),
    };
  });
  return NextResponse.json({ vehicles }, { headers: { "Cache-Control": "no-store" } });
}
