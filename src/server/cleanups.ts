import { faceOf } from "@/lib/art";
import { and, asc, count, desc, eq, gt, gte, inArray, isNull, sql } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { DB } from "@/db";
import {
  cleanups, crewMembers, crews, messages, notifications, participants, photos, pointEvents, spots, user,
  type ParticipantStatus,
} from "@/db/schema";
import { areaFor, coarsen, distanceM } from "@/domain/geo";
import { canJoin, HOUR, phaseOf, START_EARLY_MS, type Phase } from "@/domain/lifecycle";
import { DISPOSAL, FOCUS, GEAR, keysOf } from "@/domain/options";
import { awards, isVerified, maxBags, RULES, shoutoutLimit, type Finished } from "@/domain/points";
import {
  assertCanAct, assertSafety, blockedWith, cancelWithReason, checkinCode, isBlockedBetween, isModerator, newId, notify, parse, shortId, UserError,
  type Actor, type Tx,
} from "./core";

const MAX_CODE_TRIES = 8;
const MAX_JOINS = 3;
const MAX_CREATED_PER_DAY = 6;
const IN_GROUP: ParticipantStatus[] = ["joined", "here", "left"];
const TAKES_SEAT: ParticipantStatus[] = ["joined", "here"];

const point = { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) };
const base = z.object({
  ...point,
  title: z.string().trim().min(4, "Give it a title of at least 4 characters.").max(80),
  meetingPoint: z.string().trim().min(4, "Describe where to meet, so people can find you.").max(160),
  note: z.string().trim().max(1000).default(""),
  focus: z.array(z.enum(keysOf(FOCUS))).min(1, "Pick what you're cleaning."),
  gearNeeded: z.array(z.enum(keysOf(GEAR))).default([]),
  capacity: z.number().int().min(1, "Leave room for at least one other person.").max(500),
  needsApproval: z.boolean(),
  spotId: z.string().optional(),
});
const liveInput = base.extend({ minutes: z.number().int().min(30).max(120) });
const driveInput = base.extend({
  startsAt: z.coerce.date({ message: "Pick a date and time." }),
  minutes: z.number().int().min(30).max(480),
});

type Cleanup = typeof cleanups.$inferSelect;

async function lock(tx: Tx, id: string): Promise<Cleanup> {
  const [c] = await tx.select().from(cleanups).where(and(eq(cleanups.id, id), isNull(cleanups.hiddenAt))).for("update");
  if (!c) throw new UserError("This cleanup is no longer available.");
  return c;
}
async function lockAsHost(tx: Tx, id: string, me: Actor) {
  assertCanAct(me);
  const c = await lock(tx, id);
  if (c.hostId !== me.id) throw new UserError("Only the host can do that.");
  return c;
}
const partOf = async (tx: Tx, id: string, userId: string) =>
  (await tx.select().from(participants).where(and(eq(participants.cleanupId, id), eq(participants.userId, userId))))[0];

const setPart = (tx: Tx, id: string, userId: string, v: Partial<typeof participants.$inferInsert>) =>
  tx.update(participants).set(v).where(and(eq(participants.cleanupId, id), eq(participants.userId, userId)));

/** Nobody can be in two places at once. Also locks the person, so two requests can't both pass. */
async function assertNowhereElse(tx: Tx, userId: string, id: string | null, now: Date) {
  await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("update");
  const rows = await tx.select({ id: cleanups.id }).from(participants).innerJoin(cleanups, eq(cleanups.id, participants.cleanupId))
    .where(and(eq(participants.userId, userId), eq(participants.status, "here"), eq(cleanups.status, "active"), gt(cleanups.endsAt, now), isNull(cleanups.hiddenAt)));
  if (rows.some((r) => r.id !== id)) throw new UserError("You're checked in at another cleanup. Leave or finish that one first.");
}

/** Keeps people who have blocked each other out of the same group. */
async function assertNoBlocks(tx: Tx, id: string, userId: string, forHost = false) {
  const others = await blockedWith(tx, userId);
  if (!others.size) return;
  const members = await tx.select({ id: participants.userId }).from(participants)
    .where(and(eq(participants.cleanupId, id), inArray(participants.status, ["pending", ...IN_GROUP])));
  const clash = members.map((m) => others.get(m.id)).filter(Boolean);
  // The blocked person never learns why; the one who blocked does, so they can stay away.
  if (clash.includes("mine") && !forHost) throw new UserError("Someone you've blocked is in this cleanup.");
  if (clash.length) throw new UserError(forHost ? "This person can't be added to this group." : "This cleanup can't take you right now.");
}

