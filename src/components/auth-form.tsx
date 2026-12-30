"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PageHead } from "./page-head";
import { ErrorText } from "./ui";
import { authClient } from "@/lib/auth-client";

/** Library messages can name internal fields, as in "[body.email] Invalid email address". */
const plain = (m = "") => /email/i.test(m) && /invalid/i.test(m) && !/password/i.test(m) ? "Check your email address. It doesn't look right."
  : /too many requests/i.test(m) ? "Too many tries in a short time. Wait a minute and try again." : m.replace(/^\[[^\]]*\]\s*/, "") || "That didn't work. Please try again.";

export function AuthForm({ next, google, demo, create }: { create: boolean; next: string; google: boolean; demo: { email: string; label: string }[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up">(create ? "up" : "in");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (f: () => Promise<{ error: { message?: string } | null }>) => {
    setBusy(true); setError("");
    try {
      const { error } = await f();
      if (error) { setError(plain(error.message)); setBusy(false); } else { router.push(next); router.refresh(); }
    } catch { setError("You seem to be offline."); setBusy(false); }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const email = String(d.get("email")), password = String(d.get("password"));
    go(() => mode === "in" ? authClient.signIn.email({ email, password }) : authClient.signUp.email({ email, password, name: String(d.get("name")).trim() }));
  };
  return (
    <>
    <PageHead title={mode === "in" ? "Log in" : "Create your account"}>{next !== "/" && (mode === "in" ? "Log in or create an account to continue." : "It's free, and takes a minute.")}</PageHead>
    <div className="mx-auto max-w-2xl px-4 py-6"><div className="max-w-md space-y-5">
      {google && <button type="button" className="btn w-full" disabled={busy} onClick={() => go(() => authClient.signIn.social({ provider: "google", callbackURL: next }))}>Continue with Google</button>}
      <form onSubmit={submit} className="space-y-4">
        {mode === "up" && <label className="block"><span className="label">Your name</span><input className="field" name="name" autoComplete="name" required minLength={2} maxLength={60} /><span className="hint">People you clean with will see this.</span></label>}
        <label className="block"><span className="label">Email</span><input className="field" type="email" name="email" autoComplete="email" required /></label>
        <label className="block"><span className="label">Password</span><input className="field" type="password" name="password" autoComplete={mode === "in" ? "current-password" : "new-password"} required minLength={8} />{mode === "up" && <span className="hint">At least 8 characters.</span>}</label>
        <button className="btn btn-go w-full" disabled={busy}>{busy ? "One moment…" : mode === "in" ? "Log in" : "Create account"}</button>
        <ErrorText>{error}</ErrorText>
      </form>
      <p>{mode === "in" ? "New here?" : "Already have an account?"} <button type="button" className="link" onClick={() => { setMode(mode === "in" ? "up" : "in"); setError(""); }}>{mode === "in" ? "Create an account" : "Log in"}</button></p>
      {demo.length > 0 && (
        <div className="card p-4">
          <h2>Try a demo account</h2>
          <p className="hint mb-3">Demo data only. Nothing here is a real person.</p>
          <div className="flex flex-wrap gap-2">{demo.map((d) => <button key={d.email} type="button" className="btn btn-sm" disabled={busy} onClick={() => go(() => authClient.signIn.email({ email: d.email, password: "demo-password" }))}>{d.label}</button>)}</div>
        </div>
      )}
    </div></div>
    </>
  );
}
