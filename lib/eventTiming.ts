import { getTonightDateString } from "./cincyDate";

const CINCY_TZ = "America/New_York";

export interface EventTimingInput {
  date: string; // "YYYY-MM-DD"
  end_time?: string | null;
  /** Optional — when present, an end at/before it means "ends after midnight". */
  start_time?: string | null;
}

/**
 * Returns the UTC offset (in minutes) `timeZone` has at `date`, handling
 * DST automatically. Used to convert a wall-clock local date+time into a
 * real instant without a date library — format the instant in the target
 * zone, diff against the UTC reading of the same instant.
 */
function getTimeZoneOffsetMinutes(timeZone: string, date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const asUTC = Date.UTC(
    Number(lookup.year),
    Number(lookup.month) - 1,
    Number(lookup.day),
    Number(lookup.hour),
    Number(lookup.minute),
    Number(lookup.second)
  );
  return (asUTC - date.getTime()) / 60000;
}

/** Converts a Cincinnati-local wall-clock date+time into the real instant it occurs at. */
export function easternWallClockToInstant(dateStr: string, hour: number, minute: number): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hour, minute, 0));
  const offsetMinutes = getTimeZoneOffsetMinutes(CINCY_TZ, guess);
  return new Date(guess.getTime() - offsetMinutes * 60000);
}

/** Parses "7:00 PM", "19:00" or "19:00:00" (Ticketmaster) style time strings. Returns null if unparseable. */
export function parseTimeToHourMinute(time: string): { hour: number; minute: number } | null {
  const trimmed = time.trim();

  const twelveHour = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (twelveHour) {
    let hour = Number(twelveHour[1]) % 12;
    if (twelveHour[3].toUpperCase() === "PM") hour += 12;
    return { hour, minute: Number(twelveHour[2]) };
  }

  const twentyFourHour = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (twentyFourHour) {
    return { hour: Number(twentyFourHour[1]), minute: Number(twentyFourHour[2]) };
  }

  return null;
}

/**
 * The single source of truth for "has this event ended" — every rollover
 * check in the app (Lineup rail filter, the Did-You-Go trigger, "tonight"
 * badges) must call this instead of re-deriving its own date/time logic, or
 * they can silently disagree with each other.
 *
 * - If end_time is set and parseable: real timestamp comparison against
 *   date + end_time, in Cincinnati local time.
 * - Otherwise: the existing 4am-rollover heuristic — the event's date
 *   counts as "current" until 4am the following day. This is exactly what
 *   an "Until Close" event (end_time left null) means.
 */
export function isEventOver(event: EventTimingInput, now: Date = new Date()): boolean {
  const explicitEnd = explicitEndInstant(event);
  if (explicitEnd) return now.getTime() > explicitEnd.getTime();
  return event.date < getTonightDateString(now);
}

/**
 * The instant a parseable end_time falls at, or null. An end at/before the
 * start runs past midnight (10 PM–2 AM ends the next morning). Without
 * that, such events counted as over before they even began. No parseable
 * start: an end before 4am is still treated as the next morning.
 */
function explicitEndInstant(event: EventTimingInput): Date | null {
  if (!event.end_time) return null;
  const parsed = parseTimeToHourMinute(event.end_time);
  if (!parsed) return null;
  const endInstant = easternWallClockToInstant(event.date, parsed.hour, parsed.minute);
  const startParts = event.start_time ? parseTimeToHourMinute(event.start_time) : null;
  const endsNextDay = startParts
    ? parsed.hour * 60 + parsed.minute <= startParts.hour * 60 + startParts.minute
    : parsed.hour < 4;
  return endsNextDay ? new Date(endInstant.getTime() + 24 * 60 * 60 * 1000) : endInstant;
}

/**
 * When the event is over, by the same rules as isEventOver: the real end
 * when end_time parses, otherwise 4am Cincinnati time the next morning.
 */
export function getEventEndInstant(event: EventTimingInput): Date {
  const explicitEnd = explicitEndInstant(event);
  if (explicitEnd) return explicitEnd;
  const [y, m, d] = event.date.split("-").map(Number);
  const nextDay = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return easternWallClockToInstant(nextDay, 4, 0);
}

/** "Did you make it out?" / "How was it?" only ask this long after an event ends. */
export const FOLLOW_UP_WINDOW_HOURS = 48;

/**
 * True when the event has ended and it's been at most FOLLOW_UP_WINDOW_HOURS
 * since. Before the end it's not a follow-up yet; after the window, the
 * prompt is stale ("Did you make it out Jul 31?" in December).
 */
export function isWithinFollowUpWindow(event: EventTimingInput, now: Date = new Date()): boolean {
  if (!isEventOver(event, now)) return false;
  const sinceEndMs = now.getTime() - getEventEndInstant(event).getTime();
  return sinceEndMs <= FOLLOW_UP_WINDOW_HOURS * 60 * 60 * 1000;
}

/**
 * Real start/end instants for an event row's free-text date + times, in
 * Cincinnati local time. end is null when end_time is missing/unparseable;
 * an end earlier than the start is treated as running past midnight.
 */
export function getEventInstants(event: {
  date: string;
  start_time: string | null;
  end_time?: string | null;
}): { start: Date | null; end: Date | null } {
  const startParts = event.start_time ? parseTimeToHourMinute(event.start_time) : null;
  const endParts = event.end_time ? parseTimeToHourMinute(event.end_time) : null;
  const start = startParts ? easternWallClockToInstant(event.date, startParts.hour, startParts.minute) : null;
  let end = endParts ? easternWallClockToInstant(event.date, endParts.hour, endParts.minute) : null;
  if (start && end && end.getTime() <= start.getTime()) end = new Date(end.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}