/* ---------- create ---------- */

export async function createCleanup(db: DB, me: Actor, kind: "live" | "drive", raw: unknown, now = new Date()) {
  assertSafety(me);
  const input = kind === "live" ? { ...parse(liveInput, raw), startsAt: now } : parse(driveInput, raw);
  if (kind === "drive") {
    if (+input.startsAt < +now + 10 * 60_000) throw new UserError("Pick a start time in the future, or start a live cleanup instead.");
    if (+input.startsAt > +now + 180 * 24 * HOUR) throw new UserError("Drives can be planned up to six months ahead.");
  }
  return db.transaction(async (tx) => {
    // Serialises double taps on the publish button.
    const [fresh] = await tx.select().from(user).where(eq(user.id, me.id)).for("update");
    assertCanAct(fresh);
    if (kind === "live") await assertNowhereElse(tx, me.id, null, now);
    const [{ n: today }] = await tx.select({ n: count() }).from(cleanups)
      .where(and(eq(cleanups.hostId, me.id), gte(cleanups.createdAt, new Date(+now - 24 * HOUR))));
    if (today >= MAX_CREATED_PER_DAY) throw new UserError("You've created a lot of cleanups today. Try again tomorrow.");
    const mine = await tx.select().from(cleanups).where(and(
      eq(cleanups.hostId, me.id), inArray(cleanups.status, ["open", "active"]), gt(cleanups.endsAt, now)));
    if (mine.length >= 5) throw new UserError("You can have up to five upcoming cleanups at a time.");
    if (input.spotId) {
      const [s] = await tx.select().from(spots).where(eq(spots.id, input.spotId));
      if (!s || s.status !== "open") throw new UserError("That spot has already been cleaned or removed.");
      if (s.hazard) throw new UserError("That spot has a hazard. Volunteers shouldn't clean it.");
      if (distanceM(s, input) > 500) throw new UserError("Your meeting point is too far from the spot you picked.");
    }
    const id = shortId();
    const pub = coarsen(input);
    const live = kind === "live";
    await tx.insert(cleanups).values({
      id, hostId: me.id, spotId: input.spotId ?? null, kind, status: live ? "active" : "open",
      title: input.title, note: input.note, focus: input.focus, gearNeeded: input.gearNeeded,
      area: areaFor(input), lat: input.lat, lng: input.lng, meetingPoint: input.meetingPoint,
      publicLat: pub.lat, publicLng: pub.lng, startsAt: input.startsAt,
      endsAt: new Date(+input.startsAt + input.minutes * 60_000), startedAt: live ? now : null,
      capacity: input.capacity, needsApproval: input.needsApproval, checkinCode: checkinCode(), createdAt: now,
    });
    await tx.insert(participants).values({
      cleanupId: id, userId: me.id, status: live ? "here" : "joined", bringing: [], joinedAt: now,
      checkedInAt: live ? now : null, checkinMethod: live ? "host" : null,
    });
    return id;
  });
}

/* ---------- joining ---------- */

