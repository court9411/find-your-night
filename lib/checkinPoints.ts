import { getTonightDateString } from "@/lib/cincyDate";
import { easternWallClockToInstant } from "@/lib/eventTiming";

/**
 * Check-in points — derived, not stored. There's no points table yet
 * (flagged for the DB session), so points are computed from venue_checkins
 * with one rule everywhere (toast, prompt card, profile):
 *
 *   +25 for the first check-in by a user at a venue per night.
 *
 * Every row in venue_checkins is already location-verified (RLS requires
 * the reported position to be within 75m of the venue), so every row is
 * eligible — except admin seed/test check-ins (is_seed), which never earn; repeat check-ins the same night update the crowd report but
 * earn nothing. Nights roll over at 4am Eastern, same as the feed.
 */
export const CHECKIN_POINTS = 25;

/** Server rejects a second check-in at the same venue within this window (RLS). */
export const CHECKIN_UPDATE_COOLDOWN_MINUTES = 120;
/** RLS also caps check-ins per user across all venues: at most this many per rolling hour. */
export const CHECKINS_PER_HOUR = 6;
/** venue_checkins RLS radius: the reported position must be within this of the venue. */
export const CHECKIN_RADIUS_METERS = 75;

/** The night a check-in belongs to (YYYY-MM-DD, 4am rollover). */
export function nightOf(createdAt: string | Date): string {
  return getTonightDateString(typeof createdAt === "string" ? new Date(createdAt) : createdAt);
}

/** When the current night started (4am Eastern on tonight's date). */
export function tonightStartInstant(now: Date = new Date()): Date {
  return easternWallClockToInstant(getTonightDateString(now), 4, 0);
}

/** Total points for a user's check-ins: one award per (venue, night). */
export function pointsForCheckins(rows: { venue_id: string; created_at: string }[]): number {
  const earned = new Set(rows.map((r) => `${r.venue_id}|${nightOf(r.created_at)}`));
  return earned.size * CHECKIN_POINTS;
}
