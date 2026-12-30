/** What a cleanup is right now. Time-based changes are derived, so no cron job is needed. */
export type Phase = "upcoming" | "due" | "active" | "wrapup" | "done" | "cancelled" | "expired";

export const HOUR = 3_600_000;
export const START_EARLY_MS = HOUR;
/** A week, so a busy host can still finish on Monday and nobody loses their points. */
export const WRAPUP_MS = 7 * 24 * HOUR;

type Row = { status: "open" | "active" | "done" | "cancelled"; startsAt: Date; endsAt: Date };

export function phaseOf(c: Row, now = new Date()): Phase {
  if (c.status === "done" || c.status === "cancelled") return c.status;
  if (c.status === "active") {
    if (now <= c.endsAt) return "active";
    return +now <= +c.endsAt + WRAPUP_MS ? "wrapup" : "expired";
  }
  if (now > c.endsAt) return "expired";
  return +now >= +c.startsAt - START_EARLY_MS ? "due" : "upcoming";
}

export const canJoin = (p: Phase) => p === "upcoming" || p === "due" || p === "active";
