import { PageHead } from "@/components/page-head";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { liftSuspension, resolveReport } from "@/app/actions";
import { ActButton } from "@/components/ui";
import { getDb } from "@/db";
import { REPORT_REASONS } from "@/domain/options";
import { fmtWhen } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { moderationQueue } from "@/server/community";

export const metadata: Metadata = { title: "Moderation" };
export default async function Admin() {
  const me = await requireViewer("/admin");
  if (me.role !== "moderator") notFound();
  const all = await moderationQueue(await getDb(), me);
  const open = all.filter((r) => r.status === "open"), closed = all.filter((r) => r.status !== "open");
  return (
    <>
    <PageHead title="Moderation" width="max-w-3xl" />
    <div className="mx-auto max-w-3xl px-4 py-6">
      {open.length === 0 && <p className="card p-5">No open reports.</p>}
      <ul className="space-y-4">{open.map((r) => (
        <li key={r.id} className="card p-5">
          <p className="hint">{REPORT_REASONS[r.reason as keyof typeof REPORT_REASONS]}. Reported by {r.reporter}, {fmtWhen(r.createdAt)}</p>
          <h2 className="mt-1">{r.href ? <Link className="link" href={r.href}>{r.label}</Link> : r.label}</h2>
          {r.owner && <p>By {r.owner.name}{r.owner.suspendedAt && " (suspended)"}</p>}{r.details && <p className="mt-2 border-l-4 border-line pl-3">{r.details}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <ActButton className="btn btn-sm" action={resolveReport.bind(null, r.id, "dismiss")}>No action</ActButton>
            {r.targetType !== "user" && <ActButton className="btn btn-sm" action={resolveReport.bind(null, r.id, "hide")}>Remove {r.targetType}</ActButton>}
            {r.owner && <ActButton className="btn btn-bad btn-sm" confirm={`Suspend ${r.owner.name}?`} action={resolveReport.bind(null, r.id, "suspend")}>{r.targetType === "user" ? "Suspend account" : "Remove and suspend"}</ActButton>}
          </div></li>))}</ul>
      {closed.length > 0 && <section className="mt-8"><h2 className="mb-3">Handled</h2><ul className="card divide-y divide-line px-4">{closed.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><span>{r.label}<span className="hint block">{{ dismiss: "No action", hide: "Removed", suspend: "Suspended" }[r.resolution ?? "dismiss"]}</span></span>{r.owner?.suspendedAt && <ActButton className="btn btn-sm" action={liftSuspension.bind(null, r.owner.id)}>Lift suspension</ActButton>}</li>)}</ul></section>}
    </div>
    </>
  );
}
