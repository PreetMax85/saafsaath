"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { MapView, type Pin } from "./map";
import { GEAR, type Gear } from "@/domain/options";
import { distanceM } from "@/domain/geo";
import { fmtTime, fmtWhen, plural } from "@/lib/format";
import type { CleanupCard } from "@/server/cleanups";

type Spot = { id: string; lat: number; lng: number; area: string; place: string; size: string; hazard: boolean };
type Filter = "all" | "live" | "drive" | "spots";

export function Explore({ cleanups, spots }: { cleanups: CleanupCard[]; spots: Spot[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [near, setNear] = useState<{ lat: number; lng: number } | null>(null);
  const [locError, setLocError] = useState("");

  const shown = useMemo(() => {
    const list = cleanups.filter((c) => filter === "all" || (filter === "live" ? c.phase === "active" : filter === "drive" ? c.phase !== "active" : false));
    if (near) return [...list].sort((a, b) => distanceM(near, a) - distanceM(near, b));
    return [...list].sort((a, b) => Number(b.phase === "active") - Number(a.phase === "active") || a.startsAt.localeCompare(b.startsAt));
  }, [cleanups, filter, near]);
  const spotList = filter === "all" || filter === "spots" ? spots : [];

  const pins: Pin[] = [
    ...spotList.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, type: s.hazard ? "hazard" as const : "spot" as const, label: `Needs cleaning: ${s.place}` })),
    ...shown.map((c) => ({ id: c.id, lat: c.lat, lng: c.lng, type: c.phase === "active" ? "live" as const : "drive" as const, label: `${c.title}, ${plural(c.going, "person", "people")} going`, count: c.going })),
  ];
  const select = (id: string) => { setSelected(id); document.getElementById(`item-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
  const sortNear = () => {
    setLocError("");
    navigator.geolocation.getCurrentPosition((p) => setNear({ lat: p.coords.latitude, lng: p.coords.longitude }), () => setLocError("We couldn't get your location."), { timeout: 10_000 });
  };
  const filters: [Filter, string][] = [["all", "Everything"], ["live", "Happening now"], ["drive", "Planned"], ["spots", "Needs cleaning"]];

  return (
    <div className="lg:grid lg:grid-cols-[430px_1fr]">
      <MapView pins={pins} selected={selected} onSelect={select} fit className="h-[38dvh] min-h-64 lg:sticky lg:top-0 lg:order-2 lg:h-[calc(100dvh-68px)]" />
      <section className="p-4 lg:max-h-[calc(100dvh-68px)] lg:overflow-y-auto" aria-label="Cleanups">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-3" role="group" aria-label="Filter">
          {filters.map(([k, label]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`chip shrink-0 ${filter === k ? "!border-ink !bg-ink text-white" : ""}`}>{label}</button>)}
        </div>
        {!near ? <button type="button" className="link mb-3" onClick={sortNear}>Show nearest first</button> : <p className="hint mb-3">Nearest first</p>}
        {locError && <p role="alert" className="mb-3">{locError}</p>}
        <ul className="space-y-3">
          {shown.map((c) => (
            <li key={c.id} id={`item-${c.id}`}><Card c={c} on={selected === c.id} away={near ? distanceM(near, c) : null} /></li>
          ))}
        </ul>
        {filter !== "spots" && shown.length === 0 && (
          <div className="card p-5">
            <h2>Nobody&apos;s out {filter === "live" ? "right now" : "yet"}</h2>
            <p className="mt-1">Someone has to go first. Start one where you are and share the link with friends.</p>
            <Link href="/new" className="btn btn-go mt-4">Start a cleanup</Link>
          </div>
        )}
        {spotList.length > 0 && (
          <>
            <h2 className="mb-2 mt-7">Needs cleaning</h2>
            <ul className="space-y-2">
              {spotList.map((s) => (
                <li key={s.id} id={`item-${s.id}`}>
                  <Link href={`/spots/${s.id}`} className={`card flex items-center gap-4 p-3 pl-5 hover:border-ink ${selected === s.id ? "outline-3 outline-vis" : ""}`}>
                    <span className={`pin pin-spot shrink-0 ${s.hazard ? "pin-hazard" : ""}`} aria-hidden />
                    <span><span className="block font-semibold leading-snug">{s.place}</span><span className="hint">{s.area}. {s.hazard ? "Hazard, don't touch" : `${s.size[0].toUpperCase()}${s.size.slice(1)} job`}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        {filter === "spots" && spotList.length === 0 && <p className="card p-5">No reported spots at the moment.</p>}
        <Link href="/spots/new" className="btn mt-4 w-full">Report a dirty spot</Link>
      </section>
    </div>
  );
}

function Card({ c, on, away }: { c: CleanupCard; on: boolean; away: number | null }) {
  const live = c.phase === "active";
  const left = c.capacity - c.going;
  return (
    <Link href={`/c/${c.id}`} className={`card block p-4 hover:border-ink ${on ? "outline-3 outline-vis" : ""}`}>
      <span className="flex items-center gap-2 font-semibold">
        {live ? <><span className="pulse size-2.5 rounded-full bg-live" aria-hidden /><span className="text-live">Cleaning now, until {fmtTime(c.endsAt)}</span></> : fmtWhen(c.startsAt)}
      </span>
      <span className="mt-1 block text-xl font-bold leading-tight [font-stretch:85%]">{c.title}</span>
      <span className="hint mt-1 block">{c.area}{away !== null && `, about ${(away / 1000).toFixed(1)} km away`}. Host: {c.hostName.split(" ")[0]}{c.hostDone > 0 && ` (${plural(c.hostDone, "verified cleanup")})`}</span>
      <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <strong>{c.going} going</strong>
        <span className="hint">{left > 0 ? `${plural(left, "place")} left` : "Full"}</span>
        {c.mine && <span className="rounded bg-vis px-2 font-semibold">You&apos;re in this</span>}
      </span>
      {c.gearNeeded.length > 0 && <span className="hint mt-1 block">Could use: {c.gearNeeded.map((g) => GEAR[g as Gear].toLowerCase()).join(", ")}</span>}
    </Link>
  );
}
