"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Map, Plus, Sparkles, User, LucideIcon } from "lucide-react";
import { BOTTOM_NAV_CONTENT_HEIGHT, NAV_ADD_BUTTON_RAISE } from "@/lib/navConstants";
import { usePicksHref } from "@/lib/usePicksHref";
import AddSheet from "@/components/AddSheet";

interface Tab {
  href: string;
  icon: LucideIcon;
  label: string;
}

const LEFT_TABS: Tab[] = [
  { href: "/results", icon: Home, label: "Tonight" },
  { href: "/map", icon: Map, label: "Live Map" },
];

const RIGHT_TABS: Tab[] = [
  { href: "/picker", icon: Sparkles, label: "Plan" },
  { href: "/profile", icon: User, label: "You" },
];

const ADD_BUTTON_SIZE = 56; // px

export default function BottomNav() {
  const pathname = usePathname();
  const picksHref = usePicksHref();
  const [addOpen, setAddOpen] = useState(false);

  // Close the sheet if the route changes underneath it.
  useEffect(() => setAddOpen(false), [pathname]);

  function renderTab(tab: Tab) {
    const active = pathname === tab.href;
    const href = tab.href === "/results" ? picksHref : tab.href;
    const Icon = tab.icon;
    return (
      <Link
        key={tab.href}
        href={href}
        aria-current={active ? "page" : undefined}
        className="flex flex-col items-center justify-center gap-0.5 flex-1 min-h-[44px] active:opacity-70"
      >
        <Icon
          className={active ? "text-accent" : "text-muted"}
          size={22}
          strokeWidth={active ? 2.25 : 1.75}
          aria-hidden
        />
        <span className={`text-[11px] font-semibold ${active ? "text-accent" : "text-muted"}`}>{tab.label}</span>
      </Link>
    );
  }

  // The sheet sits outside <nav>: the nav's backdrop-blur would otherwise
  // become the containing block for its position:fixed overlay.
  return (
    <>
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-card-border bg-background/95 backdrop-blur-md"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex items-stretch justify-around max-w-md mx-auto" style={{ minHeight: BOTTOM_NAV_CONTENT_HEIGHT }}>
        {LEFT_TABS.map(renderTab)}

        {/* Raised center Add — opens a sheet: post an event (/submit) or
            add a venue (/submit/venue). */}
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          aria-label="Add an event or venue"
          aria-haspopup="dialog"
          aria-expanded={addOpen}
          className="flex flex-col items-center justify-end gap-0.5 flex-1 pb-1.5 active:opacity-80"
        >
          <span
            className="flex items-center justify-center rounded-full bg-accent text-black shadow-lg shadow-black/60 ring-4 ring-background"
            style={{
              width: ADD_BUTTON_SIZE,
              height: ADD_BUTTON_SIZE,
              marginTop: -NAV_ADD_BUTTON_RAISE,
            }}
          >
            <Plus size={28} strokeWidth={2.5} aria-hidden />
          </span>
          <span className="text-[11px] font-semibold text-muted">Add</span>
        </button>

        {RIGHT_TABS.map(renderTab)}
      </div>
    </nav>
    <AddSheet open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}
