import { safeNext } from "@/lib/format";
import { underLimit } from "@/server/core";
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
const codeOf = async (id: string, h = host, at = T0) => (await S.getCleanup(db, h, id, at))!.checkinCode!;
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
    const pid = await C.addPhoto(db, host, { cleanupId: id, kind: "before" }, await jpeg("a"), plus(1));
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
    const r = await Promise.all([asha, ravi].map((p) => S.joinCleanup(db, p, id, [], T0)));
    expect(r.sort()).toEqual(["joined", "pending"]);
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
  it("checks in only with the host's code, and stops guessing", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await expect(S.checkIn(db, asha, id, "123456", T0)).rejects.toThrow("Join");
    await S.joinCleanup(db, asha, id, [], T0); await S.joinCleanup(db, ravi, id, [], T0);
    const code = await codeOf(id);
    const wrong = code === "000000" ? "111111" : "000000";
    await expect(S.checkIn(db, asha, id, { ...HERE, accuracy: 10 }, T0)).rejects.toThrow();
    for (let i = 0; i < 8; i++) await expect(S.checkIn(db, ravi, id, wrong, T0)).rejects.toThrow("match");
    await expect(S.checkIn(db, ravi, id, code, T0)).rejects.toThrow("Too many");
    await S.checkIn(db, asha, id, code, T0);
    await expect(S.markHere(db, asha, id, ravi.id, T0)).rejects.toThrow("host");
    await S.markHere(db, host, id, ravi.id, T0);
    expect((await S.getCleanup(db, host, id, T0))!.people.map((p) => p.status)).toEqual(["here", "here", "here"]);
  });
  it("runs a whole cleanup and ranks verified work only once", async () => {
    const spot = await C.reportSpot(db, ravi, { ...HERE, place: "Corner by the bus stop", size: "small", hazard: false }, T0);
    const id = await S.createCleanup(db, host, "live", { ...live, spotId: spot }, T0);
    await S.joinCleanup(db, asha, id, ["gloves"], T0);
    await S.checkIn(db, asha, id, await codeOf(id), plus(2));
    await C.addPhoto(db, host, { cleanupId: id, kind: "before" }, await jpeg("b"), plus(3));
    await C.addPhoto(db, asha, { cleanupId: id, kind: "after" }, await jpeg("c"), plus(40));
    await expect(S.finishCleanup(db, asha, id, finish, plus(45))).rejects.toThrow("host");
    expect(await S.finishCleanup(db, host, id, { ...finish, shoutouts: [{ userId: asha.id, reason: "Carried bags" }] }, plus(45))).toEqual({ verified: true });
    await expect(S.finishCleanup(db, host, id, finish, plus(46))).rejects.toThrow();
    const board = await C.leaderboard(db, "people", null);
    expect(board.map((b) => b.name)).toEqual(["Host", "Asha"]);
    expect((await C.getSpot(db, null, spot))!.status).toBe("cleaned");
    expect((await C.getProfile(db, asha, asha.id))!.totals.cleanups).toBe(1);
  });
  it("counts solo work for you but not for rankings", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    expect(await S.finishCleanup(db, host, id, finish, plus(30))).toEqual({ verified: false });
    expect((await C.getProfile(db, host, host.id))!.totals.points).toBeGreaterThan(0);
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
    await C.addPhoto(db, host, { cleanupId: id, kind: "before" }, await jpeg("same"), plus(1));
    await expect(C.addPhoto(db, host, { cleanupId: id, kind: "after" }, await jpeg("same"), plus(2))).rejects.toThrow("used before");
    await expect(C.addPhoto(db, host, { cleanupId: id, kind: "after" }, Buffer.from("<svg onload=alert(1)>"), plus(2))).rejects.toThrow("JPEG");
    await expect(C.addPhoto(db, asha, { cleanupId: id, kind: "after" }, await jpeg("x"), plus(2))).rejects.toThrow("Check in");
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

describe("round 1 security findings", () => {
  it("never says who reported a spot", async () => {
    const id = await C.reportSpot(db, ravi, { ...HERE, place: "Behind the kiosk", size: "small", hazard: false }, T0);
    for (const v of [null, asha, ravi]) expect(JSON.stringify([await C.getSpot(db, v, id), await C.listSpots(db)])).not.toContain(ravi.id);
    expect((await C.getSpot(db, ravi, id))!.isReporter).toBe(true);
    expect((await C.getSpot(db, asha, id))!.isReporter).toBe(false);
  });

  const suspend = async (who: Actor) => {
    const mod = await person(db, "Mod", { role: "moderator" });
    await C.fileReport(db, asha, { targetType: "user", targetId: who.id, reason: "unsafe" });
    const [r] = await C.moderationQueue(db, mod);
    await C.resolveReport(db, mod, r.id, "suspend");
    return (await db.select().from(user).where(eq(user.id, who.id)))[0];
  };
  it("stops everything a suspended host was running and tells people", async () => {
    const now = new Date();
    const id = await S.createCleanup(db, host, "live", live, now);
    await S.joinCleanup(db, asha, id, [], now);
    const other = await S.createCleanup(db, ravi, "live", live, now);
    await S.joinCleanup(db, host, other, [], now);
    const banned = await suspend(host);
    expect((await S.getCleanup(db, asha, id, now))!.phase).toBe("cancelled");
    await expect(S.joinCleanup(db, ravi, id, [], now)).rejects.toThrow();
    expect((await S.getCleanup(db, banned, id, now))!.checkinCode).toBeNull();
    expect((await S.getCleanup(db, banned, other, now))!.exact).toBeNull();
    expect((await C.listNotifications(db, asha))[0].body).toContain("don't go");
    // A request already in flight carries the old, unsuspended account.
    await expect(S.createCleanup(db, host, "live", live, now)).rejects.toThrow("suspended");
  });

  it("removes a blocked person who had already joined", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    const code = await codeOf(id);
    await C.blockUser(db, host, asha.id);
    await expect(S.postMessage(db, asha, id, "hello", T0)).rejects.toThrow("Only people");
    await expect(S.checkIn(db, asha, id, code, T0)).rejects.toThrow();
    expect(await S.getCleanup(db, asha, id, T0)).toBeNull();
    expect((await S.getCleanup(db, host, id, T0))!.people.map((p) => p.name)).toEqual(["Host"]);
  });
  it("won't let a blocked person follow someone into another host's cleanup", async () => {
    await C.blockUser(db, asha, ravi.id);
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await expect(S.joinCleanup(db, ravi, id, [], T0)).rejects.toThrow("can't take you right now");
    expect(await C.getProfile(db, ravi, asha.id)).toBeNull();
    const second = await S.createCleanup(db, await person(db, "Host 2"), "live", live, T0);
    await S.joinCleanup(db, ravi, second, [], T0);
    await expect(S.joinCleanup(db, asha, second, [], T0)).rejects.toThrow("you've blocked");
  });
  it("won't accept a request that a later block should stop", async () => {
    const id = await S.createCleanup(db, host, "live", { ...live, needsApproval: true }, T0);
    await S.joinCleanup(db, ravi, id, [], T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await S.answerRequest(db, host, id, asha.id, true, T0);
    await C.blockUser(db, asha, ravi.id);
    await expect(S.answerRequest(db, host, id, ravi.id, true, T0)).rejects.toThrow("can't be added");
  });
  it("warns you when someone you blocked is already in the same group", async () => {
    const now = new Date();
    const id = await S.createCleanup(db, host, "live", live, now);
    await S.joinCleanup(db, asha, id, [], now); await S.joinCleanup(db, ravi, id, [], now);
    await C.blockUser(db, asha, ravi.id);
    expect((await C.listNotifications(db, asha))[0].body).toContain("Someone you blocked");
    expect((await C.listNotifications(db, ravi)).some((n) => n.body.includes("blocked"))).toBe(false);
  });

  it("can't be ranked without someone reading the code in person", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await S.markHere(db, host, id, asha.id, T0);
    for (const [k, seed] of [["before", "p"], ["after", "q"]] as const) await C.addPhoto(db, host, { cleanupId: id, kind: k }, await jpeg(seed), plus(1));
    expect(await S.finishCleanup(db, host, id, finish, plus(40))).toEqual({ verified: false });
    expect(await C.leaderboard(db, "people", null)).toEqual([]);
  });
  it("rejects fake pictures and drops hidden data from real ones", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    const add = (b: Buffer) => C.addPhoto(db, host, { cleanupId: id, kind: "before" }, b, plus(1));
    await expect(add(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).rejects.toThrow("photo");
    await expect(add(await jpeg("t", 4))).rejects.toThrow("photo");
    const real = await jpeg("r");
    expect(real.includes("secret-owner")).toBe(true);
    const saved = await C.readPhoto(db, host, await add(real));
    expect(saved!.photo.bytes.includes("secret-owner")).toBe(false);
  });
  it("rejects absurd bag counts", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await expect(S.finishCleanup(db, host, id, { ...finish, bags: 1000 }, plus(30))).rejects.toThrow("Check the number");
  });
  it("lets nobody be in two places at once", async () => {
    const a = await S.createCleanup(db, host, "live", live, T0);
    const b = await S.createCleanup(db, ravi, "live", live, T0);
    for (const id of [a, b]) await S.joinCleanup(db, asha, id, [], T0);
    await S.checkIn(db, asha, a, await codeOf(a), T0);
    await expect(S.checkIn(db, asha, b, await codeOf(b, ravi), T0)).rejects.toThrow("another cleanup");
    await expect(S.createCleanup(db, asha, "live", live, T0)).rejects.toThrow("another cleanup");
  });

  it("shows logged-out visitors a first name only, and others no dates or places", async () => {
    const full = await person(db, "Meera Kulkarni", { homeArea: "Aundh" });
    const id = await S.createCleanup(db, full, "live", live, T0);
    const out = JSON.stringify([await S.getCleanup(db, null, id, T0), await S.listOpen(db, null, T0)]);
    expect(out).not.toContain("Kulkarni"); expect(out).not.toContain(full.id);
    await S.finishCleanup(db, full, id, finish, plus(40));
    const seen = JSON.stringify(await C.getProfile(db, asha, full.id));
    for (const x of [id, "Quick lane", "Kothrud", "Aundh", "2026-12-20"]) expect(seen).not.toContain(x);
    expect(JSON.stringify(await C.getProfile(db, full, full.id))).toContain("Quick lane");
  });
  it("limits moderators who are suspended or reported", async () => {
    const bad = await person(db, "Bad Mod", { role: "moderator", suspendedAt: T0 });
    const id = await S.createCleanup(db, host, "live", live, T0);
    expect((await S.getCleanup(db, bad, id, T0))!.exact).toBeNull();
    const mod = await person(db, "Mod A", { role: "moderator" });
    await C.fileReport(db, asha, { targetType: "user", targetId: mod.id, reason: "harassment" });
    expect(await C.moderationQueue(db, mod)).toEqual([]);
    const other = await person(db, "Mod B", { role: "moderator" });
    const [r] = await C.moderationQueue(db, other);
    await expect(C.resolveReport(db, mod, r.id, "dismiss")).rejects.toThrow("Another moderator");
  });
  it("deletes an account without breaking other people's history", async () => {
    const now = new Date();
    const id = await S.createCleanup(db, host, "live", live, now);
    await S.joinCleanup(db, asha, id, [], now);
    await S.postMessage(db, asha, id, "my number is 98", now);
    await C.deleteAccount(db, asha);
    const all = JSON.stringify([await db.select().from(user), await S.getCleanup(db, host, id, now)]);
    for (const x of ["Asha", asha.email, "my number"]) expect(all).not.toContain(x);
    await C.deleteAccount(db, host);
    expect((await S.getCleanup(db, ravi, id, now))!.phase).toBe("cancelled");
  });
  it("limits join-and-leave, new cleanups and new crews", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    for (let i = 0; i < 3; i++) { await S.joinCleanup(db, asha, id, [], T0); await S.leaveCleanup(db, asha, id); }
    await expect(S.joinCleanup(db, asha, id, [], T0)).rejects.toThrow("too many times");
    for (let i = 0; i < 6; i++) await S.cancelCleanup(db, ravi, await S.createCleanup(db, ravi, "live", live, T0), "Changed my mind", T0);
    await expect(S.createCleanup(db, ravi, "live", live, T0)).rejects.toThrow("tomorrow");
    for (const name of ["One crew", "Two crew"]) await C.createCrew(db, ravi, { name, kind: "friends" });
    await expect(C.createCrew(db, ravi, { name: "Three crew", kind: "friends" })).rejects.toThrow("two crews");
  });
});