export async function joinCleanup(db: DB, me: Actor, id: string, rawBringing: unknown, now = new Date()) {
  assertSafety(me);
  const bringing = parse(z.array(z.enum(keysOf(GEAR))), rawBringing);
  return db.transaction(async (tx) => {
    const c = await lock(tx, id);
    if (await isBlockedBetween(tx, me.id, c.hostId)) throw new UserError("This cleanup is no longer available.");
    const [h] = await tx.select({ suspendedAt: user.suspendedAt }).from(user).where(eq(user.id, c.hostId));
    if (h.suspendedAt) throw new UserError("This cleanup is no longer available.");
    if (!canJoin(phaseOf(c, now))) throw new UserError("This cleanup has ended, so it can't take new people.");
    const p = await partOf(tx, id, me.id);
    if (p?.status === "removed") throw new UserError("The host has removed you from this cleanup.");
    if (p && p.status !== "withdrawn") return p.status;
    if (p && p.joins >= MAX_JOINS) throw new UserError("You've joined and left this cleanup too many times.");
    await assertNoBlocks(tx, id, me.id);
    const [{ n }] = await tx.select({ n: count() }).from(participants)
      .where(and(eq(participants.cleanupId, id), inArray(participants.status, TAKES_SEAT)));
    if (n >= c.capacity) throw new UserError("This cleanup is full.");
    const status = c.needsApproval ? "pending" as const : "joined" as const;
    const row = { status, bringing, joinedAt: now, checkedInAt: null, checkinMethod: null, checkedOutAt: null, joins: (p?.joins ?? 0) + 1 };
    if (p) await setPart(tx, id, me.id, row);
    else await tx.insert(participants).values({ cleanupId: id, userId: me.id, ...row });
    await notify(tx, [c.hostId], status === "pending" ? `${me.name} wants to join “${c.title}”` : `${me.name} joined “${c.title}”`, `/c/${id}`);
    return status;
  });
}

export async function leaveCleanup(db: DB, me: Actor, id: string) {
  return db.transaction(async (tx) => {
    const c = await lock(tx, id);
    if (c.hostId === me.id) throw new UserError("You're the host. Cancel the cleanup instead.");
    const p = await partOf(tx, id, me.id);
    if (p?.status !== "pending" && p?.status !== "joined") throw new UserError("You can't leave at this point.");
    await setPart(tx, id, me.id, { status: "withdrawn" });
    if (p.status === "joined") await notify(tx, [c.hostId], `${me.name} can't make it to “${c.title}”`, `/c/${id}`);
  });
}

export async function answerRequest(db: DB, me: Actor, id: string, userId: string, accept: boolean, now = new Date()) {
  return db.transaction(async (tx) => {
    const c = await lockAsHost(tx, id, me);
    const p = await partOf(tx, id, userId);
    if (p?.status !== "pending") throw new UserError("That request has already been answered.");
    if (accept) {
      await assertNoBlocks(tx, id, userId, true);
      if (!canJoin(phaseOf(c, now))) throw new UserError("This cleanup has ended.");
      const [{ n }] = await tx.select({ n: count() }).from(participants)
        .where(and(eq(participants.cleanupId, id), inArray(participants.status, TAKES_SEAT)));
      if (n >= c.capacity) throw new UserError("This cleanup is full.");
    }
    await setPart(tx, id, userId, { status: accept ? "joined" : "removed" });
    await notify(tx, [userId], accept ? `You're in! “${c.title}” now shows the exact meeting point.` : `The host couldn't add you to “${c.title}”.`, `/c/${id}`);
  });
}

export async function removePerson(db: DB, me: Actor, id: string, userId: string) {
  return db.transaction(async (tx) => {
    const c = await lockAsHost(tx, id, me);
    if (userId === me.id) throw new UserError("You can't remove yourself.");
    if (c.status === "done") throw new UserError("This cleanup is already finished.");
    if (!(await partOf(tx, id, userId))) throw new UserError("That person isn't in this cleanup.");
    await setPart(tx, id, userId, { status: "removed" });
    await notify(tx, [userId], `The host took you off “${c.title}”. Please don't go to the meeting point.`, `/c/${id}`);
  });
}

/* ---------- on the ground ---------- */

export async function startCleanup(db: DB, me: Actor, id: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const c = await lockAsHost(tx, id, me);
    if (phaseOf(c, now) !== "due") throw new UserError("You can start up to an hour before the planned time.");
    await assertNowhereElse(tx, me.id, id, now);
    await tx.update(cleanups).set({ status: "active", startedAt: now }).where(eq(cleanups.id, id));
    await setPart(tx, id, me.id, { status: "here", checkedInAt: now, checkinMethod: "host" });
    const others = await tx.select({ id: participants.userId }).from(participants)
      .where(and(eq(participants.cleanupId, id), eq(participants.status, "joined")));
    await notify(tx, others.map((o) => o.id), `“${c.title}” has started. Check in when you arrive.`, `/c/${id}`);
  });
}

