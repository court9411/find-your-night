import { getEventInstants } from "@/lib/eventTiming";
import { formatEventWhen, formatRelativeDay } from "@/lib/happening";

/**
 * Relative event date line: "Tonight 10 PM–2 AM", "Tomorrow 6 PM",
 * "Sat 9 PM", "Sat, Jan 17 7:30 PM", "On now · till 2 AM". No raw dates.
 * `date` must be the effective date (recurring events resolved already).
 * A start time we can't parse ("Doors at 9ish") is kept as-is after the day.
 */
export function formatEventDateLine(
  date?: string | null,
  time?: string | null,
  endTime?: string | null,
  now: Date = new Date()
): string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return time ?? "";

  const { start, end } = getEventInstants({ date, start_time: time ?? null, end_time: endTime ?? null });
  if (start) return formatEventWhen(start, end, date, now);

  const day = formatRelativeDay(date, now);
  return time?.trim() ? `${day} · ${time.trim()}` : day;
}
