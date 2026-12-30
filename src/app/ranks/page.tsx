import { PageHead } from "@/components/page-head";
import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { Avatar } from "@/components/avatar";
import { ReportButton } from "@/components/ui";
import { RULES } from "@/domain/points";
import { plural } from "@/lib/format";
import { getViewer } from "@/server/auth";
import { leaderboard, monthStart, type Board } from "@/server/community";

export const metadata: Metadata = { title: "Rankings" };
const boards: [Board, string][] = [["people", "People"], ["crews", "Crews"], ["areas", "Areas"]];

export default async function Ranks({ searchParams }: PageProps<"/ranks">) {
  const q = await searchParams;
  const board = boards.find(([b]) => b === q.by)?.[0] ?? "people";
  const all = q.time === "all";
  const me = await getViewer();
  const found = await leaderboard(await getDb(), board, all ? null : monthStart());
  // Logged-out visitors get first names only, like everywhere else.
  const rows = me || board !== "people" ? found : found.map((r) => ({ ...r, name: r.name.split(" ")[0] }));
  const href = (b: Board, t: boolean) => `/ranks?by=${b}${t ? "&time=all" : ""}`;
  return (
    <>
    <PageHead title="Rankings">Only verified cleanups count: two or more people checked in, with before and after photos.</PageHead>
    <div className="mx-auto max-w-2xl px-4 py-6">
      <div className="mb-5 flex flex-wrap gap-2">
        {boards.map(([b, l]) => <Link key={b} href={href(b, all)} aria-current={b === board ? "page" : undefined} className={`chip ${b === board ? "chip-on" : ""}`}>{l}</Link>)}
        <span className="mx-1 hidden w-px bg-line sm:block" aria-hidden />
        {([["This month", false], ["All time", true]] as const).map(([l, t]) => <Link key={l} href={href(board, t)} aria-current={t === all ? "true" : undefined} className={`chip ${t === all ? "chip-on" : ""}`}>{l}</Link>)}
      </div>
      {rows.length === 0 ? <div className="card p-6"><h2>{all ? "No verified cleanups yet" : "This month is wide open"}</h2><p className="mb-4 mt-1">Clean with one other person and you&apos;re on the board.</p><Link className="btn btn-go" href="/">Find a cleanup</Link></div> : (
        <ol className="card divide-y divide-line">
          {rows.map((r, i) => {
            const rank = rows.findIndex((x) => x.points === r.points) + 1;
            return (
              <li key={me ? r.id : i} className={`flex items-center gap-3 px-3 py-3 ${r.id === me?.id ? "bg-vis-soft" : ""}`}>
                <span className={`num grid size-10 shrink-0 place-items-center rounded-full pt-1 text-xl ${rank <= 3 ? "bg-vis" : "text-mute"}`}>{rank}</span>
                {board === "people" && <Avatar name={r.name} face={r.face} />}
                <span className="min-w-0 flex-1">{board === "people" ? me ? <Link href={`/u/${r.id}`} className="font-semibold hover:underline">{r.name}</Link> : <span className="font-semibold">{r.name}</span> : <span className="font-semibold">{r.name}</span>}<span className="hint block">{plural(r.cleanups, "cleanup")}{board !== "people" && `, ${plural(r.people, "person", "people")}`}</span></span>
                <span className="num text-2xl">{r.points.toLocaleString("en-IN")}</span>
                {board === "crews" && me && <ReportButton compact type="crew" id={r.id} />}
              </li>);
          })}
        </ol>
      )}
      <details className="mt-6"><summary className="link">How points work</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5">
          <li>{RULES.showUp} for showing up and staying at least {RULES.minMinutes} minutes</li><li>{RULES.perTenMinutes} for every 10 minutes, up to {RULES.maxTimePoints}</li>
          <li>{RULES.perBagShare} for each bag that is your share, up to {RULES.maxBagPoints}</li><li>{RULES.photoProof} for before and after photos, {RULES.hosting} for hosting others, {RULES.shoutout} for a shout-out</li>
          <li>At most {RULES.rankedPerDay} cleanups a day count towards rankings</li>
        </ul></details>
      <p className="mt-6"><Link className="link" href="/hotspots">Places that keep getting dirty again</Link></p>
    </div>
    </>
  );
}
