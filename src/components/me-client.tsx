"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createCrew, deleteAccount, markRead, setCrew, updateProfile } from "@/app/actions";
import { AREA_NAMES } from "@/domain/geo";
import { CREW_KINDS } from "@/domain/options";
import { FACES } from "@/lib/art";
import { authClient } from "@/lib/auth-client";
import { Avatar } from "./avatar";
import { ErrorText, Radios, useAct } from "./ui";

export function ProfileForm({ name, area, face, memberNo }: { name: string; memberNo: string | null; area: string | null; face: string | null }) {
  const { pending, error, run } = useAct();
  const [saved, setSaved] = useState(false);
  const [look, setLook] = useState(face);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); setSaved(false); run(() => updateProfile({ name: d.get("name"), homeArea: d.get("area") || null, memberNo: d.get("no"), face: look }), () => setSaved(true)); }}>
      <fieldset><legend className="label">Your picture</legend><p className="hint mb-2">People see this on the map when you host.</p>
        <div className="flex flex-wrap gap-2.5">{[null, ...Object.keys(FACES)].map((k) => (
          <label key={k ?? "none"} className="relative rounded-full p-1 has-checked:bg-leaf has-focus-visible:outline-3"><input type="radio" name="face" className="sr-only" checked={look === k} onChange={() => setLook(k)} aria-label={k ? FACES[k].label : "My initial"} /><Avatar name={name} face={k} size={56} /></label>))}</div></fieldset>
      <label className="block"><span className="label">Name</span><input className="field" name="name" defaultValue={name} required minLength={2} maxLength={60} /></label>
      <label className="block"><span className="label">Your area (only you see this)</span><select className="field" name="area" defaultValue={area ?? ""}><option value="">Not set</option>{AREA_NAMES.map((a) => <option key={a}>{a}</option>)}</select></label>
      <label className="block"><span className="label">College roll or ID number (optional)</span><input className="field" name="no" defaultValue={memberNo ?? ""} maxLength={40} autoComplete="off" /><span className="hint">Only the host sees it, in the attendance list of a cleanup you came to.</span></label>
      <button className="btn" disabled={pending}>Save</button>{saved && !pending && <span role="status" className="ml-3">Saved</span>}<ErrorText>{error}</ErrorText>
    </form>
  );
}

export function CrewForm({ crews, current }: { crews: { id: string; name: string }[]; current: { id: string; name: string } | null }) {
  const { pending, error, run } = useAct();
  const [kind, setKind] = useState<keyof typeof CREW_KINDS>("college");
  if (current) return <div className="space-y-3"><p>You&apos;re in <strong>{current.name}</strong>. Your points count towards its total.</p><button type="button" className="btn btn-sm" disabled={pending} onClick={() => confirm(`Leave ${current.name}? Your points leave with you.`) && run(() => setCrew(null))}>Leave crew</button><ErrorText>{error}</ErrorText></div>;
  return (
    <div className="space-y-4">
      <p>Represent your college, society or group of friends.</p>
      {crews.length > 0 && <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); const id = String(new FormData(e.currentTarget).get("crew")); run(() => setCrew(id)); }}><label className="min-w-0 flex-1"><span className="label">Join a crew</span><select className="field" name="crew" required defaultValue=""><option value="" disabled>Choose</option>{crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><button className="btn" disabled={pending}>Join</button></form>}
      <details><summary className="link">Start a new crew</summary>
        <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); const name = new FormData(e.currentTarget).get("name"); run(() => createCrew({ name, kind })); }}>
          <label className="block"><span className="label">Crew name</span><input className="field" name="name" required minLength={3} maxLength={60} /></label>
          <Radios name="crewkind" legend="What is it?" options={CREW_KINDS} value={kind} onChange={setKind} /><button className="btn" disabled={pending}>Create crew</button>
        </form></details>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** Marks updates as read once they've been on screen for a moment. */
export function MarkRead() {
  useEffect(() => { const t = setTimeout(() => { markRead(); }, 2500); return () => clearTimeout(t); }, []);
  return null;
}
export function LogOut() {
  const router = useRouter();
  return <button type="button" className="btn btn-sm" onClick={async () => { await authClient.signOut(); router.push("/"); router.refresh(); }}>Log out</button>;
}

export function DeleteAccount() {
  const router = useRouter();
  const { pending, error, run } = useAct();
  return (
    <details>
      <summary className="link">Delete my account</summary>
      <div className="card mt-3 space-y-3 p-5">
        <p>This removes your name, email, messages and crew, and cancels anything you&apos;re hosting. Photos and bag counts from finished cleanups stay, without your name. It can&apos;t be undone.</p>
        <button type="button" className="btn btn-bad" disabled={pending} onClick={() => confirm("Delete your account for good?") && run(deleteAccount, () => { router.push("/"); router.refresh(); })}>Delete my account</button>
        <ErrorText>{error}</ErrorText>
      </div>
    </details>
  );
}
