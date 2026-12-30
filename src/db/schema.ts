import {
  boolean, customType, doublePrecision, index, integer, jsonb, pgTable,
  primaryKey, text, timestamp, uniqueIndex,
} from "drizzle-orm/pg-core";
import type { DisposalPlan, Focus, Gear } from "@/domain/options";

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => Buffer.from(v),
});
const at = (name: string) => timestamp(name, { withTimezone: true });

/* ---------- auth (shape required by better-auth) ---------- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: at("created_at").defaultNow().notNull(),
  updatedAt: at("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  role: text("role").$type<"member" | "moderator">().default("member").notNull(),
  homeArea: text("home_area"),
  /** A college roll number or similar. Only hosts see it, in the attendance list of cleanups the person came to. */
  memberNo: text("member_no"),
  safetyAcceptedAt: at("safety_accepted_at"),
  suspendedAt: at("suspended_at"),
  isDemo: boolean("is_demo").default(false).notNull(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: at("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: at("created_at").defaultNow().notNull(),
  updatedAt: at("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index("session_user_idx").on(t.userId)]);

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: at("access_token_expires_at"),
  refreshTokenExpiresAt: at("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: at("created_at").defaultNow().notNull(),
  updatedAt: at("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
}, (t) => [index("account_user_idx").on(t.userId)]);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: at("expires_at").notNull(),
  createdAt: at("created_at").defaultNow().notNull(),
  updatedAt: at("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]);

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: doublePrecision("last_request").notNull(),
});

/* ---------- crews: a college, housing society or group of friends ---------- */

export const crews = pgTable("crews", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").$type<"college" | "society" | "friends" | "ngo">().notNull(),
  createdBy: text("created_by").notNull().references(() => user.id),
  createdAt: at("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("crews_name_idx").on(t.name)]);

/** One crew per person, so crew totals never count the same work twice. */
export const crewMembers = pgTable("crew_members", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  crewId: text("crew_id").notNull().references(() => crews.id, { onDelete: "cascade" }),
  joinedAt: at("joined_at").defaultNow().notNull(),
}, (t) => [index("crew_members_crew_idx").on(t.crewId)]);

/* ---------- spots: places that need cleaning ---------- */

export const spots = pgTable("spots", {
  id: text("id").primaryKey(),
  reporterId: text("reporter_id").notNull().references(() => user.id),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  area: text("area").notNull(),
  place: text("place").notNull(),
  note: text("note").default("").notNull(),
  size: text("size").$type<"small" | "medium" | "large">().notNull(),
  /** Hazards are never offered to volunteers. */
  hazard: boolean("hazard").default(false).notNull(),
  status: text("status").$type<"open" | "cleaned" | "hidden">().default("open").notNull(),
  createdAt: at("created_at").defaultNow().notNull(),
  cleanedAt: at("cleaned_at"),
}, (t) => [index("spots_status_idx").on(t.status)]);

/* ---------- cleanups ---------- */

export const cleanups = pgTable("cleanups", {
  id: text("id").primaryKey(),
  hostId: text("host_id").notNull().references(() => user.id),
  spotId: text("spot_id").references(() => spots.id),
  kind: text("kind").$type<"live" | "drive">().notNull(),
  status: text("status").$type<"open" | "active" | "done" | "cancelled">().notNull(),
  title: text("title").notNull(),
  note: text("note").default("").notNull(),
  focus: jsonb("focus").$type<Focus[]>().notNull(),
  gearNeeded: jsonb("gear_needed").$type<Gear[]>().notNull(),
  area: text("area").notNull(),
  /** Exact meeting point. Never leaves the server unless the viewer is in the group. */
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  meetingPoint: text("meeting_point").notNull(),
  /** Shifted location that is safe to show to anyone. */
  publicLat: doublePrecision("public_lat").notNull(),
  publicLng: doublePrecision("public_lng").notNull(),
  startsAt: at("starts_at").notNull(),
  endsAt: at("ends_at").notNull(),
  startedAt: at("started_at"),
  completedAt: at("completed_at"),
  capacity: integer("capacity").notNull(),
  needsApproval: boolean("needs_approval").notNull(),
  checkinCode: text("checkin_code").notNull(),
  bags: integer("bags"),
  weightKg: doublePrecision("weight_kg"),
  disposal: text("disposal").$type<DisposalPlan>(),
  recap: text("recap"),
  /** Set on completion. Only verified cleanups count for rankings. */
  verified: boolean("verified").default(false).notNull(),
  cancelReason: text("cancel_reason"),
  hiddenAt: at("hidden_at"),
  createdAt: at("created_at").defaultNow().notNull(),
}, (t) => [
  index("cleanups_status_ends_idx").on(t.status, t.endsAt),
  index("cleanups_host_idx").on(t.hostId),
]);

export type ParticipantStatus = "pending" | "joined" | "here" | "left" | "removed" | "withdrawn";

export const participants = pgTable("participants", {
  cleanupId: text("cleanup_id").notNull().references(() => cleanups.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  status: text("status").$type<ParticipantStatus>().notNull(),
  bringing: jsonb("bringing").$type<Gear[]>().notNull(),
  joinedAt: at("joined_at").defaultNow().notNull(),
  checkedInAt: at("checked_in_at"),
  /** "after" means the host added them once the time was up, so nobody knows when they arrived. */
  checkinMethod: text("checkin_method").$type<"code" | "host" | "after">(),
  checkedOutAt: at("checked_out_at"),
  /** Time that doesn't count between checking in and leaving: breaks, and gaps before a cleanup was reopened. */
  awayMs: integer("away_ms").default(0).notNull(),
  shoutout: text("shoutout"),
  /** Wrong check-in codes entered, so the code can't be guessed. */
  codeTries: integer("code_tries").default(0).notNull(),
  /** Times this person has joined, so join-and-leave can't be used to pester a host. */
  joins: integer("joins").default(1).notNull(),
}, (t) => [
  primaryKey({ columns: [t.cleanupId, t.userId] }),
  index("participants_user_idx").on(t.userId),
]);

/** People who came without an account. Only the host sees their names, and they never count towards rankings. */
export const guests = pgTable("guests", {
  id: text("id").primaryKey(),
  cleanupId: text("cleanup_id").notNull().references(() => cleanups.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  addedAt: at("added_at").defaultNow().notNull(),
}, (t) => [index("guests_cleanup_idx").on(t.cleanupId)]);

export const photos = pgTable("photos", {
  id: text("id").primaryKey(),
  cleanupId: text("cleanup_id").references(() => cleanups.id, { onDelete: "cascade" }),
  spotId: text("spot_id").references(() => spots.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id),
  kind: text("kind").$type<"before" | "after" | "spot">().notNull(),
  mime: text("mime").notNull(),
  bytes: bytea("bytes").notNull(),
  sha256: text("sha256").notNull(),
  createdAt: at("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("photos_sha_idx").on(t.sha256),
  index("photos_cleanup_idx").on(t.cleanupId),
  index("photos_spot_idx").on(t.spotId),
]);

export const messages = pgTable("messages", {
  id: text("id").primaryKey(),
  cleanupId: text("cleanup_id").notNull().references(() => cleanups.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id),
  body: text("body").notNull(),
  hiddenAt: at("hidden_at"),
  createdAt: at("created_at").defaultNow().notNull(),
}, (t) => [index("messages_cleanup_idx").on(t.cleanupId, t.createdAt)]);

/** Append-only. Totals are always summed from here, never stored on the user. */
export const pointEvents = pgTable("point_events", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  cleanupId: text("cleanup_id").notNull().references(() => cleanups.id, { onDelete: "cascade" }),
  points: integer("points").notNull(),
  minutes: integer("minutes").notNull(),
  breakdown: jsonb("breakdown").$type<{ label: string; points: number }[]>().notNull(),
  /** False for solo or unproven work: it counts for you, not for rankings. */
  ranked: boolean("ranked").notNull(),
  createdAt: at("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("point_events_once_idx").on(t.userId, t.cleanupId),
  index("point_events_created_idx").on(t.createdAt),
]);

/* ---------- trust and safety ---------- */

export const reports = pgTable("reports", {
  id: text("id").primaryKey(),
  reporterId: text("reporter_id").notNull().references(() => user.id),
  targetType: text("target_type").$type<"cleanup" | "user" | "message" | "spot" | "crew">().notNull(),
  targetId: text("target_id").notNull(),
  reason: text("reason").notNull(),
  details: text("details").default("").notNull(),
  status: text("status").$type<"open" | "actioned" | "dismissed">().default("open").notNull(),
  resolution: text("resolution"),
  resolvedBy: text("resolved_by").references(() => user.id),
  resolvedAt: at("resolved_at"),
  createdAt: at("created_at").defaultNow().notNull(),
}, (t) => [index("reports_status_idx").on(t.status)]);

export const blocks = pgTable("blocks", {
  blockerId: text("blocker_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  blockedId: text("blocked_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  createdAt: at("created_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })]);

export const notifications = pgTable("notifications", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  href: text("href").notNull(),
  /** Whose name is in the text, so it can go when they delete their account. */
  aboutId: text("about_id"),
  readAt: at("read_at"),
  createdAt: at("created_at").defaultNow().notNull(),
}, (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)]);
