"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { editCleanup } from "@/app/actions";
import { MapView } from "./map";
import { ErrorText, useAct } from "./ui";

type Props = {
  id: string; started: boolean; today: string; title: string; note: string; capacity: number;
  place: { lat: number; lng: number; meetingPoint: string }; day: string; time: string; minutes: number;
};

export function EditForm({ id, started, today, title, note, capacity, place, day, time, minutes }: Props) {
  const router = useRouter();
  const { pending, error, run } = useAct();
  const [moved, setMoved] = useState<{ lat: number; lng: number } | null>(null);
  const [moving, setMoving] = useState(false);
  const lengths = [...new Set([30, 60, 90, 120, 180, 240, 360, minutes])].sort((a, b) => a - b);
  return (
    <form className="space-y-6" onSubmit={(e) => {
      e.preventDefault();
      const d = new FormData(e.currentTarget);
      run(() => editCleanup(id, {
        title: d.get("title"), meetingPoint: d.get("meetingPoint"), note: d.get("note"), capacity: Number(d.get("capacity")),
        // The form is always in India time. An untouched start isn't sent, so it can't fail for being close.
        ...(started ? {} : { minutes: Number(d.get("minutes")), ...(d.get("day") !== day || d.get("time") !== time ? { startsAt: `${d.get("day")}T${d.get("time")}:00+05:30` } : {}), ...moved }),
      }), () => router.push(`/c/${id}`));
    }}>
      {!started && (
        <div className="grid grid-cols-2 gap-3">
          <label><span className="label">Date</span><input className="field" type="date" name="day" required min={today} defaultValue={day} /></label>
          <label><span className="label">Start time</span><input className="field" type="time" name="time" required defaultValue={time} /></label>
          <label className="col-span-2"><span className="label">How long?</span><select className="field" name="minutes" defaultValue={minutes}>{lengths.map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? "s" : ""}`}</option>)}</select></label>
        </div>
      )}
      <label className="block"><span className="label">Meeting point</span><input className="field" name="meetingPoint" required minLength={4} maxLength={160} defaultValue={place.meetingPoint} /><span className="hint">Only people in your group see this.</span></label>
      {!started && (moving
        ? <div><p className="label">Drag the map so the pin sits on the new place</p><MapView onPick={setMoved} center={place} zoom={16} className="h-72 rounded-[18px]" /></div>
        : <button type="button" className="btn btn-sm" onClick={() => setMoving(true)}>Move the pin on the map</button>)}
      <label className="block"><span className="label">People, with you</span><input className="field" type="number" name="capacity" min={1} max={500} required defaultValue={capacity} /></label>
      <label className="block"><span className="label">Title</span><input className="field" name="title" required minLength={4} maxLength={80} defaultValue={title} /></label>
      <label className="block"><span className="label">Note</span><textarea className="field" name="note" rows={3} maxLength={1000} defaultValue={note} /></label>
      <div><button className="btn btn-go w-full" disabled={pending}>{pending ? "Saving…" : "Save changes"}</button><ErrorText>{error}</ErrorText></div>
      <Link className="link flex min-h-11 items-center justify-center" href={`/c/${id}`}>Keep it as it was</Link>
    </form>
  );
}
