"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Map as MapIcon, Plus, Trophy, User } from "lucide-react";

export function Nav({ unread, loggedIn }: { unread: number; loggedIn: boolean }) {
  const path = usePathname();
  const items = [
    { href: "/", label: loggedIn ? "Map" : "Home", icon: MapIcon },
    { href: "/new", label: "Start", icon: Plus },
    { href: "/ranks", label: "Ranks", icon: Trophy },
    loggedIn ? { href: "/me", label: "You", icon: User } : { href: "/login", label: "Log in", icon: User },
  ];
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] sm:static sm:border-0 sm:bg-transparent sm:pb-0">
      <ul className="flex justify-around px-1 sm:gap-1 sm:px-0">
        {items.map(({ href, label, icon: Icon }) => {
          const on = href === "/" ? path === "/" : path.startsWith(href), start = href === "/new";
          return (
            <li key={href} className="min-w-0 flex-1 sm:flex-none">
              <Link href={href} aria-current={on ? "page" : undefined} className={`relative flex min-h-16 flex-col items-center justify-center gap-0.5 px-1 text-[min(.875rem,18px)] font-bold leading-none sm:min-h-11 sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:pt-0.5 sm:text-base ${start ? "sm:bg-ink sm:text-white" : on ? "text-live sm:text-ink sm:underline sm:decoration-[3px] sm:underline-offset-8" : "text-mute sm:text-ink"}`}>
                <span className={`grid h-8 w-11 place-items-center rounded-full sm:size-auto ${start ? "bg-vis text-ink sm:bg-transparent sm:text-white" : ""}`}><Icon size={22} strokeWidth={2.4} aria-hidden /></span>
                {label}
                {href === "/me" && unread > 0 && <span className="absolute right-[calc(50%-26px)] top-1 rounded-full bg-live px-1.5 pt-0.5 text-xs leading-4 text-white sm:static">{unread}<span className="sr-only"> unread</span></span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
