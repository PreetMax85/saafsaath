import { and, asc, count, desc, eq, gt, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { DB } from "@/db";
import {
  blocks, cleanups, crewMembers, crews, messages, participants, photos, pointEvents, spots, user,
  type ParticipantStatus,
} from "@/db/schema";
import { areaFor, coarsen, distanceM } from "@/domain/geo";
import { canJoin, HOUR, phaseOf, START_EARLY_MS, type Phase } from "@/domain/lifecycle";
import { DISPOSAL, FOCUS, GEAR, keysOf } from "@/domain/options";
import { awards, isVerified, RULES, shoutoutLimit, type Finished } from "@/domain/points";
import {
  assertCanAct, assertSafety, checkinCode, isBlockedBetween, newId, notify, parse, shortId, UserError,
  type Actor, type Tx,
} from "./core";

const CHECKIN_RADIUS_M = 200;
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
  capacity: z.number().int().min(2, "Leave room for at least one other person.").max(500),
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
    await tx.select({ id: user.id }).from(user).where(eq(user.id, me.id)).for("update");
    const mine = await tx.select().from(cleanups).where(and(
      eq(cleanups.hostId, me.id), inArray(cleanups.status, ["open", "active"]), gt(cleanups.endsAt, now)));
    if (kind === "live" && mine.some((c) => c.status === "active")) throw new UserError("You're already running a cleanup. Finish that one first.");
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
    if (!canJoin(phaseOf(c, now))) throw new UserError("This cleanup has ended, so it can't take new people.");
    const p = await partOf(tx, id, me.id);
    if (p?.status === "removed") throw new UserError("The host has removed you from this cleanup.");
    if (p && p.status !== "withdrawn") return p.status;
    const [{ n }] = await tx.select({ n: count() }).from(participants)
      .where(and(eq(participants.cleanupId, id), inArray(participants.status, TAKES_SEAT)));
    if (n >= c.capacity) throw new UserError("This cleanup is full.");
    const status = c.needsApproval ? "pending" as const : "joined" as const;
    const row = { status, bringing, joinedAt: now, checkedInAt: null, checkinMethod: null, checkedOutAt: null };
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
  });
}

/* ---------- on the ground ---------- */

export async function startCleanup(db: DB, me: Actor, id: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const c = await lockAsHost(tx, id, me);
    if (phaseOf(c, now) !== "due") throw new UserError("You can start up to an hour before the planned time.");
    await tx.update(cleanups).set({ status: "active", startedAt: now }).where(eq(cleanups.id, id));
    await setPart(tx, id, me.id, { status: "here", checkedInAt: now, checkinMethod: "host" });
    const others = await tx.select({ id: participants.userId }).from(participants)
      .where(and(eq(participants.cleanupId, id), eq(participants.status, "joined")));
    await notify(tx, others.map((o) => o.id), `“${c.title}” has started. Check in when you arrive.`, `/c/${id}`);
  });
}

const checkinInput = z.union([
  z.object({ code: z.string().regex(/^\d{6}$/, "The code is six digits.") }),
  z.object({ ...point, accuracy: z.number().min(0) }),
]);

