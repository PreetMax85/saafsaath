import { randomInt, randomUUID } from "node:crypto";
import { and, eq, or } from "drizzle-orm";
import type { z } from "zod";
import type { DB } from "@/db";
import { blocks, notifications, user } from "@/db/schema";

/** An error whose message is safe and useful to show to the person. */
export class UserError extends Error {}

export type Actor = typeof user.$inferSelect;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0] | DB;

export const newId = () => randomUUID();

const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const shortId = (n = 10) => Array.from({ length: n }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
export const checkinCode = () => String(randomInt(1_000_000)).padStart(6, "0");

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) throw new UserError(r.error.issues[0]?.message ?? "Please check the form and try again.");
  return r.data;
}

export function assertCanAct(a: Actor) {
  if (a.suspendedAt) throw new UserError("Your account is suspended, so you can't do this. Contact the SaafSaath team if you think that's a mistake.");
}
export function assertSafety(a: Actor) {
  assertCanAct(a);
  if (!a.safetyAcceptedAt) throw new UserError("Please read and accept the safety rules first.");
}

export async function isBlockedBetween(tx: Tx, a: string, b: string) {
  const rows = await tx.select({ x: blocks.blockerId }).from(blocks).where(or(
    and(eq(blocks.blockerId, a), eq(blocks.blockedId, b)),
    and(eq(blocks.blockerId, b), eq(blocks.blockedId, a)),
  )).limit(1);
  return rows.length > 0;
}

export async function notify(tx: Tx, userIds: string[], body: string, href: string) {
  const ids = [...new Set(userIds)];
  if (ids.length) await tx.insert(notifications).values(ids.map((userId) => ({ id: newId(), userId, body, href })));
}
