import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CrowdLevel, LIVE_REPORT_MAX_MINUTES } from "@/lib/checkin";
import { getTonightDateString, addDaysToDateString, getCincyDayAndMinutes } from "@/lib/cincyDate";
import { getEffectiveDate, RecurrenceFrequency } from "@/lib/recurrence";
import { getEventInstants, isEventOver } from "@/lib/eventTiming";
import { getHoursStatus, isOpenTonight, isVenueOpenNow, RegularHours } from "@/lib/venueHours";
import { mapPriceLevel, pickVenuePhoto, VenuePhotoRow } from "@/lib/venueMappers";
import { HappeningItem, HappeningResponse, MIN_SECTION_ITEMS } from "@/lib/happening";
import { shortCover, topTags, closesLabelFromStatus } from "@/lib/feedFormat";
import { canonicalVenueRow, VENUE_EMBED } from "@/lib/canonicalVenue";

export const dynamic = "force-dynamic";

/**
 * Feeds the top section of the home page. Read-only; no RPC changes:
 * - tonight: the existing get_tonight_rail RPC (same ranking the old
 *   "Happening Now" rail used), enriched by id with the fields the new
 *   cards show — neighborhood, end time, closing time, cover, tags.
 * - weekend: approved events on the coming Fri–Sun, recurring ones
 *   resolved with the same getEffectiveDate logic the Lineup uses.
 * - live (always): venues with a crowd report in the last 90 minutes.
 * "now" is a client-side filter over tonight (lib/happening.isHappeningNow).
 */

const CINCINNATI_MARKET_ID = "25230814-dd6c-4694-b69f-feb41e118a3d";
const TONIGHT_LIMIT = 20;
const WEEKEND_LIMIT = 20;

const VENUE_COLUMNS =
  "id, name, neighborhood, lat, lng, regular_hours, vibe_tags, price_level, venue_photos(photo_url, attribution_name, attribution_uri, photo_source)";
const EVENT_COLUMNS =
  "id, event_name, date, start_time, end_time, venue_name, venue_id, neighborhood, image_url, price, vibe_tags, lat, lng, is_recurring, recurrence_frequency, recurrence_days, recurrence_end_date, " + VENUE_EMBED;

interface VenueRow {
  id: string;
  name: string;
  neighborhood: string | null;
  lat: number | null;
  lng: number | null;
  regular_hours: RegularHours | null;
  vibe_tags: string[] | null;
  price_level: number | null;
  venue_photos: VenuePhotoRow | VenuePhotoRow[] | null;
}

interface EventRow {
  id: string;
  event_name: string;
  date: string;
  start_time: string | null;
  end_time: string | null;
  venue_name: string | null;
  venue_id: string | null;
  neighborhood: string | null;
  image_url: string | null;
  price: string | null;
  vibe_tags: string[] | null;
  lat: number | null;
  lng: number | null;
  is_recurring: boolean | null;
  recurrence_frequency: RecurrenceFrequency | null;
  recurrence_days: string[] | null;
  recurrence_end_date: string | null;
}

interface TonightRailRow {
  item_type: "event" | "venue";
  id: string;
  title: string;
  subtitle: string | null;
  venue_name: string | null;
  start_time: string | null;
  image_url: string | null;
  price_level: number | null;
}

/** "Open till 2 AM" / "Closes soon" / null — see lib/feedFormat. */
function closesLabel(hours: RegularHours | null, now: Date): string | null {
  return closesLabelFromStatus(getHoursStatus(hours, now));
}

async function fetchVenues(ids: string[]): Promise<Map<string, VenueRow>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return new Map();
  const { data, error } = await supabaseAdmin.from("venues").select(VENUE_COLUMNS).in("id", unique);
  if (error) console.error("happening: venues fetch error:", error);
  return new Map(((data ?? []) as unknown as VenueRow[]).map((v) => [v.id, v]));
}

function venueItem(v: VenueRow, now: Date, imageOverride?: string | null): HappeningItem {
  return {
    kind: "venue",
    id: v.id,
    title: v.name,
    venueName: null,
    neighborhood: v.neighborhood,
    imageUrl: imageOverride ?? pickVenuePhoto(v.venue_photos)?.photo_url ?? null,
    date: null,
    startAt: null,
    endAt: null,
    openNow: isVenueOpenNow(v.regular_hours, now),
    closesLabel: closesLabel(v.regular_hours, now),
    lat: v.lat,
    lng: v.lng,
    cover: v.price_level != null ? mapPriceLevel(v.price_level) : null,
    tags: topTags(v.vibe_tags),
    crowd: null,
  };
}

