/**
 * Render-time safety nets for the feed. The DB is the real source of
 * truth (duplicate rows get cleaned there); these just guarantee one bad
 * row or one recurring template can't show up twice on screen.
 *
 * Identity is the row id, never the name: a touring show with 16
 * performances is 16 separate events and every date must stay reachable.
 */

/**
 * One entry per id, keeping its soonest occurrence. Output keeps the input
 * order (each survivor stays where its first copy was), so a ranked rail's
 * ranking isn't reshuffled. `startMs` returns null when the start is
 * unknown — a known start always beats an unknown one.
 */
export function uniqueSoonestById<T>(items: T[], id: (item: T) => string, startMs: (item: T) => number | null): T[] {
  const best = new Map<string, { item: T; start: number; firstIndex: number }>();
  items.forEach((item, index) => {
    const key = id(item);
    const start = startMs(item) ?? Number.POSITIVE_INFINITY;
    const prev = best.get(key);
    if (!prev) best.set(key, { item, start, firstIndex: index });
    else if (start < prev.start) best.set(key, { item, start, firstIndex: prev.firstIndex });
  });
  return Array.from(best.values())
    .sort((a, b) => a.firstIndex - b.firstIndex)
    .map((b) => b.item);
}

/**
 * Groups the dates of one run (same title at the same venue) under one key.
 * Only Big Shows uses this — a 16-night touring run should take one slot
 * there, not four. Every other rail keeps each date as its own row, and
 * all dates stay reachable on the full Big Shows list and event pages.
 */
export function showRunKey(e: { event_name: string; venue_id: string | null; venue_name: string }): string {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return `${norm(e.event_name)}@${e.venue_id ?? norm(e.venue_name)}`;
}

/**
 * Venue sections in render order → each venue appears only in the first
 * section that shows it. Pass every section's full candidate list (not the
 * sliced one) plus how many rows it shows, so a later section can backfill
 * from its own list instead of going thin. null (still loading) passes
 * through, and a later section waits on an earlier one rather than
 * rendering a duplicate that would then vanish. A section left with fewer
 * than `minRows` hides itself, so it claims nothing.
 */
export function claimAcrossSections<T>(
  sections: { rows: T[] | null; show: number }[],
  id: (row: T) => string,
  minRows: number
): (T[] | null)[] {
  const claimed = new Set<string>();
  let blocked = false;
  return sections.map(({ rows, show }) => {
    if (rows === null || blocked) {
      blocked = true;
      return null;
    }
    const kept = rows.filter((r) => !claimed.has(id(r))).slice(0, show);
    if (kept.length >= minRows) kept.forEach((r) => claimed.add(id(r)));
    return kept;
  });
}
