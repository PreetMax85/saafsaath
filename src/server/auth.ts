import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getIP } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { underLimit } from "@/server/core";
import { siteUrl } from "@/lib/site-url";
import * as schema from "@/db/schema";

async function build() {
  const db = await getDb();
  const google = process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? { google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET } }
    : undefined;
  if (process.env.NODE_ENV === "production" && !process.env.BETTER_AUTH_SECRET) {
    throw new Error("BETTER_AUTH_SECRET is required in production.");
  }
  return betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema }),
    secret: process.env.BETTER_AUTH_SECRET ?? "local-development-only-secret-not-for-production",
    baseURL: siteUrl(),
    trustedOrigins: [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].filter(Boolean).map((h) => `https://${h}`),
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    socialProviders: google,
    // The library allows 3 tries per 10 seconds from one address, which locks out a class on college Wi-Fi.
    // Windows are short, so one person can't lock everyone else out for long.
    rateLimit: { storage: "database", customRules: { "/sign-up/email": { window: 60, max: 60 }, "/sign-in/email": { window: 10, max: 40 } } },
    hooks: {
      // So many tries from one address need a second limit on each account. It counts the address too,
      // otherwise anyone could lock a person out just by knowing their email.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email") return;
        const ip = (ctx.headers && getIP(ctx.headers, ctx.context.options)) ?? "unknown";
        if (!await underLimit(db, `login:${ip}:${String(ctx.body?.email).trim().toLowerCase()}`)) throw new APIError("TOO_MANY_REQUESTS", { message: "Too many tries for this account. Wait five minutes and try again." });
      }),
    },
    // Vercel sets this header itself, so a caller can't fake a new address to dodge the login limit.
    advanced: process.env.VERCEL ? { ipAddress: { ipAddressHeaders: ["x-vercel-forwarded-for"] } } : undefined,
    // Names are changed through updateProfile, which validates them and checks for suspension.
    disabledPaths: ["/update-user"],
    databaseHooks: {
      user: {
        create: {
          before: async (u) => {
            const name = u.name.trim();
            if (name.length < 2 || name.length > 60) throw new APIError("BAD_REQUEST", { message: "Use a name between 2 and 60 characters." });
            return { data: { ...u, name } };
          },
        },
      },
    },
    // role, suspendedAt and the rest are deliberately not accepted from sign-up input.
    plugins: [nextCookies()],
  });
}

const g = globalThis as unknown as { __auth?: ReturnType<typeof build> };
export const getAuth = () => (g.__auth ??= build().catch((e) => { g.__auth = undefined; throw e; }));

export type Viewer = typeof schema.user.$inferSelect;

/** Reads the full row each request, so suspensions and role changes apply at once. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const auth = await getAuth();
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  const db = await getDb();
  const [row] = await db.select().from(schema.user).where(eq(schema.user.id, s.user.id));
  return row ?? null;
});

export async function requireViewer(next: string): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect(`/login?next=${encodeURIComponent(next)}`);
  return v;
}