function eventItem(e: EventRow, venue: VenueRow | undefined, imageOverride?: string | null): HappeningItem {
  const { start, end } = getEventInstants(e);
  return {
    kind: "event",
    id: e.id,
    title: e.event_name,
    venueName: e.venue_name ?? venue?.name ?? null,
    neighborhood: e.neighborhood ?? venue?.neighborhood ?? null,
    imageUrl: imageOverride ?? e.image_url ?? pickVenuePhoto(venue?.venue_photos ?? null)?.photo_url ?? null,
    date: e.date,
    startAt: start?.toISOString() ?? null,
    endAt: end?.toISOString() ?? null,
    openNow: null,
    closesLabel: null,
    lat: e.lat ?? venue?.lat ?? null,
    lng: e.lng ?? venue?.lng ?? null,
    cover: shortCover(e.price),
    tags: topTags(e.vibe_tags),
    crowd: null,
  };
}

/** null = couldn't load. [] = loaded, and nothing is on. */
async function loadTonight(body: RequestBody, now: Date): Promise<HappeningItem[] | null> {
  const { data, error } = await supabaseAdmin.rpc("get_tonight_rail", {
    p_user_id: body.userId,
    p_anon_id: body.anonId,
    p_lat: body.lat,
    p_lng: body.lng,
    p_market_id: CINCINNATI_MARKET_ID,
    p_limit: TONIGHT_LIMIT,
  });
  if (error) {
    console.error("happening: get_tonight_rail error:", error);
    return null;
  }
  const rows = (data ?? []) as TonightRailRow[];

  const eventIds = rows.filter((r) => r.item_type === "event").map((r) => r.id);
  const { data: eventData, error: eventError } = eventIds.length
    ? await supabaseAdmin.from("pending_events").select(EVENT_COLUMNS).in("id", eventIds)
    : { data: [], error: null };
  if (eventError) {
    console.error("happening: events fetch error:", eventError);
    return null;
  }
  const events = new Map(((eventData ?? []) as unknown as EventRow[]).map(canonicalVenueRow).map((e) => [e.id, e]));

  const venues = await fetchVenues([
    ...rows.filter((r) => r.item_type === "venue").map((r) => r.id),
    ...Array.from(events.values()).map((e) => e.venue_id ?? ""),
  ]);

  // fetchVenues logs its own error and returns nothing.
  if (venues.size === 0 && rows.some((r) => r.item_type === "venue")) return null;

  const today = getTonightDateString(now);
  const items: HappeningItem[] = [];
  for (const row of rows) {
    if (row.item_type === "venue") {
      const v = venues.get(row.id);
      // A tonight rail: skip spots that close at or before 6 PM (or are
      // closed today). Unknown hours stay — never hide on a guess.
      if (v && isOpenTonight(v.regular_hours, now) !== false) items.push(venueItem(v, now, row.image_url));
      continue;
    }
    const e = events.get(row.id);
    if (!e) continue;
    // Resolve the night and the start time from the row's own date +
    // start_time — the same getEffectiveDate + getEventInstants path the
    // Lineup, Big Shows and search use — so every section shows one time.
    // Not the RPC's start instant: it comes from get_ranked_events.event_dt,
    // whose parse_event_datetime only reads "7:00 PM"-style times and turns
    // Ticketmaster's "19:00:00" into midnight ("Tonight 12 AM" for a 7 PM
    // show tomorrow). DB-side bug, flagged. Recurring templates resolve to
    // their real next occurrence here too.
    const night = getEffectiveDate(e, today);
    // get_tonight_rail's cutoff runs into the next night (DB-side, flagged),
    // so drop anything not tonight.
    if (night !== today) continue;
    // The RPC keeps events for 30 min after they end; the feed doesn't.
    if (isEventOver({ ...e, date: night }, now)) continue;
    const item = eventItem({ ...e, date: night }, e.venue_id ? venues.get(e.venue_id) : undefined, row.image_url);
    items.push(item);
  }
  return items;
}

/** Coming Fri–Sun (or the rest of it, if we're already in the weekend). */
function weekendDates(now: Date): string[] {
  const today = getTonightDateString(now);
  // getTonightDateString holds yesterday's date until 4am, so derive the
  // weekday from that same 4am-shifted instant.
  const { day } = getCincyDayAndMinutes(new Date(now.getTime() - 4 * 60 * 60 * 1000));
  const daysToFriday = day === 0 ? -2 : 5 - day; // Sun → already in it
  const start = day === 0 || day === 5 || day === 6 ? today : addDaysToDateString(today, daysToFriday);
  const sunday = addDaysToDateString(today, day === 0 ? 0 : 7 - day);
  const dates: string[] = [];
  for (let d = start; d <= sunday; d = addDaysToDateString(d, 1)) dates.push(d);
  return dates;
}

