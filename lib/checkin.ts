import { MUSIC_OPTIONS as MUSIC_TAG_OPTIONS } from "@/lib/preferenceOptions";
import { RegularHours } from "@/lib/venueHours";
import type { BusynessEstimate } from "@/lib/busyness";

export type CrowdLevel = "empty" | "filling_up" | "busy" | "packed";

export interface ScoutTierProgress {
  nextTier: string;
  remaining: number;
}

export interface ScoutStats {
  checkinCount: number;
  /** Derived — see lib/checkinPoints. */
  points?: number;
  tier: string;
  progress: ScoutTierProgress | null;
}

export interface NearbyVenue {
  id: string;
  name: string;
  neighborhood: string | null;
  place_id: string | null;
  distanceMeters: number;
}

export interface VenueSearchResult {
  id: string;
  name: string;
  neighborhood: string | null;
  place_id: string | null;
}

// Minimal shape shared by both the GPS-match and search-result paths, once
// a venue has been picked and the check-in form takes over.
export interface SelectedVenue {
  id: string;
  name: string;
  neighborhood: string | null;
}

export interface RecentCheckin {
  crowd_level: CrowdLevel | null;
  wait_minutes: number | null;
  cover_amount: number | null;
  music_tags: string[] | null;
  minutes_ago: number;
}

export const CROWD_LEVEL_OPTIONS: { value: CrowdLevel; label: string }[] = [
  { value: "empty", label: "Empty" },
  { value: "filling_up", label: "Filling Up" },
  { value: "busy", label: "Busy" },
  { value: "packed", label: "Packed" },
];

// Map pin colors per live crowd_level — hex mirrors of the --crowd-* tokens
// in app/globals.css (Google Maps markers need literal color strings, not
// CSS variables). Keep the two in sync. No recent report = a dim neutral,
// deliberately darker than "empty" so "nobody's there" and "nobody's
// reported" never read as the same thing.
export const NO_DATA_PIN_COLOR = "#4A4A58";
export const CROWD_LEVEL_PIN_COLORS: Record<CrowdLevel, string> = {
  empty: "#8A8A9A",
  filling_up: "#2EE66B",
  busy: "#FF9F1C",
  packed: "#FF3B57",
};

// A check-in report older than this no longer counts as live (CLAUDE.md
// "Feed trust rules"): no crowd claim, show "No recent reports" instead.
export const LIVE_REPORT_MAX_MINUTES = 90;

/** "just now" / "12m ago" / "1h 5m ago". */
export function formatReportAge(minutesAgo: number): string {
  const m = Math.max(0, Math.round(minutesAgo));
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}h ago` : `${h}h ${rem}m ago`;
}

export function crowdLevelPinColor(level: CrowdLevel | null | undefined): string {
  return level ? CROWD_LEVEL_PIN_COLORS[level] : NO_DATA_PIN_COLOR;
}

// Categories that belong on the nightlife map + check-in surface. Daytime
// spots (venue_category "daytime_outdoor" — cafes like Panera, parks) live in
// the DB for other purposes but must never show up with nightlife styling
// ("Filling Up", after-work tags) or be check-in-able. Keep this the single
// source of truth so the map pins, GPS/proximity match, and name search all
// stay in sync. Declared readonly string[] so it filters (.includes) and
// feeds Supabase `.in()` (spread it) without literal-union friction.
export const CHECKINABLE_VENUE_CATEGORIES: readonly string[] = ["nightlife", "entertainment"];

export interface VenuePin {
  id: string;
  name: string;
  neighborhood: string | null;
  lat: number;
  lng: number;
  crowdLevel: CrowdLevel | null;
  regularHours: RegularHours | null;
  /** Minutes since the latest check-in (get_venue_live_density.last_checkin_at,
   *  ≤90 min, hidden reports skipped); null = no live report. */
  minutesAgo: number | null;
  /** get_venue_live_density.live_score for a live venue: each check-in counts
   *  1 when fresh and halves every 45 min (≈ people here lately). 0 = no
   *  live report. Drives the Live Map glow, never the crowd level. */
  liveScore: number;
  /** Reported cover in dollars (0 = no cover); null = not reported. */
  coverAmount: number | null;
  musicTags: string[];
  /** Typical crowd for now — only when there's no live report. Never shown as a report. */
  estimate: BusynessEstimate | null;
}

// Same 8-genre taxonomy as onboarding/profile music_prefs — must stay in
// sync so check-in tags feed the same rec-engine signal. "Other" is a
// check-in-only addition (no free text, just another selectable tag saved
// into music_tags like the rest) — not part of the shared taxonomy, so it's
// appended here rather than added to MUSIC_OPTIONS itself.
export const CHECKIN_MUSIC_TAGS = [...MUSIC_TAG_OPTIONS, "Other"];

export function crowdLevelLabel(level: CrowdLevel | null | undefined): string {
  return CROWD_LEVEL_OPTIONS.find((o) => o.value === level)?.label ?? "";
}

export const CHECKIN_COUNTDOWN_MINUTES = 90;

// One row per venue in the market from get_venue_live_density(). Most rows
// are confidence_tier "none"; confidence_tier "live" means live_score ≥ 3.
// Only the (currently unused) /api/venues/live-density route uses this shape;
// the Live Map glow reads VenuePin.liveScore from /api/venues/pins instead.
export interface LiveDensityVenue {
  venue_id: string;
  name: string;
  lat: number;
  lng: number;
  live_score: number;
  checkin_count: number;
  confidence_tier: "live" | "none";
  last_checkin_at: string | null;
}
