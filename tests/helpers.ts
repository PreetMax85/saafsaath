import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import sharp from "sharp";
import type { DB } from "@/db";
import * as schema from "@/db/schema";

let shared: Promise<DB> | undefined;
async function boot() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db as unknown as DB;
}
/** One in-process Postgres per test file, emptied before each test. */
export async function testDb() {
  const db = await (shared ??= boot());
  await db.execute(sql`truncate "user", rate_limit, verification cascade`);
  return db;
}
let n = 0;
export async function person(db: DB, name: string, over: Partial<typeof schema.user.$inferInsert> = {}) {
  const id = `u${++n}`;
  const [u] = await db.insert(schema.user).values({ id, name, email: `${id}@example.com`, safetyAcceptedAt: new Date(), ...over }).returning();
  return u;
}
export const HERE = { lat: 18.5074, lng: 73.8077 };
export const live = {
  ...HERE, title: "Quick lane cleanup", meetingPoint: "By the blue gate", focus: ["plastic"], gearNeeded: ["sacks"],
  capacity: 5, needsApproval: false, minutes: 60,
};
/** A real picture whose colour depends on the seed. */
export const jpeg = (seed: string, side = 400) => sharp({ create: { width: side, height: side, channels: 3, background: { r: (seed.charCodeAt(0) * 7) % 256, g: seed.length * 20, b: 90 } } })
  .withExif({ IFD0: { Copyright: "secret-owner" } }).jpeg().toBuffer();
export const T0 = new Date("2026-12-20T03:30:00Z");
export const plus = (min: number) => new Date(+T0 + min * 60_000);
