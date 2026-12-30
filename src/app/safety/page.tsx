import { PageHead } from "@/components/page-head";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SafetyForm } from "@/components/safety-form";
import { getDb } from "@/db";
import { safeNext } from "@/lib/format";
import { getCleanup } from "@/server/cleanups";
import { getViewer } from "@/server/auth";

export const metadata: Metadata = { title: "Safety rules" };

const rules = [
  ["Never touch these", "Needles, blades, broken glass, chemicals, batteries, medical waste, dead animals or anything you can't identify. Leave it, warn others, and report the spot as a hazard."],
  ["Cover up", "Wear gloves and closed shoes. Bring water and a cap. Wash your hands before you eat or touch your face."],
  ["Stay off the road", "Don't clean on moving roads, railway land, river edges, drains or steep slopes."],
  ["Meet in public, in daylight", "Tell a friend where you're going. If something feels wrong, leave. You don't owe anyone an explanation."],
  ["Respect people", "Ask before you photograph anyone. Never photograph children. Don't confront people who litter."],
  ["Finish the job", "Know where the bags will go before you fill them. Never burn waste or leave bags by the road."],
];

export default async function Safety({ searchParams }: PageProps<"/safety">) {
  const q = await searchParams, me = await getViewer();
  const c = typeof q.join === "string" ? await getCleanup(await getDb(), me, q.join) : null;
  const next = c ? `/c/${c.id}` : safeNext(q.next);
  if (c && me?.safetyAcceptedAt) redirect(next);
  return (
    <>
    <PageHead title="Before you clean">Two minutes now can save a hospital visit later.</PageHead>
    <div className="mx-auto max-w-2xl px-4 py-6">
      <dl className="mb-6 divide-y divide-line">{rules.map(([t, d]) => <div key={t} className="py-4"><dt className="text-lg font-bold">{t}</dt><dd>{d}</dd></div>)}</dl>
      <p className="mb-6 rounded-xl bg-live-soft p-4 text-lg">In an emergency, <a className="link" href="tel:112">call 112</a>.</p>
      {me && !me.safetyAcceptedAt && <SafetyForm next={next} join={c?.id} ask={c?.needsApproval} />}
      {me?.safetyAcceptedAt && <p className="hint">You&apos;ve agreed to these rules.</p>}
    </div>
    </>
  );
}