/**
 * People check in with the code on the host's phone. Phone location isn't used:
 * it is trivial to fake, and members already know the exact place.
 */
export async function checkIn(db: DB, me: Actor, id: string, raw: unknown, now = new Date()) {
  assertSafety(me);
  const code = parse(z.string().regex(/^\d{6}$/, "The code is six digits."), raw);
  const wrong = await db.transaction(async (tx) => {
    const c = await lock(tx, id);
    if (phaseOf(c, now) !== "active") throw new UserError("Check-in opens when the host starts the cleanup.");
    const p = await partOf(tx, id, me.id);
    if (p?.status === "here") return false;
    if (p?.status !== "joined") throw new UserError("Join the cleanup before checking in.");
    if (p.codeTries >= MAX_CODE_TRIES) throw new UserError("Too many wrong codes. Ask the host to mark you as here.");
    if (!timingSafeEqual(Buffer.from(code), Buffer.from(c.checkinCode))) {
      await setPart(tx, id, me.id, { codeTries: p.codeTries + 1 });
      return true;
    }
    await assertNowhereElse(tx, me.id, id, now);
    await setPart(tx, id, me.id, { status: "here", checkedInAt: now, checkinMethod: "code" });
    return false;
  });
  // Thrown outside the transaction so the failed try is still counted.
  if (wrong) throw new UserError("That code doesn't match. Ask the host to show it again.");
}

/** For someone whose phone is dead. They get their points, but the host's word alone doesn't verify a cleanup. */
export async function markHere(db: DB, me: Actor, id: string, userId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const c = await lockAsHost(tx, id, me);
    if (phaseOf(c, now) !== "active") throw new UserError("Start the cleanup first.");
    if ((await partOf(tx, id, userId))?.status !== "joined") throw new UserError("That person isn't waiting to check in.");
    await assertNowhereElse(tx, userId, id, now);
    await setPart(tx, id, userId, { status: "here", checkedInAt: now, checkinMethod: "host" });
  });
}

export async function checkOut(db: DB, me: Actor, id: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const c = await lock(tx, id);
    if (c.status !== "active") throw new UserError("This cleanup isn't running.");
    if (c.hostId === me.id) throw new UserError("As the host, finish the cleanup instead.");
    if ((await partOf(tx, id, me.id))?.status !== "here") throw new UserError("You haven't checked in.");
    await setPart(tx, id, me.id, { status: "left", checkedOutAt: now });
  });
}

/** Undoes a mis-tap or a water break. The time away doesn't count. */
export async function comeBack(db: DB, me: Actor, id: string, now = new Date()) {
  assertCanAct(me);
  return db.transaction(async (tx) => {
    const c = await lock(tx, id);
    if (phaseOf(c, now) !== "active") throw new UserError("This cleanup has ended.");
    const p = await partOf(tx, id, me.id);
    if (p?.status !== "left" || !p.checkedInAt || !p.checkedOutAt) throw new UserError("You haven't left this cleanup.");
    await assertNowhereElse(tx, me.id, id, now);
    await setPart(tx, id, me.id, { status: "here", checkedInAt: new Date(+p.checkedInAt + (+now - +p.checkedOutAt)), checkedOutAt: null });
  });
}

const finishInput = z.object({
  bags: z.number().min(0).max(1000).int("Count whole bags."),
  weightKg: z.number().min(0).max(20000).nullable().default(null),
  disposal: z.enum(keysOf(DISPOSAL), { message: "Tell us where the bags went." }),
  recap: z.string().trim().max(500).default(""),
  shoutouts: z.array(z.object({ userId: z.string(), reason: z.string().trim().min(3, "Say what they did.").max(120) })).default([]),
});

