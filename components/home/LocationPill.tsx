"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, MapPin } from "lucide-react";

/**
 * "Cincinnati ▾". There's only one market today, so the menu is a
 * placeholder: the current city plus a "more cities soon" note.
 */
export default function LocationPill() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent | TouchEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="relative inline-flex items-center gap-1 h-8 pl-2.5 pr-2 rounded-full bg-surface border border-line text-[13px] font-semibold after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']"
      >
        Cincinnati
        <ChevronDown size={14} className={`text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 z-50 w-56 rounded-card bg-surface-2 border border-line shadow-xl shadow-black/60 p-1.5"
        >
          <div role="menuitem" className="flex items-center gap-2 px-3 py-2.5 rounded-thumb bg-white/5">
            <MapPin size={15} className="text-accent" aria-hidden />
            <span className="flex-1 text-[14px] font-semibold">Cincinnati</span>
            <Check size={15} className="text-accent" aria-hidden />
          </div>
          <p className="px-3 pt-2 pb-1.5 text-meta text-muted">More cities coming soon.</p>
        </div>
      )}
    </div>
  );
}
