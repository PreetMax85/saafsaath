import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { getDb } from "@/db";
import { SHARE_ART } from "@/lib/art";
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
  const text = !c ? BRAND.tagline : done ? `${plural(c.bags ?? 0, "bag")} off the street` : c.title;
  const [latin, devanagari] = await Promise.all(["latin", "devanagari"].map((f) => readFile(join(process.cwd(), "src/assets/fonts", `baloo2-${f}-800.ttf`))));
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#ffc21a", color: "#0a2a5e", fontFamily: "Baloo, Baloo Deva" }}>
      <div style={{ display: "flex", flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 700, padding: "48px 24px 36px 60px" }}>
          <div style={{ display: "flex", fontSize: 40 }}>साफ साथ&nbsp; {BRAND.name}</div>
          <div style={{ display: "flex", fontSize: text.length > 45 ? 62 : text.length > 26 ? 80 : 100, lineHeight: 1, letterSpacing: "-0.02em" }}>{text}</div>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 38, lineHeight: 1.2 }}>
            <span>{c ? `${c.area}, ${done ? "done" : c.phase === "active" ? "happening now" : c.phase === "cancelled" ? "cancelled" : fmtWhen(c.startsAt)}` : BRAND.city}</span>
            <span>{c && c.capacity > 1 ? `${plural(c.going, "person", "people")} ${done ? "came" : "going"}` : ""}</span>
          </div>
        </div>
        <img alt="" width={500} height={590} src={`data:image/svg+xml;base64,${Buffer.from(SHARE_ART).toString("base64")}`} />
      </div>
      <div style={{ display: "flex", height: 40 }}>{Array.from({ length: 15 }, (_, i) => <div key={i} style={{ width: 80, background: i % 2 ? "#fff" : "#d92d20" }} />)}</div>
    </div>, { ...size, fonts: [{ name: "Baloo", data: latin, weight: 800 }, { name: "Baloo Deva", data: devanagari, weight: 800 }] });
}