export async function finishCleanup(db: DB, me: Actor, id: string, raw: unknown, now = new Date()) {
  const input = parse(finishInput, raw);
  return db.transaction(async (tx) => {
    const c = await lockAsHost(tx, id, me);
    const phase = phaseOf(c, now);
    if (phase !== "active" && phase !== "wrapup") throw new UserError("Only a cleanup that's running can be finished.");
    const people = await tx.select().from(participants)
      .where(and(eq(participants.cleanupId, id), inArray(participants.status, ["here", "left"])));
    const others = people.filter((p) => p.userId !== me.id);
    if (input.bags > maxBags(people.length)) throw new UserError(`${input.bags} bags is a lot for ${people.length === 1 ? "one person" : `${people.length} people`}. Check the number: the most you can log is ${maxBags(people.length)}.`);
    if (input.shoutouts.length > shoutoutLimit(people.length)) throw new UserError(`You can give ${shoutoutLimit(people.length)} shout-out${shoutoutLimit(people.length) > 1 ? "s" : ""} for a group this size.`);
    if (input.shoutouts.some((s) => !others.some((o) => o.userId === s.userId))) throw new UserError("Shout-outs are for people who checked in.");
    const shots = await tx.select({ kind: photos.kind }).from(photos).where(eq(photos.cleanupId, id));

    const f: Finished = {
      hostId: me.id, startedAt: c.startedAt ?? c.startsAt, endsAt: c.endsAt, bags: input.bags,
      hasBefore: shots.some((s) => s.kind === "before"), hasAfter: shots.some((s) => s.kind === "after"),
      attendance: people.map((p) => ({
        userId: p.userId, checkedInAt: p.checkedInAt!, checkedOutAt: p.checkedOutAt ?? now,
        proven: p.userId === me.id || p.checkinMethod === "code",
        shoutout: input.shoutouts.some((s) => s.userId === p.userId),
      })),
    };
    const verified = isVerified(f);
    await tx.update(cleanups).set({
      status: "done", completedAt: now, bags: input.bags, weightKg: input.weightKg,
      disposal: input.disposal, recap: input.recap || null, verified,
    }).where(eq(cleanups.id, id));
    for (const p of people) {
      await setPart(tx, id, p.userId, {
        status: "left", checkedOutAt: p.checkedOutAt ?? (now < c.endsAt ? now : c.endsAt),
        shoutout: input.shoutouts.find((s) => s.userId === p.userId)?.reason ?? null,
      });
    }
    const since = new Date(+now - 24 * HOUR);
    for (const a of awards(f)) {
      await tx.select({ id: user.id }).from(user).where(eq(user.id, a.userId)).for("update");
      const [{ n }] = await tx.select({ n: count() }).from(pointEvents)
        .where(and(eq(pointEvents.userId, a.userId), eq(pointEvents.ranked, true), gte(pointEvents.createdAt, since)));
      await tx.insert(pointEvents).values({
        id: newId(), userId: a.userId, cleanupId: id, points: a.points, minutes: a.minutes,
        breakdown: a.breakdown, ranked: verified && n < RULES.rankedPerDay, createdAt: now,
      });
    }
    if (c.spotId && verified) await tx.update(spots).set({ status: "cleaned", cleanedAt: now }).where(and(eq(spots.id, c.spotId), eq(spots.status, "open")));
    await notify(tx, others.map((o) => o.userId), `“${c.title}” is done: ${input.bags} bag${input.bags === 1 ? "" : "s"} collected. See your impact.`, `/c/${id}`);
    return { verified };
  });
}

export async function cancelCleanup(db: DB, me: Actor, id: string, reason: unknown, now = new Date()) {
  const why = parse(z.string().trim().min(3, "Tell people why, so nobody turns up.").max(200), reason);
  return db.transaction(async (tx) => {
    const c = await lockAsHost(tx, id, me);
    if (!["upcoming", "due", "active"].includes(phaseOf(c, now))) throw new UserError("This cleanup can't be cancelled any more.");
    await cancelWithReason(tx, c, why);
  });
}

export async function postMessage(db: DB, me: Actor, id: string, raw: unknown, now = new Date()) {
  assertCanAct(me);
  const body = parse(z.string().trim().min(1, "Write a message first.").max(500), raw);
  const [c] = await db.select().from(cleanups).where(and(eq(cleanups.id, id), isNull(cleanups.hiddenAt)));
  const p = c && await partOf(db, id, me.id);
  if (!p || !IN_GROUP.includes(p.status)) throw new UserError("Only people in this cleanup can post here.");
  const [{ n }] = await db.select({ n: count() }).from(messages)
    .where(and(eq(messages.userId, me.id), gte(messages.createdAt, new Date(+now - 60_000))));
  if (n >= 10) throw new UserError("You're posting very quickly. Wait a moment.");
  await db.insert(messages).values({ id: newId(), cleanupId: id, userId: me.id, body, createdAt: now });
  // One unread update per cleanup, so a busy chat doesn't bury everything else.
  const href = `/c/${id}#chat`;
  const group = await db.select({ id: participants.userId }).from(participants).where(and(eq(participants.cleanupId, id), inArray(participants.status, IN_GROUP)));
  const told = await db.select({ id: notifications.userId }).from(notifications).where(and(eq(notifications.href, href), isNull(notifications.readAt)));
  await notify(db, group.map((g) => g.id).filter((g) => g !== me.id && !told.some((t) => t.id === g)), `New messages in “${c.title}”.`, href);
}

