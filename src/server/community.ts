import { createHash } from "node:crypto";
import sharp from "sharp";
import { and, count, countDistinct, desc, eq, gt, gte, inArray, isNull, or, sql, sum } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import {
  account, blocks, cleanups, crewMembers, crews, guests, messages, notifications, participants, photos, pointEvents, reports, session, spots, user,
} from "@/db/schema";
import { FACES, faceOf } from "@/lib/art";
import { AREA_NAMES, areaFor, distanceM } from "@/domain/geo";
import { HOUR, phaseOf } from "@/domain/lifecycle";
import { CREW_KINDS, keysOf, REPORT_REASONS } from "@/domain/options";
import { assertCanAct, isBlockedBetween, isModerator, newId, notify, parse, shortId, UserError, withdrawEverywhere, type Actor } from "./core";

/* ---------- photos ---------- */

const MAX_UPLOAD = 1_800_000;
const MIN_SIDE = 300;

function sniff(b: Buffer) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Decodes and redraws the picture, which proves it is one and drops hidden data such as GPS. */
async function redraw(bytes: Buffer) {
  try {
    const { data, info } = await sharp(bytes, { limitInputPixels: 30_000_000 }).rotate()
      .resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer({ resolveWithObject: true });
    return Math.min(info.width, info.height) >= MIN_SIDE ? data : null;
  } catch { return null; }
}

type PhotoTarget = { cleanupId: string; kind: "before" | "after" } | { spotId: string; kind: "spot" };

export async function addPhoto(db: DB, me: Actor, target: PhotoTarget, bytes: Buffer, now = new Date()) {
  assertCanAct(me);
  // The type comes from the bytes, not from what the browser claims.
  if (!sniff(bytes)) throw new UserError("Use a JPEG or WebP photo.");
  if (bytes.length > MAX_UPLOAD) throw new UserError("That photo is too large.");
  if ("cleanupId" in target) {
    const [c] = await db.select().from(cleanups).where(and(eq(cleanups.id, target.cleanupId), isNull(cleanups.hiddenAt)));
    const [p] = await db.select().from(participants).where(and(eq(participants.cleanupId, target.cleanupId), eq(participants.userId, me.id)));
    if (!c || !p || !["here", "left"].includes(p.status)) throw new UserError("Check in before adding photos.");
    if (!["active", "wrapup"].includes(phaseOf(c, now))) throw new UserError("Photos can be added while the cleanup is running.");
    const [{ n }] = await db.select({ n: count() }).from(photos).where(eq(photos.cleanupId, target.cleanupId));
    if (n >= 12) throw new UserError("This cleanup already has 12 photos.");
  } else {
    const [s] = await db.select().from(spots).where(eq(spots.id, target.spotId));
    if (s?.reporterId !== me.id) throw new UserError("Only the person who reported a spot can add its photo.");
    const [{ n }] = await db.select({ n: count() }).from(photos).where(eq(photos.spotId, target.spotId));
    if (n >= 3) throw new UserError("This spot already has three photos.");
  }
  const clean = await redraw(bytes);
  if (!clean) throw new UserError("We couldn't read that as a photo. Take a new one.");
  const sha256 = createHash("sha256").update(clean).digest("hex");
  const id = newId();
  const done = await db.insert(photos).values({ id, userId: me.id, mime: "image/jpeg", bytes: clean, sha256, createdAt: now, ...target }).onConflictDoNothing().returning({ id: photos.id });
  if (!done.length) throw new UserError("This photo has been used before. Take a new one.");
  return id;
}

/** Photos of unfinished cleanups can give the place away, so they follow the same rule as the exact location. */
export async function readPhoto(db: DB, viewer: Actor | null, id: string) {
  const [p] = await db.select().from(photos).where(eq(photos.id, id));
  if (!p) return null;
  if (isModerator(viewer)) return { photo: p, isPublic: false };
  if (p.spotId) {
    const [s] = await db.select().from(spots).where(eq(spots.id, p.spotId));
    return s && s.status !== "hidden" ? { photo: p, isPublic: true } : null;
  }
  const [c] = await db.select().from(cleanups).where(and(eq(cleanups.id, p.cleanupId!), isNull(cleanups.hiddenAt)));
  if (!c) return null;
  if (c.status === "done") return { photo: p, isPublic: true };
  if (!viewer || viewer.suspendedAt) return null;
  const [m] = await db.select().from(participants).where(and(eq(participants.cleanupId, c.id), eq(participants.userId, viewer.id)));
  return m && ["joined", "here", "left"].includes(m.status) ? { photo: p, isPublic: false } : null;
}

