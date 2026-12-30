import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EditForm } from "@/components/edit-form";
import { PageHead } from "@/components/page-head";
import { getDb } from "@/db";
import { inputsInIndia, todayInIndia } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { getCleanup } from "@/server/cleanups";

export const metadata: Metadata = { title: "Change a cleanup" };

export default async function Edit({ params }: PageProps<"/c/[id]/edit">) {
  const { id } = await params;
  const c = await getCleanup(await getDb(), await requireViewer(`/c/${id}/edit`), id);
  if (!c?.isHost || !c.exact) notFound();
  if (!["upcoming", "due", "active"].includes(c.phase)) redirect(`/c/${id}`);
  return (
    <>
      <PageHead title="Change the details" width="max-w-xl">Everyone in the group gets an update if the time or place changes.</PageHead>
      <div className="mx-auto max-w-xl px-4 py-6">
        <EditForm id={c.id} started={c.phase === "active"} today={todayInIndia()} title={c.title} note={c.note} capacity={c.capacity} place={c.exact}
          {...inputsInIndia(c.startsAt)} minutes={Math.round((+c.endsAt - +c.startsAt) / 60_000)} />
      </div>
    </>
  );
}