/* ---------- reading ---------- */

export type CleanupCard = {
  id: string; kind: "live" | "drive"; phase: Phase; title: string; area: string; lat: number; lng: number;
  startsAt: string; endsAt: string; going: number; capacity: number; gearNeeded: string[]; focus: string[];
  hostName: string; hostFace: string | null; hostDone: number; mine: boolean;
};

const firstName = (n: string) => n.split(" ")[0];

/** Exact fields are left out here on purpose: this is what strangers see. */
const cardFields = {
  id: cleanups.id, kind: cleanups.kind, status: cleanups.status, title: cleanups.title, area: cleanups.area,
  lat: cleanups.publicLat, lng: cleanups.publicLng, startsAt: cleanups.startsAt, endsAt: cleanups.endsAt,
  capacity: cleanups.capacity, gearNeeded: cleanups.gearNeeded, focus: cleanups.focus, hostName: user.name, hostFace: user.image, hostId: cleanups.hostId,
  going: sql<number>`(select count(*)::int from participants p where p.cleanup_id = ${cleanups.id} and p.status in ('joined','here'))`,
  hostDone: sql<number>`(select count(*)::int from cleanups h where h.host_id = ${cleanups.hostId} and h.verified)`,
};

export async function listOpen(db: DB, viewer: Actor | null, now = new Date()): Promise<CleanupCard[]> {
  const blocked = viewer ? await blockedWith(db, viewer.id) : new Map();
  const mine = viewer
    ? new Set((await db.select({ id: participants.cleanupId }).from(participants)
      .where(and(eq(participants.userId, viewer.id), inArray(participants.status, ["pending", "joined", "here"])))).map((r) => r.id))
    : new Set<string>();
  const rows = await db.select(cardFields).from(cleanups).innerJoin(user, eq(user.id, cleanups.hostId))
    .where(and(inArray(cleanups.status, ["open", "active"]), gt(cleanups.endsAt, now), isNull(cleanups.hiddenAt), isNull(user.suspendedAt)))
    .orderBy(asc(cleanups.startsAt)).limit(200);
  return rows.filter((r) => !blocked.has(r.hostId) && (r.capacity > 1 || mine.has(r.id))).map(({ status, hostId, ...r }) => {
    void hostId;
    return {
      ...r, hostName: firstName(r.hostName), hostFace: faceOf(r.hostFace), phase: phaseOf({ status, startsAt: r.startsAt, endsAt: r.endsAt }, now),
      startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString(), mine: mine.has(r.id),
    };
  });
}

