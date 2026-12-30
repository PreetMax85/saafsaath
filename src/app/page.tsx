import Link from "next/link";
import { Camera, KeyRound, MapPin } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { CleanupRow, MapHome, PosterMap, SpotRow, type Spot } from "@/components/explore";
import { AutoRefresh } from "@/components/ui";
import { getDb } from "@/db";
import { POSTER } from "@/lib/art";
import { BRAND } from "@/lib/brand";
import { fmtTime, fmtWhen, plural } from "@/lib/format";
import { getViewer } from "@/server/auth";
import { listOpen, type CleanupCard } from "@/server/cleanups";
import { cityTotals, listSpots, myUpcoming } from "@/server/community";
import { refreshDemo } from "@/server/demo";

export default async function Home() {
  const [db, me] = [await getDb(), await getViewer()];
  await refreshDemo(db);
  const [cleanups, spots, mine] = await Promise.all([listOpen(db, me), listSpots(db), me ? myUpcoming(db, me) : []]);
  const unfinished = mine.find((c) => c.isHost && c.phase === "wrapup");
  return (
    <>
      <AutoRefresh seconds={45} />
      {me ? <MapHome cleanups={cleanups} spots={spots} unfinished={unfinished ? { id: unfinished.id, title: unfinished.title } : null} /> : <Poster cleanups={cleanups} spots={spots} totals={await cityTotals(db)} />}
    </>
  );
}

const steps = [
  [MapPin, "Drop a pin", "Say where you are and how long you'll be there. People nearby can see it at once."],
  [KeyRound, "Meet and check in", "Whoever joins types the code on your phone, so everyone's time counts."],
  [Camera, "Show the difference", "Take a before and an after photo, count the bags, and earn points for you and your crew."],
] as const;

function Poster({ cleanups, spots, totals }: { cleanups: CleanupCard[]; spots: Spot[]; totals: Awaited<ReturnType<typeof cityTotals>> }) {
  const live = cleanups.filter((c) => c.phase === "active"), planned = cleanups.filter((c) => c.phase !== "active");
  const top = (live.length ? live : planned).slice(0, 3);
  return (
    <div>
      <section className="overflow-hidden bg-vis">
        <h1 className="relative z-[1] mx-auto max-w-6xl px-5 pt-1 !text-[clamp(2.9rem,13.2vw,3.6rem)] !leading-[.95] sm:pt-4 sm:text-center sm:!text-[clamp(3.6rem,7.6vw,6.4rem)]">Got an hour? Clean a street.</h1>
        <div className="-mt-6 h-[318px] sm:-mt-10 sm:h-[400px] lg:h-[max(430px,24.4vw)]" dangerouslySetInnerHTML={{ __html: POSTER }} />
      </section>
      <section className="bg-leaf text-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-5 pb-8 pt-4 lg:grid-cols-2 lg:gap-14 lg:pb-14 lg:pt-8">
          <div className="min-w-0">
            <Link href="/new" className="btn btn-sun w-full !text-xl text-ink lg:min-h-16">I&apos;m cleaning right now</Link>
            <p className="mt-4 text-lg leading-snug lg:text-xl">Pin your street and someone nearby can come and help. Or join a person who&apos;s already out, anywhere in {BRAND.city}.</p>
          </div>
          <div className="min-w-0">
            <h2>{live.length ? "Out there now" : planned.length ? "Coming up" : "Nobody's out yet"}</h2>
            {top.length === 0 && <p className="mt-1">Someone has to go first. It could be you.</p>}
            <ul className="mt-3 space-y-2">{top.map((c) => (
              <li key={c.id}><Link href={`/c/${c.id}`} className="flex items-center gap-3 rounded-2xl bg-white px-3.5 py-2.5 text-ink hover:bg-vis-soft"><Avatar name={c.hostName} face={c.hostFace} size={48} />
                <span className="min-w-0 flex-1 leading-snug"><strong className="block text-lg leading-tight [overflow-wrap:anywhere]">{c.hostName}, {c.area}</strong><span className="block">{c.capacity > c.going ? `${plural(c.capacity - c.going, "place")} left` : "Full"}, {c.phase === "active" ? `until ${fmtTime(c.endsAt)}` : fmtWhen(c.startsAt)}</span></span>
                <strong className="text-lg text-live">{c.capacity > c.going ? "Join" : "See"}</strong></Link></li>))}</ul>
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-6xl space-y-14 px-4 py-10 sm:py-16">
        <section><h2 className="mb-4 !text-4xl sm:!text-5xl">Find your street</h2><PosterMap cleanups={cleanups} spots={spots} /></section>
        <div className="grid gap-12 lg:grid-cols-2">
          {live.length > 0 && planned.length > 0 && <section><h2 className="mb-4 !text-3xl">Coming up</h2><ul className="space-y-2.5">{planned.slice(0, 4).map((c) => <li key={c.id}><CleanupRow c={c} /></li>)}</ul></section>}
          {spots.length > 0 && <section><h2 className="mb-4 !text-3xl">Needs cleaning</h2><ul className="space-y-2.5">{spots.slice(0, 4).map((s) => <li key={s.id}><SpotRow s={s} /></li>)}</ul></section>}
        </div>
      </div>
      <section className="bg-vis"><div className="kerb" aria-hidden />
        <div className="mx-auto max-w-6xl px-5 py-10 sm:py-16"><h2 className="!text-4xl sm:!text-5xl">How it works</h2>
          <ol className="mt-7 grid gap-7 md:grid-cols-3 md:gap-10">{steps.map(([Icon, t, d]) => <li key={t} className="flex gap-4 md:block"><span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-ink text-vis"><Icon size={28} aria-hidden /></span><div className="md:mt-4"><h3 className="!text-2xl">{t}</h3><p className="mt-1 text-lg leading-snug">{d}</p></div></li>)}</ol>
        </div></section>
      <footer className="bg-ink text-white"><div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 md:flex-row md:items-center md:justify-between">
        <p className="max-w-xl text-2xl font-bold leading-tight">{totals.cleanups > 0 ? <>So far: <span className="text-vis">{plural(totals.bags, "bag")}</span> off the street by <span className="text-vis">{plural(totals.people, "person", "people")}</span> in {BRAND.city}.</> : BRAND.tagline}</p>
        <p className="flex flex-wrap gap-x-6 gap-y-2 font-bold"><Link className="underline underline-offset-4" href="/safety">Safety rules</Link><Link className="underline underline-offset-4" href="/hotspots">Repeat hotspots</Link><Link className="underline underline-offset-4" href="/ranks">Rankings</Link></p>
      </div></footer>
    </div>
  );
}
