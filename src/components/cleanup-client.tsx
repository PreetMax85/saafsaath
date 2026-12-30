"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { addGuest, cancelCleanup, checkIn, finishCleanup, joinCleanup, postMessage } from "@/app/actions";
import { DISPOSAL, GEAR, type DisposalPlan, type Gear } from "@/domain/options";
import { RULES, shoutoutLimit } from "@/domain/points";
import { fmtTime } from "@/lib/format";
import { Chips, ErrorText, Radios, ReportButton, useAct } from "./ui";

export function JoinForm({ id, needed, approval, full }: { id: string; needed: Gear[]; approval: boolean; full: boolean }) {
  const [bringing, setBringing] = useState<Gear[]>([]);
  const { pending, error, run } = useAct();
  return (
    <div className="card space-y-4 p-5">
      {full && <div><h2>This cleanup is full</h2><p className="mt-1">You can wait for a place. {approval ? "The host picks who gets it." : "If one comes up, you're in, and you'll get an update here."}</p></div>}
      <Chips legend="Can you bring anything?" hint={needed.length ? `The host could use ${needed.map((g) => GEAR[g].toLowerCase()).join(", ")}.` : "It's fine to come with just yourself."} options={GEAR} value={bringing} onChange={setBringing} />
      <button type="button" className="btn btn-go w-full text-lg" disabled={pending} onClick={() => run(() => joinCleanup(id, bringing))}>{pending ? "Joining…" : full ? "Join the waiting list" : approval ? "Ask to join" : "Join this cleanup"}</button>
      {!full && <p className="hint">{approval ? "You'll see the exact meeting point once the host says yes." : "You'll see the exact meeting point as soon as you join."}</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function CheckInForm({ id }: { id: string }) {
  const { pending, error, run } = useAct();
  const [code, setCode] = useState("");
  return (
    <form className="card space-y-3 border-[3px] border-ink !bg-white p-5" onSubmit={(e) => { e.preventDefault(); run(() => checkIn(id, code)); }}>
      <h2>Are you there?</h2>
      <label className="block"><span className="label">Type the code on the host&apos;s phone</span><input className="field num text-3xl tracking-widest" inputMode="numeric" autoComplete="off" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></label>
      <button className="btn btn-go w-full text-lg" disabled={pending}>{pending ? "Checking…" : "Check in"}</button>
      <p className="hint">Phone trouble? Ask the host to mark you as here.</p>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

export function FinishForm({ id, people, photoKinds, stayed, unmarked, solo }: { solo: boolean; id: string; unmarked: number; stayed: number; people: { userId: string; name: string; checkinMethod: string | null }[]; photoKinds: { before: boolean; after: boolean } }) {
  const { pending, error, run, setError } = useAct();
  const [bags, setBags] = useState("");
  const [weight, setWeight] = useState("");
  const [disposal, setDisposal] = useState<DisposalPlan | null>(null);
  const [recap, setRecap] = useState("");
  const [shout, setShout] = useState<Record<string, string>>({});
  const limit = shoutoutLimit(people.length + 1);
  const missing = [!photoKinds.before && "a before photo", !photoKinds.after && "an after photo", !people.some((p) => p.checkinMethod === "code") ? "someone else checked in with the code" : stayed < 2 && `two people staying ${RULES.minMinutes} minutes`].filter(Boolean);
  return (
    <div className="space-y-5">
      {!solo && missing.length > 0 && <p className="rounded-xl bg-live-soft p-3">You can finish now, but it won&apos;t count towards rankings without {missing.join(" and ")}.</p>}
      <div className="grid grid-cols-2 gap-3">
        <label><span className="label">Bags filled</span><input className="field" type="number" inputMode="numeric" min={0} max={1000} value={bags} onChange={(e) => setBags(e.target.value)} /></label>
        <label><span className="label">Weight in kg (optional)</span><input className="field" type="number" inputMode="decimal" min={0} step="0.5" value={weight} onChange={(e) => setWeight(e.target.value)} /></label>
      </div>
      <Radios name="disposal" legend="Where did the bags go?" options={DISPOSAL} value={disposal} onChange={setDisposal} />
      {people.length > 0 && (
        <details><summary className="link">Give a shout-out ({limit} at most, 5 points each)</summary><fieldset className="mt-2 space-y-2">
          <legend className="sr-only">Shout-outs</legend>
          {people.map((p) => (
            <div key={p.userId}>
              <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-ink" checked={p.userId in shout} disabled={!(p.userId in shout) && Object.keys(shout).length >= limit} onChange={(e) => setShout((s) => { const n = { ...s }; if (e.target.checked) n[p.userId] = ""; else delete n[p.userId]; return n; })} />{p.name}</label>
              {p.userId in shout && <input className="field" aria-label={`Why ${p.name}?`} placeholder="What did they do?" maxLength={120} value={shout[p.userId]} onChange={(e) => setShout((s) => ({ ...s, [p.userId]: e.target.value }))} />}
            </div>
          ))}
        </fieldset></details>
      )}
      <label className="block"><span className="label">How did it go? (optional, public)</span><textarea className="field" rows={2} maxLength={500} value={recap} onChange={(e) => setRecap(e.target.value)} /></label>
      <button type="button" className="btn btn-go w-full text-lg" disabled={pending} onClick={() => {
        if (bags === "") return setError("Enter how many bags you filled. Zero is fine.");
        if (unmarked && !confirm(`${unmarked === 1 ? "One person isn't" : `${unmarked} people aren't`} marked as here, so they won't get points. Finish anyway?`)) return;
        run(() => finishCleanup(id, { bags: Number(bags), weightKg: weight ? Number(weight) : null, disposal, recap, shoutouts: Object.entries(shout).map(([userId, reason]) => ({ userId, reason })) }), () => window.scrollTo(0, 0));
      }}>{pending ? "Saving…" : "Finish cleanup"}</button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function AddGuest({ id }: { id: string }) {
  const { pending, error, run } = useAct();
  const [name, setName] = useState("");
  return (
    <form className="mt-3" onSubmit={(e) => { e.preventDefault(); run(() => addGuest(id, name), () => setName("")); }}>
      <label className="label" htmlFor="guest">Someone came without an account?</label>
      <div className="flex gap-2"><input id="guest" className="field" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name or roll number" /><button className="btn" disabled={pending}>Add</button></div>
      <p className="hint mt-1">They count in your attendance list, but don&apos;t earn points.</p>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

export function CancelForm({ id }: { id: string }) {
  const { pending, error, run } = useAct();
  const router = useRouter();
  const [reason, setReason] = useState("");
  return (
    <details>
      <summary className="link">Cancel this cleanup</summary>
      <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => cancelCleanup(id, reason), () => router.refresh()); }}>
        <label className="block"><span className="label">Tell people why</span><input className="field" required minLength={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Heavy rain" /></label>
        <button className="btn btn-bad" disabled={pending}>Cancel cleanup and tell everyone</button>
        <ErrorText>{error}</ErrorText>
      </form>
    </details>
  );
}

export function Chat({ id, meId, messages, open, done }: { id: string; done: boolean; meId: string; open: boolean; messages: { id: string; body: string; at: Date; userId: string; name: string }[] }) {
  const { pending, error, run } = useAct();
  const [body, setBody] = useState("");
  const list = useRef<HTMLUListElement>(null);
  // Like any chat: the newest message is the one in view.
  useEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight); }, [messages.length]);
  return (
    <section id="chat" aria-label="Group chat">
      <h2 className="mb-3">Group chat</h2>
      {messages.length === 0 && <p className="hint">No messages yet.{!done && " Say when you'll arrive."}</p>}
      <ul ref={list} className="max-h-96 space-y-2 overflow-y-auto">
        {messages.map((m) => (
          <li key={m.id} className={`flex ${m.userId === meId ? "justify-end" : ""}`}>
            <div className={`max-w-[85%] rounded-xl px-3 py-2 ${m.userId === meId ? "bg-vis-soft" : "card"}`}>
              <p className="hint">{m.userId === meId ? "You" : m.name}, {fmtTime(m.at)}</p><p className="break-words">{m.body}</p>
            </div>
            {m.userId !== meId && <ReportButton compact type="message" id={m.id} />}
          </li>
        ))}
      </ul>
      {open && (
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => postMessage(id, body), () => setBody("")); }}>
          <input className="field" aria-label="Message" maxLength={500} required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message the group" />
          <button className="btn btn-go" disabled={pending} aria-label="Send"><Send size={18} aria-hidden /></button>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