describe("round 1 volunteer findings", () => {
  it("lets someone come back after leaving, without counting the time away", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await S.checkIn(db, asha, id, await codeOf(id), T0);
    await expect(S.comeBack(db, asha, id, plus(1))).rejects.toThrow("haven't left");
    await S.checkOut(db, asha, id, plus(10));
    await expect(S.comeBack(db, ravi, id, plus(12))).rejects.toThrow("haven't left");
    await S.comeBack(db, asha, id, plus(30));
    expect((await S.getCleanup(db, asha, id, plus(36)))!.myMinutes).toBe(16);
    await S.checkOut(db, asha, id, plus(40));
    await expect(S.comeBack(db, asha, id, plus(61))).rejects.toThrow("ended");
  });
  it("says how long a short visit was, and why a cleanup isn't verified", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await S.checkIn(db, asha, id, await codeOf(id), T0);
    await S.checkOut(db, asha, id, plus(4));
    await S.finishCleanup(db, host, id, finish, plus(30));
    const c = (await S.getCleanup(db, asha, id, plus(31)))!;
    expect([c.award, c.myMinutes, c.stayed, c.photoKinds.before]).toEqual([null, 4, 1, false]);
  });
  it("tells people who are removed, and sends one update for a busy chat", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    for (const p of [asha, ravi]) await S.joinCleanup(db, p, id, [], T0);
    await S.postMessage(db, host, id, "Where are you all?", T0);
    await S.postMessage(db, host, id, "By the gate", T0);
    const chat = async (p: Actor) => (await C.listNotifications(db, p)).filter((n) => n.href.endsWith("#chat")).length;
    expect([await chat(asha), await chat(ravi), await chat(host)]).toEqual([1, 1, 0]);
    await S.removePerson(db, host, id, asha.id);
    expect((await C.listNotifications(db, asha)).some((n) => n.body.includes("took you off"))).toBe(true);
  });
  it("keeps a solo cleanup off everyone else's map", async () => {
    const id = await S.createCleanup(db, host, "live", { ...live, capacity: 1, needsApproval: true }, T0);
    expect(await S.listOpen(db, null, T0)).toEqual([]);
    expect(await S.listOpen(db, asha, T0)).toEqual([]);
    expect((await S.listOpen(db, host, T0)).map((c) => c.id)).toEqual([id]);
  });
  it("only shows pictures we drew", async () => {
    await expect(C.updateProfile(db, host, { name: "Host", homeArea: null, face: "<img>" })).rejects.toThrow();
    await db.update(user).set({ image: "https://example.com/me.jpg" }).where(eq(user.id, host.id));
    const id = await S.createCleanup(db, host, "live", live, T0);
    expect((await S.getCleanup(db, null, id, T0))!.host.face).toBeNull();
    await C.updateProfile(db, host, { name: "Host", homeArea: null, face: "f3" });
    expect((await S.listOpen(db, null, T0))[0].hostFace).toBe("f3");
  });
});

