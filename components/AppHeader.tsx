import { ReactNode } from "react";
import { Moon } from "lucide-react";

/**
 * Compact brand header row. AppShell mounts it on the Live Map and You tabs;
 * the Tonight page renders its own copy with `right` controls (location
 * pill + search). Solid-fill green moon at compact size; the full neon-glow
 * lockup is the marketing mark, not a fit for a 20px header.
 */
export default function AppHeader({ right }: { right?: ReactNode }) {
  return (
    <header
      className="flex items-center gap-2 px-gutter pb-2"
      style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}
    >
      <Moon className="text-accent shrink-0" size={18} fill="currentColor" stroke="none" aria-hidden />
      <span className="font-display font-bold text-[12px] tracking-[0.2em] text-foreground/90 whitespace-nowrap">
        FIND YOUR NIGHT
      </span>
      {right && <div className="ml-auto flex items-center gap-1.5">{right}</div>}
    </header>
  );
}
