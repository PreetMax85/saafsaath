import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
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
export const jpeg = (seed: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(seed)]);
export const T0 = new Date("2026-12-20T03:30:00Z");
export const plus = (min: number) => new Date(+T0 + min * 60_000);
