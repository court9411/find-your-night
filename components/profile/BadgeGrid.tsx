import { Award, Compass, Flag, Lock, LucideIcon, MessageSquare, Moon, Repeat } from "lucide-react";
import type { Badge } from "@/lib/scoutProgress";

const ICONS: Record<string, LucideIcon> = {
  founding_scout: Award,
  first_report: Flag,
  night_owl: Moon,
  regular: Repeat,
  explorer: Compass,
  critic: MessageSquare,
};

/** Earned badges first; locked ones say how to earn them. */
export default function BadgeGrid({ badges }: { badges: Badge[] }) {
  const sorted = [...badges].sort((a, b) => Number(b.earned) - Number(a.earned));
  return (
    <ul className="grid grid-cols-3 gap-2">
      {sorted.map((b) => {
        const Icon = ICONS[b.id] ?? Award;
        return (
          <li
            key={b.id}
            className={`rounded-card border p-3 flex flex-col items-center text-center gap-1.5 ${
              b.earned ? "bg-surface border-line" : "bg-background border-line/60"
            }`}
          >
            <span
              className={`relative flex h-10 w-10 items-center justify-center rounded-full ${
                b.earned ? "bg-surface-2 text-foreground" : "bg-surface text-muted/50"
              }`}
            >
              <Icon size={18} aria-hidden="true" />
              {!b.earned && (
                <Lock size={11} aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 text-muted" />
              )}
            </span>
            <span className={`text-[12px] font-bold leading-tight ${b.earned ? "text-foreground" : "text-muted"}`}>
              {b.name}
            </span>
            <span className="text-[11px] leading-snug text-muted">{b.earned ? "Earned" : b.how}</span>
          </li>
        );
      })}
    </ul>
  );
}
