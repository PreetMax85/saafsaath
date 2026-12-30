import { createHash, randomInt, randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, like, lt, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import type { DB } from "@/db";
import { blocks, cleanups, notifications, participants, photos, rateLimit, user } from "@/db/schema";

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

/** Drops anyone who has blocked, or been blocked by, the sender: their words must not reach each other. */
export async function reachable(tx: Tx, senderId: string, ids: string[]) {
  const blocked = await blockedWith(tx, senderId);
  return ids.filter((id) => id !== senderId && !blocked.has(id));
}

/** Everyone who has blocked, or been blocked by, this person. */
export async function blockedWith(tx: Tx, id: string) {
  const rows = await tx.select().from(blocks).where(or(eq(blocks.blockerId, id), eq(blocks.blockedId, id)));
  return new Map(rows.map((b) => b.blockerId === id ? [b.blockedId, "mine" as const] : [b.blockerId, "theirs" as const]));
}

export const isModerator = (a: Actor | null) => a?.role === "moderator" && !a.suspendedAt;

/** Cancels a cleanup, tells everyone in it, and drops photos nobody will ever see. */
export async function cancelWithReason(tx: Tx, c: typeof cleanups.$inferSelect, reason: string) {
  await tx.update(cleanups).set({ status: "cancelled", cancelReason: reason }).where(eq(cleanups.id, c.id));
  await tx.delete(photos).where(eq(photos.cleanupId, c.id));
  const people = await tx.select({ id: participants.userId }).from(participants).where(and(
    eq(participants.cleanupId, c.id), inArray(participants.status, ["pending", "joined", "here"]), ne(participants.userId, c.hostId)));
  await notify(tx, people.map((p) => p.id), `Cancelled: “${c.title}”. ${reason}`, `/c/${c.id}`);
}

/** Takes someone out of everything unfinished: what they host is cancelled, what they joined loses them. */
export async function withdrawEverywhere(tx: Tx, userId: string, reason: string) {
  const unfinished = inArray(cleanups.status, ["open", "active"]);
  // Locked first, so nobody can join while it is being cancelled.
  const hosted = await tx.select().from(cleanups).where(and(eq(cleanups.hostId, userId), unfinished, isNull(cleanups.hiddenAt))).for("update");
  for (const c of hosted) await cancelWithReason(tx, c, reason);
  await tx.update(participants).set({ status: "removed" }).where(and(
    eq(participants.userId, userId), inArray(participants.status, ["pending", "joined", "here"]),
    inArray(participants.cleanupId, tx.select({ id: cleanups.id }).from(cleanups).where(unfinished))));
}

export async function notify(tx: Tx, userIds: string[], body: string, href: string, aboutId: string | null = null) {
  const ids = [...new Set(userIds)];
  if (ids.length) await tx.insert(notifications).values(ids.map((userId) => ({ id: newId(), userId, body, href, aboutId })));
}

const TRIES = 10, TRIES_MS = 5 * 60_000;
/** Ten tries per key in five minutes. The key is hashed, so no email address is stored here. */
export async function underLimit(db: DB, key: string, now = Date.now()) {
  const old = lt(rateLimit.lastRequest, now - TRIES_MS);
  await db.delete(rateLimit).where(and(like(rateLimit.key, "try:%"), old));
  const [r] = await db.insert(rateLimit).values({ id: newId(), key: `try:${createHash("sha256").update(key).digest("hex")}`, count: 1, lastRequest: now })
    .onConflictDoUpdate({ target: rateLimit.key, set: { count: sql`${rateLimit.count} + 1` } }).returning({ count: rateLimit.count });
  return r.count <= TRIES;
}
