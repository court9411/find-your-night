// Single source of truth for bottom-nav sizing so BottomNav and AppShell's
// content spacer never drift out of sync with each other.
export const BOTTOM_NAV_CONTENT_HEIGHT = 64; // px, excludes safe-area inset
// How far the center "+ Add" button rises above the nav's top edge.
export const NAV_ADD_BUTTON_RAISE = 18; // px

// Total vertical space the nav occupies (incl. the raised button and the
// iPhone home-indicator inset). AppShell exposes this as the CSS variable
// --nav-space on tab routes so full-height layouts can subtract it:
//   min-h-[calc(100dvh_-_var(--nav-space,0px))]
// Off tab routes the variable is unset and the fallback (0px) applies.
export const NAV_SPACE = `calc(${BOTTOM_NAV_CONTENT_HEIGHT + NAV_ADD_BUTTON_RAISE}px + env(safe-area-inset-bottom))`;

export const TAB_ROUTES = ["/results", "/map", "/picker", "/profile"] as const;
