"use client";

import { useEffect } from "react";
import Link from "next/link";
import { CalendarPlus, ChevronRight, MapPinPlus, X } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
}

const OPTIONS = [
  {
    href: "/submit",
    icon: CalendarPlus,
    title: "Post an event",
    sub: "Drop a flyer or paste a link — we fill in the details",
  },
  {
    href: "/submit/venue",
    icon: MapPinPlus,
    title: "Add a venue",
    sub: "A spot that's missing from the map",
  },
];

/** What the raised + in the bottom nav opens. */
export default function AddSheet({ open, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[55]" role="dialog" aria-modal="true" aria-label="Add to Find Your Night">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/60" />
      <div
        className="absolute inset-x-0 bottom-0 rounded-t-sheet bg-surface border-t border-line px-gutter pt-2 animate-sheetUp"
        style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" aria-hidden />
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-section">Add to Find Your Night</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-11 h-11 -mr-2 flex items-center justify-center rounded-full text-muted active:opacity-70"
          >
            <X size={20} aria-hidden />
          </button>
        </div>
        <ul className="flex flex-col gap-2">
          {OPTIONS.map(({ href, icon: Icon, title, sub }) => (
            <li key={href}>
              <Link
                href={href}
                onClick={onClose}
                className="flex items-center gap-3 min-h-[72px] rounded-card bg-surface-2 border border-line px-4 py-3 active:scale-[0.98] transition-transform"
              >
                <span className="flex-none w-11 h-11 rounded-full bg-background border border-line text-foreground flex items-center justify-center">
                  <Icon size={22} aria-hidden />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[16px] font-bold">{title}</span>
                  <span className="block text-meta text-muted">{sub}</span>
                </span>
                <ChevronRight size={20} className="text-muted shrink-0" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
