import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/db";
import { cleanups, user } from "@/db/schema";
import * as S from "@/server/cleanups";
import * as C from "@/server/community";
import type { Actor } from "@/server/core";
import { HERE, jpeg, live, person, plus, T0, testDb } from "./helpers";

let db: DB, host: Actor, asha: Actor, ravi: Actor;
beforeEach(async () => {
  db = await testDb();
  host = await person(db, "Host"); asha = await person(db, "Asha"); ravi = await person(db, "Ravi");
});
const finish = { bags: 4, disposal: "collector" };

describe("location privacy", () => {
  it("hides the exact place from everyone outside the group", async () => {
    const id = await S.createCleanup(db, host, "live", { ...live, needsApproval: true }, T0);
    const leaks = async (v: Actor | null) => {
      const view = JSON.stringify(await S.getCleanup(db, v, id, T0)) + JSON.stringify(await S.listOpen(db, v, T0));
      return [String(HERE.lat), "blue gate"].some((s) => view.includes(s));
    };
    expect(await leaks(null)).toBe(false);
    expect(await leaks(asha)).toBe(false);
    expect(await S.joinCleanup(db, asha, id, [], T0)).toBe("pending");
    expect(await leaks(asha)).toBe(false);
    await S.answerRequest(db, host, id, asha.id, true, T0);
    expect(await leaks(asha)).toBe(true);
    await S.removePerson(db, host, id, asha.id);
    expect(await leaks(asha)).toBe(false);
    await expect(S.joinCleanup(db, asha, id, [], T0)).rejects.toThrow("removed");
  });
  it("shows the check-in code only to the host", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    expect((await S.getCleanup(db, asha, id, T0))!.checkinCode).toBeNull();
    expect((await S.getCleanup(db, host, id, T0))!.checkinCode).toMatch(/^\d{6}$/);
  });
  it("keeps photos private until the cleanup is done", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    const pid = await C.addPhoto(db, host, { cleanupId: id, kind: "before" }, jpeg("a"), plus(1));
    expect(await C.readPhoto(db, null, pid)).toBeNull();
    await S.finishCleanup(db, host, id, finish, plus(30));
    expect((await C.readPhoto(db, null, pid))?.isPublic).toBe(true);
  });
  it("blocks work both ways", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await C.blockUser(db, asha, host.id);
    expect(await S.listOpen(db, asha, T0)).toHaveLength(0);
    expect(await S.getCleanup(db, asha, id, T0)).toBeNull();
    await expect(S.joinCleanup(db, asha, id, [], T0)).rejects.toThrow("no longer available");
  });
});

describe("joining", () => {
  it("never goes over capacity, even when people join at once", async () => {
    const id = await S.createCleanup(db, host, "live", { ...live, capacity: 2 }, T0);
    const r = await Promise.allSettled([asha, ravi].map((p) => S.joinCleanup(db, p, id, [], T0)));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });
  it("requires safety rules and an active account", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await expect(S.joinCleanup(db, { ...asha, safetyAcceptedAt: null }, id, [], T0)).rejects.toThrow("safety");
    await expect(S.joinCleanup(db, { ...asha, suspendedAt: T0 }, id, [], T0)).rejects.toThrow("suspended");
  });
  it("stops once the time is up", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await expect(S.joinCleanup(db, asha, id, [], plus(61))).rejects.toThrow("ended");
  });
});

