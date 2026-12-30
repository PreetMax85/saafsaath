import { PageHead } from "@/components/page-head";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapView } from "@/components/map";
import { PhotoButton, ReportButton, ShareButton } from "@/components/ui";
import { getDb } from "@/db";
import { BRAND } from "@/lib/brand";
import { fmtDate } from "@/lib/format";
import { getViewer } from "@/server/auth";
import { getSpot } from "@/server/community";

export async function generateMetadata({ params }: PageProps<"/spots/[id]">): Promise<Metadata> {
  const s = await getSpot(await getDb(), null, (await params).id);
  return { title: s?.place ?? "Spot" };
}
export default async function SpotPage({ params }: PageProps<"/spots/[id]">) {
  const [db, me] = [await getDb(), await getViewer()];
  const s = await getSpot(db, me, (await params).id);
  if (!s) notFound();
  return (
    <>
    <PageHead title={s.place}><strong>{s.status === "cleaned" ? `Cleaned ${fmtDate(s.cleanedAt!)}` : s.hazard ? "Hazard: don't touch" : "Needs cleaning"}.</strong> {s.area}, reported {fmtDate(s.createdAt)}. {s.size[0].toUpperCase() + s.size.slice(1)} job.</PageHead>
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      {s.note && <p>{s.note}</p>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {s.photos.map((p) => <img key={p.id} src={`/api/photos/${p.id}`} alt="The spot" className="w-full rounded-xl" />)}
      <MapView className="h-60 rounded-[18px]" center={{ lat: s.lat, lng: s.lng }} zoom={15.5} pins={[{ id: s.id, lat: s.lat, lng: s.lng, type: s.hazard ? "hazard" : "spot", label: s.place }]} />
      {s.status === "open" && (s.hazard
        ? <div><p className="mb-3 rounded-xl bg-live-soft p-4">This needs trained workers with the right equipment. Keep your distance and tell the municipal corporation.</p><a className="btn btn-go w-full" href={`tel:${BRAND.helpline.tel}`}>Call {BRAND.helpline.shown}</a><p className="hint mt-1">{BRAND.helpline.name}, free, {BRAND.helpline.hours}.</p></div>
        : <div className="grid gap-3 sm:grid-cols-2"><Link className="btn btn-go" href={`/new?spot=${s.id}`}>Clean it now</Link><Link className="btn" href={`/new?spot=${s.id}&kind=drive`}>Plan a drive here</Link></div>)}
      {s.isReporter && s.photos.length < 3 && s.status === "open" && <PhotoButton id={s.id} kind="spot" label="Add a photo of the spot" done={s.photos.length > 0} />}
      <div className="flex gap-2"><ShareButton className="btn btn-sm" path={`/spots/${s.id}`} text={`This spot in ${s.area} needs cleaning: ${s.place}.`} />{me && !s.isReporter && <ReportButton type="spot" id={s.id} label="Report this post" />}</div>
    </div>
    </>
  );
}
