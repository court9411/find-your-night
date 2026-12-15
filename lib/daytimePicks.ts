/**
 * Daytime Picks mix: museums, outdoors, attractions, markets — not five
 * coffee shops. Pure helpers so the route stays thin and this is testable.
 */

export type DaytimeKind = "arts" | "outdoors" | "attraction" | "books_film" | "market" | "cafe";

// First match wins, so a museum café counts as the museum.
const KIND_TYPES: [DaytimeKind, string[]][] = [
  ["arts", ["museum", "art_gallery"]],
  ["outdoors", ["park", "zoo", "campground", "hiking_area", "botanical_garden"]],
  ["attraction", ["aquarium", "amusement_park", "tourist_attraction", "bowling_alley"]],
  ["books_film", ["book_store", "library", "movie_theater"]],
  ["cafe", ["cafe", "bakery"]],
];

/** Every Google type that can put a venue in the mix (for the DB filter). */
export const DAYTIME_TYPES = KIND_TYPES.flatMap(([, types]) => types);

// Not daytime outings even when Google also calls them a park or museum
// (e.g. "Fountain Square South Garage" is tagged park; "21c" is a hotel).
const EXCLUDED_TYPES = new Set(["parking", "lodging", "general_contractor", "night_club", "bar", "gas_station", "car_repair"]);
const EXCLUDED_NAME = /\bby appointment\b/i;
const MARKET_NAME = /\bmarket\b/i;
const MARKET_NOT = new Set(["supermarket", "grocery_or_supermarket", "convenience_store"]);

/** At most this many of one kind before another kind gets a turn. */
const KIND_CAP: Partial<Record<DaytimeKind, number>> = { cafe: 1 };

export function daytimeKind(v: { name: string; types: string[] | null }): DaytimeKind | null {
  const types = v.types ?? [];
  if (types.some((t) => EXCLUDED_TYPES.has(t)) || EXCLUDED_NAME.test(v.name)) return null;
  if (MARKET_NAME.test(v.name) && !types.some((t) => MARKET_NOT.has(t))) return "market";
  for (const [kind, kindTypes] of KIND_TYPES) {
    if (types.some((t) => kindTypes.includes(t))) return kind;
  }
  return null;
}

/**
 * Interleave by kind: best of each kind first (kinds ordered by their best
 * item's score, cafés last), then second-best of each, and so on. Items must already
 * be sorted best-first. Returns [] when fewer than `minKinds` kinds are
 * present: one kind on its own isn't a distinct section.
 */
export function mixByKind<T>(sortedBest: T[], kindOf: (item: T) => DaytimeKind, limit: number, minKinds = 2): T[] {
  const buckets = new Map<DaytimeKind, T[]>();
  for (const item of sortedBest) {
    const k = kindOf(item);
    const bucket = buckets.get(k) ?? [];
    if (bucket.length < (KIND_CAP[k] ?? Infinity)) bucket.push(item);
    buckets.set(k, bucket);
  }
  if (buckets.size < minKinds) return [];
  // Cafés are the fallback kind — they go last in every round.
  const queues = Array.from(buckets.entries())
    .sort(([a], [b]) => Number(a === "cafe") - Number(b === "cafe"))
    .map(([, q]) => q);
  const out: T[] = [];
  for (let round = 0; out.length < limit; round++) {
    let added = false;
    for (const q of queues) {
      if (round < q.length && out.length < limit) {
        out.push(q[round]);
        added = true;
      }
    }
    if (!added) break;
  }
  return out;
}
