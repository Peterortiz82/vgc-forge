"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Gauge, Hammer, Library, LineChart, Swords } from "lucide-react";
import UserMenu from "@/components/auth/user-menu";

/**
 * The one topbar. Every authenticated page used to hand-roll its own header,
 * which was fine with two pages and drifts immediately with six. Client-side so
 * it can mark the active route; the email arrives as a prop because there is no
 * session context provider (see UserMenu).
 */

const LINKS = [
  { href: "/builder", label: "Builder", icon: Hammer },
  { href: "/my-teams", label: "Locker", icon: Library },
  { href: "/meta", label: "Meta", icon: LineChart },
  { href: "/speed-tiers", label: "Speed", icon: Gauge },
  { href: "/arena", label: "Arena", icon: Swords },
] as const;

export default function AppNav({
  email,
  children,
}: {
  email: string;
  /** Page-specific header controls, rendered ahead of the account menu. */
  children?: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <header className="topbar">
      <Link className="brand" href="/">
        <span className="brand-mark">✦</span>
        <span>
          VGC <i>Forge</i>
        </span>
      </Link>
      <nav className="app-nav" aria-label="Sections">
        {LINKS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              className={`app-nav-link${active ? " active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={14} />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="header-actions">
        {children}
        <UserMenu email={email} />
      </div>
    </header>
  );
}
