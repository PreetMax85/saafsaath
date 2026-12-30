"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { MapView } from "./map";
import { Chips, ErrorText, Radios, useAct } from "./ui";
import { createCleanup } from "@/app/actions";
import { areaFor } from "@/domain/geo";
import { FOCUS, GEAR, type Focus, type Gear } from "@/domain/options";
import { BRAND } from "@/lib/brand";

type Spot = { id: string; lat: number; lng: number; place: string };

type Props = { spot: Spot | null; today: string; initialKind: "live" | "drive" };
type Who = "yes" | "no" | "solo";
type Draft = { spot: string | null; kind: "live" | "drive"; pos: { lat: number; lng: number } | null; focus: Focus[]; gear: Gear[]; approve: Who; text: Record<string, string> };
const KEY = "new-cleanup";
const none = () => () => {};
/** Read once, before the empty form can save over it. */
function reader() {
  let v = "";
  try { v = sessionStorage.getItem(KEY) ?? ""; } catch { /* on the server, or private mode */ }
  return () => v;
}

/** Picks up where someone left off if they tapped away halfway through. The draft lasts until the tab closes. */
export function NewForm(props: Props) {
  const [read] = useState(reader);
  const saved = useSyncExternalStore(none, read, () => "");
  let draft: Draft | null = null;
  try { draft = saved ? JSON.parse(saved) : null; } catch { /* start afresh */ }
  return <Form key={saved} {...props} draft={draft && draft.spot === (props.spot?.id ?? null) ? draft : null} />;
}

