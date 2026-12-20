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
 * One performance of an event: its id plus the night it's on (the resolved
 * `date` the feed APIs return — a recurring template's real next date).
 * Cross-rail claiming uses this, never the name or venue, so two
 * performances of a multi-date show are two different things on screen.
 */
export function eventOccurrenceKey(e: { id: string; date: string | null }): string {
  return `${e.id}@${e.date ?? "?"}`;
}

/**
 * Sections in render order → each item appears only in the first section
 * that shows it. Used for venue sections (Eat & drink → Always a good time
 * → Daytime Picks) and event rails (hero → The Lineup → Big Shows). Pass
 * every section's full candidate list (not the sliced one) plus how many
 * rows it shows, so a later section can backfill from its own list instead
 * of going thin. null (still loading) passes through, and a later section
 * waits on an earlier one rather than rendering a duplicate that would
 * then vanish. A section left with fewer than `minRows` hides itself, so
 * it claims nothing. `preclaimed` = keys an earlier rail outside this call
 * already shows; null means that rail is still loading, so everything waits.
 * `keepAll` marks rows a section must never cut (tonight's events on a big
 * night): every unclaimed one is kept, in order, and `show` only caps the
 * rest — so nothing tonight drops off the screen behind tomorrow's rows.
 */
export function claimAcrossSections<T>(
  sections: { rows: T[] | null; show: number; keepAll?: (row: T) => boolean }[],
  id: (row: T) => string,
  minRows: number,
  preclaimed: Iterable<string> | null = []
): (T[] | null)[] {
  if (preclaimed === null) return sections.map(() => null);
  const claimed = new Set<string>(preclaimed);
  let blocked = false;
  return sections.map(({ rows, show, keepAll }) => {
    if (rows === null || blocked) {
      blocked = true;
      return null;
    }
    const free = rows.filter((r) => !claimed.has(id(r)));
    let room = Math.max(show - (keepAll ? free.filter(keepAll).length : 0), 0);
    const kept = free.filter((r) => (keepAll?.(r) ? true : room-- > 0));
    if (kept.length >= minRows) kept.forEach((r) => claimed.add(id(r)));
    return kept;
  });
}
