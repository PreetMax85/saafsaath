"use client";

import Link, { useLinkStatus } from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronUp, LocateFixed, Plus, X } from "lucide-react";
import { Avatar } from "./avatar";
import { MapView, type Pin } from "./map";
import { GEAR, type Gear } from "@/domain/options";
import { distanceM } from "@/domain/geo";
import { fmtShort, fmtTime, fmtWhen, plural } from "@/lib/format";
import type { CleanupCard } from "@/server/cleanups";

export type Spot = { id: string; lat: number; lng: number; area: string; place: string; size: string; hazard: boolean };
type Point = { lat: number; lng: number };
type Filter = "all" | "live" | "drive" | "spots";
const FILTERS: [Filter, string][] = [["all", "All"], ["live", "On now"], ["drive", "Planned"], ["spots", "Spots"]];
const FAR = 3000;

const byTime = (a: CleanupCard, b: CleanupCard) => Number(b.phase === "active") - Number(a.phase === "active") || a.startsAt.localeCompare(b.startsAt);
const km = (m: number) => `${(m / 1000).toFixed(1)} km away`;

export const pinsFor = (cleanups: CleanupCard[], spots: Spot[]): Pin[] => [
  ...spots.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, type: s.hazard ? "hazard" as const : "spot" as const, label: `Needs cleaning: ${s.place}` })),
  ...cleanups.map((c) => ({
    id: c.id, lat: c.lat, lng: c.lng, type: c.phase === "active" ? "live" as const : "drive" as const, face: c.hostFace, name: c.hostName,
    label: `${c.title}, ${plural(c.going, "person", "people")} going`, tag: c.phase === "active" ? "On now" : fmtShort(c.startsAt),
  })),
];