export async function getCleanup(db: DB, viewer: Actor | null, id: string, now = new Date()) {
  const [row] = await db.select({ c: cleanups, host: { id: user.id, name: user.name, image: user.image } })
    .from(cleanups).innerJoin(user, eq(user.id, cleanups.hostId)).where(eq(cleanups.id, id));
  if (!row) return null;
  const { c, host } = row;
  const isHost = viewer?.id === c.hostId;
  const isMod = isModerator(viewer);
  if (c.hiddenAt && !isMod) return null;
  if (viewer && !isMod && !isHost && await isBlockedBetween(db, viewer.id, c.hostId)) return null;

  const all = (await db.select({
    userId: participants.userId, name: user.name, face: user.image, status: participants.status, bringing: participants.bringing,
    checkedInAt: participants.checkedInAt, checkedOutAt: participants.checkedOutAt, checkinMethod: participants.checkinMethod, shoutout: participants.shoutout, crew: crews.name,
  }).from(participants).innerJoin(user, eq(user.id, participants.userId))
    .leftJoin(crewMembers, eq(crewMembers.userId, user.id)).leftJoin(crews, eq(crews.id, crewMembers.crewId))
    .where(eq(participants.cleanupId, id)).orderBy(asc(participants.joinedAt))).map((p) => ({ ...p, face: faceOf(p.face) }));
  const mine = all.find((p) => p.userId === viewer?.id);
  const inGroup = !!viewer && !viewer.suspendedAt && !!mine && IN_GROUP.includes(mine.status);
  const phase = phaseOf(c, now);
  const people = all.filter((p) => IN_GROUP.includes(p.status));
  const canSeeExact = inGroup || isMod;

  const started = c.startedAt ?? c.startsAt;
  const minutesOf = (p: { checkedInAt: Date | null; checkedOutAt: Date | null }) => p.checkedInAt
    ? Math.max(0, Math.floor((Math.min(+(p.checkedOutAt ?? now), +c.endsAt) - Math.max(+p.checkedInAt, +started)) / 60_000)) : 0;
  const pics = await db.select({ id: photos.id, kind: photos.kind }).from(photos)
    .where(eq(photos.cleanupId, id)).orderBy(asc(photos.createdAt));
  const chat = inGroup || isMod
    ? await db.select({ id: messages.id, body: messages.body, at: messages.createdAt, userId: messages.userId, name: user.name })
      .from(messages).innerJoin(user, eq(user.id, messages.userId))
      .where(and(eq(messages.cleanupId, id), isNull(messages.hiddenAt))).orderBy(desc(messages.createdAt)).limit(100)
    : [];
  const [award] = viewer
    ? await db.select().from(pointEvents).where(and(eq(pointEvents.cleanupId, id), eq(pointEvents.userId, viewer.id))) : [];
  const [{ n: hostDone }] = await db.select({ n: count() }).from(cleanups).where(and(eq(cleanups.hostId, c.hostId), eq(cleanups.verified, true)));

  return {
    id: c.id, kind: c.kind, phase, title: c.title, note: c.note, area: c.area, focus: c.focus, gearNeeded: c.gearNeeded,
    startsAt: c.startsAt, endsAt: c.endsAt, startedAt: c.startedAt, capacity: c.capacity, needsApproval: c.needsApproval,
    bags: c.bags, weightKg: c.weightKg, disposal: c.disposal, recap: c.recap, verified: c.verified, cancelReason: c.cancelReason,
    // Logged-out visitors can't follow a named person from cleanup to cleanup.
    host: { id: viewer ? host.id : null, name: viewer ? host.name : firstName(host.name), face: faceOf(host.image), done: hostDone }, isHost, inGroup, myStatus: mine?.status ?? null,
    approx: { lat: c.publicLat, lng: c.publicLng },
    exact: canSeeExact ? { lat: c.lat, lng: c.lng, meetingPoint: c.meetingPoint } : null,
    checkinCode: isHost && phase === "active" ? c.checkinCode : null,
    going: people.filter((p) => phase === "done" ? p.checkedInAt : TAKES_SEAT.includes(p.status)).length,
    minutes: people.reduce((n, p) => n + (p.checkedInAt && p.checkedOutAt ? Math.max(0, +p.checkedOutAt - +p.checkedInAt) / 60_000 : 0), 0),
    // Outsiders see how many are going, not who.
    people: canSeeExact ? people : [],
    requests: isHost ? all.filter((p) => p.status === "pending") : [],
    photos: phase === "done" || canSeeExact ? pics : [],
    myMinutes: mine?.checkedInAt ? minutesOf(mine) : null,
    /** People whose presence is proven and who stayed long enough. Two are needed for a verified cleanup. */
    stayed: people.filter((p) => (p.userId === c.hostId || p.checkinMethod === "code") && minutesOf(p) >= RULES.minMinutes).length,
    photoKinds: { before: pics.some((p) => p.kind === "before"), after: pics.some((p) => p.kind === "after") },
    chat: chat.reverse(), award: award ?? null,
  };
}
export type CleanupView = NonNullable<Awaited<ReturnType<typeof getCleanup>>>;

export { START_EARLY_MS };
