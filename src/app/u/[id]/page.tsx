import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProfileHead, ProfileView } from "@/components/profile";
import { ReportButton } from "@/components/ui";
import { getDb } from "@/db";
import { requireViewer } from "@/server/auth";
import { getProfile } from "@/server/community";

export const metadata: Metadata = { title: "Profile", robots: { index: false } };
export default async function Profile({ params }: PageProps<"/u/[id]">) {
  const { id } = await params;
  const me = await requireViewer(`/u/${id}`);
  const p = await getProfile(await getDb(), me, id);
  if (!p) notFound();
  return <><ProfileHead p={p} /><div className="mx-auto max-w-2xl space-y-8 px-4 py-6"><ProfileView p={p} />{me.id !== p.id && <ReportButton type="user" id={p.id} ownerId={p.id} ownerName={p.name} />}</div></>;
}
