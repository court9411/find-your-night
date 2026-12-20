"use client";

import { ReactNode, useState } from "react";
import SectionHeader from "@/components/ui/SectionHeader";
import FeedRow, { FeedRowData } from "@/components/feed/FeedRow";

interface Props {
  title: ReactNode;
  /** null = still loading (skeleton). */
  rows: FeedRowData[] | null;
  userId: string | null;
  /** Pass only when a fuller list actually exists. */
  seeMoreHref?: string;
  /** Skeleton row count while loading. */
  skeletonRows?: number;
  onRowClick?: (row: FeedRowData, index: number) => void;
  onRowHide?: (row: FeedRowData) => void;
  /** Rows past `rows` that stay on this screen behind an in-place "Show N
   *  more…" button (tonight's overflow on a big night) — never a link away. */
  moreRows?: FeedRowData[];
  /** Button text after the count, e.g. "more tonight". */
  moreLabel?: string;
}

/** Fewer than this many rows and the section hides — a thin list reads as broken. */
export const MIN_ROWS = 2;

/** Section header + vertical list of FeedRows. Hides itself when thin. */
export default function RowSection({ title, rows, userId, seeMoreHref, skeletonRows = 3, onRowClick, onRowHide, moreRows = [], moreLabel = "more" }: Props) {
  const [expanded, setExpanded] = useState(false);
  if (rows === null) {
    return (
      <section aria-busy className="flex flex-col gap-2">
        <div className="mx-gutter h-5 w-36 rounded-full bg-surface animate-pulse" />
        {Array.from({ length: skeletonRows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-gutter py-2" aria-hidden>
            <div className="w-16 h-[76px] rounded-thumb bg-surface animate-pulse" />
            <div className="flex-1 flex flex-col gap-2">
              <div className="h-4 w-3/4 rounded bg-surface animate-pulse" />
              <div className="h-3 w-1/2 rounded bg-surface animate-pulse" />
            </div>
          </div>
        ))}
      </section>
    );
  }

  if (rows.length < MIN_ROWS) return null;

  const shown = expanded ? [...rows, ...moreRows] : rows;
  return (
    <section className="flex flex-col gap-1">
      <SectionHeader title={title} seeMoreHref={seeMoreHref} className="mb-1" />
      <ul className="flex flex-col">
        {shown.map((row, i) => (
          <FeedRow
            key={`${row.kind}-${row.id}`}
            row={row}
            userId={userId}
            section={typeof title === "string" ? title : undefined}
            position={i}
            onClick={onRowClick ? () => onRowClick(row, i) : undefined}
            onHide={onRowHide ? () => onRowHide(row) : undefined}
          />
        ))}
      </ul>
      {!expanded && moreRows.length > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="mx-gutter mt-1 min-h-11 rounded-full border border-line text-meta font-semibold text-foreground active:opacity-70"
        >
          Show {moreRows.length} {moreLabel}
        </button>
      )}
    </section>
  );
}
