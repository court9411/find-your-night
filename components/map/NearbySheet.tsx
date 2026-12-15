"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { formatMiles } from "@/lib/feedFormat";
import { NearbyPin, liveLevel, pinMetaLine } from "@/lib/mapPins";
import { VenuePin, crowdLevelPinColor } from "@/lib/checkin";

/** Collapsed height without a header card — the map ends at the peek so
 * Google's logo/credits stay visible. */
export const SHEET_PEEK_PX = 132;
const ROW_PX = 56;
const EXPANDED_VH = 62;
const DRAG_THRESHOLD_PX = 40;

interface Props {
  rows: NearbyPin[];
  /** Show distances only when measured from a real device fix. */
  showDistance: boolean;
  onSelect: (pin: VenuePin) => void;
  /** Optional card pinned above the list (the check-in prompt) — always
   * inside the collapsed peek, never scrolled away or under the nav. */
  header?: ReactNode;
  /** Shown in place of the list when there are no rows (loading / error / filtered out). */
  empty?: ReactNode;
  /** Reports the collapsed height so the map can end where the sheet starts. */
  onPeekChange?: (px: number) => void;
}

/**
 * Bottom sheet over the Live Map, sitting just above the bottom nav. Grab
 * handle drags (or taps) between a peek and ~60% of the screen. Lists
 * nearby spots — live reports first, then nearest.
 */
export default function NearbySheet({ rows, showDistance, onSelect, header, empty, onPeekChange }: Props) {
  const [expanded, setExpanded] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState(SHEET_PEEK_PX);

  // Peek = handle/title + header card + one list row.
  useEffect(() => {
    const el = topRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.max(SHEET_PEEK_PX, Math.round(el.getBoundingClientRect().height) + ROW_PX);
      setPeek(next);
      onPeekChange?.(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [dragDy, setDragDy] = useState<number | null>(null);
  const startY = useRef<number | null>(null);
  const liveCount = rows.filter((r) => liveLevel(r.pin)).length;

  function onPointerDown(e: React.PointerEvent) {
    startY.current = e.clientY;
    setDragDy(0);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (startY.current == null) return;
    setDragDy(e.clientY - startY.current);
  }
  function onPointerUp() {
    const dy = dragDy ?? 0;
    if (Math.abs(dy) < 6) setExpanded((x) => !x); // a tap toggles
    else if (dy < -DRAG_THRESHOLD_PX) setExpanded(true);
    else if (dy > DRAG_THRESHOLD_PX) setExpanded(false);
    startY.current = null;
    setDragDy(null);
  }

  const baseHeight = expanded ? `max(${EXPANDED_VH}dvh, ${peek + ROW_PX * 2}px)` : `${peek}px`;
  const height = dragDy != null ? `calc(${baseHeight} - ${dragDy}px)` : baseHeight;

  return (
    <section
      aria-label="Spots near you"
      className="absolute left-0 right-0 bottom-0 z-20 flex flex-col rounded-t-sheet bg-surface border-t border-line shadow-[0_-8px_24px_rgba(0,0,0,0.5)]"
      style={{
        height,
        maxHeight: `calc(100% - 64px)`,
        minHeight: `${peek}px`,
        transition: dragDy != null ? "none" : "height 200ms ease",
      }}
    >
      <div ref={topRef} className="flex-none">
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label={expanded ? "Collapse nearby list" : "Expand nearby list"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") setExpanded((x) => !x);
        }}
        className="flex-none touch-none select-none px-gutter pt-2 pb-3 cursor-grab"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" aria-hidden />
        <div className="flex items-baseline justify-between">
          <h2 className="text-section">Nearby</h2>
          <span className="text-meta text-muted">
            {liveCount > 0 ? `${liveCount} with live reports` : "No live reports yet"}
          </span>
        </div>
      </div>
      {header}
      </div>

      <div className={`flex-1 min-h-0 ${expanded ? "overflow-y-auto" : "overflow-hidden"} overscroll-contain`}>
        {rows.length === 0 && empty}
        <ul className="flex flex-col pb-4">
          {rows.map(({ pin, distanceMi }) => {
            const level = liveLevel(pin);
            return (
              <li key={pin.id}>
                <button
                  type="button"
                  onClick={() => onSelect(pin)}
                  className="w-full flex items-center gap-3 px-gutter py-2.5 min-h-[56px] text-left active:bg-surface-2"
                >
                  <span
                    aria-hidden
                    className="w-3 h-3 rounded-full shrink-0 border-2"
                    style={{
                      background: crowdLevelPinColor(level),
                      borderColor: level ? "transparent" : "#8A8A9A",
                    }}
                  />
                  <span className="flex-1 min-w-0">
                    <span className="block text-card-title truncate">{pin.name}</span>
                    <span className={`block text-meta truncate ${level ? "text-foreground/80" : "text-muted"}`}>
                      {pinMetaLine(pin)}
                    </span>
                  </span>
                  {showDistance && <span className="shrink-0 text-meta text-muted">{formatMiles(distanceMi)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