function Form({ spot, today, initialKind, draft }: Props & { draft: Draft | null }) {
  const router = useRouter();
  const { pending, error, run } = useAct();
  const where = useRef<HTMLDivElement>(null);
  const [noPlace, setNoPlace] = useState(false);
  const [kind, setKind] = useState(draft?.kind ?? initialKind);
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(draft?.pos ?? (spot && { lat: spot.lat, lng: spot.lng }));
  const [focus, setFocus] = useState<Focus[]>(draft?.focus ?? ["mixed"]);
  const [gear, setGear] = useState<Gear[]>(draft?.gear ?? []);
  const [approve, setApprove] = useState<Who>(draft?.approve ?? (initialKind === "live" ? "yes" : "no"));
  const live = kind === "live";
  const form = useRef<HTMLFormElement>(null), published = useRef(false);
  const was = (name: string) => draft && (draft.kind === kind || !["minutes", "capacity"].includes(name)) ? draft.text[name] : undefined;
  const save = () => {
    if (!form.current || published.current) return;
    const text = Object.fromEntries([...new FormData(form.current)].filter(([k, v]) => ["day", "time", "meetingPoint", "minutes", "capacity", "title", "note"].includes(k) && typeof v === "string")) as Record<string, string>;
    try { sessionStorage.setItem(KEY, JSON.stringify({ spot: spot?.id ?? null, kind, pos, focus, gear, approve, text } satisfies Draft)); } catch { /* private mode */ }
  };
  useEffect(save);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!pos) { setNoPlace(true); where.current?.focus(); return where.current?.scrollIntoView({ block: "start" }); }
    const d = new FormData(e.currentTarget);
    const day = d.get("day"), time = d.get("time");
    run(() => createCleanup(kind, {
      ...pos, spotId: spot?.id, focus, gearNeeded: gear, needsApproval: approve !== "no",
      title: d.get("title") || `${live ? "Quick cleanup" : "Cleanup drive"} in ${areaFor(pos)}`,
      meetingPoint: d.get("meetingPoint"), note: d.get("note"), minutes: Number(d.get("minutes")), capacity: approve === "solo" ? 1 : Number(d.get("capacity")),
      // The form is always in India time, wherever the browser is.
      ...(live ? {} : { startsAt: `${day}T${time}:00+05:30` }),
    }), (id) => { published.current = true; try { sessionStorage.removeItem(KEY); } catch { /* private mode */ } router.push(`/c/${id}`); });
  };

  return (
    <form ref={form} onInput={save} onSubmit={submit} className="space-y-7">
      <Radios name="kind" legend="When?" value={kind} onChange={(k) => { setKind(k); setApprove(k === "live" ? "yes" : "no"); }} options={{ live: "Right now", drive: "Plan for later" }} />
      {!live && (
        <div className="grid grid-cols-2 gap-3">
          <label><span className="label">Date</span><input className="field" type="date" name="day" required min={today} defaultValue={was("day")} /></label>
          <label><span className="label">Start time</span><input className="field" type="time" name="time" required defaultValue={was("time") ?? "07:30"} /></label>
        </div>
      )}
      <div ref={where} tabIndex={-1} className="scroll-mt-4 outline-none">
        <p className="label">Where will you meet?</p>
        <p className="hint mb-2">Drag the map so the pin sits on a public place. Others see only the rough area until they&apos;re in your group.</p>
        <MapView onPick={setPos} center={draft?.pos ?? spot ?? BRAND.center} zoom={draft?.pos || spot ? 16 : 13} className="h-72 rounded-[18px]" />
        {noPlace && !pos && <ErrorText>Move the map to where you&apos;ll meet.</ErrorText>}
        <p className="hint mt-1" aria-live="polite">{pos ? `Shown publicly as: ${areaFor(pos)}` : "Tap “Near me” or drag the map."}</p>
      </div>
      <label className="block"><span className="label">Meeting point</span><input className="field" name="meetingPoint" required minLength={4} maxLength={160} defaultValue={was("meetingPoint") ?? spot?.place} placeholder="Main gate, next to the tea stall" /><span className="hint">Only people in your group see this.</span></label>
      <Chips legend="What are you cleaning?" options={FOCUS} value={focus} onChange={setFocus} />
      <div className="grid grid-cols-2 gap-3">
        <label><span className="label">How long?</span>
          <select key={kind} className="field" name="minutes" defaultValue={was("minutes") ?? (live ? 60 : 120)}>
            {(live ? [30, 45, 60, 90, 120] : [60, 90, 120, 180, 240, 360]).map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? "s" : ""}`}</option>)}
          </select></label>
        {approve !== "solo" && <label><span className="label">People, with you</span><input key={kind} className="field" type="number" name="capacity" min={2} max={500} defaultValue={was("capacity") ?? (live ? 6 : 25)} required /></label>}
      </div>
      <Radios<"yes" | "no" | "solo"> name="approve" legend="Who can join?" value={approve} onChange={setApprove} options={live ? { yes: "I approve each person", no: "Anyone can join", solo: "Just me" } : { yes: "I approve each person", no: "Anyone can join" }} />
      {approve === "solo" && <p className="hint !-mt-5">It won&apos;t show on the map for others. You still earn points, but it doesn&apos;t count towards rankings.</p>}
      {approve === "no" && <p className="hint !-mt-5">Anyone with an account will see your exact meeting point as soon as they join.</p>}
      <Chips legend="What could people bring?" options={GEAR} value={gear} onChange={setGear} />
      <details className="card p-4">
        <summary className="font-semibold">Add a title or note</summary>
        <div className="mt-4 space-y-4">
          <label className="block"><span className="label">Title</span><input className="field" name="title" maxLength={80} defaultValue={was("title")} placeholder="We'll name it after the area" /></label>
          <label className="block"><span className="label">Note</span><textarea className="field" name="note" rows={3} maxLength={1000} defaultValue={was("note")} placeholder="Parking, what to wear, plan for the day" /></label>
        </div>
      </details>
      <div><button className="btn btn-go w-full text-lg" disabled={pending}>{pending ? "Publishing…" : live ? "Start cleaning now" : "Publish drive"}</button><ErrorText>{error}</ErrorText></div>
    </form>
  );
}
