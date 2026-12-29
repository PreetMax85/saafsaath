import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { levelFor } from "@/domain/points";
import { fmtDate, plural } from "@/lib/format";
import type { getProfile } from "@/server/community";

export function ProfileView({ p }: { p: NonNullable<Awaited<ReturnType<typeof getProfile>>> }) {
  const level = levelFor(p.totals.points);
  return (
    <>
      <section className="overflow-hidden rounded-[14px] bg-ink text-white"><div className="band" aria-hidden />
        <div className="p-6"><h1>{p.name}</h1><p className="mt-1">{[p.crew, p.homeArea].filter(Boolean).join(", ") || `Joined ${fmtDate(p.createdAt)}`}</p>
          <p className="mt-5 text-xl font-bold text-vis">{level.name}</p>
          <p>{plural(p.totals.points, "point")}{level.next && `. ${level.next.at - p.totals.points} more to ${level.next.name}`}</p>
          {level.next && <progress className="mt-2 h-2 w-full accent-vis" max={level.next.at - level.at} value={p.totals.points - level.at} aria-label={`Progress to ${level.next.name}`} />}
        </div></section>
      <dl className="grid grid-cols-3 gap-3 text-center">{([["Cleanups", p.totals.cleanups], ["Hosted", p.totals.hosted], ["Time", `${(p.totals.minutes / 60).toFixed(1)} hr`]] as const).map(([k, v]) => <div key={k} className="card flex flex-col-reverse p-4"><dt className="hint">{k}</dt><dd className="num text-2xl">{v}</dd></div>)}</dl>
      <section><h2 className="mb-3">Cleanups</h2>
        {p.history.length === 0 ? <p className="hint">Nothing yet.</p> : <ul className="card divide-y divide-line">{p.history.map((h) => <li key={h.id}><Link href={`/c/${h.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-paper"><span><span className="font-semibold">{h.title}</span>{h.verified && <BadgeCheck size={16} className="ml-1 inline text-leaf" aria-label="Verified" />}<span className="hint block">{h.at && fmtDate(h.at)}, {h.area}. Group collected {plural(h.bags ?? 0, "bag")}</span></span><span className="num text-lg">+{h.points}</span></Link></li>)}</ul>}
      </section>
    </>
  );
}
