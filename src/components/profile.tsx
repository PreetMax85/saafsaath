import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { Avatar } from "./avatar";
import { levelFor } from "@/domain/points";
import { fmtDate, fmtMonth, plural } from "@/lib/format";
import type { getProfile } from "@/server/community";

type Profile = NonNullable<Awaited<ReturnType<typeof getProfile>>>;

export function ProfileHead({ p }: { p: Profile }) {
  const level = levelFor(p.totals.points);
  return (
    <div className="bg-vis"><div className="mx-auto max-w-2xl px-4 pb-6 pt-3 sm:pt-6">
      <div className="flex items-center gap-4"><Avatar name={p.name} face={p.face} size={84} /><div className="min-w-0"><h1 className="break-words">{p.name}</h1><p className="mt-1 leading-snug">{[p.crew, p.homeArea].filter(Boolean).join(", ") || `Joined ${fmtDate(p.createdAt)}`}</p></div></div>
      <p className="mt-4 flex items-baseline justify-between gap-3 leading-tight"><strong className="text-2xl">{level.name}</strong><span className="font-bold">{plural(p.totals.points, "point")}</span></p>
      {level.next && <><progress className="meter mt-1 h-3 w-full" max={level.next.at - level.at} value={p.totals.points - level.at} aria-label={`Progress to ${level.next.name}`} /><p>{level.next.at - p.totals.points} more to {level.next.name}</p></>}
    </div><div className="kerb" aria-hidden /></div>
  );
}

export function ProfileView({ p }: { p: Profile }) {
  return (
    <>
      <dl className="grid grid-cols-3 gap-3 text-center">{([["Cleanups", p.totals.cleanups], ["Hosted", p.totals.hosted], ["Time", `${(p.totals.minutes / 60).toFixed(1)} hr`]] as const).map(([k, v]) => <div key={k} className="card flex flex-col-reverse p-4"><dt className="hint">{k}</dt><dd className="num text-2xl">{v}</dd></div>)}</dl>
      <section><h2 className="mb-3">Cleanups</h2>
        {p.history.length === 0 ? <p className="hint">Nothing yet.</p> : <ul className="card divide-y divide-line">{p.history.map((h, i) => <li key={i}><Row href={h.id && `/c/${h.id}`}><span><span className="font-semibold">{h.title ?? (h.at && fmtMonth(h.at))}</span>{h.verified && <BadgeCheck size={16} className="ml-1 inline text-leaf" aria-label="Verified" />}<span className="hint block">{h.title && h.at && `${fmtDate(h.at)}, ${h.area}. `}Group collected {plural(h.bags ?? 0, "bag")}</span></span><span className="num text-lg">+{h.points}</span></Row></li>)}</ul>}
      </section>
    </>
  );
}

function Row({ href, children }: { href: string | null; children: React.ReactNode }) {
  const cls = "flex items-center justify-between gap-3 px-4 py-3";
  return href ? <Link href={href} className={`${cls} hover:bg-[#dfe9fb]`}>{children}</Link> : <div className={cls}>{children}</div>;
}
