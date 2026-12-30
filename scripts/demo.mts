/** Deploy step: adds demo data once, and only where ALLOW_DEMO_SEED is set. */
import { and, count, eq, isNull } from "drizzle-orm";
import { user } from "../src/db/schema";
import { DEMO_FACES } from "../src/lib/art";
import { connect } from "./connect.ts";

if (process.env.ALLOW_DEMO_SEED !== "1") { console.log("Demo data is off."); process.exit(0); }
const { db, close } = await connect();
const [{ n }] = await db.select({ n: count() }).from(user);
// Demo sites filled before people had faces.
for (const [key, image] of Object.entries(DEMO_FACES)) await db.update(user).set({ image }).where(and(eq(user.id, `demo-${key}`), eq(user.isDemo, true), isNull(user.image)));
await close();
if (n) console.log("Database already has people in it, adding nothing.");
else await import("./seed.mts");