/** The logged-in home: a full-screen map with the closest cleanup in a sheet at the bottom. */
export function MapHome({ cleanups, spots, unfinished }: { cleanups: CleanupCard[]; spots: Spot[]; unfinished: { id: string; title: string } | null }) {
  // Kept in the address, so the phone's Back button closes the list, and coming back from a cleanup finds it as it was.
  const q = useSearchParams();
  const selected = q.get("at"), open = q.has("list"), filter = (FILTERS.find(([k]) => k === q.get("show"))?.[0] ?? "all");
  const opened = useRef(false);
  const set = (v: Record<string, string | null>, push = false) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, x] of Object.entries(v)) if (x === null) next.delete(k); else next.set(k, x);
    window.history[push ? "pushState" : "replaceState"](null, "", next.size ? `/?${next}` : "/");
  };
  const toggle = () => {
    if (!open) { opened.current = true; set({ list: "1" }, true); }
    else if (opened.current) { opened.current = false; window.history.back(); }
    else set({ list: null });
  };
  const [near, setNear] = useState<Point | null>(null);
  const [locError, setLocError] = useState("");

  const locate = useCallback((ask: boolean) => {
    setLocError("");
    navigator.geolocation.getCurrentPosition((p) => setNear({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => ask && setLocError("We couldn't get your location. Allow location access and try again."), { timeout: 10_000 });
  }, []);
  // Someone who already allowed location sees what's close straight away. Nobody gets a surprise prompt.
  useEffect(() => { navigator.permissions?.query({ name: "geolocation" }).then((s) => { if (s.state === "granted") locate(false); }).catch(() => {}); }, [locate]);

  const sorted = useMemo(() => [...cleanups].sort((a, b) => near ? distanceM(near, a) - distanceM(near, b) : byTime(a, b)), [cleanups, near]);
  const shown = sorted.filter((c) => filter === "all" || (filter === "live" ? c.phase === "active" : filter === "drive" && c.phase !== "active"));
  const spotList = filter === "all" || filter === "spots" ? (near ? [...spots].sort((a, b) => distanceM(near, a) - distanceM(near, b)) : spots) : [];
  const spot = spots.find((s) => s.id === selected);
  const pick = sorted.find((c) => c.id === selected) ?? sorted.find((c) => c.mine && ["active", "due"].includes(c.phase)) ?? sorted[0];
  const away = (p: Point) => near ? distanceM(near, p) : null;
  const nothingClose = !!near && !selected && !!pick && !pick.mine && distanceM(near, pick) > FAR;
  const select = (id: string | null) => set({ at: id });
  const asking = cleanups.find((c) => c.waiting > 0);

  return (
    <div className="fixed inset-x-0 top-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] sm:bottom-0">
      <MapView pins={pinsFor(shown, spotList)} selected={selected} onSelect={select} you={near} fit full className="size-full" />
      <div className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col sm:inset-x-auto sm:bottom-4 sm:left-4 sm:top-22 sm:w-[400px] ${open ? "top-20" : "max-h-[75%] sm:max-h-none"}`}>
        <div className="mb-2 flex items-end justify-between px-3 sm:order-2 sm:mb-0 sm:mt-2 sm:px-0">
          <p className="pointer-events-auto rounded-md bg-white/85 px-2 pt-0.5 text-[min(.75rem,15px)]"><a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a>, <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a></p>
          <button type="button" onClick={() => locate(true)} aria-label="Show what's near me" className="pointer-events-auto grid size-12 place-items-center rounded-full bg-white shadow-[0_4px_14px_rgb(10_42_94/.3)]"><LocateFixed size={24} aria-hidden /></button>
        </div>
        <section aria-label="Cleanups" className={`pointer-events-auto flex min-h-0 flex-col overflow-hidden ${open ? "max-sm:flex-1" : ""} rounded-t-[26px] bg-white shadow-[0_-6px_30px_rgb(10_42_94/.22)] sm:rounded-[26px]`}>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-4 pt-4">
            {unfinished && <Link href={`/c/${unfinished.id}`} className="mb-4 block rounded-2xl bg-vis px-4 py-3 leading-snug"><strong>Time&apos;s up: {unfinished.title}</strong><span className="block underline underline-offset-4">Count the bags and finish, so everyone gets their points</span></Link>}
            {asking && <Link href={`/c/${asking.id}`} className="mb-4 block rounded-2xl bg-vis px-4 py-3 leading-snug"><strong>{plural(asking.waiting, "person is", "people are")} waiting for your yes</strong><span className="block underline underline-offset-4">Answer in “{asking.title}”</span></Link>}
            {locError && <p role="alert" className="mb-3 rounded-xl bg-live-soft p-3">{locError}</p>}
            <div className={open ? "hidden sm:block" : ""}>
              {spot ? (
                <>
                  <div className="flex items-start justify-between gap-3"><h1 className="!text-[1.75rem]">{spot.hazard ? "Danger here" : "This spot needs cleaning"}</h1><Close onClick={() => select(null)} /></div>
                  <p className="mt-2 text-lg font-bold leading-snug">{spot.place}</p><p className="hint">{spot.area}{near && `, ${km(away(spot)!)}`}</p>
                  <Link href={spot.hazard ? `/spots/${spot.id}` : `/new?spot=${spot.id}`} className="btn btn-go mt-4 w-full">{spot.hazard ? "See details" : "Clean it now"}</Link>
                  {!spot.hazard && <Link href={`/spots/${spot.id}`} className="link mt-1 flex min-h-11 items-center justify-center">See details</Link>}
                </>
              ) : pick ? (
                <>
                  <div className="flex items-start justify-between gap-3"><h1 className="!text-[1.75rem]">{nothingClose ? "Nobody's out near you yet" : pick.asked ? `Waiting for ${pick.hostName} to say yes` : pick.mine ? "You're in this one" : `${pick.hostName} ${pick.phase === "active" ? "is cleaning now" : "is planning a cleanup"}`}</h1>{selected && <Close onClick={() => select(null)} />}</div>
                  {nothingClose && <><Link href="/new" className="btn btn-go mt-3 w-full">Start one here</Link><p className="mt-4 font-bold">The closest one</p></>}
                  <Link href={`/c/${pick.id}`} className="mt-3 flex items-center gap-3.5"><Avatar name={pick.hostName} face={pick.hostFace} size={60} />
                    <span className="min-w-0 leading-snug"><strong className="block text-lg">{pick.title}</strong><span className="hint block">{pick.area}{near && `, ${km(away(pick)!)}`}</span><When c={pick} /></span></Link>
                  {!nothingClose && <Link href={`/c/${pick.id}`} className="btn btn-go mt-4 w-full"><Busy>{pick.mine ? "Open cleanup" : pick.capacity > pick.going ? `Join ${pick.hostName}` : "See cleanup"}</Busy></Link>}
                </>
              ) : <><h1 className="!text-[1.75rem]">Nobody&apos;s out yet</h1><p className="mt-1">Someone has to go first. Start one where you are and send friends the link.</p><Link href="/new" className="btn btn-go mt-4 w-full">Start a cleanup</Link></>}
            </div>
            <button type="button" aria-expanded={open} onClick={toggle} className="link mx-auto flex min-h-11 items-center gap-1 sm:hidden"><ChevronUp size={20} className={open ? "rotate-180" : ""} aria-hidden />{open ? "Back to the map" : `See all ${cleanups.length + spots.length} on the map`}</button>
            <div className={open ? "" : "hidden sm:mt-5 sm:block"}>
              <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-3 pt-1" role="group" aria-label="Filter">
                {FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => set({ show: k === "all" ? null : k, at: null })} className={`chip shrink-0 ${filter === k ? "chip-on" : ""}`}>{l}</button>)}
              </div>
              <ul className="space-y-2.5">{shown.map((c) => <li key={c.id}><CleanupRow c={c} away={away(c)} /></li>)}</ul>
              {filter !== "spots" && !shown.length && <p className="card p-4">Nobody here yet. <Link className="link" href="/new">Start a cleanup</Link></p>}
              {spotList.length > 0 && <><h2 className="mb-2 mt-6">Needs cleaning</h2><ul className="space-y-2.5">{spotList.map((s) => <li key={s.id}><SpotRow s={s} away={away(s)} /></li>)}</ul></>}
              {filter === "spots" && !spotList.length && <p className="card p-4">No reported spots at the moment.</p>}
              <Link href="/spots/new" className="btn mt-4 w-full"><Plus size={20} aria-hidden /> Report a dirty spot</Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

/** Shows that a tapped link is on its way, for slow connections. */
function Busy({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return pending ? "Opening…" : children;
}

const Close = ({ onClick }: { onClick: () => void }) => <button type="button" aria-label="Close" onClick={onClick} className="-mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-full hover:bg-card"><X size={22} aria-hidden /></button>;

function When({ c }: { c: CleanupCard }) {
  const left = c.capacity - c.going, room = left > 0 ? `${plural(left, "place")} left` : "full";
  return <span className={`block font-bold ${c.phase === "active" ? "text-live" : ""}`}>{c.phase === "active" ? `On until ${fmtTime(c.endsAt)}` : fmtWhen(c.startsAt)}, <span className="whitespace-nowrap">{room}</span></span>;
}

export function CleanupRow({ c, away = null }: { c: CleanupCard; away?: number | null }) {
  return (
    <Link href={`/c/${c.id}`} className="card flex items-center gap-3.5 p-3.5 hover:bg-[#dfe9fb]">
      <Avatar name={c.hostName} face={c.hostFace} size={50} />
      <span className="min-w-0 flex-1 leading-snug"><strong className="block text-lg leading-tight">{c.title}</strong><span className="hint block">{c.hostName}, {c.area}{away !== null && `, ${km(away)}`}</span><When c={c} />
        {c.gearNeeded.length > 0 && <span className="hint block">Bring: {c.gearNeeded.map((g) => GEAR[g as Gear].toLowerCase()).join(", ")}</span>}</span>
      <span className="link shrink-0"><Busy>{c.mine ? "Open" : c.capacity > c.going ? "Join" : "See"}</Busy></span>
    </Link>
  );
}

export const SpotRow = ({ s, away = null }: { s: Spot; away?: number | null }) => (
  <Link href={`/spots/${s.id}`} className="card flex items-center gap-4 p-3.5 pl-5 hover:bg-[#dfe9fb]">
    <span className={`pin pin-spot shrink-0 ${s.hazard ? "pin-hazard" : ""}`} aria-hidden />
    <span className="leading-snug"><strong className="block">{s.place}</strong><span className="hint">{s.area}{away !== null && `, ${km(away)}`}. {s.hazard ? "Hazard, don't touch" : `${s.size[0].toUpperCase()}${s.size.slice(1)} job`}</span></span>
  </Link>
);

/** The map on the logged-out page. Tapping a pin opens that place. */
export function PosterMap({ cleanups, spots }: { cleanups: CleanupCard[]; spots: Spot[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const c = cleanups.find((x) => x.id === selected), s = spots.find((x) => x.id === selected);
  return (
    <div>
      <div className="relative">
        <MapView pins={pinsFor(cleanups, spots)} selected={selected} onSelect={setSelected} fit className="h-[440px] rounded-[22px] lg:h-[560px]" />
        <div role="status" className="absolute inset-x-3 bottom-3 mx-auto max-w-xl rounded-[18px] shadow-[0_6px_24px_rgb(10_42_94/.3)] empty:hidden">{c ? <CleanupRow c={c} /> : s ? <SpotRow s={s} /> : null}</div>
      </div>
      <p className="hint mt-3">Pins show the rough area. You get the exact place once you&apos;re in the group.</p>
    </div>
  );
}
