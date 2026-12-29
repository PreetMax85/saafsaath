import type { Metadata } from "next";
import { SpotForm } from "@/components/spot-form";
import { requireViewer } from "@/server/auth";
export const metadata: Metadata = { title: "Report a dirty spot" };
export default async function NewSpot() {
  await requireViewer("/spots/new");
  return <div className="mx-auto max-w-xl px-4 py-6"><h1 className="mb-6">Report a dirty spot</h1><SpotForm /></div>;
}