async function loadWeekend(now: Date): Promise<HappeningItem[]> {
  const dates = weekendDates(now);
  const first = dates[0];
  const last = dates[dates.length - 1];
  const { data, error } = await supabaseAdmin
    .from("pending_events")
    .select(EVENT_COLUMNS)
    .eq("status", "approved")
    .or(`and(date.gte.${first},date.lte.${last}),is_recurring.eq.true`)
    .limit(300);
  if (error) {
    console.error("happening: weekend events fetch error:", error);
    return [];
  }

  const resolved = ((data ?? []) as unknown as EventRow[])
    .map(canonicalVenueRow)
    .map((e) => {
      const date = e.is_recurring ? getEffectiveDate(e, first) : e.date;
      return date && date >= first && date <= last ? { ...e, date } : null;
    })
    .filter((e): e is EventRow => e !== null)
    .filter((e) => !isEventOver(e, now));

  const venues = await fetchVenues(resolved.map((e) => e.venue_id ?? ""));
  return resolved
    .map((e) => eventItem(e, e.venue_id ? venues.get(e.venue_id) : undefined))
    .sort((a, b) => (a.startAt ?? "9999").localeCompare(b.startAt ?? "9999"))
    .slice(0, WEEKEND_LIMIT);
}

/** Venues with a crowd report in the last 90 min — latest report per venue. */
async function loadLive(now: Date): Promise<HappeningItem[]> {
  const since = new Date(now.getTime() - LIVE_REPORT_MAX_MINUTES * 60000).toISOString();
  const { data, error } = await supabaseAdmin
    .from("venue_checkins")
    .select("venue_id, crowd_level, created_at")
    .gt("created_at", since)
    // Location-verified reports only — same set the map pins count
    // (venue_checkins_recent). RLS makes every app check-in 'scout' today.
    .eq("checkin_type", "scout")
    // Reported-away (3+ reports) check-ins stop counting, same as the view.
    .eq("hidden", false)
    // Admin test check-ins never show to the public — the DB already skips
    // them in get_venue_live_density and venue_checkins_recent.
    .eq("is_seed", false)
    .not("crowd_level", "is", null)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    console.error("happening: live check-ins fetch error:", error);
    return [];
  }

  const latest = new Map<string, { level: CrowdLevel; minutesAgo: number }>();
  for (const row of data ?? []) {
    if (latest.has(row.venue_id)) continue;
    latest.set(row.venue_id, {
      level: row.crowd_level as CrowdLevel,
      minutesAgo: Math.max(0, Math.round((now.getTime() - new Date(row.created_at).getTime()) / 60000)),
    });
  }
  if (latest.size < MIN_SECTION_ITEMS) return [];

  const venues = await fetchVenues(Array.from(latest.keys()));
  return Array.from(latest.entries())
    .map(([id, crowd]): HappeningItem | null => {
      const v = venues.get(id);
      return v ? { ...venueItem(v, now), crowd } : null;
    })
    .filter((i): i is HappeningItem => i !== null);
}

interface RequestBody {
  window: "tonight" | "weekend";
  userId: string | null;
  anonId: string | null;
  lat: number | null;
  lng: number | null;
}

export async function POST(request: Request) {
  let raw: Record<string, unknown> = {};
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const body: RequestBody = {
    window: raw.window === "weekend" ? "weekend" : "tonight",
    userId: typeof raw.userId === "string" ? raw.userId : null,
    anonId: typeof raw.anonId === "string" ? raw.anonId : null,
    lat: typeof raw.lat === "number" ? raw.lat : null,
    lng: typeof raw.lng === "number" ? raw.lng : null,
  };

  const now = new Date();
  const [items, live] = await Promise.all([
    body.window === "weekend" ? loadWeekend(now) : loadTonight(body, now),
    loadLive(now),
  ]);

  // Tonight couldn't load: say so, so the page can retry instead of showing
  // "No events posted". Live reports load separately and still go out.
  if (items === null) {
    return NextResponse.json({ error: "Couldn't load tonight's events", live }, { status: 503 });
  }

  const response: HappeningResponse = { items, live };
  return NextResponse.json(response);
}
