import { getDb } from "@/db";
import { hotspots } from "@/server/community";

export async function GET() {
  const rows = await hotspots(await getDb());
  const csv = ["area,approx_lat,approx_lng,times_cleaned,bags,first,latest", ...rows.map((r) => [r.area, r.lat, r.lng, r.times, r.bags, r.first.toISOString().slice(0, 10), r.last.toISOString().slice(0, 10)].join(","))].join("\r\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="saafsaath-hotspots.csv"' } });
}
