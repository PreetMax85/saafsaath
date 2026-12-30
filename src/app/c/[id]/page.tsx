import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, MapPin, Phone } from "lucide-react";
import { acceptAll, addTime, answerRequest, checkOut, comeBack, leaveCleanup, markHere, recordMissed, removeGuest, removePerson, startCleanup, undoHere } from "@/app/actions";
import { AddGuest, CancelForm, Chat, CheckInForm, FinishForm, JoinForm } from "@/components/cleanup-client";
import { Avatar } from "@/components/avatar";
import { MapView } from "@/components/map";
import { ActButton, AutoRefresh, PhotoButton, ReportButton, ShareButton } from "@/components/ui";
import { getDb } from "@/db";
import { RULES } from "@/domain/points";
import { DISPOSAL, FOCUS, GEAR } from "@/domain/options";
import { fmtDate, fmtDuration, fmtTime, fmtWhen, plural } from "@/lib/format";
import { getViewer } from "@/server/auth";
import { getCleanup, type CleanupView } from "@/server/cleanups";

export async function generateMetadata({ params }: PageProps<"/c/[id]">): Promise<Metadata> {
  const c = await getCleanup(await getDb(), null, (await params).id);
  if (!c) return { title: "Cleanup" };
  return { title: c.title, description: c.phase === "done" ? `${plural(c.bags ?? 0, "bag")} collected by ${plural(c.going, "person", "people")} in ${c.area}.` : `${c.area}, ${fmtWhen(c.startsAt)}. ${plural(c.going, "person", "people")} going. Join in.` };
}

const heading = (c: CleanupView) => ({
  active: `Cleaning now, until ${fmtTime(c.endsAt)}`, upcoming: fmtWhen(c.startsAt), due: fmtWhen(c.startsAt),
  wrapup: "Time's up, waiting for the host to finish", done: `Done, ${fmtDate(c.startsAt)}`, cancelled: "Cancelled", expired: "Ended",
}[c.phase]);

