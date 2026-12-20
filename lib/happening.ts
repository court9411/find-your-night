import { CrowdLevel } from "@/lib/checkin";
import { getTonightDateString, addDaysToDateString } from "@/lib/cincyDate";

/**
 * One card in the home page's first section ("Live right now" /
 * "Happening tonight" / "Happening now" / "This weekend"). Built by
 * app/api/home/happening from get_tonight_rail (tonight), a direct
 * weekend events query (weekend), or recent check-ins (live).
 */
export interface HappeningItem {
  kind: "event" | "venue";
  id: string;
  title: string;
  /** Events only — where it is. */
  venueName: string | null;
  neighborhood: string | null;
  imageUrl: string | null;
  /** Events only — the night this performance is on (YYYY-MM-DD, a
   *  recurring event's resolved date). With id, it's the occurrence key
   *  rails dedupe on (lib/feedDedupe eventOccurrenceKey). */
  date: string | null;
  /** ISO instants; null when unknown. */
  startAt: string | null;
  endAt: string | null;
  /** Venues only — from stored hours at request time. */
  openNow: boolean | null;
  /** "Open till 2 AM" / "Closes soon" — venues only, null if unknown. */
  closesLabel: string | null;
  lat: number | null;
  lng: number | null;
  /** Short price/cover text ("Free", "$10", "$$"). */
  cover: string | null;
  tags: string[];
  /** Only set on "Live right now" items: a report from the last 90 min. */
  crowd: { level: CrowdLevel; minutesAgo: number } | null;
}

export type HomeWindow = "now" | "tonight" | "weekend";

export interface HappeningResponse {
  items: HappeningItem[];
  live: HappeningItem[];
}

/** Events with no end time are assumed to run this long for "Now" purposes. */
export const DEFAULT_EVENT_DURATION_MINUTES = 180;
/** "Now" includes things starting within this many minutes. */
export const STARTING_SOON_MINUTES = 60;
/** Fewer than this and a section hides — a thin rail reads as broken. */
export const MIN_SECTION_ITEMS = 2;

/** On right now, or starting within the next hour. */
export function isHappeningNow(item: HappeningItem, now: Date = new Date()): boolean {
  if (item.kind === "venue") return item.openNow === true;
  if (!item.startAt) return false;
  const start = new Date(item.startAt).getTime();
  const end = item.endAt ? new Date(item.endAt).getTime() : start + DEFAULT_EVENT_DURATION_MINUTES * 60000;
  const t = now.getTime();
  return start <= t + STARTING_SOON_MINUTES * 60000 && t < end;
}

const TIME_FMT = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/New_York",
});
const WEEKDAY_FMT = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "America/New_York" });
const MONTH_DAY_FMT = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

/** "Sat Jul 17" — the house style has no comma. */
function formatMonthDay(date: Date): string {
  return MONTH_DAY_FMT.format(date).replace(",", "");
}

/** "8 PM" / "8:30 PM" — drops ":00". */
export function formatClock(date: Date): string {
  return TIME_FMT.format(date).replace(":00", "");
}

/**
 * Relative start label: "On now" / "Tonight 8 PM" / "Tomorrow 6 PM" /
 * "Sat 10 PM" / "Sat, Jan 17 7:30 PM". Night-out days roll over at 4am,
 * same as everywhere else (getTonightDateString).
 */
export function formatStartLabel(item: HappeningItem, now: Date = new Date()): string | null {
  if (!item.startAt) return null;
  const start = new Date(item.startAt);
  if (isHappeningNow(item, now) && start.getTime() <= now.getTime()) return "On now";
  return formatRelativeStart(start, now);
}

/** "Tonight 8 PM" / "Tomorrow 6 PM" / "Sat 10 PM" / "Sat, Jan 17 7:30 PM". */
export function formatRelativeStart(start: Date, now: Date = new Date()): string {
  return `${relativeDayFor(getTonightDateString(start), start, now)} ${formatClock(start)}`;
}

/**
 * Day-only label for an event whose start time is unknown:
 * "Tonight" / "Tomorrow" / "Sat" / "Sat, Jan 17". dateStr is YYYY-MM-DD.
 */
export function formatRelativeDay(dateStr: string, now: Date = new Date()): string {
  // Noon UTC on that date is the same calendar day in Eastern time.
  return relativeDayFor(dateStr, new Date(`${dateStr}T12:00:00Z`), now);
}

function relativeDayFor(day: string, instant: Date, now: Date): string {
  const today = getTonightDateString(now);
  // Past days get a full date — a bare weekday would read as upcoming.
  if (day < today) return formatMonthDay(instant);
  if (day === today) return "Tonight";
  if (day === addDaysToDateString(today, 1)) return "Tomorrow";
  if (day <= addDaysToDateString(today, 6)) return WEEKDAY_FMT.format(instant);
  return formatMonthDay(instant);
}

/**
 * Full when-label for an event row: "Tonight 10 PM–2 AM", "On now · till
 * 2 AM", "Sat 9 PM", or day-only ("Tomorrow") when the start time is unknown.
 */
export function formatEventWhen(start: Date | null, end: Date | null, dateStr: string, now: Date = new Date()): string {
  if (!start) return formatRelativeDay(dateStr, now);
  const effectiveEnd = end ?? new Date(start.getTime() + DEFAULT_EVENT_DURATION_MINUTES * 60000);
  if (start.getTime() <= now.getTime() && now.getTime() < effectiveEnd.getTime()) {
    return end ? `On now · till ${formatClock(end)}` : "On now";
  }
  // Started a while ago with no known end (the feed keeps these until the
  // 4am rollover) — "Tonight 4 PM" at 11 PM would read as upcoming.
  if (!end && start.getTime() <= now.getTime()) return `Started ${formatClock(start)}`;
  const base = formatRelativeStart(start, now);
  return end ? `${base}–${formatClock(end)}` : base;
}
