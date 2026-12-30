import { and, eq, gt, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { cleanups, user } from "@/db/schema";
import { HOUR } from "@/domain/lifecycle";
import { createCleanup } from "./cleanups";
import { UserError } from "./core";

/** Demo sites only: replaces demo cleanups as they run out, so the map is never empty. */
export async function refreshDemo(db: DB, now = new Date()) {
  if (process.env.DEMO_MODE !== "1") return;
  const hosts = await db.select().from(user).where(eq(user.isDemo, true));
  if (!hosts.length) return;
  const running = await db.select({ kind: cleanups.kind }).from(cleanups)
    .where(and(inArray(cleanups.hostId, hosts.map((h) => h.id)), inArray(cleanups.status, ["open", "active"]), gt(cleanups.endsAt, now)));
  const base = { focus: ["mixed"], gearNeeded: ["sacks", "gloves"] };
  const make = async (key: string, kind: "live" | "drive", input: object) => {
    const host = hosts.find((h) => h.id === `demo-${key}`);
    try { if (host) await createCleanup(db, host, kind, { ...base, ...input }, now); } catch (e) { if (!(e instanceof UserError)) throw e; }
  };
  if (!running.some((r) => r.kind === "live")) {
    await make("tara", "live", { lat: 18.5302, lng: 73.8461, title: "Clearing the bus stop", meetingPoint: "Bus stop shelter", minutes: 120, capacity: 8, needsApproval: false });
    await make("meera", "live", { lat: 18.5602, lng: 73.7889, title: "Quick sweep near the hill path", meetingPoint: "Bench at the foot of the path", minutes: 120, capacity: 6, needsApproval: true });
  }
  if (!running.some((r) => r.kind === "drive")) {
    // 7:30 in the morning in India, three days from now.
    const d = new Date(+now + 72 * HOUR); d.setUTCHours(2, 0, 0, 0);
    await make("asha", "drive", { lat: 18.4771, lng: 73.8212, title: "Riverside road drive", meetingPoint: "Tea stall opposite the garden", startsAt: d.toISOString(), minutes: 180, capacity: 40, needsApproval: false });
  }
}