export default async function CleanupPage({ params }: PageProps<"/c/[id]">) {
  const { id } = await params;
  const [db, me] = [await getDb(), await getViewer()];
  const c = await getCleanup(db, me, id);
  if (!c) notFound();
  const here = `/c/${c.id}`;
  const joinable = ["upcoming", "due", "active"].includes(c.phase) && (!c.myStatus || c.myStatus === "withdrawn");
  const running = c.phase === "active" || c.phase === "wrapup";
  const onSite = c.myStatus === "here" || c.myStatus === "left";
  const solo = c.capacity === 1;
  const join = `/safety?join=${c.id}`;
  const full = c.going >= c.capacity;
  const arrived = c.people.filter((p) => p.status === "here").length + c.guestCount;
  const gone = c.people.filter((p) => p.status === "left").length, toCome = c.people.filter((p) => p.status === "joined").length;
  const saysCome = c.phase === "wrapup" || c.canFixList;
  // While it's running, the host needs to see who is still missing.
  const people = c.isHost && running ? [...c.people].sort((a, b) => Number(!!a.checkedInAt) - Number(!!b.checkedInAt)) : c.people;

  return (
    <>
      <div className="bg-vis"><div className="mx-auto max-w-6xl px-4 pb-5 pt-3 sm:pt-6">
        <p className={`inline-flex items-center gap-2 font-bold leading-none ${c.phase === "active" ? "rounded-full bg-live px-3 pb-1 pt-1.5 text-white" : ""}`}>{heading(c)}</p>
        <h1 className="mt-2">{c.title}</h1>
        <p className="mt-3 flex items-center gap-3 leading-snug"><Avatar name={c.host.name} face={c.host.face} size={48} /><span>{c.host.id ? <Link className="font-bold underline underline-offset-4" href={`/u/${c.host.id}`}>{c.host.name}</Link> : <strong>{c.host.name}</strong>} {["done", "cancelled", "expired"].includes(c.phase) ? "hosted this" : "is hosting"} in {c.area}<span className="block">{c.host.done ? plural(c.host.done, "verified cleanup") : "First time hosting"}</span></span></p>
      </div><div className="kerb" aria-hidden /></div>
    <div className="mx-auto max-w-6xl px-4 py-6 lg:grid lg:grid-cols-[1fr_380px] lg:gap-10 lg:py-10">
      {(running || c.requests.length > 0 || c.inGroup) && c.phase !== "done" && <AutoRefresh seconds={12} />}
      <div className="space-y-7">
        {c.cancelReason && <p className="rounded-xl bg-live-soft p-4 text-lg">{c.cancelReason}</p>}
        {c.note && <p className="whitespace-pre-line text-lg">{c.note}</p>}

        {c.phase === "done" && <Impact c={c} />}

        {c.exact && c.phase !== "done" && c.phase !== "cancelled" && (
          <section className="card p-5" aria-label="Meeting point">
            <h2 className="flex items-center gap-2"><MapPin size={20} className="shrink-0" aria-hidden />{c.exact.meetingPoint}</h2>
            <a className="link mt-2 inline-block" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${c.exact.lat},${c.exact.lng}`}>Get directions</a>
          </section>
        )}

        {joinable && (full && c.capacity === 1 ? <p className="card p-5 text-lg font-semibold">This cleanup is full.</p>
          : !me ? <div className="card p-5"><h2>{full ? "This cleanup is full" : "Want to help?"}</h2><p className="mb-4 mt-1">{full && "You can wait for a place. "}You need a free account, so everyone knows who&apos;s coming.{c.needsApproval && ` ${c.host.name.split(" ")[0]} says yes to each person before they see the meeting point.`}</p><Link className="btn btn-go w-full" href={`/login?new=1&next=${encodeURIComponent(join)}`}>{full ? "Join the waiting list" : "Join this cleanup"}</Link></div>
          : !me.safetyAcceptedAt ? <Link className="btn btn-go w-full text-lg" href={join}>{full ? "Join the waiting list" : c.needsApproval ? "Ask to join" : "Join this cleanup"}</Link>
          : <JoinForm id={c.id} needed={c.gearNeeded} approval={c.needsApproval} full={full} />)}

        {c.myStatus === "pending" && !["upcoming", "due", "active"].includes(c.phase) && <p className="card p-5">The host didn&apos;t answer before this cleanup ended.</p>}
        {c.myStatus === "pending" && ["upcoming", "due", "active"].includes(c.phase) && <div className="card p-5"><h2>{full ? "You're on the waiting list" : `Waiting for ${c.host.name.split(" ")[0]}`}</h2><p className="mb-3 mt-1">{full ? "It's full right now. You'll get an update here if a place comes up." : "You'll see the exact meeting point here once they say yes."}</p><ActButton action={leaveCleanup.bind(null, c.id)}>Withdraw request</ActButton></div>}
        {c.myStatus === "removed" && <p className="card p-5">You&apos;re not part of this cleanup.</p>}
        {c.myStatus === "joined" && !c.isHost && (c.phase === "active" ? <CheckInForm id={c.id} />
          : ["upcoming", "due"].includes(c.phase) && <div className="rounded-[18px] bg-vis p-5"><h2>You&apos;re in</h2><p>Check-in opens when {c.host.name.split(" ")[0]} starts the cleanup.</p></div>)}

        {c.isHost && c.phase === "due" && <ActButton className="btn btn-go w-full text-lg" action={startCleanup.bind(null, c.id)}>Start the cleanup</ActButton>}
        {c.isHost && c.phase === "upcoming" && <p className="card p-5">You can start this from an hour before the planned time.{!solo && " Share it now so people can join."}</p>}

        {c.requests.length > 0 && (
          <section><div className="mb-3 flex items-center justify-between gap-3"><h2>{plural(c.requests.length, "person", "people")} asking to join</h2>{c.requests.length > 1 && !full && <ActButton className="btn btn-sm" confirm={`Accept these ${c.requests.length} people? They'll all see the exact meeting point.\n\n${c.requests.map((r) => r.name).join(", ")}`} action={acceptAll.bind(null, c.id, c.requests.map((r) => r.userId))}>Accept all</ActButton>}</div>
            {full && <p className="mb-3">You&apos;re full. <Link className="link" href={`${here}/edit`}>Add more places</Link> to accept anyone else.</p>}
            <ul className="space-y-2">{c.requests.map((p) => (
              <li key={p.userId} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                <span className="flex items-center gap-3"><Avatar name={p.name} face={p.face} /><span><Link className="link" href={`/u/${p.userId}`}>{p.name}</Link>{p.crew && <span className="hint block">{p.crew}</span>}{p.bringing.length > 0 && <span className="hint block">Bringing {p.bringing.map((g) => GEAR[g].toLowerCase()).join(", ")}</span>}</span></span>
                <span className="flex gap-2">{!full && <ActButton className="btn btn-go btn-sm" action={answerRequest.bind(null, c.id, p.userId, true)}>Accept</ActButton>}<ActButton className="btn btn-sm" action={answerRequest.bind(null, c.id, p.userId, false)}>Decline</ActButton></span>
              </li>))}</ul></section>
        )}

        {c.canRecord && <section className="card p-5"><h2>Did you clean?</h2><p className="mb-4 mt-1">This was never started. If it went ahead, you can still record who came and count the bags. It won&apos;t count towards rankings.</p><ActButton className="btn btn-go w-full" action={recordMissed.bind(null, c.id)}>Record this cleanup</ActButton></section>}

        {c.checkinCode && !solo && (
          <section className="overflow-hidden rounded-[18px] bg-ink text-white" aria-label="Check-in code">
            <div className="kerb" aria-hidden /><div className="p-5"><p>Show this code to people as they arrive</p><p className="num mt-2 text-6xl tracking-[.12em] text-vis">{c.checkinCode}</p><p className="mt-3 text-lg font-bold">{arrived} here{gone > 0 && `, ${gone} left`}{toCome > 0 && `, ${toCome} still to come`}</p></div>
          </section>
        )}

        {c.inGroup && running && <a href="tel:112" className="btn btn-bad w-full"><Phone size={18} aria-hidden /> Emergency: call 112</a>}

        {running && onSite && (
          <section><h2>Photos</h2><p className="hint mb-3">Photograph the place, not people. They stay private until the cleanup is finished.</p>
            <div className="grid gap-3 sm:grid-cols-2"><PhotoButton id={c.id} kind="before" label="Take a before photo" done={c.photoKinds.before} /><PhotoButton id={c.id} kind="after" label="Take an after photo" done={c.photoKinds.after} later={!c.photoKinds.before} /></div></section>
        )}
        {c.photos.length > 0 && c.phase !== "done" && <Photos c={c} />}
        {c.myStatus === "here" && !c.isHost && running && <ActButton confirm={(c.myMinutes ?? 0) < RULES.minMinutes ? `You've been here ${plural(c.myMinutes ?? 0, "minute")}. Stay ${plural(RULES.minMinutes - (c.myMinutes ?? 0), "more minute", "more minutes")} to earn points. Leave anyway?` : "Leave now? Your time stops here."} action={checkOut.bind(null, c.id)}>I&apos;m leaving now</ActButton>}
        {c.myStatus === "left" && !c.isHost && c.phase === "active" && <div className="card p-5"><h2>You&apos;ve left</h2><p className="mb-3 mt-1">Your time stopped at {plural(c.myMinutes ?? 0, "minute")}.</p><ActButton action={comeBack.bind(null, c.id)}>I&apos;m back</ActButton></div>}

        {c.isHost && running && (
          <div className="flex flex-wrap items-center gap-3">{c.phase === "wrapup" && <p className="w-full"><strong>Time&apos;s up.</strong> Still going? Add time so late arrivals can check in. People already here are marked as left when the time ran out, and can tap “I&apos;m back”.</p>}<ActButton action={addTime.bind(null, c.id)}>Add 30 minutes</ActButton></div>
        )}

        {c.isHost && running && (
          <details className="card p-5" open={c.phase === "wrapup" || c.photoKinds.after}><summary className="text-xl font-bold">Finish and count bags</summary><div className="mt-5"><FinishForm id={c.id} photoKinds={c.photoKinds} stayed={c.stayed} unmarked={toCome} solo={solo} people={c.people.filter((p) => p.checkedInAt && p.userId !== c.host.id)} /></div></details>
        )}

        {me && c.inGroup && !solo && c.phase !== "cancelled" && <Chat id={c.id} meId={me.id} messages={c.chat} done={c.phase === "done"} open={c.phase !== "expired"} />}
      </div>

      <aside className="mt-8 space-y-6 lg:mt-0">
        {!c.exact && c.phase !== "done" && c.phase !== "cancelled" && (
          <div><MapView className="h-52 rounded-[18px]" center={c.approx} zoom={13.5} pins={[{ id: c.id, ...c.approx, type: c.phase === "active" ? "live" : "drive", label: `Rough area: ${c.area}` }]} /><p className="hint mt-1">Rough area only, within about 400 m.</p></div>
        )}
        <dl id="details" className="card scroll-mt-20 divide-y divide-line px-5">
          <Row k="When">{fmtWhen(c.startsAt)} to {fmtTime(c.endsAt)}</Row>
          <Row k="Cleaning">{c.focus.map((f) => FOCUS[f]).join(", ")}</Row>
          {c.phase !== "done" && !solo && <Row k="Going">{c.going} of {c.capacity}</Row>}
          {c.gearNeeded.length > 0 && c.phase !== "done" && <Row k="Could use">{c.gearNeeded.map((g) => GEAR[g]).join(", ")}</Row>}
        </dl>
        {c.isHost && ["upcoming", "due", "active"].includes(c.phase) && <Link className="btn w-full" href={`${here}/edit`}>Change the details</Link>}
        {c.people.length > 0 && !solo && (
          <section><h2 className="mb-2">Who&apos;s {c.phase === "done" ? "in the group" : "coming"}</h2>
            <ul className="card divide-y divide-line px-4">{people.map((p) => (
              <li key={p.userId} className="flex items-center justify-between gap-2 py-2.5">
                <span className="flex items-center gap-3"><Avatar name={p.name} face={p.face} size={40} /><span><Link href={`/u/${p.userId}`} className="font-semibold hover:underline">{p.name}</Link>{p.bringing.length > 0 && <span className="hint block">Bringing {p.bringing.map((g) => GEAR[g].toLowerCase()).join(", ")}</span>}</span></span>
                <span className="flex items-center gap-2 text-sm">{p.checkedInAt ? (c.phase === "done" ? <>Came{c.isHost && c.host.id !== p.userId && (p.checkinMethod === "code" ? ", used code" : ", you marked them")}</> : p.status === "here" ? <strong className="text-leaf">Here</strong> : "Left") : c.phase === "done" ? "Didn't come" : ""}
                  {c.isHost && (running || c.canFixList) && p.status === "joined" && <ActButton className="link min-h-11 px-1 text-sm" confirm={c.canFixList ? `Did ${p.name} come? They'll be on your attendance list, but it's too late for points.` : saysCome ? `Did ${p.name} come? They get points for ${RULES.minMinutes} minutes. Your attendance list won't show a time.` : `Is ${p.name} here?`} action={markHere.bind(null, c.id, p.userId)}>{saysCome ? "They came" : "Mark as here"}</ActButton>}
                  {c.isHost && (running || (c.canFixList && p.checkinMethod === "after")) && p.checkedInAt && p.checkinMethod !== "code" && p.userId !== c.host.id && <ActButton className="link min-h-11 px-1 text-sm" confirm={`Undo this for ${p.name}?`} action={undoHere.bind(null, c.id, p.userId)}>Undo</ActButton>}
                  {c.isHost && p.userId !== c.host.id && ["upcoming", "due", "active", "wrapup"].includes(c.phase) && !p.checkedInAt && <ActButton className="link min-h-11 px-1 text-sm" confirm={`Remove ${p.name}? They can't rejoin.`} action={removePerson.bind(null, c.id, p.userId)}>Remove</ActButton>}</span>
              </li>))}
              {c.guests.map((g) => <li key={g.id} className="flex items-center justify-between gap-2 py-2.5"><span>{g.name}<span className="hint block">No account, only you see this name</span></span>{(running || g.name !== "Guest") && <ActButton className="link text-sm" confirm={running ? undefined : "Take this name off your list? They'll still count as someone who came."} action={removeGuest.bind(null, c.id, g.id)}>{running ? "Remove" : "Remove name"}</ActButton>}</li>)}
              {!c.isHost && c.guestCount > 0 && <li className="hint py-3">And {plural(c.guestCount, "person", "people")} without an account</li>}
            </ul>
            {c.isHost && running && <AddGuest id={c.id} />}
            {c.isHost && c.startedAt && <a className="btn mt-3 w-full" href={`${here}/attendance`} download>Download attendance list</a>}</section>
        )}
        <div className="flex flex-wrap gap-2">
          <ShareButton path={here} className="btn btn-sm" text={c.phase === "done" ? `We collected ${plural(c.bags ?? 0, "bag")} in ${c.area}.` : `Come clean with us in ${c.area}, ${fmtWhen(c.startsAt)}.`} />
          {me && !c.isHost && <ReportButton type="cleanup" id={c.id} ownerId={c.host.id ?? undefined} ownerName={c.host.name} />}
        </div>
        {c.myStatus === "joined" && !c.isHost && ["upcoming", "due", "active"].includes(c.phase) && <ActButton className="link" confirm="Give up your place?" action={leaveCleanup.bind(null, c.id)}>I can&apos;t make it</ActButton>}
        {c.isHost && ["upcoming", "due", "active"].includes(c.phase) && <CancelForm id={c.id} />}
      </aside>
    </div>
    </>
  );
}

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="py-3"><dt className="hint">{k}</dt><dd className="font-semibold">{children}</dd></div>;

