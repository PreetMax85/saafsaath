import { getDb } from "@/db";
import { getViewer } from "@/server/auth";
import { readPhoto } from "@/server/community";

export async function GET(_: Request, { params }: RouteContext<"/api/photos/[id]">) {
  const r = await readPhoto(await getDb(), await getViewer(), (await params).id);
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(r.photo.bytes), {
    headers: {
      "Content-Type": r.photo.mime,
      "Content-Security-Policy": "default-src 'none'",
      // Short, so hiding a cleanup also takes its photos down quickly.
      "Cache-Control": r.isPublic ? "public, max-age=300" : "private, no-store",
    },
  });
}
