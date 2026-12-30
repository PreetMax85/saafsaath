/** Fills an empty database with made-up people and cleanups, using the same rules as the app. */
import { hashPassword } from "better-auth/crypto";
import { count } from "drizzle-orm";
import sharp from "sharp";
import * as t from "../src/db/schema";
import * as S from "../src/server/cleanups";
import * as C from "../src/server/community";
import { DEMO_FACES, streetPhoto } from "../src/lib/art";
import type { Actor } from "../src/server/core";
import { connect } from "./connect.ts";

const url = process.env.DATABASE_URL;
if (url && !["localhost", "127.0.0.1"].includes(new URL(url).hostname) && process.env.ALLOW_DEMO_SEED !== "1") {
  console.error("Refusing: demo accounts have a public password, including a moderator. Set ALLOW_DEMO_SEED=1 only for a throwaway demo database.");
  process.exit(1);
}
const { db, close } = await connect();
if ((await db.select({ n: count() }).from(t.user))[0].n > 0) {
  console.error("This database already has people in it, so nothing was added.");
  await close(); process.exit(1);
}

const password = await hashPassword("demo-password");
const add = async (key: string, name: string, homeArea: string | null, role: "member" | "moderator" = "member"): Promise<Actor> => {
  const [u] = await db.insert(t.user).values({ id: `demo-${key}`, name, email: `${key}@demo.local`, homeArea, role, image: DEMO_FACES[key], isDemo: true, safetyAcceptedAt: new Date() }).returning();
  await db.insert(t.account).values({ id: `acc-${key}`, accountId: u.id, providerId: "credential", userId: u.id, password });
  return u;
};
const asha = await add("asha", "Asha Demo", "Kothrud"), rohan = await add("rohan", "Rohan Demo", "Baner");
await add("mod", "Moderator Demo", null, "moderator");
const rest = await Promise.all([["meera", "Meera Demo", "Aundh"], ["kabir", "Kabir Demo", "Kothrud"], ["isha", "Isha Demo", "Viman Nagar"], ["dev", "Dev Demo", "Hadapsar"], ["tara", "Tara Demo", "Shivajinagar"]].map(([k, n, a]) => add(k, n, a)));
const [meera, kabir, isha, dev, tara] = rest;

const college = await C.createCrew(db, asha, { name: "Riverside College (demo)", kind: "college" });
const society = await C.createCrew(db, rohan, { name: "Hilltop Society (demo)", kind: "society" });
for (const p of [kabir, tara, isha]) await C.setCrew(db, p, college);
await C.setCrew(db, meera, society);

// Drawings stand in for photos. Each one differs, since the app refuses reused photos.
let n = 0;
const photo = (littered: boolean) => sharp(Buffer.from(streetPhoto(littered ? ++n : n, littered))).jpeg().toBuffer();

const at = { kothrud: { lat: 18.5081, lng: 73.8089 }, baner: { lat: 18.5602, lng: 73.7889 }, viman: { lat: 18.5671, lng: 73.9152 }, shivaji: { lat: 18.5302, lng: 73.8461 }, aundh: { lat: 18.5571, lng: 73.8093 }, hadapsar: { lat: 18.4998, lng: 73.9362 }, sinhagad: { lat: 18.4771, lng: 73.8212 } };
const min = 60_000, day = 24 * 60 * min, now = Date.now();
const form = (p: { lat: number; lng: number }, title: string, meetingPoint: string, extra = {}) => ({ ...p, title, meetingPoint, focus: ["mixed"], gearNeeded: ["sacks", "gloves"], capacity: 8, needsApproval: false, minutes: 60, ...extra });

async function past(daysAgo: number, host: Actor, others: Actor[], p: { lat: number; lng: number }, title: string, bags: number, recap: string) {
  const t0 = now - daysAgo * day, id = await S.createCleanup(db, host, "live", form(p, title, "Near the main gate"), new Date(t0));
  await C.addPhoto(db, host, { cleanupId: id, kind: "before" }, await photo(true), new Date(t0 + 2 * min));
  const code = (await S.getCleanup(db, host, id, new Date(t0 + min)))!.checkinCode!;
  for (const o of others) { await S.joinCleanup(db, o, id, [], new Date(t0 + 3 * min)); await S.checkIn(db, o, id, code, new Date(t0 + 5 * min)); }
  await C.addPhoto(db, host, { cleanupId: id, kind: "after" }, await photo(false), new Date(t0 + 55 * min));
  await S.finishCleanup(db, host, id, { bags, disposal: "collector", recap, shoutouts: others.length ? [{ userId: others[0].id, reason: "Carried the heaviest bags" }] : [] }, new Date(t0 + 58 * min));
}
await past(40, asha, [kabir, tara], at.kothrud, "Lane behind the market", 7, "Mostly wrappers and cups. Needs a bin.");
await past(26, kabir, [asha], at.kothrud, "Market lane again", 5, "Back to square one after four weeks.");
await past(12, asha, [kabir, isha, tara], at.kothrud, "Market lane, third time", 8, "");
await past(9, rohan, [meera], at.baner, "Hill path sweep", 4, "Great view at the end.");
await past(5, isha, [dev, asha], at.viman, "Park edge cleanup", 6, "");
await past(2, meera, [rohan, dev], at.aundh, "Footpath by the bridge", 5, "Quick and easy.");

const live = await S.createCleanup(db, rohan, "live", form(at.baner, "Quick sweep near the hill path", "Bench at the foot of the path", { needsApproval: true, minutes: 120 }), new Date(now - 10 * min));
await S.joinCleanup(db, dev, live, ["gloves"], new Date(now - 8 * min));
const l2 = await S.createCleanup(db, tara, "live", form(at.shivaji, "Clearing the bus stop", "Bus stop shelter", { minutes: 90 }), new Date(now - 20 * min));
await S.joinCleanup(db, kabir, l2, [], new Date(now - 15 * min));
const sat = (d: number, h: number, m = 0) => { const x = new Date(now + d * day + 5.5 * 60 * min); x.setUTCHours(h, m, 0, 0); return new Date(+x - 5.5 * 60 * min).toISOString(); };
const d1 = await S.createCleanup(db, asha, "drive", form(at.sinhagad, "Riverside road drive", "Tea stall opposite the garden", { startsAt: sat(4, 7, 30), capacity: 40, minutes: 180, gearNeeded: ["gloves", "sacks", "vehicle"], note: "We'll split into groups of five. Wear shoes you don't mind getting dirty." }));
for (const p of [kabir, tara, isha, rohan]) await S.joinCleanup(db, p, d1, p === rohan ? ["vehicle"] : ["gloves"]);
await S.createCleanup(db, isha, "drive", form(at.viman, "Early park round", "Park entrance", { startsAt: sat(2, 6, 45), capacity: 12, minutes: 90 }));

await C.reportSpot(db, dev, { ...at.hadapsar, place: "Corner plot next to the flyover", size: "large", hazard: false, note: "Lots of plastic, one drive won't be enough." });
await C.reportSpot(db, tara, { lat: 18.5167, lng: 73.8445, place: "Steps down from the footbridge", size: "small", hazard: false });
await C.reportSpot(db, meera, { lat: 18.5535, lng: 73.8811, place: "Glass and syringes behind the kiosk", size: "small", hazard: true });
console.log("Added demo data. Accounts: asha@demo.local, rohan@demo.local, mod@demo.local (password: demo-password)");
await close();