/* ---------- spots ---------- */

const spotInput = z.object({
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
  place: z.string().trim().min(4, "Describe the place so others can find it.").max(120),
  note: z.string().trim().max(500).default(""),
  size: z.enum(["small", "medium", "large"]),
  hazard: z.boolean(),
});

export async function reportSpot(db: DB, me: Actor, raw: unknown, now = new Date()) {
  assertCanAct(me);
  const input = parse(spotInput, raw);
  const [{ n }] = await db.select({ n: count() }).from(spots).where(and(eq(spots.reporterId, me.id), gte(spots.createdAt, new Date(+now - 24 * HOUR))));
  if (n >= 10) throw new UserError("You've reported ten spots today. Come back tomorrow.");
  const open = await db.select().from(spots).where(eq(spots.status, "open"));
  if (open.some((s) => distanceM(s, input) < 30)) throw new UserError("Someone has already reported this spot.");
  const id = shortId();
  await db.insert(spots).values({ id, reporterId: me.id, area: areaFor(input), createdAt: now, ...input });
  return id;
}

export async function listSpots(db: DB) {
  return db.select({ id: spots.id, lat: spots.lat, lng: spots.lng, area: spots.area, place: spots.place, size: spots.size, hazard: spots.hazard })
    .from(spots).where(eq(spots.status, "open")).orderBy(desc(spots.createdAt)).limit(200);
}

/** Who reported a spot is never returned: it would place a named person somewhere at a known time. */
export async function getSpot(db: DB, viewer: Actor | null, id: string) {
  const [s] = await db.select().from(spots).where(eq(spots.id, id));
  if (!s || s.status === "hidden") return null;
  const pics = await db.select({ id: photos.id }).from(photos).where(eq(photos.spotId, id));
  const { reporterId, ...rest } = s;
  return { ...rest, isReporter: viewer?.id === reporterId, photos: pics };
}

/* ---------- crews, profile, rankings ---------- */

export async function createCrew(db: DB, me: Actor, raw: unknown) {
  assertCanAct(me);
  const input = parse(z.object({ name: z.string().trim().min(3, "Use at least 3 characters.").max(60), kind: z.enum(keysOf(CREW_KINDS)) }), raw);
  return db.transaction(async (tx) => {
    const same = await tx.select({ id: crews.id }).from(crews).where(sql`lower(${crews.name}) = lower(${input.name})`);
    if (same.length) throw new UserError("That crew already exists. Join it instead.");
    const [{ n }] = await tx.select({ n: count() }).from(crews).where(eq(crews.createdBy, me.id));
    if (n >= 2) throw new UserError("You've already started two crews.");
    const id = shortId();
    await tx.insert(crews).values({ id, createdBy: me.id, ...input });
    await tx.insert(crewMembers).values({ userId: me.id, crewId: id }).onConflictDoUpdate({ target: crewMembers.userId, set: { crewId: id, joinedAt: new Date() } });
    return id;
  });
}

export async function setCrew(db: DB, me: Actor, crewId: string | null) {
  assertCanAct(me);
  if (!crewId) return void await db.delete(crewMembers).where(eq(crewMembers.userId, me.id));
  const [c] = await db.select().from(crews).where(eq(crews.id, crewId));
  if (!c) throw new UserError("That crew no longer exists.");
  await db.insert(crewMembers).values({ userId: me.id, crewId }).onConflictDoUpdate({ target: crewMembers.userId, set: { crewId, joinedAt: new Date() } });
}

export const listCrews = (db: DB) => db.select({ id: crews.id, name: crews.name, kind: crews.kind }).from(crews).orderBy(crews.name);

export async function updateProfile(db: DB, me: Actor, raw: unknown) {
  assertCanAct(me);
  const input = parse(z.object({ name: z.string().trim().min(2, "Enter your name.").max(60), homeArea: z.enum(AREA_NAMES as [string, ...string[]]).nullable(), memberNo: z.string().trim().max(40).nullish().transform((v) => v || null), face: z.enum(Object.keys(FACES) as [string, ...string[]]).nullable().default(null) }), raw);
  await db.update(user).set({ name: input.name, homeArea: input.homeArea, image: input.face, memberNo: input.memberNo }).where(eq(user.id, me.id));
}

