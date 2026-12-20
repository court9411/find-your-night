import { CrowdLevel, VenuePin, crowdLevelLabel, LIVE_REPORT_MAX_MINUTES, formatReportAge } from "@/lib/checkin";
import { CHECKIN_POINTS } from "@/lib/checkinPoints";
import { isVenueOpenNow } from "@/lib/venueHours";
import { Coords, haversineMiles } from "@/lib/geo";

/**
 * Live Map filters. Crowd chips use the four levels venue_checkins stores
 * (Packed / Busy / Filling Up / Empty — CLAUDE.md "Design direction"), not
 * a separate map-only scale. A crowd chip matches live reports AND estimates
 * ("Usually busy around now"), listed separately so a chip never comes back
 * empty just because nobody's reported yet. "No cover" = a live report of $0
 * cover; venues have no stored cover field, so unreported venues never match.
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

/** Estimated level — only when there's no live report. Never a crowd claim. */
export function estimatedLevel(pin: VenuePin): CrowdLevel | null {
  if (liveLevel(pin)) return null;
  return pin.estimate?.level ?? null;
}

export interface GlowPoint {
  lat: number;
  lng: number;
  /** live_score — see VenuePin.liveScore. */
  score: number;
}

/** Crowd levels whose reports glow. An "Empty" report never glows: the glow
 *  says "people are here", which an Empty report contradicts. */
const GLOWING_LEVELS: ReadonlySet<CrowdLevel> = new Set<CrowdLevel>(["filling_up", "busy", "packed"]);

/**
 * Live Map "people are here" glow points: only live (≤90 min) reports of
 * Filling Up / Busy / Packed with a positive live score. Estimates never
 * glow — an estimate is never presented as a report.
 */
export function glowPoints(pins: VenuePin[]): GlowPoint[] {
  const points: GlowPoint[] = [];
  for (const pin of pins) {
    const level = liveLevel(pin);
    if (!level || !GLOWING_LEVELS.has(level) || !(pin.liveScore > 0)) continue;
    points.push({ lat: pin.lat, lng: pin.lng, score: pin.liveScore });
  }
  return points;
}

export function pinMatchesFilter(pin: VenuePin, filter: MapFilter): boolean {
  if (filter === "all") return true;
  if (filter === "no_cover") return !!liveLevel(pin) && pin.coverAmount === 0;
  return liveLevel(pin) === filter || estimatedLevel(pin) === filter;
}

/** "Updated just now" / "Updated 12 min ago" / "Updated 1 hr 5 min ago". */
export function updatedAgo(minutesAgo: number): string {
  const m = Math.max(0, Math.round(minutesAgo));
  if (m < 1) return "Updated just now";
  if (m < 60) return `Updated ${m} min ago`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `Updated ${h} hr ago` : `Updated ${h} hr ${rem} min ago`;
}

/** "Busy · Updated 12 min ago" / null when there's no live report. */
export function crowdText(pin: VenuePin): string | null {
  const level = liveLevel(pin);
  if (!level) return null;
  return pin.minutesAgo != null ? `${crowdLevelLabel(level)} · ${updatedAgo(pin.minutesAgo)}` : crowdLevelLabel(level);
}

/** "Usually busy around now" / "Usually quiet around now" / null. */
export function estimateText(pin: VenuePin): string | null {
  const level = estimatedLevel(pin);
  if (!level) return null;
  return `Usually ${level === "empty" ? "quiet" : crowdLevelLabel(level).toLowerCase()} around now`;
}

/** Short form for map pin labels: "Usually busy". */
export function estimateShortText(pin: VenuePin): string | null {
  const level = estimatedLevel(pin);
  if (!level) return null;
  return `Usually ${level === "empty" ? "quiet" : crowdLevelLabel(level).toLowerCase()}`;
}

/** Map pin label tail: "Busy · Updated 12m ago", "Usually busy", or null. */
export function pinLabelDetail(pin: VenuePin): string | null {
  const level = liveLevel(pin);
  if (level) return pin.minutesAgo != null ? `${crowdLevelLabel(level)} · Updated ${formatReportAge(pin.minutesAgo)}` : crowdLevelLabel(level);
  return estimateShortText(pin);
}

export const FIRST_REPORT_TEXT = "Be the first to report tonight";
export const FIRST_REPORT_POINTS_TEXT = `+${CHECKIN_POINTS} pts`;

export function coverText(pin: VenuePin): string | null {
  if (!liveLevel(pin) || pin.coverAmount == null) return null;
  return pin.coverAmount === 0 ? "No cover" : `$${Math.round(pin.coverAmount)} cover`;
}

/**
 * Row meta: "Busy · Updated 12 min ago · $10 cover · Hip-Hop", or the
 * estimate ("Usually busy around now"), or an invite to report.
 */
export function pinMetaLine(pin: VenuePin, now: Date = new Date()): string {
  const crowd = crowdText(pin);
  if (!crowd) {
    const estimate = estimateText(pin);
    if (estimate) return estimate;
    // Don't invite a report from a venue we know is closed.
    return isVenueOpenNow(pin.regularHours, now) === false ? "Closed now" : FIRST_REPORT_TEXT;
  }
  const music = pin.musicTags.slice(0, 2).join(", ");
  return [crowd, coverText(pin), music || null].filter(Boolean).join(" · ");
}

export interface NearbyPin {
  pin: VenuePin;
  distanceMi: number;
}

/** 0 = live report, 1 = estimate, 2 = nothing yet. */
export function pinTier(pin: VenuePin): 0 | 1 | 2 {
  if (liveLevel(pin)) return 0;
  return estimatedLevel(pin) ? 1 : 2;
}

/**
 * Nearby list order: live reports first (that's what people open the map
 * for), then estimates, then everything else — each group nearest-first.
 */
export function nearbyPins(pins: VenuePin[], from: Coords, limit = 30): NearbyPin[] {
  return pins
    .map((pin) => ({ pin, distanceMi: haversineMiles(from, { lat: pin.lat, lng: pin.lng }) }))
    .sort((a, b) => pinTier(a.pin) - pinTier(b.pin) || a.distanceMi - b.distanceMi)
    .slice(0, limit);
}

/** OTR / Downtown — where most of the nightlife pins are. */
export const NIGHTLIFE_CENTER: Coords = { lat: 39.1075, lng: -84.5145 };
/** Close enough that individual venues are distinguishable, not the suburbs. */
export const DEFAULT_MAP_ZOOM = 15;
/** Beyond this from downtown, "your location" isn't useful as the map center. */
export const MAX_CENTER_ON_USER_MILES = 40;
