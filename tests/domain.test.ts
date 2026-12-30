import { describe, expect, it } from "vitest";
import { areaFor, coarsen, distanceM } from "@/domain/geo";
import { phaseOf } from "@/domain/lifecycle";
import { awards, isVerified, levelFor, shoutoutLimit, type Finished } from "@/domain/points";
import { plus, T0 } from "./helpers";

const f = (over: Partial<Finished> = {}): Finished => ({
  hostId: "h", startedAt: T0, endsAt: plus(60), bags: 6, hasBefore: true, hasAfter: true,
  attendance: ["h", "a"].map((userId) => ({ userId, checkedInAt: T0, checkedOutAt: plus(60), shoutout: userId === "a", proven: true })), ...over,
});

describe("points", () => {
  it("adds up exactly to the breakdown shown", () => {
    const [h, a] = awards(f());
    expect(h.points).toBe(20 + 12 + 12 + 10 + 15);
    expect(a.points).toBe(20 + 12 + 12 + 10 + 5);
    for (const x of [h, a]) expect(x.breakdown.reduce((n, b) => n + b.points, 0)).toBe(x.points);
  });
  it("ignores time after the planned end", () => {
    const late = f({ attendance: [{ userId: "h", checkedInAt: T0, checkedOutAt: plus(900), shoutout: false, proven: true }] });
    expect(awards(late)[0].minutes).toBe(60);
  });
  it("gives nothing for under 15 minutes", () => {
    expect(awards(f({ attendance: [{ userId: "h", checkedInAt: plus(50), checkedOutAt: plus(60), shoutout: false, proven: true }] }))).toEqual([]);
  });
  it("caps inflated bag counts", () => {
    expect(awards(f({ bags: 1000 }))[0].breakdown.find((b) => b.label.includes("bags"))!.points).toBe(20);
  });
  it("needs two people and both photos to verify", () => {
    expect(isVerified(f())).toBe(true);
    expect(isVerified(f({ hasAfter: false }))).toBe(false);
    expect(isVerified(f({ attendance: f().attendance.slice(0, 1) }))).toBe(false);
    expect(isVerified(f({ attendance: f().attendance.map((a, i) => ({ ...a, proven: i === 0 })) }))).toBe(false);
  });
  it("limits shout-outs and finds levels", () => {
    expect([1, 5, 12].map(shoutoutLimit)).toEqual([1, 1, 2]);
    expect(levelFor(0).name).toBe("Fresh gloves");
    expect(levelFor(9999).next).toBeNull();
  });
});

describe("location", () => {
  it("gives every point in a cell the same public pin, within 400 m", () => {
    const p = { lat: 18.5074, lng: 73.8077 };
    expect(coarsen(p)).toEqual(coarsen({ lat: 18.50741, lng: 73.80771 }));
    expect(coarsen(p)).toEqual(coarsen(coarsen(p)));
    expect(distanceM(p, coarsen(p))).toBeLessThan(400);
  });
  it("names areas", () => {
    expect(areaFor({ lat: 18.508, lng: 73.808 })).toBe("Kothrud");
    expect(areaFor({ lat: 19.07, lng: 72.87 })).toBe("Outside Pune");
  });
});

describe("phases", () => {
  const c = (status: "open" | "active") => ({ status, startsAt: plus(120), endsAt: plus(180) });
  it("moves with the clock", () => {
    expect(phaseOf(c("open"), T0)).toBe("upcoming");
    expect(phaseOf(c("open"), plus(61))).toBe("due");
    expect(phaseOf(c("open"), plus(181))).toBe("expired");
    expect(phaseOf(c("active"), plus(181))).toBe("wrapup");
    expect(phaseOf(c("active"), plus(180 + 7 * 1440 + 1))).toBe("expired");
  });
});
