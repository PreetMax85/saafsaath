"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { acceptSafety } from "@/app/actions";
import { ErrorText, useAct } from "./ui";

export function SafetyForm({ next }: { next: string }) {
  const router = useRouter();
  const [adult, setAdult] = useState(false);
  const [rules, setRules] = useState(false);
  const { pending, error, run } = useAct();
  return (
    <div className="card space-y-3 p-5">
      <label className="flex gap-3"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={adult} onChange={(e) => setAdult(e.target.checked)} />I&apos;m 18 or older.</label>
      <label className="flex gap-3"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={rules} onChange={(e) => setRules(e.target.checked)} />I&apos;ll follow these rules. I understand I take part at my own risk.</label>
      <button type="button" className="btn btn-go w-full" disabled={pending} onClick={() => run(() => acceptSafety(adult, rules), () => router.push(next))}>Agree and continue</button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