describe("round 1 host findings", () => {
  const day = 24 * 60;
  const drive = { ...live, startsAt: plus(3 * day).toISOString(), minutes: 120, capacity: 3 };
  const edit = { title: live.title, meetingPoint: live.meetingPoint, note: "", capacity: 3 };
  const news = async (p: Actor) => (await C.listNotifications(db, p)).map((n) => n.body).join("\n");

  it("lets only the host change a drive, and tells people without giving the place away", async () => {
    const id = await S.createCleanup(db, host, "drive", { ...drive, needsApproval: true }, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await expect(S.editCleanup(db, asha, id, edit, T0)).rejects.toThrow("Only the host");
    await S.editCleanup(db, host, id, { ...edit, meetingPoint: "By the red shop", startsAt: plus(4 * day).toISOString(), lat: 18.56, lng: 73.79 }, T0);
    const c = (await S.getCleanup(db, asha, id, T0))!;
    expect(+c.startsAt).toBe(+plus(4 * day));
    expect(+c.endsAt - +c.startsAt).toBe(120 * 60_000);
    expect(JSON.stringify(c)).not.toMatch(/18\.56,|red shop/);
    expect(await news(asha)).toContain("has changed");
    expect(await news(asha)).not.toContain("red shop");
    await S.answerRequest(db, host, id, asha.id, true, T0);
    await expect(S.editCleanup(db, host, id, { ...edit, capacity: 1 }, T0)).rejects.toThrow("already in");
    await expect(S.editCleanup(db, host, id, { ...edit, startsAt: plus(-5).toISOString() }, T0)).rejects.toThrow("future");
  });
  it("can't move the time or place of a cleanup that's running", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.editCleanup(db, host, id, { ...edit, startsAt: plus(day).toISOString(), lat: 18.6, lng: 73.7, minutes: 480 }, plus(5));
    const c = (await S.getCleanup(db, host, id, plus(5)))!;
    expect([+c.startsAt, +c.endsAt, c.exact!.lat]).toEqual([+T0, +plus(60), HERE.lat]);
  });
  it("adds time, also just after it ran out, so late people can check in", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0), code = await codeOf(id);
    await S.joinCleanup(db, asha, id, [], T0);
    await expect(S.checkIn(db, asha, id, code, plus(65))).rejects.toThrow();
    await expect(S.addTime(db, asha, id, plus(65))).rejects.toThrow("Only the host");
    await S.addTime(db, host, id, plus(65));
    await S.checkIn(db, asha, id, code, plus(66));
    await expect(S.addTime(db, host, id, plus(95 + 121))).rejects.toThrow("too late");
  });
  it("never puts someone in two places when time is added", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await S.checkIn(db, asha, id, await codeOf(id), T0);
    await S.createCleanup(db, asha, "live", live, plus(65));
    await S.addTime(db, host, id, plus(70));
    expect((await S.getCleanup(db, asha, id, plus(71)))!.myStatus).toBe("left");
  });
  it("credits a forgotten check-in with the minimum, without verifying anything", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await S.markHere(db, host, id, asha.id, plus(70));
    await S.finishCleanup(db, host, id, finish, plus(75));
    const c = (await S.getCleanup(db, asha, id, plus(76)))!;
    expect([c.award?.minutes, c.verified]).toEqual([15, false]);
  });
  it("counts guests without accounts, names them only to the host, and gives no points", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await expect(S.addGuest(db, asha, id, "Friend", plus(5))).rejects.toThrow("Only the host");
    await S.addGuest(db, host, id, "Guest Kumar 42", plus(5));
    for (const v of [asha, null]) expect(JSON.stringify(await S.getCleanup(db, v, id, plus(6)))).not.toContain("Kumar");
    expect((await S.getCleanup(db, asha, id, plus(6)))!.guestCount).toBe(1);
    expect(await S.attendance(db, asha, id, plus(6))).toBeNull();
    const res = await S.finishCleanup(db, host, id, finish, plus(30));
    expect(res.verified).toBe(false);
    expect((await S.getCleanup(db, null, id, plus(31)))!.going).toBe(2);
    const list = (await S.attendance(db, host, id, plus(31)))!.rows;
    expect(list.map((r) => [r.name, r.came, r.minutes])).toEqual([["Asha", false, null], ["Host", true, 30], ["Guest Kumar 42", true, 25]]);
    await C.deleteAccount(db, host);
    expect((await S.getCleanup(db, null, id, plus(32)))!.going).toBe(2);
  });
  it("accepts everyone in order until it's full", async () => {
    const id = await S.createCleanup(db, host, "drive", { ...drive, capacity: 2, needsApproval: true }, T0);
    await S.joinCleanup(db, ravi, id, [], T0);
    await S.joinCleanup(db, asha, id, [], plus(1));
    await expect(S.acceptAll(db, asha, id, [ravi.id, asha.id], plus(2))).rejects.toThrow("Only the host");
    expect(await S.acceptAll(db, host, id, [asha.id, ravi.id], plus(2))).toBe(1);
    expect((await S.getCleanup(db, ravi, id, plus(2)))!.myStatus).toBe("joined");
    expect((await S.getCleanup(db, asha, id, plus(2)))!.myStatus).toBe("pending");
  });
  it("keeps the planned length when a drive starts late", async () => {
    const id = await S.createCleanup(db, host, "drive", drive, T0);
    await S.startCleanup(db, host, id, plus(3 * day + 40));
    expect(+(await S.getCleanup(db, host, id, plus(3 * day + 41)))!.endsAt).toBe(+plus(3 * day + 160));
  });
});

