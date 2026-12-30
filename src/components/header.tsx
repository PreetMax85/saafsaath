"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { Nav } from "./nav";

/** A yellow strip on most pages. On the logged-in map it floats, so the map can fill the screen. */
export function Header({ unread, loggedIn }: { unread: number; loggedIn: boolean }) {
  const float = usePathname() === "/" && loggedIn;
  return (
    <header className={float ? "pointer-events-none fixed inset-x-3 top-3 z-20 sm:inset-x-4 sm:top-4" : "bg-vis"}>
      <div className={float ? "pointer-events-auto flex h-13 w-fit items-center gap-6 rounded-full bg-white px-5 shadow-[0_4px_18px_rgb(10_42_94/.25)] sm:w-full sm:justify-between sm:pr-2" : "mx-auto flex min-h-14 max-w-6xl items-center justify-between px-4 sm:min-h-16"}>
        <Link href="/" className="flex items-baseline gap-2 pt-1 font-extrabold leading-none"><span className="whitespace-nowrap text-[min(1.5rem,34px)]" lang="mr">साफ साथ</span><span className="text-[min(1.25rem,28px)] font-bold">{BRAND.name}</span></Link>
        <Nav unread={unread} loggedIn={loggedIn} />
      </div>
    </header>
  );
}