export async function acceptSafety(db: DB, me: Actor, adult: boolean, rules: boolean) {
  if (!adult || !rules) throw new UserError("Tick both boxes to continue.");
  await db.update(user).set({ safetyAcceptedAt: new Date() }).where(eq(user.id, me.id));
}

/**
 * Other people see totals and months only. Places, exact dates and links to
 * cleanups would add up to a map of someone's routine.
 */
export async function getProfile(db: DB, viewer: Actor, userId: string) {
  const self = viewer.id === userId;
  const full = self || isModerator(viewer);
  if (!full && await isBlockedBetween(db, viewer.id, userId)) return null;
  const [u] = await db.select({ id: user.id, name: user.name, image: user.image, homeArea: user.homeArea, createdAt: user.createdAt, crewId: crews.id, crew: crews.name, suspendedAt: user.suspendedAt })
    .from(user).leftJoin(crewMembers, eq(crewMembers.userId, user.id)).leftJoin(crews, eq(crews.id, crewMembers.crewId)).where(eq(user.id, userId));
  if (!u || (u.suspendedAt && !full)) return null;
  const history = await db.select({
    id: cleanups.id, title: cleanups.title, area: cleanups.area, at: cleanups.completedAt, bags: cleanups.bags, verified: cleanups.verified,
    points: pointEvents.points, minutes: pointEvents.minutes, ranked: pointEvents.ranked, hosted: sql<boolean>`${cleanups.hostId} = ${userId}`,
  }).from(pointEvents).innerJoin(cleanups, eq(cleanups.id, pointEvents.cleanupId))
    .where(and(eq(pointEvents.userId, userId), isNull(cleanups.hiddenAt))).orderBy(desc(cleanups.completedAt));
  const { image, ...rest } = u;
  return {
    ...rest, face: faceOf(image), homeArea: full ? u.homeArea : null, self,
    history: history.map((h) => full ? h : { ...h, id: null, title: null, area: null, at: h.at && monthStart(h.at) }),
    totals: {
      points: history.reduce((n, h) => n + h.points, 0), cleanups: history.length,
      minutes: history.reduce((n, h) => n + h.minutes, 0), hosted: history.filter((h) => h.hosted).length,
      bags: history.reduce((n, h) => n + (h.bags ?? 0), 0),
    },
  };
}

export async function myUpcoming(db: DB, me: Actor, now = new Date()) {
  const rows = await db.select({ id: cleanups.id, title: cleanups.title, area: cleanups.area, status: cleanups.status, startsAt: cleanups.startsAt, endsAt: cleanups.endsAt, mine: participants.status, hostId: cleanups.hostId })
    .from(participants).innerJoin(cleanups, eq(cleanups.id, participants.cleanupId))
    .where(and(eq(participants.userId, me.id), inArray(participants.status, ["pending", "joined", "here"]), inArray(cleanups.status, ["open", "active"]), isNull(cleanups.hiddenAt)))
    .orderBy(cleanups.startsAt);
  return rows.map((r) => ({ ...r, phase: phaseOf(r, now), isHost: r.hostId === me.id })).filter((r) => r.phase !== "expired");
}

/** Start of the current month in India, where the pilot runs. */
export function monthStart(now = new Date()) {
  const ist = new Date(+now + 5.5 * HOUR);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 5.5 * HOUR);
}

export type Board = "people" | "crews" | "areas";
export async function leaderboard(db: DB, board: Board, since: Date | null) {
  const where = and(eq(pointEvents.ranked, true), isNull(cleanups.hiddenAt), isNull(user.suspendedAt), since ? gte(pointEvents.createdAt, since) : undefined);
  const totals = { points: sum(pointEvents.points).mapWith(Number), cleanups: countDistinct(pointEvents.cleanupId), people: countDistinct(pointEvents.userId) };
  const from = <T extends { id: typeof user.id | typeof crews.id | typeof cleanups.area; name: typeof user.name | typeof crews.name | typeof cleanups.area }>(f: T) =>
    db.select({ ...f, ...totals }).from(pointEvents)
      .innerJoin(user, eq(user.id, pointEvents.userId)).innerJoin(cleanups, eq(cleanups.id, pointEvents.cleanupId))
      .leftJoin(crewMembers, eq(crewMembers.userId, user.id)).leftJoin(crews, eq(crews.id, crewMembers.crewId));
  const f = board === "people" ? { id: user.id, name: user.name } : board === "crews" ? { id: crews.id, name: crews.name } : { id: cleanups.area, name: cleanups.area };
  const rows = await from(f).where(board === "crews" ? and(where, sql`${crews.id} is not null`) : where)
    .groupBy(f.id, f.name).orderBy(desc(sum(pointEvents.points)), f.name).limit(50);
  const faces = board === "people" && rows.length
    ? new Map((await db.select({ id: user.id, image: user.image }).from(user).where(inArray(user.id, rows.map((r) => r.id as string)))).map((u) => [u.id, faceOf(u.image)])) : new Map<string, string | null>();
  return (rows as { id: string; name: string; points: number; cleanups: number; people: number }[]).map((r) => ({ ...r, face: faces.get(r.id) ?? null }));
}

