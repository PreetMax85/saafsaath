"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Map as MapIcon, Plus, Trophy, User } from "lucide-react";

const items = [
  { href: "/", label: "Map", icon: MapIcon },
  { href: "/new", label: "Start", icon: Plus },
  { href: "/ranks", label: "Ranks", icon: Trophy },
  { href: "/me", label: "You", icon: User },
];

export function Nav({ unread }: { unread: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] sm:static sm:border-0 sm:bg-transparent sm:pb-0">
      <ul className="flex justify-around sm:gap-1">
        {items.map(({ href, label, icon: Icon }) => {
          const on = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <li key={href} className="min-w-0 flex-1 sm:flex-none">
              <Link href={href} aria-current={on ? "page" : undefined} className={`relative flex min-h-14 flex-col items-center justify-center px-1 text-[min(.875rem,18px)] font-semibold sm:min-h-11 sm:flex-row sm:gap-2 sm:rounded-lg sm:px-4 sm:text-base ${on ? "text-ink underline decoration-[3px] underline-offset-8 sm:decoration-vis" : "text-mute"} ${href === "/new" ? "sm:bg-vis sm:text-ink sm:no-underline" : "sm:text-white"}`}>
                <span className={`grid size-8 place-items-center sm:size-auto ${href === "/new" ? "rounded-full bg-vis text-ink sm:bg-transparent" : ""}`}><Icon size={20} aria-hidden /></span>
                {label}
                {href === "/me" && unread > 0 && <span className="absolute right-[calc(50%-28px)] top-0.5 rounded-full bg-live px-1.5 text-xs leading-4 text-white sm:static">{unread}<span className="sr-only"> unread</span></span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
