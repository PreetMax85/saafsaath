import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { safeNext } from "@/lib/format";
import { getViewer } from "@/server/auth";

export const metadata: Metadata = { title: "Log in" };

export default async function Login({ searchParams }: PageProps<"/login">) {
  const q = await searchParams, next = safeNext(q.next);
  if (await getViewer()) redirect(next);
  const demo = process.env.DEMO_MODE === "1"
    ? [{ email: "asha@demo.local", label: "Volunteer (Asha)" }, { email: "rohan@demo.local", label: "Host (Rohan)" }, { email: "mod@demo.local", label: "Moderator" }] : [];
  return <div className="mx-auto max-w-md px-4 py-8"><AuthForm create={q.new === "1"} next={next} google={!!process.env.GOOGLE_CLIENT_ID} demo={demo} /></div>;
}
