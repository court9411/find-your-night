"use client";

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";

interface Props {
  message: string | null;
  onDone: () => void;
  durationMs?: number;
  /** Extra px above the nav, e.g. to clear a fixed action bar. */
  offset?: number;
}

/**
 * Short confirmation ("Check-in posted · +25 pts"). Sits just above the
 * bottom nav (via --nav-space) so it's never covered by it.
 */
export default function Toast({ message, onDone, durationMs = 3000, offset = 12 }: Props) {
  // Timer restarts only when the message changes, not on parent re-renders.
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => onDoneRef.current(), durationMs);
    return () => clearTimeout(t);
  }, [message, durationMs]);

  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 h-11 px-4 rounded-full bg-surface-2 border border-line text-[14px] font-semibold shadow-[0_8px_24px_rgba(0,0,0,0.5)] whitespace-nowrap animate-toastPop"
      style={{ bottom: `calc(var(--nav-space, 0px) + ${offset}px)` }}
    >
      <Check size={16} className="text-accent" aria-hidden />
      {message}
    </div>
  );
}