describe("round 2 security findings", () => {
  const news = async (p: Actor) => (await C.listNotifications(db, p)).map((n) => n.body).join("\n");
  const running = async (...who: Actor[]) => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    for (const p of who) { await S.joinCleanup(db, p, id, [], T0); await S.checkIn(db, p, id, await codeOf(id), T0); }
    return id;
  };
  it("keeps a blocked person out for good, even after they tapped leave", async () => {
    const id = await running(asha);
    await S.checkOut(db, asha, id, plus(5));
    await C.blockUser(db, host, asha.id);
    await expect(S.comeBack(db, asha, id, plus(6))).rejects.toThrow();
    await expect(S.postMessage(db, asha, id, "see you at the gate", plus(6))).rejects.toThrow("Only people in");
  });
  it("can't be used to keep messaging someone who blocked or left", async () => {
    const id = await S.createCleanup(db, host, "drive", { ...live, startsAt: plus(2000).toISOString(), needsApproval: true }, T0);
    await S.joinCleanup(db, asha, id, [], T0); await S.joinCleanup(db, ravi, id, [], T0);
    await S.leaveCleanup(db, asha, id);
    await expect(S.removePerson(db, host, id, asha.id)).rejects.toThrow("isn't in");
    await S.removePerson(db, host, id, ravi.id);
    await expect(S.removePerson(db, host, id, ravi.id)).rejects.toThrow("isn't in");
  });
  it("keeps one unread update however often a drive is edited", async () => {
    const id = await S.createCleanup(db, host, "drive", { ...live, startsAt: plus(2000).toISOString() }, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    for (const m of ["Gate one", "Gate two", "Gate three"]) await S.editCleanup(db, host, id, { title: live.title, meetingPoint: m, capacity: 5 }, T0);
    expect((await news(asha)).match(/has changed:/g)).toHaveLength(1);
  });
  it("only accepts the people the host was shown", async () => {
    const id = await S.createCleanup(db, host, "live", { ...live, needsApproval: true }, T0);
    await S.joinCleanup(db, asha, id, [], T0); await S.joinCleanup(db, ravi, id, [], T0);
    expect(await S.acceptAll(db, host, id, [asha.id], T0)).toBe(1);
    expect((await S.getCleanup(db, ravi, id, T0))!.exact).toBeNull();
  });
  it("doesn't count the gap when a cleanup is reopened", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    await S.checkIn(db, asha, id, await codeOf(id), plus(59));
    await C.addPhoto(db, host, { cleanupId: id, kind: "before" }, await jpeg("gap-a"), plus(1)); await C.addPhoto(db, host, { cleanupId: id, kind: "after" }, await jpeg("gap-bb"), plus(1));
    await S.addTime(db, host, id, plus(170));
    expect((await S.getCleanup(db, asha, id, plus(170)))!.myStatus).toBe("left");
    await S.comeBack(db, asha, id, plus(170));
    expect((await S.finishCleanup(db, host, id, finish, plus(171))).verified).toBe(false);
    expect((await S.getCleanup(db, host, id, plus(172)))!.award?.minutes).toBe(61);
    expect((await S.attendance(db, host, id, plus(172)))!.rows.find((r) => r.name === "Asha")).toMatchObject({ in: plus(59), minutes: 2 });
  });
  it("limits bags claimed for made-up guests, and lets their names go afterwards", async () => {
    const id = await running();
    for (let i = 0; i < 30; i++) await S.addGuest(db, host, id, `Name ${i}`, plus(1));
    await expect(S.finishCleanup(db, host, id, { ...finish, bags: 51 }, plus(20))).rejects.toThrow("most you can log is 50");
    await S.finishCleanup(db, host, id, { ...finish, bags: 50 }, plus(20));
    const [g] = (await S.getCleanup(db, host, id, plus(21)))!.guests;
    await S.removeGuest(db, host, id, g.id);
    const after = (await S.getCleanup(db, host, id, plus(21)))!;
    expect(after.guests.map((x) => x.name)).not.toContain(g.name);
    expect(after.going).toBe(31);
  });
  it("takes a deleted person's name out of other people's updates", async () => {
    await running(asha);
    expect(await news(host)).toContain("Asha joined");
    await C.deleteAccount(db, asha);
    expect(await news(host)).not.toContain("Asha");
  });
  it("only sends people to pages on this site", () => {
    for (const bad of ["/\t/evil.com", "/\n/evil.com", "//evil.com", "/\\evil.com", "/a\\b", "https://evil.com", null]) expect(safeNext(bad)).toBe("/");
    expect(safeNext("/c/abc?x=1#chat")).toBe("/c/abc?x=1#chat");
  });
  it("stops guessing at one account without locking the rest", async () => {
    for (let i = 0; i < 10; i++) expect(await underLimit(db, "a", 1e12)).toBe(true);
    expect(await underLimit(db, "a", 1e12)).toBe(false);
    expect(await underLimit(db, "b", 1e12)).toBe(true);
    expect(await underLimit(db, "a", 1e12 + 301_000)).toBe(true);
  });
});