export async function cityTotals(db: DB) {
  const [c] = await db.select({ cleanups: count(), bags: sum(cleanups.bags).mapWith(Number) }).from(cleanups).where(and(eq(cleanups.verified, true), isNull(cleanups.hiddenAt)));
  const [p] = await db.select({ people: countDistinct(pointEvents.userId), minutes: sum(pointEvents.minutes).mapWith(Number) }).from(pointEvents)
    .innerJoin(cleanups, eq(cleanups.id, pointEvents.cleanupId)).where(and(eq(cleanups.verified, true), isNull(cleanups.hiddenAt)));
  return { cleanups: c.cleanups, bags: c.bags ?? 0, people: p.people, hours: Math.round((p.minutes ?? 0) / 60) };
}

/** Places that keep needing work: three or more verified cleanups within 250 m in six months. */
export async function hotspots(db: DB, now = new Date()) {
  const rows = await db.select({ area: cleanups.area, lat: cleanups.publicLat, lng: cleanups.publicLng, exactLat: cleanups.lat, exactLng: cleanups.lng, bags: cleanups.bags, at: cleanups.completedAt })
    .from(cleanups).where(and(eq(cleanups.verified, true), isNull(cleanups.hiddenAt), gte(cleanups.completedAt, new Date(+now - 182 * 24 * HOUR)))).orderBy(desc(cleanups.completedAt));
  const groups: (typeof rows)[] = [];
  for (const r of rows) {
    const g = groups.find((g) => distanceM({ lat: g[0].exactLat, lng: g[0].exactLng }, { lat: r.exactLat, lng: r.exactLng }) <= 250);
    if (g) g.push(r); else groups.push([r]);
  }
  return groups.filter((g) => g.length >= 3).map((g) => ({
    area: g[0].area, lat: g[0].lat, lng: g[0].lng, times: g.length, bags: g.reduce((n, r) => n + (r.bags ?? 0), 0),
    last: g[0].at!, first: g[g.length - 1].at!,
  })).sort((a, b) => b.times - a.times);
}

/* ---------- notifications ---------- */

export const unreadCount = async (db: DB, me: Actor) =>
  (await db.select({ n: count() }).from(notifications).where(and(eq(notifications.userId, me.id), isNull(notifications.readAt))))[0].n;
export const listNotifications = (db: DB, me: Actor) =>
  db.select().from(notifications).where(eq(notifications.userId, me.id)).orderBy(desc(notifications.createdAt)).limit(50);
export const markRead = (db: DB, me: Actor) =>
  db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, me.id), isNull(notifications.readAt)));

/* ---------- trust and safety ---------- */

const reportInput = z.object({
  targetType: z.enum(["cleanup", "user", "message", "spot", "crew"]), targetId: z.string().min(1).max(80),
  reason: z.enum(keysOf(REPORT_REASONS)), details: z.string().trim().max(1000).default(""),
});

export async function fileReport(db: DB, me: Actor, raw: unknown) {
  const input = parse(reportInput, raw);
  const [{ n }] = await db.select({ n: count() }).from(reports).where(and(eq(reports.reporterId, me.id), eq(reports.status, "open")));
  if (n >= 20) throw new UserError("You have many open reports. We'll get to them.");
  const table = { cleanup: cleanups, user, message: messages, spot: spots, crew: crews }[input.targetType];
  const [t] = await db.select({ id: table.id }).from(table).where(eq(table.id, input.targetId));
  if (!t) throw new UserError("We couldn't find what you're reporting.");
  await db.insert(reports).values({ id: newId(), reporterId: me.id, ...input });
}

