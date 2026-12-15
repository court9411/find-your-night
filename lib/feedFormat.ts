import { Price } from "@/lib/types";

/**
 * Small display helpers shared by the home feed's cards and rows (and the
 * routes that feed them). Every helper returns null / [] for missing or
 * unusable data so callers can just filter(Boolean) — the feed omits a
 * missing field rather than showing "…" or a blank gap.
 */

const MAX_COVER_CHARS = 22;
const MAX_TAG_CHARS = 18;
export const MAX_TAGS = 2;

/** Short price/cover text ("Free", "$10"); long free-text prices are dropped, not truncated. */
export function shortCover(price: string | null | undefined): string | null {
  const p = price?.trim();
  if (!p || p.length > MAX_COVER_CHARS) return null;
  return p;
}

/** Up to MAX_TAGS short vibe tags; long ones are dropped, not truncated. */
export function topTags(tags: string[] | null | undefined, max = MAX_TAGS): string[] {
  return (tags ?? []).filter((t) => t && t.trim().length > 0 && t.length <= MAX_TAG_CHARS).slice(0, max);
}

/**
 * Venue hours status text (lib/venueHours getHoursStatus().text) → row label.
 * "Open until 2:00 AM" → "Open till 2 AM"; "Closes soon · …" → "Closes soon";
 * closed / unknown → null (we never claim a venue is open without hours).
 */
export function closesLabelFromStatus(status: { text: string; closingSoon: boolean } | null | undefined): string | null {
  if (!status) return null;
  if (status.text === "Open 24 hours") return "Open 24 hours";
  if (status.closingSoon) return "Closes soon";
  const m = status.text.match(/^Open until (.+)$/);
  return m ? `Open till ${m[1].replace(":00", "")}` : null;
}

/** "0.4 mi" / "12 mi" / "Nearby". */
export function formatMiles(mi: number): string {
  return mi < 0.1 ? "Nearby" : `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;
}

/**
 * Google price_level (0–4) → "$".."$$$$". Null stays null — unlike
 * venueMappers.mapPriceLevel, which defaults unknown to "$$" and would
 * make the feed claim a price it doesn't know.
 */
export function priceLevelLabel(level: number | null | undefined): Price | "$$$$" | null {
  if (level == null || level < 1) return null;
  if (level === 1) return "$";
  if (level === 2) return "$$";
  if (level === 3) return "$$$";
  return "$$$$";
}
