import { NextResponse } from "next/server";
import { buildDemoDataset } from "@/lib/data/store";

/**
 * DEV ONLY: GET /api/dev/demo-data returns a freshly generated demo dataset.
 * Regenerate the bundled file with:
 *   curl -s http://localhost:3000/api/dev/demo-data > data/demo-data.json
 * Disabled (404) in production builds.
 */
export async function GET() {
  if (process.env.NODE_ENV !== "development") return new NextResponse("Not found", { status: 404 });
  const { idempotency: _ignored, ...data } = buildDemoDataset();
  void _ignored;
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
