import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProfileView } from "@/components/profile";
import { ReportButton } from "@/components/ui";
import { getDb } from "@/db";
import { getViewer } from "@/server/auth";
import { getProfile } from "@/server/community";

export const metadata: Metadata = { title: "Profile", robots: { index: false } };
export default async function Profile({ params }: PageProps<"/u/[id]">) {
  const [p, me] = [await getProfile(await getDb(), (await params).id), await getViewer()];
  if (!p || (p.suspendedAt && me?.role !== "moderator")) notFound();
  return <div className="mx-auto max-w-2xl space-y-8 px-4 py-6"><ProfileView p={p} />{me && me.id !== p.id && <ReportButton type="user" id={p.id} ownerId={p.id} ownerName={p.name} />}</div>;
}
