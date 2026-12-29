"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { reportSpot } from "@/app/actions";
import { MapView } from "./map";
import { ErrorText, Radios, useAct } from "./ui";

export function SpotForm() {
  const router = useRouter();
  const { pending, error, run, setError } = useAct();
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [size, setSize] = useState<"small" | "medium" | "large">("small");
  const [hazard, setHazard] = useState<"no" | "yes">("no");
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!pos) return setError("Move the map to the spot.");
    const d = new FormData(e.currentTarget);
    run(() => reportSpot({ ...pos, size, hazard: hazard === "yes", place: d.get("place"), note: d.get("note") }), (id) => router.push(`/spots/${id}`));
  };
  return (
    <form onSubmit={submit} className="space-y-6">
      <div><p className="label">Where is it?</p><p className="hint mb-2">This location is public, so only mark public places.</p><MapView onPick={setPos} zoom={13} className="h-72 rounded-[14px] border border-line" /></div>
      <label className="block"><span className="label">Describe the place</span><input className="field" name="place" required minLength={4} maxLength={120} placeholder="Footpath behind the bus stop" /></label>
      <Radios name="size" legend="How big a job?" value={size} onChange={setSize} options={{ small: "Small: one person", medium: "Medium: a few people", large: "Large: needs a drive" }} />
      <Radios name="hazard" legend="Anything dangerous there?" value={hazard} onChange={setHazard} options={{ no: "No, just litter", yes: "Yes: needles, glass, chemicals…" }} />
      {hazard === "yes" && <p className="rounded-xl bg-live-soft p-4">Don&apos;t touch it. We&apos;ll mark it as a hazard so volunteers stay away. We don&apos;t pass reports to the city yet, so please tell the municipal corporation too.</p>}
      <label className="block"><span className="label">Anything else? (optional)</span><textarea className="field" name="note" rows={2} maxLength={500} /></label>
      <button className="btn btn-go w-full text-lg" disabled={pending}>{pending ? "Saving…" : "Report this spot"}</button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