describe("round 2 host and volunteer findings", () => {
  const day = 24 * 60;
  const news = async (p: Actor) => (await C.listNotifications(db, p)).map((n) => n.body).join("\n");
  const drive = { ...live, startsAt: plus(day).toISOString(), minutes: 120, capacity: 2 };

  it("can still be finished days later, or recorded if nobody pressed Start", async () => {
    const id = await S.createCleanup(db, host, "drive", drive, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    const monday = plus(day * 3);
    expect((await S.getCleanup(db, host, id, monday))!.canRecord).toBe(true);
    expect((await S.getCleanup(db, asha, id, monday))!.canRecord).toBe(false);
    await expect(S.recordMissed(db, asha, id, monday)).rejects.toThrow("Only the host");
    await S.recordMissed(db, host, id, monday);
    await S.markHere(db, host, id, asha.id, monday);
    expect((await S.finishCleanup(db, host, id, finish, monday)).verified).toBe(false);
    const rows = (await S.attendance(db, host, id, monday))!.rows;
    // No made-up times in a record a college relies on.
    expect(rows.find((r) => r.name === "Asha")).toMatchObject({ came: true, in: null, out: null, minutes: null });
    expect((await S.getCleanup(db, asha, id, monday))!.award?.minutes).toBe(15);
    const late = await S.createCleanup(db, host, "drive", { ...drive, startsAt: plus(day * 4).toISOString() }, monday);
    await expect(S.recordMissed(db, host, late, plus(day * 12))).rejects.toThrow("any more");
  });
  it("lets the host undo a wrong tap, but not someone's own check-in", async () => {
    const id = await S.createCleanup(db, host, "live", live, T0);
    for (const p of [asha, ravi]) await S.joinCleanup(db, p, id, [], T0);
    await S.markHere(db, host, id, asha.id, plus(1));
    await S.checkIn(db, ravi, id, await codeOf(id), plus(1));
    await S.undoHere(db, host, id, asha.id, plus(2));
    expect((await S.getCleanup(db, asha, id, plus(2)))!.myStatus).toBe("joined");
    await expect(S.undoHere(db, host, id, ravi.id, plus(2))).rejects.toThrow("marked yourself");
    await expect(S.undoHere(db, asha, id, ravi.id, plus(2))).rejects.toThrow("Only the host");
    // After finishing, the list can still be corrected, without handing out points.
    await S.finishCleanup(db, host, id, finish, plus(30));
    await S.markHere(db, host, id, asha.id, plus(day));
    expect((await S.attendance(db, host, id, plus(day)))!.rows.find((r) => r.name === "Asha")!.came).toBe(true);
    expect((await S.getCleanup(db, asha, id, plus(day)))!.award).toBeNull();
    await S.undoHere(db, host, id, asha.id, plus(day));
    await expect(S.markHere(db, host, id, asha.id, plus(day * 9))).rejects.toThrow("too late");
  });
  it("keeps a waiting list and fills places in order", async () => {
    const id = await S.createCleanup(db, host, "drive", drive, T0);
    const late = await person(db, "Late");
    expect(await S.joinCleanup(db, asha, id, [], T0)).toBe("joined");
    expect(await S.joinCleanup(db, ravi, id, [], plus(1))).toBe("pending");
    expect(await S.joinCleanup(db, late, id, [], plus(2))).toBe("pending");
    expect((await S.getCleanup(db, ravi, id, plus(2)))!.exact).toBeNull();
    await S.leaveCleanup(db, asha, id, plus(3));
    expect((await S.getCleanup(db, ravi, id, plus(3)))!.myStatus).toBe("joined");
    expect((await S.getCleanup(db, late, id, plus(3)))!.myStatus).toBe("pending");
    expect(await news(ravi)).toContain("A place came up");
    await S.editCleanup(db, host, id, { title: live.title, meetingPoint: live.meetingPoint, capacity: 3 }, plus(4));
    expect((await S.getCleanup(db, late, id, plus(4)))!.myStatus).toBe("joined");
  });
  it("keeps deciding with the host when they approve people, and Just me stays private", async () => {
    const id = await S.createCleanup(db, host, "drive", { ...drive, needsApproval: true, capacity: 5 }, T0);
    await S.joinCleanup(db, asha, id, [], T0); await S.joinCleanup(db, ravi, id, [], T0);
    await S.leaveCleanup(db, asha, id, plus(1));
    expect((await S.getCleanup(db, ravi, id, plus(1)))!.myStatus).toBe("pending");
    const [card] = await S.listOpen(db, host, plus(1));
    expect([card.waiting, card.asked]).toEqual([1, false]);
    const [theirs] = await S.listOpen(db, ravi, plus(1));
    expect([theirs.waiting, theirs.asked]).toEqual([0, true]);
    const solo = await S.createCleanup(db, host, "live", { ...live, capacity: 1 }, T0);
    await expect(S.joinCleanup(db, asha, solo, [], T0)).rejects.toThrow("full");
  });
  it("never ends a late drive by shortening it, and names the day in full", async () => {
    const id = await S.createCleanup(db, host, "drive", drive, T0);
    await S.joinCleanup(db, asha, id, [], T0);
    const details = { title: live.title, meetingPoint: live.meetingPoint, capacity: 2 };
    await expect(S.editCleanup(db, host, id, { ...details, minutes: 30 }, plus(day + 40))).rejects.toThrow("before now");
    await S.editCleanup(db, host, id, { ...details, minutes: 180 }, T0);
    expect(await news(asha)).toContain("Mon, 21 Dec");
  });
  it("gives roll numbers to the host only, and only for people who came", async () => {
    await C.updateProfile(db, asha, { name: "Asha", homeArea: null, memberNo: "ROLL-7788" });
    const id = await S.createCleanup(db, host, "live", live, T0);
    for (const p of [asha, ravi]) await S.joinCleanup(db, p, id, [], T0);
    const no = async () => (await S.attendance(db, host, id, plus(3)))!.rows.find((r) => r.name === "Asha")!.no;
    expect(await no()).toBe("");
    await S.checkIn(db, asha, id, await codeOf(id), plus(2));
    expect(await no()).toBe("ROLL-7788");
    expect(JSON.stringify([await S.getCleanup(db, ravi, id, plus(3)), await S.getCleanup(db, host, id, plus(3)), await C.getProfile(db, ravi, asha.id)])).not.toContain("7788");
  });
});
