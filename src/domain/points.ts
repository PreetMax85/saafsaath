/**
 * Points are computed from facts, never typed in by a host. The caps keep
 * showing up the most valuable thing a person can do, and make farming dull.
 */
export const RULES = {
  minMinutes: 15,
  showUp: 20,
  perTenMinutes: 2,
  maxTimePoints: 24,
  perBagShare: 4,
  maxBagPoints: 20,
  photoProof: 10,
  hosting: 15,
  shoutout: 5,
  rankedPerDay: 2,
} as const;

export type Attendance = { userId: string; checkedInAt: Date; checkedOutAt: Date; awayMs?: number; shoutout: boolean;
  /** The host, or someone who typed the code shown on the host's phone. */
  proven: boolean };
export type Finished = {
  hostId: string;
  startedAt: Date;
  /** Time after this never counts, even if someone forgets to check out. */
  endsAt: Date;
  bags: number;
  hasBefore: boolean;
  hasAfter: boolean;
  attendance: Attendance[];
};
export type Award = { userId: string; points: number; minutes: number; breakdown: { label: string; points: number }[] };

export function minutesAt(f: Finished, a: Attendance) {
  const from = Math.max(+a.checkedInAt, +f.startedAt);
  const to = Math.min(+a.checkedOutAt, +f.endsAt);
  return Math.max(0, Math.floor((to - from - (a.awayMs ?? 0)) / 60_000));
}

/** Two people proven to be there who really stayed, plus both photos. */
export function isVerified(f: Finished) {
  const stayed = f.attendance.filter((a) => a.proven && minutesAt(f, a) >= RULES.minMinutes);
  return stayed.length >= 2 && f.hasBefore && f.hasAfter;
}

/** One shout-out for every five people, and always at least one. */
export const shoutoutLimit = (people: number) => Math.max(1, Math.floor(people / 5));

export function awards(f: Finished): Award[] {
  const present = f.attendance
    .map((a) => ({ ...a, minutes: minutesAt(f, a) }))
    .filter((a) => a.minutes >= RULES.minMinutes);
  const share = present.length ? f.bags / present.length : 0;

  return present.map((a) => {
    const breakdown = [
      { label: "Showed up", points: RULES.showUp },
      { label: `${a.minutes} minutes of cleaning`, points: Math.min(RULES.maxTimePoints, Math.floor(a.minutes / 10) * RULES.perTenMinutes) },
      { label: "Your share of the bags", points: Math.min(RULES.maxBagPoints, Math.round(share * RULES.perBagShare)) },
      { label: "Before and after photos", points: f.hasBefore && f.hasAfter ? RULES.photoProof : 0 },
      { label: "Hosted others", points: a.userId === f.hostId && present.length >= 2 ? RULES.hosting : 0 },
      { label: "Shout-out from the host", points: a.shoutout && a.userId !== f.hostId ? RULES.shoutout : 0 },
    ].filter((b) => b.points > 0);
    return { userId: a.userId, minutes: a.minutes, breakdown, points: breakdown.reduce((n, b) => n + b.points, 0) };
  });
}

export const LEVELS = [
  { at: 0, name: "Fresh gloves" },
  { at: 100, name: "Regular" },
  { at: 300, name: "Street keeper" },
  { at: 800, name: "Area lead" },
  { at: 2000, name: "City keeper" },
] as const;

/**
 * Above this, a bag count is a typo or a fib. Guests are only names a host typed,
 * so they raise the limit by at most four for each person with an account.
 */
export const maxBags = (people: number, guests = 0) => Math.max(20, (people + Math.min(guests, people * 4)) * 10);

export function levelFor(points: number) {
  const i = LEVELS.findLastIndex((l) => points >= l.at);
  return { ...LEVELS[i], next: LEVELS[i + 1] ?? null };
}
