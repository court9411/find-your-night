"use client";

import { usePathname } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import BottomNav from "@/components/BottomNav";
import { NAV_SPACE, TAB_ROUTES } from "@/lib/navConstants";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const showNav = TAB_ROUTES.includes(pathname as (typeof TAB_ROUTES)[number]);
  // The picker is a focused full-screen flow with its own close/back
  // controls — the brand header would just eat vertical space there.
  const showHeader = showNav && pathname !== "/picker";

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
