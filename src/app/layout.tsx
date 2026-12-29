import type { Metadata, Viewport } from "next";
import { Anek_Devanagari } from "next/font/google";
import Link from "next/link";
import { Nav } from "@/components/nav";
import { getDb } from "@/db";
import { BRAND } from "@/lib/brand";
import { getViewer } from "@/server/auth";
import { unreadCount } from "@/server/community";
import "./globals.css";

const anek = Anek_Devanagari({ subsets: ["latin", "devanagari"], axes: ["wdth"], variable: "--font-anek" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000"),
  title: { default: `${BRAND.name}: ${BRAND.tagline}`, template: `%s | ${BRAND.name}` },
  description: `See who's cleaning near you in ${BRAND.city} right now, and join them for an hour.`,
};
export const viewport: Viewport = { themeColor: "#17211c", viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await getViewer();
  const unread = me ? await unreadCount(await getDb(), me) : 0;
  return (
    <html lang="en" className={anek.variable}>
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
        <header className="bg-ink text-white">
          <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between px-4">
            <Link href="/" className="flex items-baseline gap-2 text-2xl font-bold tracking-tight [font-stretch:80%]">{BRAND.name}<span className="text-sm font-medium text-vis" lang="mr">साफ साथ</span></Link>
            <Nav unread={unread} />
          </div>
          <div className="band" aria-hidden />
        </header>
        {me?.suspendedAt && <p role="alert" className="bg-bad p-3 text-center text-white">Your account is suspended. You can look around, but you can&apos;t join or host.</p>}
        <main id="main" className="flex-1 pb-24 sm:pb-12">{children}</main>
      </body>
    </html>
  );
}
