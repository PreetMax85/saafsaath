import Link from "next/link";
import { Explore } from "@/components/explore";
import { AutoRefresh } from "@/components/ui";
import { getDb } from "@/db";
import { BRAND } from "@/lib/brand";
import { getViewer } from "@/server/auth";
import { listOpen } from "@/server/cleanups";
import { cityTotals, listSpots, myUpcoming } from "@/server/community";
import { refreshDemo } from "@/server/demo";
import { fmtWhen } from "@/lib/format";

export default async function Home() {
  const [db, me] = [await getDb(), await getViewer()];
  await refreshDemo(db);
  const [cleanups, spots, totals, mine] = await Promise.all([listOpen(db, me), listSpots(db), cityTotals(db), me ? myUpcoming(db, me) : []]);
  const next = mine[0];
  return (
    <>
      <AutoRefresh seconds={45} />
      {!me && (
        <section className="mx-auto max-w-6xl px-4 py-7 sm:py-10 lg:flex lg:items-end lg:justify-between lg:gap-12">
          <div>
            <h1 className="max-w-xl">Free for an hour? Clean a street with someone nearby.</h1>
            <p className="mt-3 max-w-xl text-lg">Drop a pin where you&apos;re cleaning in {BRAND.city}, or join a person who already has. Bring gloves, leave it better.</p>
            <div className="mt-5 flex flex-wrap gap-3"><Link href="/new" className="btn btn-go">I&apos;m cleaning now</Link><a href="#cleanups" className="btn">See who&apos;s out</a></div>
          </div>
          {totals.cleanups > 0 && (
            <dl className="mt-7 flex gap-8 lg:mt-0">
              {([["Bags", totals.bags], ["People", totals.people], ["Hours", totals.hours]] as const).map(([k, v]) => <div key={k} className="flex flex-col-reverse"><dt className="hint">{k}</dt><dd className="num text-4xl">{v.toLocaleString("en-IN")}</dd></div>)}
            </dl>
          )}
        </section>
      )}
      {next && (
        <Link href={`/c/${next.id}`} className="flex flex-wrap items-center justify-between gap-x-4 bg-vis px-4 py-3 font-semibold">
          <span>{next.phase === "active" ? "On now" : next.phase === "wrapup" && next.isHost ? "Finish up" : fmtWhen(next.startsAt)}: {next.title}</span><span className="underline underline-offset-4">Open</span>
        </Link>
      )}
      <div id="cleanups"><Explore cleanups={cleanups} spots={spots} tall={!!me} /></div>
    </>
  );
}
