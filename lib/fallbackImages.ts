/**
 * Designed fallback tiles for when a venue/event has no image or its image
 * fails to load (Google photo URLs expire, flyers get deleted). Rendered by
 * components/ui/FallbackImage — never a broken-image icon or an empty box.
 *
 * Each category gets its own gradient so a page of fallbacks still reads as
 * varied, not as one repeated placeholder. Colors stay inside the brand's
 * dark-neon range (deep purple/magenta/teal), dark enough for white text.
 */

export type FallbackCategory = "nightlife" | "music" | "food" | "drinks" | "fun" | "outdoor" | "arts" | "event";

export interface FallbackStyle {
  /** CSS background for the tile. */
  background: string;
}

export const FALLBACK_STYLES: Record<FallbackCategory, FallbackStyle> = {
  nightlife: { background: "linear-gradient(135deg, #2a1747 0%, #5a1d4f 55%, #1a0f2e 100%)" },
  music: { background: "linear-gradient(135deg, #3b0f4f 0%, #7a1f6a 50%, #1b1340 100%)" },
  food: { background: "linear-gradient(135deg, #4a1f12 0%, #7a3a1a 50%, #2a1216 100%)" },
  drinks: { background: "linear-gradient(135deg, #12203f 0%, #3a1a5a 55%, #15122a 100%)" },
  fun: { background: "linear-gradient(135deg, #0f3b2a 0%, #1d4f5a 50%, #1a1640 100%)" },
  outdoor: { background: "linear-gradient(135deg, #0f3324 0%, #1f5a3a 55%, #0f1f2a 100%)" },
  arts: { background: "linear-gradient(135deg, #3a1240 0%, #1d2f5a 55%, #2a0f2e 100%)" },
  event: { background: "linear-gradient(135deg, #2a1747 0%, #5a1d4f 50%, #0f3b2a 100%)" },
};

export interface FallbackHints {
  kind?: "event" | "venue";
  /** Google place types (venues.types). */
  types?: string[] | null;
  /** venues.venue_category. */
  venueCategory?: string | null;
  /** Display type from venueMappers.deriveType ("Restaurant", "Bowling Alley"…). */
  typeLabel?: string | null;
  /** Vibe tags. */
  tags?: string[] | null;
}

const has = (list: string[], ...needles: string[]) => list.some((v) => needles.some((n) => v.includes(n)));

/** Best-guess category from whatever the caller knows; never throws, always returns one. */
export function fallbackCategory(hints: FallbackHints = {}): FallbackCategory {
  const types = (hints.types ?? []).map((t) => t.toLowerCase());
  const label = (hints.typeLabel ?? "").toLowerCase();
  const tags = (hints.tags ?? []).map((t) => t.toLowerCase());
  const all = [...types, label, ...tags];

  if (has(all, "night_club", "nightclub", "club")) return "nightlife";
  if (has(tags, "live music", "dj", "concert", "hip-hop", "r&b", "jazz") || has(types, "concert", "music")) return "music";
  if (has(all, "bar", "wine", "cocktail", "brewery", "pub", "lounge")) return "drinks";
  if (has(all, "restaurant", "food", "meal", "bakery", "cafe", "café", "coffee", "taco", "pizza", "brunch")) return "food";
  if (has(all, "museum", "art_gallery", "gallery", "theater", "theatre", "art")) return "arts";
  if (has(all, "park", "garden", "zoo", "trail", "outdoor") || hints.venueCategory === "daytime_outdoor") return "outdoor";
  if (hints.venueCategory === "entertainment" || has(all, "bowling", "arcade", "amusement", "golf", "escape", "skating", "karaoke", "comedy")) {
    return "fun";
  }
  return hints.kind === "event" ? "event" : "nightlife";
}
