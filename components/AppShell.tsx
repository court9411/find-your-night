"use client";

import { usePathname } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import BottomNav from "@/components/BottomNav";
import { NAV_SPACE, TAB_ROUTES } from "@/lib/navConstants";

// Tab routes that render their own header instead of the shared one:
// /picker is a focused full-screen flow with its own close/back controls,
// /results (Tonight) renders AppHeader itself with location + search,
// /map is full-bleed with its own search overlay.
const OWN_HEADER_ROUTES = ["/picker", "/results", "/map"];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const showNav = TAB_ROUTES.includes(pathname as (typeof TAB_ROUTES)[number]);
  const showHeader = showNav && !OWN_HEADER_ROUTES.includes(pathname);

  return (
    <>
      {showHeader && <AppHeader />}
      {/* display:contents keeps this wrapper out of layout; it only exists
          to expose --nav-space to full-height pages (see navConstants). */}
      <div
        className="contents"
        style={showNav ? ({ "--nav-space": NAV_SPACE } as React.CSSProperties) : undefined}
      >
        {children}
      </div>
      {showNav && (
        <>
          {/* Sibling spacer (not padding on `children`) so the fixed nav —
              including the raised Add button — never covers the last real
              content, regardless of each page's own bottom padding. */}
          <div aria-hidden style={{ height: NAV_SPACE }} />
          <BottomNav />
        </>
      )}
    </>
  );
}