export async function blockUser(db: DB, me: Actor, blockedId: string) {
  if (blockedId === me.id) throw new UserError("You can't block yourself.");
  await db.transaction(async (tx) => {
    // Locked first, so a join that is halfway through is finished and then undone below.
    await tx.select({ id: cleanups.id }).from(cleanups).where(and(inArray(cleanups.hostId, [me.id, blockedId]), inArray(cleanups.status, ["open", "active"]))).orderBy(cleanups.id).for("update");
    const [them] = await tx.select({ id: user.id }).from(user).where(eq(user.id, blockedId));
    if (!them) throw new UserError("That account no longer exists.");
    await tx.insert(blocks).values({ blockerId: me.id, blockedId }).onConflictDoNothing();
    const waiting = inArray(participants.status, ["pending", "joined", "here"]);
    const unfinished = (hostId: string) => inArray(participants.cleanupId, tx.select({ id: cleanups.id }).from(cleanups)
      .where(and(eq(cleanups.hostId, hostId), inArray(cleanups.status, ["open", "active"]))));
    await tx.update(participants).set({ status: "removed" }).where(and(eq(participants.userId, blockedId), inArray(participants.status, ["pending", "joined", "here", "left"]), unfinished(me.id)));
    await tx.update(participants).set({ status: "withdrawn" }).where(and(eq(participants.userId, me.id), waiting, unfinished(blockedId)));
    // Someone else's cleanup isn't ours to change, so warn the person who blocked instead.
    const both = await tx.select({ id: cleanups.id, title: cleanups.title }).from(cleanups).where(and(
      inArray(cleanups.status, ["open", "active"]), gt(cleanups.endsAt, new Date()), isNull(cleanups.hiddenAt),
      ...[me.id, blockedId].map((id) => inArray(cleanups.id, tx.select({ id: participants.cleanupId }).from(participants).where(and(eq(participants.userId, id), waiting))))));
    for (const c of both) await notify(tx, [me.id], `Someone you blocked is also going to “${c.title}”. You can leave, or ask the host for help.`, `/c/${c.id}`);
  });
}
export const unblockUser = (db: DB, me: Actor, blockedId: string) =>
  db.delete(blocks).where(and(eq(blocks.blockerId, me.id), eq(blocks.blockedId, blockedId)));
export const listBlocked = (db: DB, me: Actor) =>
  db.select({ id: user.id, name: user.name }).from(blocks).innerJoin(user, eq(user.id, blocks.blockedId)).where(eq(blocks.blockerId, me.id));

function assertModerator(me: Actor) {
  if (!isModerator(me)) throw new UserError("Moderators only.");
}

export async function moderationQueue(db: DB, me: Actor) {
  assertModerator(me);
  const rows = await db.select({ r: reports, reporter: user.name }).from(reports).innerJoin(user, eq(user.id, reports.reporterId))
    .orderBy(sql`${reports.status} = 'open' desc`, desc(reports.createdAt)).limit(100);
  const items = await Promise.all(rows.map(async ({ r, reporter }) => {
    let label = "Deleted item", ownerId: string | null = null, href: string | null = null;
    if (r.targetType === "cleanup") {
      const [t] = await db.select().from(cleanups).where(eq(cleanups.id, r.targetId));
      if (t) { label = t.title; ownerId = t.hostId; href = `/c/${t.id}`; }
    } else if (r.targetType === "user") {
      const [t] = await db.select().from(user).where(eq(user.id, r.targetId));
      if (t) { label = t.name; ownerId = t.id; href = `/u/${t.id}`; }
    } else if (r.targetType === "message") {
      const [t] = await db.select().from(messages).where(eq(messages.id, r.targetId));
      if (t) { label = `“${t.body}”`; ownerId = t.userId; href = `/c/${t.cleanupId}`; }
    } else if (r.targetType === "crew") {
      const [t] = await db.select().from(crews).where(eq(crews.id, r.targetId));
      if (t) { label = t.name; ownerId = t.createdBy; href = "/ranks?by=crews&time=all"; }
    } else {
      const [t] = await db.select().from(spots).where(eq(spots.id, r.targetId));
      if (t) { label = t.place; ownerId = t.reporterId; href = `/spots/${t.id}`; }
    }
    const [owner] = ownerId ? await db.select({ id: user.id, name: user.name, suspendedAt: user.suspendedAt }).from(user).where(eq(user.id, ownerId)) : [];
    return { ...r, reporter, label, href, owner: owner ?? null };
  }));
  // Reporters are promised privacy, so moderators never see reports about themselves.
  return items.filter((i) => i.owner?.id !== me.id);
}