const Photos = ({ c }: { c: CleanupView }) => (
  <ul className="grid grid-cols-2 gap-3">
    {c.photos.map((p) => (
      <li key={p.id}><figure>
        {/* Private photos need the viewer's cookie, which the image optimiser doesn't send. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/photos/${p.id}`} alt={`${p.kind === "before" ? "Before" : "After"} the cleanup`} className="aspect-[4/3] w-full rounded-xl object-cover" loading="lazy" />
        <figcaption className="mt-1 font-semibold">{p.kind === "before" ? "Before" : "After"}</figcaption></figure></li>
    ))}
  </ul>
);

const whyNot = (c: CleanupView) => [
  c.stayed < 2 && `it needs two people who checked in with the code and stayed ${RULES.minMinutes} minutes`,
  !c.photoKinds.before && "there's no before photo", !c.photoKinds.after && "there's no after photo",
].filter(Boolean).join(", and ");

function Impact({ c }: { c: CleanupView }) {
  return (
    <>
      <section className="overflow-hidden rounded-[18px] bg-ink text-white" aria-label="Result">
        <div className="kerb" aria-hidden />
        <div className="p-6">
          <p className="num text-7xl text-vis">{c.bags}</p><p className="text-xl font-semibold">{c.bags === 1 ? "bag" : "bags"} off the street{c.weightKg ? `, about ${c.weightKg} kg` : ""}</p>
          <p className="mt-4">{plural(c.going, "person", "people")}, {fmtDuration(c.minutes)} of cleaning in total.{c.disposal && ` ${DISPOSAL[c.disposal]}.`}</p>
          <p className="mt-3 flex items-center gap-2">{c.verified ? <><BadgeCheck size={20} className="shrink-0 text-vis" aria-hidden /> Verified: two or more people checked in, and both photos</> : c.capacity === 1 ? "A solo cleanup, so it doesn't count towards rankings." : `This one doesn't count towards rankings: ${whyNot(c)}.`}</p>
        </div>
      </section>
      {c.recap && <blockquote className="border-l-4 border-vis pl-4 text-lg">{c.recap}</blockquote>}
      {c.photos.length > 0 && <Photos c={c} />}
      {!c.award && c.myMinutes !== null && <p className="card p-5"><strong>You were there for {plural(c.myMinutes, "minute")}.</strong> Points start at {RULES.minMinutes} minutes, so this one didn&apos;t earn any. Thank you for coming.</p>}
      {c.award && (
        <section className="card p-5"><h2>You earned {plural(c.award.points, "point")}</h2>
          <ul className="mt-3 divide-y divide-line">{c.award.breakdown.map((b) => <li key={b.label} className="flex justify-between py-2"><span>{b.label}</span><span className="num">+{b.points}</span></li>)}</ul></section>
      )}
      {c.people.filter((p) => p.shoutout).map((p) => <p key={p.userId} className="rounded-xl bg-vis-soft p-4"><strong>Shout-out to {p.name}:</strong> {p.shoutout}</p>)}
    </>
  );
}
