import type { Metadata, Viewport } from "next";
import { Baloo_2 } from "next/font/google";
import { Header } from "@/components/header";
import { getDb } from "@/db";
import { BRAND } from "@/lib/brand";
import { siteUrl } from "@/lib/site-url";
import { getViewer } from "@/server/auth";
import { unreadCount } from "@/server/community";
import "./globals.css";

const baloo = Baloo_2({ subsets: ["latin", "devanagari"], variable: "--font-baloo" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${BRAND.name}: ${BRAND.tagline}`, template: `%s | ${BRAND.name}` },
  description: `See who's cleaning near you in ${BRAND.city} right now, and join them for an hour.`,
};
export const viewport: Viewport = { themeColor: "#ffc21a", viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await getViewer();
  const unread = me ? await unreadCount(await getDb(), me) : 0;
  return (
    <html lang="en" className={baloo.variable}>
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
        <Header unread={unread} loggedIn={!!me} />
        {me?.suspendedAt && <p role="alert" className="relative z-10 bg-bad p-3 text-center text-white">Your account is suspended. You can look around, but you can&apos;t join or host.</p>}
        <main id="main" className="flex-1 pb-16 sm:pb-0">{children}</main>
      </body>
    </html>
  );
}
