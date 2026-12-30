import { PageHead } from "@/components/page-head";
import type { Metadata } from "next";
import { SpotForm } from "@/components/spot-form";
import { requireViewer } from "@/server/auth";
export const metadata: Metadata = { title: "Report a dirty spot" };
export default async function NewSpot() {
  await requireViewer("/spots/new");
  return <><PageHead title="Report a dirty spot" width="max-w-xl">So someone with an hour to spare can find it.</PageHead><div className="mx-auto max-w-xl px-4 py-6"><SpotForm /></div></>;
}
