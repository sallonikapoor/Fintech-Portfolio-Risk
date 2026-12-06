"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Bell, Briefcase, FlaskConical, LayoutDashboard, PieChart } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/portfolio", label: "Portfolio", icon: Briefcase },
  { href: "/exposure", label: "Risk & Exposure", icon: PieChart },
  { href: "/alerts", label: "Alerts", icon: Bell },
] as const;

export function Sidebar() {
  const path = usePathname();
  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r bg-sidebar px-3 py-4">
      <div className="mb-6 flex items-center gap-2 px-2">
        <Activity className="size-5 text-[#257de0]" aria-hidden />
        <span className="text-sm font-semibold tracking-tight">Portfolio Risk Room</span>
      </div>
      <nav className="flex flex-col gap-1" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent",
                active && "bg-sidebar-accent font-medium text-sidebar-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </Link>
          );
        })}
        <span
          aria-disabled
          className="flex cursor-not-allowed items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground/60"
          title="Stress testing: coming soon"
        >
          <FlaskConical className="size-4" aria-hidden />
          <span className="whitespace-nowrap">Stress Testing</span>
          <span className="ml-auto whitespace-nowrap rounded bg-muted px-1 py-0.5 text-[9px] uppercase tracking-wide">
            Coming soon
          </span>
        </span>
      </nav>
      <p className="mt-auto px-2 text-[11px] leading-snug text-muted-foreground">
        Pro forma (current holdings). Bond exposure via ETF proxies. Factor model: ETF proxies.
      </p>
    </aside>
  );
}
