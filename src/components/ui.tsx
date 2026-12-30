"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Camera, Flag, Share2 } from "lucide-react";
import { addPhoto, blockUser, fileReport, type Result } from "@/app/actions";
import { REPORT_REASONS } from "@/domain/options";

/** Runs a server action and keeps its pending and error state. */
export function useAct() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const run = <T,>(fn: () => Promise<Result<T>>, done?: (d: T) => void) => start(async () => {
    setError("");
    try {
      const r = await fn();
      if (r.ok) done?.(r.data); else setError(r.error);
    } catch { setError("You seem to be offline. Nothing was lost, so try again when you're connected."); }
  });
  return { pending, error, run, setError };
}

export const ErrorText = ({ children }: { children: ReactNode }) => children ? <p role="alert" className="mt-2 font-semibold text-bad">{children}</p> : null;

export function ActButton({ action, children, className = "btn", confirm: ask, then }: {
  action: () => Promise<Result>; children: ReactNode; className?: string; confirm?: string; then?: string;
}) {
  const { pending, error, run } = useAct();
  const router = useRouter();
  return (
    <span className="inline-block">
      <button type="button" disabled={pending} className={className} onClick={() => { if (!ask || confirm(ask)) run(action, () => then && router.push(then)); }}>{children}</button>
      <ErrorText>{error}</ErrorText>
    </span>
  );
}

export function Chips<K extends string>({ options, value, onChange, legend, hint }: { options: Record<K, string>; value: K[]; onChange: (v: K[]) => void; legend: string; hint?: string }) {
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      {hint && <p className="hint mb-2">{hint}</p>}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(options) as K[]).map((k) => (
          <label key={k} className="chip relative"><input type="checkbox" checked={value.includes(k)} onChange={(e) => onChange(e.target.checked ? [...value, k] : value.filter((x) => x !== k))} />{options[k]}</label>
        ))}
      </div>
    </fieldset>
  );
}

export function Radios<K extends string>({ options, value, onChange, legend, name }: { options: Partial<Record<K, string>>; value: K | null; onChange: (v: K) => void; legend: string; name: string }) {
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(options) as K[]).map((k) => (
          <label key={k} className="chip relative"><input type="radio" name={name} checked={value === k} onChange={() => onChange(k)} />{options[k]}</label>
        ))}
      </div>
    </fieldset>
  );
}

/** Redraws the photo smaller in the browser. This also strips the hidden GPS data phones add. */
async function shrink(file: File) {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, 1400 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob>((ok, no) => c.toBlob((b) => b ? ok(b) : no(new Error("encode")), "image/jpeg", 0.8));
}

export function PhotoButton({ id, kind, label, done, later }: { id: string; later?: boolean; kind: "before" | "after" | "spot"; label: string; done?: boolean }) {
  const { pending, error, run, setError } = useAct();
  return (
    <div>
      <label className={`btn w-full ${done || later ? "" : "btn-go"} ${pending ? "opacity-60" : ""} has-focus-visible:outline-3`}>
        <Camera size={20} aria-hidden /> {pending ? "Uploading…" : done ? `Add another ${kind} photo` : label}
        <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={pending} onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          let blob: Blob;
          try { blob = await shrink(file); } catch { return setError("We couldn't read that file. Try another photo."); }
          const form = new FormData();
          form.set("photo", blob); form.set("kind", kind); form.set("id", id);
          run(() => addPhoto(form));
        }} />
      </label>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function ShareButton({ text, path, className = "btn" }: { text: string; path: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" className={className} onClick={async () => {
      const url = location.origin + path;
      try {
        if (navigator.share) return await navigator.share({ text, url });
        await navigator.clipboard.writeText(`${text} ${url}`);
        setCopied(true); setTimeout(() => setCopied(false), 2500);
      } catch { /* closing the share sheet is not an error */ }
    }}><Share2 size={18} aria-hidden /> <span aria-live="polite">{copied ? "Link copied" : "Share"}</span></button>
  );
}

/** Keeps a running cleanup fresh without a websocket. Stops while the tab is hidden. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) router.refresh(); }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

export function ReportButton({ type, id, ownerId, ownerName, compact, label = "Report" }: { label?: string; type: "cleanup" | "user" | "message" | "spot" | "crew"; id: string; ownerId?: string; ownerName?: string; compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { pending, error, run } = useAct();
  const [reason, setReason] = useState<keyof typeof REPORT_REASONS | null>(null);
  const [details, setDetails] = useState("");
  const [sent, setSent] = useState(false);
  return (
    <>
      <button type="button" className={compact ? "p-2 text-mute hover:text-bad" : "btn btn-sm"} aria-label={compact ? "Report" : undefined} onClick={() => dialog.current?.showModal()}><Flag size={16} aria-hidden /> {!compact && label}</button>
      <dialog ref={dialog} className="m-auto w-[min(92vw,460px)] rounded-2xl p-5 text-left text-ink backdrop:bg-black/50" aria-label="Report a problem">
        {sent ? (
          <div className="space-y-3">
            <h2>Thanks, we have it</h2>
            <p>A moderator will look at this. They won&apos;t tell the other person who reported it.</p>
            <button type="button" className="btn btn-dark" onClick={() => dialog.current?.close()}>Close</button>
          </div>
        ) : (
          <div className="space-y-4">
            <h2>What&apos;s wrong?</h2>
            <p className="rounded-lg bg-live-soft p-3">In danger right now? <a className="link" href="tel:112">Call 112</a> first.</p>
            <Radios name={`reason-${id}`} legend="Reason" options={REPORT_REASONS} value={reason} onChange={setReason} />
            <label className="block"><span className="label">Details (optional)</span><textarea className="field" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} /></label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-dark" disabled={pending || !reason} onClick={() => run(() => fileReport({ targetType: type, targetId: id, reason, details }), () => setSent(true))}>Send report</button>
              {ownerId && <button type="button" className="btn btn-bad" disabled={pending} onClick={() => confirm(`Block ${ownerName}? You won't see each other's cleanups.`) && run(() => blockUser(ownerId), () => { dialog.current?.close(); router.push("/"); })}>Block {ownerName}</button>}
              <button type="button" className="btn" onClick={() => dialog.current?.close()}>Cancel</button>
            </div>
            <ErrorText>{error}</ErrorText>
          </div>
        )}
      </dialog>
    </>
  );
}