export async function resolveReport(db: DB, me: Actor, id: string, action: "dismiss" | "hide" | "suspend") {
  assertModerator(me);
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(reports).where(eq(reports.id, id)).for("update");
    if (r?.status !== "open") throw new UserError("This report has already been handled.");
    const now = new Date();
    let ownerId: string | undefined;
    if (r.targetType === "cleanup") ownerId = (await tx.select().from(cleanups).where(eq(cleanups.id, r.targetId)))[0]?.hostId;
    if (r.targetType === "message") ownerId = (await tx.select().from(messages).where(eq(messages.id, r.targetId)))[0]?.userId;
    if (r.targetType === "spot") ownerId = (await tx.select().from(spots).where(eq(spots.id, r.targetId)))[0]?.reporterId;
    if (r.targetType === "user") ownerId = r.targetId;
    if (r.targetType === "crew") ownerId = (await tx.select().from(crews).where(eq(crews.id, r.targetId)))[0]?.createdBy;
    if (ownerId === me.id) throw new UserError("Another moderator has to handle this one.");
    if (action !== "dismiss") {
      if (r.targetType === "user" && action === "hide") throw new UserError("A person can't be hidden. Suspend them instead.");
      if (r.targetType === "cleanup") {
        await tx.update(cleanups).set({ hiddenAt: now }).where(eq(cleanups.id, r.targetId));
        const people = await tx.select({ id: participants.userId }).from(participants).where(and(eq(participants.cleanupId, r.targetId), inArray(participants.status, ["pending", "joined", "here"])));
        await notify(tx, people.map((p) => p.id), "A cleanup you were part of was removed by our team. Please don't go to the meeting point.", "/");
      }
      if (r.targetType === "crew") await tx.delete(crews).where(eq(crews.id, r.targetId));
      if (r.targetType === "message") await tx.update(messages).set({ hiddenAt: now }).where(eq(messages.id, r.targetId));
      if (r.targetType === "spot") await tx.update(spots).set({ status: "hidden" }).where(eq(spots.id, r.targetId));
    }
    if (action === "suspend") {
      if (!ownerId) throw new UserError("That account can't be suspended from here.");
      await tx.update(user).set({ suspendedAt: now }).where(eq(user.id, ownerId));
      await withdrawEverywhere(tx, ownerId, "It was stopped by the SaafSaath team. Please don't go to the meeting point.");
    }
    await tx.update(reports).set({ status: action === "dismiss" ? "dismissed" : "actioned", resolution: action, resolvedBy: me.id, resolvedAt: now }).where(eq(reports.id, id));
  });
}
/**
 * Removes everything that identifies the person. Finished cleanups keep their
 * totals, because they also belong to the other people who were there.
 */
export async function deleteAccount(db: DB, me: Actor) {
  await db.transaction(async (tx) => {
    await withdrawEverywhere(tx, me.id, "The host is no longer available.");
    await tx.delete(session).where(eq(session.userId, me.id));
    await tx.delete(account).where(eq(account.userId, me.id));
    await tx.delete(crewMembers).where(eq(crewMembers.userId, me.id));
    await tx.delete(notifications).where(or(eq(notifications.userId, me.id), eq(notifications.aboutId, me.id)));
    await tx.delete(messages).where(eq(messages.userId, me.id));
    await tx.update(guests).set({ name: "Guest" }).where(inArray(guests.cleanupId, tx.select({ id: cleanups.id }).from(cleanups).where(eq(cleanups.hostId, me.id))));
    await tx.delete(blocks).where(eq(blocks.blockerId, me.id));
    await tx.update(user).set({
      name: "Deleted member", email: `deleted-${me.id}@deleted.invalid`, emailVerified: false, image: null, homeArea: null, memberNo: null,
      role: "member", safetyAcceptedAt: null, suspendedAt: new Date(),
    }).where(eq(user.id, me.id));
  });
}

export async function liftSuspension(db: DB, me: Actor, userId: string) {
  assertModerator(me);
  await db.update(user).set({ suspendedAt: null }).where(eq(user.id, userId));
}
