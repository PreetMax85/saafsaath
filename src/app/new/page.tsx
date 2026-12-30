import { PageHead } from "@/components/page-head";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NewForm } from "@/components/new-form";
import { getDb } from "@/db";
import { todayInIndia } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { getSpot } from "@/server/community";

export const metadata: Metadata = { title: "Start a cleanup" };

export default async function New({ searchParams }: PageProps<"/new">) {
  const q = await searchParams;
  const spotId = typeof q.spot === "string" ? q.spot : null;
  const kind = q.kind === "drive" ? "drive" : "live";
  const here = `/new?kind=${kind}${spotId ? `&spot=${encodeURIComponent(spotId)}` : ""}`;
  const me = await requireViewer(here);
  if (!me.safetyAcceptedAt) redirect(`/safety?next=${encodeURIComponent(here)}`);
  const spot = spotId ? await getSpot(await getDb(), me, spotId) : null;
  return (
    <>
    <PageHead title="Start a cleanup" width="max-w-xl">Just found a mess? <Link className="font-bold underline underline-offset-4" href="/spots/new">Report the spot</Link> instead.</PageHead>
    <div className="mx-auto max-w-xl px-4 py-6">
      <NewForm today={todayInIndia()} spot={spot && !spot.hazard && spot.status === "open" ? { id: spot.id, lat: spot.lat, lng: spot.lng, place: spot.place } : null} initialKind={kind} />
    </div>
    </>
  );
}
