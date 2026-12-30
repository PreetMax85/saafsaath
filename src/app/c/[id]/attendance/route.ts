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
  const lines = [["Name", "Crew", "Came", "Arrived", "Left", "Minutes", "Checked in by"],
    ...list.rows.map((r) => [r.name, r.crew, r.came ? "Yes" : "No", at(r.in), at(r.out), r.minutes ?? "", r.how])];
  // The leading mark tells Excel the file is UTF-8, so names in Marathi and Hindi survive.
  return new Response("\uFEFF" + lines.map((l) => l.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="attendance.csv"', "Cache-Control": "private, no-store" },
  });
}
