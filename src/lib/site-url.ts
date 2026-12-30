/** The address this copy of the app runs at. Vercel provides its own for previews. */
export const siteUrl = () => process.env.BETTER_AUTH_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