export async function checkIn(db: DB, me: Actor, id: string, raw: unknown, now = new Date()) {
  assertSafety(me);
  const input = parse(checkinInput, raw);
  return db.transaction(async (tx) => {
    const c = await lock(tx, id);
    if (phaseOf(c, now) !== "active") throw new UserError("Check-in opens when the host starts the cleanup.");
    const p = await partOf(tx, id, me.id);
    if (p?.status === "here") return;
    if (p?.status !== "joined") throw new UserError("Join the cleanup before checking in.");
    if ("code" in input) {
      if (!timingSafeEqual(Buffer.from(input.code), Buffer.from(c.checkinCode))) throw new UserError("That code doesn't match. Ask the host to show it again.");
    } else {
      if (input.accuracy > 500) throw new UserError("Your location isn't precise enough here. Use the host's code instead.");
      const d = distanceM(c, input);
      if (d > CHECKIN_RADIUS_M + Math.min(input.accuracy, 100)) {
        throw new UserError(`You're about ${d > 950 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 10) * 10} m`} away. Move closer, or use the host's code.`);
      }
    }
    await setPart(tx, id, me.id, { status: "here", checkedInAt: now, checkinMethod: "code" in input ? "code" : "location" });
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
    if (input.shoutouts.length > shoutoutLimit(people.length)) throw new UserError(`You can give ${shoutoutLimit(people.length)} shout-out${shoutoutLimit(people.length) > 1 ? "s" : ""} for a group this size.`);
    if (input.shoutouts.some((s) => !others.some((o) => o.userId === s.userId))) throw new UserError("Shout-outs are for people who checked in.");
    const shots = await tx.select({ kind: photos.kind }).from(photos).where(eq(photos.cleanupId, id));

    const f: Finished = {
      hostId: me.id, startedAt: c.startedAt ?? c.startsAt, endsAt: c.endsAt, bags: input.bags,
      hasBefore: shots.some((s) => s.kind === "before"), hasAfter: shots.some((s) => s.kind === "after"),
      attendance: people.map((p) => ({
        userId: p.userId, checkedInAt: p.checkedInAt!, checkedOutAt: p.checkedOutAt ?? now,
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
    await tx.update(cleanups).set({ status: "cancelled", cancelReason: why }).where(eq(cleanups.id, id));
    const people = await tx.select({ id: participants.userId }).from(participants)
      .where(and(eq(participants.cleanupId, id), inArray(participants.status, ["pending", "joined", "here"]), ne(participants.userId, me.id)));
    await notify(tx, people.map((p) => p.id), `Cancelled: “${c.title}”. ${why}`, `/c/${id}`);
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
}

/* ---------- reading ---------- */

export type CleanupCard = {
  id: string; kind: "live" | "drive"; phase: Phase; title: string; area: string; lat: number; lng: number;
  startsAt: string; endsAt: string; going: number; capacity: number; gearNeeded: string[]; focus: string[];
  hostName: string; hostDone: number; mine: boolean;
};

/** Exact fields are left out here on purpose: this is what strangers see. */
const cardFields = {
  id: cleanups.id, kind: cleanups.kind, status: cleanups.status, title: cleanups.title, area: cleanups.area,
  lat: cleanups.publicLat, lng: cleanups.publicLng, startsAt: cleanups.startsAt, endsAt: cleanups.endsAt,
  capacity: cleanups.capacity, gearNeeded: cleanups.gearNeeded, focus: cleanups.focus, hostName: user.name, hostId: cleanups.hostId,
  going: sql<number>`(select count(*)::int from participants p where p.cleanup_id = ${cleanups.id} and p.status in ('joined','here'))`,
  hostDone: sql<number>`(select count(*)::int from cleanups h where h.host_id = ${cleanups.hostId} and h.verified)`,
};

export async function listOpen(db: DB, viewer: Actor | null, now = new Date()): Promise<CleanupCard[]> {
  const hidden = viewer
    ? await db.select().from(blocks).where(or(eq(blocks.blockerId, viewer.id), eq(blocks.blockedId, viewer.id)))
    : [];
  const blocked = new Set(hidden.flatMap((b) => [b.blockerId, b.blockedId]).filter((x) => x !== viewer?.id));
  const mine = viewer
    ? new Set((await db.select({ id: participants.cleanupId }).from(participants)
      .where(and(eq(participants.userId, viewer.id), inArray(participants.status, ["pending", "joined", "here"])))).map((r) => r.id))
    : new Set<string>();
  const rows = await db.select(cardFields).from(cleanups).innerJoin(user, eq(user.id, cleanups.hostId))
    .where(and(inArray(cleanups.status, ["open", "active"]), gt(cleanups.endsAt, now), isNull(cleanups.hiddenAt), isNull(user.suspendedAt)))
    .orderBy(asc(cleanups.startsAt)).limit(200);
  return rows.filter((r) => !blocked.has(r.hostId)).map(({ status, hostId, ...r }) => {
    void hostId;
    return {
      ...r, phase: phaseOf({ status, startsAt: r.startsAt, endsAt: r.endsAt }, now),
      startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString(), mine: mine.has(r.id),
    };
  });
}

export async function getCleanup(db: DB, viewer: Actor | null, id: string, now = new Date()) {
  const [row] = await db.select({ c: cleanups, host: { id: user.id, name: user.name } })
    .from(cleanups).innerJoin(user, eq(user.id, cleanups.hostId)).where(eq(cleanups.id, id));
  if (!row) return null;
  const { c, host } = row;
  const isHost = viewer?.id === c.hostId;
  const isMod = viewer?.role === "moderator";
  if (c.hiddenAt && !isMod) return null;
  if (viewer && !isMod && !isHost && await isBlockedBetween(db, viewer.id, c.hostId)) return null;

  const all = await db.select({
    userId: participants.userId, name: user.name, status: participants.status, bringing: participants.bringing,
    checkedInAt: participants.checkedInAt, checkedOutAt: participants.checkedOutAt, shoutout: participants.shoutout, crew: crews.name,
  }).from(participants).innerJoin(user, eq(user.id, participants.userId))
    .leftJoin(crewMembers, eq(crewMembers.userId, user.id)).leftJoin(crews, eq(crews.id, crewMembers.crewId))
    .where(eq(participants.cleanupId, id)).orderBy(asc(participants.joinedAt));
  const mine = all.find((p) => p.userId === viewer?.id);
  const inGroup = !!viewer && !viewer.suspendedAt && !!mine && IN_GROUP.includes(mine.status);
  const phase = phaseOf(c, now);
  const people = all.filter((p) => IN_GROUP.includes(p.status));
  const canSeeExact = inGroup || isMod;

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
    host: { ...host, done: hostDone }, isHost, inGroup, myStatus: mine?.status ?? null,
    approx: { lat: c.publicLat, lng: c.publicLng },
    exact: canSeeExact ? { lat: c.lat, lng: c.lng, meetingPoint: c.meetingPoint } : null,
    checkinCode: isHost && phase === "active" ? c.checkinCode : null,
    going: people.filter((p) => phase === "done" ? p.checkedInAt : TAKES_SEAT.includes(p.status)).length,
    minutes: people.reduce((n, p) => n + (p.checkedInAt && p.checkedOutAt ? Math.max(0, +p.checkedOutAt - +p.checkedInAt) / 60_000 : 0), 0),
    // Outsiders see how many are going, not who.
    people: canSeeExact ? people : [],
    requests: isHost ? all.filter((p) => p.status === "pending") : [],
    photos: phase === "done" || canSeeExact ? pics : [],
    photoKinds: { before: pics.some((p) => p.kind === "before"), after: pics.some((p) => p.kind === "after") },
    chat: chat.reverse(), award: award ?? null,
  };
}
export type CleanupView = NonNullable<Awaited<ReturnType<typeof getCleanup>>>;

export { START_EARLY_MS };
