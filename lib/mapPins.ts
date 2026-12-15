import { CrowdLevel, VenuePin, crowdLevelLabel, LIVE_REPORT_MAX_MINUTES, formatReportAge } from "@/lib/checkin";
import { Coords, haversineMiles } from "@/lib/geo";

/**
 * Live Map filters. Crowd chips use the four levels venue_checkins stores
 * (Packed / Busy / Filling Up / Empty — CLAUDE.md "Design direction"), not
 * a separate map-only scale. "No cover" = a live report of $0 cover; venues
 * have no stored cover field, so unreported venues never match it.
 */
export type MapFilter = "all" | CrowdLevel | "no_cover";

export const MAP_FILTERS: { value: MapFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "packed", label: "Packed" },
  { value: "busy", label: "Busy" },
  { value: "filling_up", label: "Filling up" },
  { value: "empty", label: "Empty" },
  { value: "no_cover", label: "No cover" },
];

/** A pin only carries a crowd claim when its report is ≤90 min old. */
export function liveLevel(pin: VenuePin): CrowdLevel | null {
  if (!pin.crowdLevel) return null;
  if (pin.minutesAgo != null && pin.minutesAgo > LIVE_REPORT_MAX_MINUTES) return null;
  return pin.crowdLevel;
}

export function pinMatchesFilter(pin: VenuePin, filter: MapFilter): boolean {
  if (filter === "all") return true;
  if (filter === "no_cover") return pin.minutesAgo != null && pin.coverAmount === 0;
  return liveLevel(pin) === filter;
}

/** "Busy · 12m ago" / null when there's no live report. */
export function crowdText(pin: VenuePin): string | null {
  const level = liveLevel(pin);
  if (!level) return null;
  return pin.minutesAgo != null ? `${crowdLevelLabel(level)} · ${formatReportAge(pin.minutesAgo)}` : crowdLevelLabel(level);
}

export function coverText(pin: VenuePin): string | null {
  if (pin.minutesAgo == null || pin.coverAmount == null) return null;
  return pin.coverAmount === 0 ? "No cover" : `$${Math.round(pin.coverAmount)} cover`;
}

/** Row meta: "Busy · 12m ago · $10 cover · Hip-Hop" or "No recent reports". */
export function pinMetaLine(pin: VenuePin): string {
  const crowd = crowdText(pin);
  if (!crowd) return "No recent reports";
  const music = pin.musicTags.slice(0, 2).join(", ");
  return [crowd, coverText(pin), music || null].filter(Boolean).join(" · ");
}

export interface NearbyPin {
  pin: VenuePin;
  distanceMi: number;
}

/**
 * Nearby list order: venues with a live report first (that's what people
 * open the map for), then everything else — each group nearest-first.
 */
export function nearbyPins(pins: VenuePin[], from: Coords, limit = 30): NearbyPin[] {
  return pins
    .map((pin) => ({ pin, distanceMi: haversineMiles(from, { lat: pin.lat, lng: pin.lng }) }))
    .sort((a, b) => {
      const liveA = liveLevel(a.pin) ? 0 : 1;
      const liveB = liveLevel(b.pin) ? 0 : 1;
      if (liveA !== liveB) return liveA - liveB;
      return a.distanceMi - b.distanceMi;
    })
    .slice(0, limit);
}

/** OTR / Downtown — where most of the nightlife pins are. */
export const NIGHTLIFE_CENTER: Coords = { lat: 39.1075, lng: -84.5145 };
/** Close enough that individual venues are distinguishable, not the suburbs. */
export const DEFAULT_MAP_ZOOM = 15;
/** Beyond this from downtown, "your location" isn't useful as the map center. */
export const MAX_CENTER_ON_USER_MILES = 40;