describe("on the ground", () => {
  it("checks in by distance or by code", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await expect(S.checkIn(db, asha, id, { ...HERE, accuracy: 10 }, T0)).rejects.toThrow("Join");
    await S.joinCleanup(db, asha, id, [], T0); await S.joinCleanup(db, ravi, id, [], T0);
    await expect(S.checkIn(db, asha, id, { lat: 18.52, lng: 73.8077, accuracy: 10 }, T0)).rejects.toThrow("1.4 km");
    await expect(S.checkIn(db, asha, id, { ...HERE, accuracy: 5000 }, T0)).rejects.toThrow("precise");
    await S.checkIn(db, asha, id, { ...HERE, accuracy: 10 }, T0);
    const code = (await S.getCleanup(db, host, id, T0))!.checkinCode!;
    await expect(S.checkIn(db, ravi, id, { code: code === "000000" ? "111111" : "000000" }, T0)).rejects.toThrow("match");
    await S.checkIn(db, ravi, id, { code }, T0);
    expect((await S.getCleanup(db, host, id, T0))!.people.map((p) => p.status)).toEqual(["here", "here", "here"]);
  });
  it("runs a whole cleanup and ranks verified work only once", async () => {
    const spot = await C.reportSpot(db, ravi, { ...HERE, place: "Corner by the bus stop", size: "small", hazard: false }, T0);
    const id = await S.createCleanup(db, host, "live", { ...live, spotId: spot }, T0);
    await S.joinCleanup(db, asha, id, ["gloves"], T0);
    await S.checkIn(db, asha, id, { ...HERE, accuracy: 10 }, plus(2));
    await C.addPhoto(db, host, { cleanupId: id, kind: "before" }, jpeg("b"), plus(3));
    await C.addPhoto(db, asha, { cleanupId: id, kind: "after" }, jpeg("c"), plus(40));
    await expect(S.finishCleanup(db, asha, id, finish, plus(45))).rejects.toThrow("host");
    expect(await S.finishCleanup(db, host, id, { ...finish, shoutouts: [{ userId: asha.id, reason: "Carried bags" }] }, plus(45))).toEqual({ verified: true });
    await expect(S.finishCleanup(db, host, id, finish, plus(46))).rejects.toThrow();
    const board = await C.leaderboard(db, "people", null);
    expect(board.map((b) => b.name)).toEqual(["Host", "Asha"]);
    expect((await C.getSpot(db, spot))!.status).toBe("cleaned");
    expect((await C.getProfile(db, asha.id))!.totals.cleanups).toBe(1);
  });
  it("counts solo work for you but not for rankings", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    expect(await S.finishCleanup(db, host, id, finish, plus(30))).toEqual({ verified: false });
    expect((await C.getProfile(db, host.id))!.totals.points).toBeGreaterThan(0);
    expect(await C.leaderboard(db, "people", null)).toEqual([]);
  });
  it("starts drives only near their time, and tells people when cancelled", async () => {
    const id = await S.createCleanup(db, host, "drive", { ...live, startsAt: plus(300).toISOString() }, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await expect(S.startCleanup(db, host, id, T0)).rejects.toThrow("hour");
    await S.cancelCleanup(db, host, id, "Heavy rain", T0);
    expect((await C.listNotifications(db, asha))[0].body).toContain("Heavy rain");
  });
});

describe("abuse", () => {
  it("rejects reused photos and disguised files", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await C.addPhoto(db, host, { cleanupId: id, kind: "before" }, jpeg("same"), plus(1));
    await expect(C.addPhoto(db, host, { cleanupId: id, kind: "after" }, jpeg("same"), plus(2))).rejects.toThrow("used before");
    await expect(C.addPhoto(db, host, { cleanupId: id, kind: "after" }, Buffer.from("<svg onload=alert(1)>"), plus(2))).rejects.toThrow("JPEG");
    await expect(C.addPhoto(db, asha, { cleanupId: id, kind: "after" }, jpeg("x"), plus(2))).rejects.toThrow("Check in");
  });
  it("never sends volunteers to a hazard", async () => {
    const spotId = await C.reportSpot(db, ravi, { ...HERE, place: "Broken glass and needles", size: "small", hazard: true }, T0);
    await expect(S.createCleanup(db, host, "live", { ...live, spotId }, T0)).rejects.toThrow("hazard");
  });
  it("limits shout-outs to people who came", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await expect(S.finishCleanup(db, host, id, { ...finish, shoutouts: [{ userId: asha.id, reason: "Friend" }] }, plus(30))).rejects.toThrow("checked in");
  });
  it("lets only moderators act on reports, and suspension bites", async () => {
    const mod = await person(db, "Mod", { role: "moderator" });
    const id = await S.createCleanup(db, host, "live", live, T0);
    await C.fileReport(db, asha, { targetType: "cleanup", targetId: id, reason: "fake" });
    await expect(C.moderationQueue(db, asha)).rejects.toThrow("Moderators");
    const [r] = await C.moderationQueue(db, mod);
    await C.resolveReport(db, mod, r.id, "suspend");
    expect((await db.select().from(cleanups).where(eq(cleanups.id, id)))[0].hiddenAt).not.toBeNull();
    const [h] = await db.select().from(user).where(eq(user.id, host.id));
    await expect(S.createCleanup(db, h, "live", live, T0)).rejects.toThrow("suspended");
  });
});
