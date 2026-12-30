/** Deploy step: adds demo data once, and only where ALLOW_DEMO_SEED is set. */
import { count } from "drizzle-orm";
import { user } from "../src/db/schema";
import { connect } from "./connect.ts";

if (process.env.ALLOW_DEMO_SEED !== "1") { console.log("Demo data is off."); process.exit(0); }
const { db, close } = await connect();
const [{ n }] = await db.select({ n: count() }).from(user);
await close();
if (n) console.log("Database already has people in it, leaving it alone.");
else await import("./seed.mts");
