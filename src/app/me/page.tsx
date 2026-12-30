import type { Metadata } from "next";
import Link from "next/link";
import { unblockUser } from "@/app/actions";
import { CrewForm, DeleteAccount, LogOut, MarkRead, ProfileForm } from "@/components/me-client";
import { ProfileHead, ProfileView } from "@/components/profile";
import { ActButton } from "@/components/ui";
import { getDb } from "@/db";
import { fmtWhen } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { getProfile, listBlocked, listCrews, listNotifications, myUpcoming } from "@/server/community";

export const metadata: Metadata = { title: "You" };

export default async function Me() {
  const me = await requireViewer("/me");
  const db = await getDb();
  const [p, notes, upcoming, crews, blocked] = await Promise.all([getProfile(db, me, me.id), listNotifications(db, me), myUpcoming(db, me), listCrews(db), listBlocked(db, me)]);
  return (
    <>
    {p && <ProfileHead p={p} />}
    <div className="mx-auto max-w-2xl space-y-9 px-4 py-6">
      {upcoming.length > 0 && <section><h2 className="mb-3">Coming up</h2><ul className="space-y-2">{upcoming.map((u) => <li key={u.id}><Link href={`/c/${u.id}`} className="card flex justify-between gap-3 p-4 hover:bg-[#dfe9fb]"><span className="font-semibold">{u.title}<span className="hint block font-normal">{u.area}</span></span><span className="text-right">{u.mine === "pending" ? "Waiting for host" : u.phase === "active" ? "On now" : u.phase === "wrapup" ? "Time's up" : fmtWhen(u.startsAt)}</span></Link></li>)}</ul></section>}
      {notes.length > 0 && <section><h2 className="mb-3">Updates</h2>{notes.some((n) => !n.readAt) && <MarkRead />}<ul className="card max-h-80 divide-y divide-line overflow-y-auto">{notes.map((n) => <li key={n.id}><Link href={n.href} className={`block px-4 py-3 hover:bg-[#dfe9fb] ${n.readAt ? "" : "border-l-4 border-live font-semibold"}`}>{n.body}<span className="hint block font-normal">{fmtWhen(n.createdAt)}</span></Link></li>)}</ul></section>}
      {p && <ProfileView p={p} />}
      <section><h2 className="mb-3">Crew</h2><div className="card p-5"><CrewForm crews={crews} current={p?.crewId ? { id: p.crewId, name: p.crew! } : null} /></div></section>
      <section><h2 className="mb-3">Your details</h2><div className="card p-5"><ProfileForm name={me.name} area={me.homeArea} memberNo={me.memberNo} face={p?.face ?? null} /></div></section>
      {blocked.length > 0 && <section><h2 className="mb-3">Blocked people</h2><ul className="card divide-y divide-line px-4">{blocked.map((b) => <li key={b.id} className="flex items-center justify-between py-2">{b.name}<ActButton className="btn btn-sm" action={unblockUser.bind(null, b.id)}>Unblock</ActButton></li>)}</ul></section>}
      <div className="flex flex-wrap items-center gap-4"><LogOut /><Link className="link" href="/safety">Safety rules</Link>{me.role === "moderator" && <Link className="link" href="/admin">Moderation</Link>}</div>
      <DeleteAccount />
    </div>
    </>
  );
}
