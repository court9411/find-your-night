import { cache } from "react";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEventInstants, isEventOver } from "@/lib/eventTiming";
import { getEffectiveDate, formatRecurrenceBadge, RecurrenceFrequency } from "@/lib/recurrence";
import { addDaysToDateString, getTonightDateString } from "@/lib/cincyDate";
import { formatClock } from "@/lib/happening";
import { shortCover } from "@/lib/feedFormat";
import { EmbeddedVenue, VENUE_EMBED, withCanonicalVenue } from "@/lib/canonicalVenue";

/**
 * The public event page (/event/[id]) and its link preview. Everything here
 * is server-side; nothing private (submitter email etc.) is selected.
 */

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_ENV === "production" || !process.env.VERCEL_URL
    ? "https://findyournight.app"
    : `https://${process.env.VERCEL_URL}`)
).replace(/\/$/, "");

export const eventUrl = (id: string) => `${SITE_URL}/event/${id}`;

const PUBLIC_COLUMNS =
  "id, event_name, date, start_time, end_time, venue_name, venue_id, address, neighborhood, city, description, price, ticket_link, vibe_tags, image_url, status, lat, lng, is_private_location, private_location_note, is_recurring, recurrence_frequency, recurrence_days, recurrence_end_date, " + VENUE_EMBED;

export interface PublicEventRow {
  id: string;
  event_name: string;
  date: string;
  start_time: string | null;
  end_time: string | null;
  venue_name: string | null;
  venue_id: string | null;
  address: string | null;
  neighborhood: string | null;
  city: string | null;
  description: string | null;
  price: string | null;
  ticket_link: string | null;
  vibe_tags: string[] | null;
  image_url: string | null;
  status: string;
  lat: number | null;
  lng: number | null;
  is_private_location: boolean | null;
  private_location_note: string | null;
  is_recurring: boolean | null;
  recurrence_frequency: RecurrenceFrequency | null;
  recurrence_days: string[] | null;
  recurrence_end_date: string | null;
}

export { cleanNeighborhood, withCanonicalVenue } from "@/lib/canonicalVenue";
type LinkedVenue = EmbeddedVenue | null;

export interface PublicEvent {
  event: PublicEventRow;
  /** Next real date (recurring templates carry a stale anchor date). */
  date: string;
  start: Date | null;
  end: Date | null;
  /** Expired, or already over — shown as "ended", never as upcoming. */
  ended: boolean;
  recurrence: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Approved or expired events only — pending/rejected stay private. Cached per request. */
export const loadPublicEvent = cache(async (id: string): Promise<PublicEvent | null> => {
  if (!UUID.test(id)) return null;
  const { data, error } = await supabaseAdmin
    .from("pending_events")
    .select(PUBLIC_COLUMNS)
    .eq("id", id)
    .in("status", ["approved", "expired"])
    .maybeSingle();
  if (error || !data) return null;

  const { venue, ...row } = data as unknown as PublicEventRow & { venue: LinkedVenue };
  const event = withCanonicalVenue(row, venue);
  const timing = (d: string) => ({ date: d, start_time: event.start_time ?? undefined, end_time: event.end_time ?? undefined });
  const today = getTonightDateString();
  let next = event.is_recurring ? getEffectiveDate(event, today) : event.date;
  // Tonight's occurrence of a weekly night already wrapped → show the next one.
  if (event.is_recurring && next && isEventOver(timing(next))) {
    next = getEffectiveDate(event, addDaysToDateString(next, 1));
  }
  const date = next ?? event.date;
  const { start, end } = getEventInstants({ date, start_time: event.start_time, end_time: event.end_time });
  const ended = event.status === "expired" || next == null || isEventOver(timing(date));
  return { event, date, start, end, ended, recurrence: formatRecurrenceBadge(event) };
});

const DAY_FMT = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

/**
 * Absolute when for link previews — "Sat Dec 19 · 10 PM". Previews are
 * cached by iMessage/Instagram for days, so never "Tonight".
 */
export function absoluteWhen(date: string, start: Date | null): string {
  const day = DAY_FMT.format(new Date(`${date}T12:00:00Z`)).replace(",", "");
  return start ? `${day} · ${formatClock(start)}` : day;
}

export function eventPlaceLine(e: Pick<PublicEventRow, "is_private_location" | "city" | "venue_name" | "neighborhood">): string | null {
  if (e.is_private_location) return ["Private location", e.city].filter(Boolean).join(" · ");
  return [e.venue_name, e.neighborhood].filter(Boolean).join(" · ") || null;
}

/** "Sat Dec 19 · 10 PM · Privee on Elm · OTR · $10" */
export function eventPreviewDescription(p: PublicEvent): string {
  return [
    p.ended ? "This event has ended" : p.recurrence ? `${p.recurrence} · next ${absoluteWhen(p.date, p.start)}` : absoluteWhen(p.date, p.start),
    eventPlaceLine(p.event),
    shortCover(p.event.price),
  ]
    .filter(Boolean)
    .join(" · ");
}
