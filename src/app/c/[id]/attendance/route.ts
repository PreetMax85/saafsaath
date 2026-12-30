import { getDb } from "@/db";
import { inputsInIndia } from "@/lib/format";
import { getViewer } from "@/server/auth";
import { attendance } from "@/server/cleanups";

/** Names are typed by other people, so nothing may start a formula when a spreadsheet opens the file. */
const cell = (v: string | number) => { const s = String(v); return `"${(typeof v === "string" && /^[\s]*[=+\-@\t\r]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; };
const at = (d: Date | null) => { if (!d) return ""; const x = inputsInIndia(d); return `${x.day} ${x.time}`; };

export async function GET(_: Request, { params }: RouteContext<"/c/[id]/attendance">) {
  const me = await getViewer();
  const list = me && await attendance(await getDb(), me, (await params).id);
  if (!list) return new Response("Not found", { status: 404 });
  const day = inputsInIndia(list.startsAt).day;
  const lines = [["Name", "Roll or ID number", "Crew", "Came", "Arrived", "Left", "Minutes", "Checked in by", "Cleanup", "Date", "Place"],
    ...list.rows.map((r) => [r.name, r.no, r.crew, r.came ? "Yes" : "No", at(r.in), at(r.out), r.minutes ?? "", r.how, list.title, day, list.place])];
  const file = `${list.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "cleanup"}-${day}-attendance.csv`;
  // The leading mark tells Excel the file is UTF-8, so names in Marathi and Hindi survive.
  return new Response("\uFEFF" + lines.map((l) => l.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "private, no-store" },
  });
}
