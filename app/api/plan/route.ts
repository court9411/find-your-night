import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { createClient } from "@/lib/supabase/server";
import { pickVenuePhoto, VenuePhotoRow } from "@/lib/venueMappers";
import { RegularHours } from "@/lib/venueHours";
import { getNightlifeContext } from "@/lib/cincyDate";
import { getEventInstants } from "@/lib/eventTiming";
import { getEffectiveDate } from "@/lib/recurrence";
import { PromoterEvent } from "@/lib/promoterEvent";
import { eventHref } from "@/lib/feedRows";
import { CrowdLevel } from "@/lib/checkin";
import {
  buildPlans,
  MODE_VIBES,
  planSchedule,
  PlanBudget,
  PlanEventInput,
  PlanGroup,
  PlanMode,
  PlanVenueInput,
} from "@/lib/planBuilder";
import { canonicalVenueRow } from "@/lib/canonicalVenue";

export const dynamic = "force-dynamic";

/**
 * POST — Plan My Night. Body: { mode, group, budget, lat?, lng?, anonId?,
 * seed?, avoidIds? }. Gathers every candidate the plan builder might need
 * (ranked venues, tonight's events, live crowd, evergreen spots) and lets
 * lib/planBuilder run the fallback ladder. Read-only.
 */

const CINCINNATI_MARKET_ID = "25230814-dd6c-4694-b69f-feb41e118a3d";
const MODES = new Set<PlanMode>(["night", "day"]);
const GROUPS = new Set<PlanGroup>(["solo", "2", "3-5", "6+"]);
const BUDGETS = new Set<PlanBudget>(["cheap", "mid", "splurge", "any"]);
const BUDGET_PRICE_LEVELS: Record<PlanBudget, number[]> = { cheap: [1], mid: [1, 2], splurge: [2, 3, 4], any: [] };
const ALL_CATEGORIES = ["nightlife", "entertainment", "daytime_outdoor"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "Trusted evergreen": the Always-a-good-time rail, plus anything well rated
// by a lot of people.
const EVERGREEN_MIN_RATING = 4.5;
const EVERGREEN_MIN_REVIEWS = 300;

const EVENT_COLUMNS =
  "id, event_name, date, start_time, end_time, venue_name, venue_id, neighborhood, image_url, vibe_tags, price, is_recurring, recurrence_frequency, recurrence_days, recurrence_end_date, lat, lng, venue:venues(name, lat, lng, neighborhood)";

interface VenueRow {
  id: string;
  place_id: string | null;
  name: string;
  neighborhood: string | null;
  lat: number | null;
  lng: number | null;
  types: string[] | null;
  venue_category: string | null;
  price_level: number | null;
  vibe_tags: string[] | null;
  rating: number | null;
  review_count: number | null;
  why_tonight: string | null;
  regular_hours: RegularHours | null;
  venue_photos: VenuePhotoRow | VenuePhotoRow[] | null;
}

async function rankScores(args: {
  userId: string | null;
  anonId: string | null;
  mode: PlanMode;
  group: PlanGroup | null;
  budget: PlanBudget;
  lat: number | null;
  lng: number | null;
}): Promise<Map<string, number>> {
  const call = (userId: string | null) =>
    supabaseAdmin.rpc("rank_venues_for_user", {
      p_user_id: userId,
      p_anon_id: args.anonId,
      p_session_vibes: MODE_VIBES[args.mode],
      p_price_levels: BUDGET_PRICE_LEVELS[args.budget],
      p_lat: args.lat,
      p_lng: args.lng,
      p_group_size: args.group,
      p_venue_categories: ALL_CATEGORIES,
      p_limit: 1000,
      p_market_id: CINCINNATI_MARKET_ID,
    });

  let { data, error } = await call(args.userId);
  // rank_venues_for_user errors for signed-in users when no price levels are
  // passed ("column reference id is ambiguous" — flagged for the DB session).
  // Lose personalization rather than the plan.
  if (error && args.userId) {
    console.error("rank_venues_for_user (personalized) failed, retrying anonymous:", error.message);
    ({ data, error } = await call(null));
  }
  if (error) {
    console.error("rank_venues_for_user failed:", error.message);
    return new Map();
  }
  return new Map(((data ?? []) as { id: string; match_score: number }[]).map((r) => [r.id, Number(r.match_score) || 0]));
}

async function evergreenIds(lat: number | null, lng: number | null): Promise<Set<string>> {
  const { data, error } = await supabaseAdmin.rpc("get_rail_venues", {
    p_rail_type: "casual_fun",
    p_user_id: null,
    p_lat: lat,
    p_lng: lng,
    p_limit: 40,
    p_day_of_week: getNightlifeContext().dayOfWeek,
  });
  if (error) {
    console.error("get_rail_venues (evergreen) failed:", error.message);
    return new Set();
  }
  return new Set(((data ?? []) as { venue_id: string }[]).map((r) => r.venue_id));
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const mode = MODES.has(body.mode as PlanMode) ? (body.mode as PlanMode) : "night";
  const group = GROUPS.has(body.group as PlanGroup) ? (body.group as PlanGroup) : null;
  const budget = BUDGETS.has(body.budget as PlanBudget) ? (body.budget as PlanBudget) : "any";
  const lat = typeof body.lat === "number" && Number.isFinite(body.lat) ? body.lat : null;
  const lng = typeof body.lng === "number" && Number.isFinite(body.lng) ? body.lng : null;
  const origin = lat != null && lng != null ? { lat, lng } : null;
  const anonId = typeof body.anonId === "string" ? body.anonId.slice(0, 100) : null;
  const seed = typeof body.seed === "number" && Number.isFinite(body.seed) ? Math.floor(body.seed) : 1;
  const avoidIds = Array.isArray(body.avoidIds)
    ? body.avoidIds.filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, 30)
    : [];

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const now = new Date();
  const schedule = planSchedule(mode, now);

  const [scores, evergreen, venuesRes, liveRes, eventsRes] = await Promise.all([
    rankScores({ userId: user?.id ?? null, anonId, mode, group, budget, lat, lng }),
    evergreenIds(lat, lng),
    supabaseAdmin
      .from("venues")
      .select(
        "id, place_id, name, neighborhood, lat, lng, types, venue_category, price_level, vibe_tags, rating, review_count, why_tonight, regular_hours, venue_photos(photo_url, attribution_name, attribution_uri, photo_source)"
      )
      .eq("market_id", CINCINNATI_MARKET_ID)
      .not("lat", "is", null)
      .not("lng", "is", null)
      .limit(2000),
    supabaseAdmin.from("venue_checkins_recent").select("venue_id, crowd_level, minutes_ago"),
    supabaseAdmin
      .from("pending_events")
      .select(EVENT_COLUMNS)
      .eq("source", "promoter")
      .eq("status", "approved")
      .or(`date.eq.${schedule.date},is_recurring.eq.true`)
      .limit(300),
  ]);

  if (venuesRes.error) {
    console.error("plan venues fetch failed:", venuesRes.error.message);
    return NextResponse.json({ error: "Couldn't build a plan right now." }, { status: 500 });
  }

  const crowdById = new Map(
    ((liveRes.data ?? []) as { venue_id: string; crowd_level: CrowdLevel | null; minutes_ago: number }[])
      .filter((r) => r.crowd_level)
      .map((r) => [r.venue_id, { level: r.crowd_level as CrowdLevel, minutesAgo: Number(r.minutes_ago) }])
  );

  const venues: PlanVenueInput[] = ((venuesRes.data ?? []) as unknown as VenueRow[]).map((v) => ({
    id: v.id,
    placeId: v.place_id,
    name: v.name,
    neighborhood: v.neighborhood,
    lat: v.lat as number,
    lng: v.lng as number,
    types: v.types ?? [],
    category: v.venue_category,
    priceLevel: v.price_level,
    vibeTags: v.vibe_tags ?? [],
    rating: v.rating,
    whyTonight: v.why_tonight?.trim() || null,
    regularHours: v.regular_hours,
    imageUrl: pickVenuePhoto(v.venue_photos)?.photo_url ?? null,
    score: scores.get(v.id) ?? 0,
    crowd: crowdById.get(v.id) ?? null,
    evergreen:
      evergreen.has(v.id) ||
      ((v.rating ?? 0) >= EVERGREEN_MIN_RATING && (v.review_count ?? 0) >= EVERGREEN_MIN_REVIEWS && !!v.regular_hours),
  }));

  if (eventsRes.error) console.error("plan events fetch failed:", eventsRes.error.message);
  const events: PlanEventInput[] = ((eventsRes.data ?? []) as unknown as PromoterEvent[]).map(canonicalVenueRow).flatMap((raw) => {
    if (getEffectiveDate(raw, schedule.date) !== schedule.date) return [];
    const event = { ...raw, date: schedule.date };
    const { start, end } = getEventInstants(event);
    const elat = event.lat ?? event.venue?.lat ?? null;
    const elng = event.lng ?? event.venue?.lng ?? null;
    // No start time or no location → can't place it on a timeline or map.
    if (!start || elat == null || elng == null) return [];
    return [
      {
        id: event.id,
        name: event.event_name,
        venueId: event.venue_id,
        venueName: event.venue_name || null,
        neighborhood: event.neighborhood ?? event.venue?.neighborhood ?? null,
        lat: elat,
        lng: elng,
        start: start.toISOString(),
        end: end ? end.toISOString() : null,
        price: event.price,
        vibeTags: event.vibe_tags ?? [],
        imageUrl: event.image_url,
        href: eventHref(event),
      },
    ];
  });

  const result = buildPlans({ mode, group, budget, origin, now, seed, venues, events, avoidIds });
  return NextResponse.json(result);
}
