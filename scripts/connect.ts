import { mkdirSync } from "node:fs";
import * as schema from "../src/db/schema";
import type { DB } from "../src/db";

/** For scripts: opens the configured database (or the local one), migrated and ready. */
export async function connect(): Promise<{ db: DB; close: () => Promise<void> }> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const pool = new Pool({ connectionString: url });
    const db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: "drizzle" });
    return { db: db as unknown as DB, close: () => pool.end() };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  mkdirSync(".data", { recursive: true });
  const lite = new PGlite(".data/pg");
  const db = drizzle(lite, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return { db: db as unknown as DB, close: () => lite.close() };
}
