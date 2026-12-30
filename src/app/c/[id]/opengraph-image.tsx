import { ImageResponse } from "next/og";
import { getDb } from "@/db";
import { BRAND } from "@/lib/brand";
import { fmtWhen, plural } from "@/lib/format";
import { getCleanup } from "@/server/cleanups";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Cleanup summary";

export default async function OgImage({ params }: { params: Promise<{ id: string }> }) {
  // Viewed as a stranger, so the card can never contain the exact place.
  const c = await getCleanup(await getDb(), null, (await params).id);
  const done = c?.phase === "done";
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#ffc21a", color: "#0a2a5e" }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, padding: 64 }}>
        <div style={{ display: "flex", fontSize: 36 }}>{c ? `${c.area}, ${done ? "done" : c.phase === "active" ? "happening now" : fmtWhen(c.startsAt)}` : BRAND.city}</div>
        <div style={{ display: "flex", fontSize: 84, lineHeight: 1.05, fontWeight: 700 }}>{!c ? BRAND.tagline : done ? `${plural(c.bags ?? 0, "bag")} off the street` : c.title}</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 36 }}><span>{c ? `${plural(c.going, "person", "people")} ${done ? "came" : "going"}` : ""}</span><span>{BRAND.name}</span></div>
      </div>
      <div style={{ display: "flex", height: 40 }}>{Array.from({ length: 15 }, (_, i) => <div key={i} style={{ width: 80, background: i % 2 ? "#fff" : "#d92d20" }} />)}</div>
    </div>, size);
}
