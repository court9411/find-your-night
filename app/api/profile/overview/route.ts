import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEventInstants, isEventOver, isWithinFollowUpWindow } from "@/lib/eventTiming";
import { getEffectiveDate, formatRecurrenceBadge, RecurrenceFrequency } from "@/lib/recurrence";
import { addDaysToDateString, getTonightDateString } from "@/lib/cincyDate";
import { formatEventWhen } from "@/lib/happening";
import { pointsForCheckins } from "@/lib/checkinPoints";
import { badgesFor } from "@/lib/scoutProgress";
import type { GoingItem, NightHistoryItem, ProfileOverview, SavedSpot } from "@/lib/profileData";
import type { PendingVisit, VisitRating } from "@/lib/visitSurvey";
import { canonicalVenueRow, VENUE_EMBED } from "@/lib/canonicalVenue";

const MAX_HOW_WAS_IT = 3;
const MAX_HISTORY = 10;

interface SavedEventRow {
  id: string;
  event_name: string;
  date: string;
  start_time: string | null;
  end_time: string | null;
  venue_name: string | null;
  venue_id: string | null;
  neighborhood: string | null;
  image_url: string | null;
  status: string;
  vibe_tags: string[] | null;
  is_recurring: boolean | null;
  recurrence_frequency: RecurrenceFrequency | null;
  recurrence_days: string[] | null;
  recurrence_end_date: string | null;
}

type One<T> = T | T[] | null;
const firstOf = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v);

/**
 * Everything the signed-in You tab needs, in one call. Points, level and
 * badges are derived from check-ins and ratings — no points/badges tables
 * yet (DB items), so they can never drift from what the user actually did.
 */
export async function GET() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [eventsRes, venuesRes, visitsRes, checkinsRes, profileRes] = await Promise.all([
    supabaseAdmin
      .from("user_event_interactions")
      .select(
        `created_at, pending_events ( id, event_name, date, start_time, end_time, venue_name, venue_id, neighborhood, image_url, status, vibe_tags, is_recurring, recurrence_frequency, recurrence_days, recurrence_end_date, ${VENUE_EMBED} )`
      )
      .eq("user_id", user.id)
      .eq("interaction_type", "saved"),
    supabaseAdmin
      .from("user_venue_interactions")
      .select("created_at, place_id, venues ( id, name, neighborhood, venue_category, types )")
      .eq("user_id", user.id)
      .eq("interaction_type", "saved")
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("venue_visits")
      .select("id, event_id, attended, rating, created_at, venues ( name ), pending_events ( event_name, date, venue_name )")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("venue_checkins")
      .select("venue_id, created_at, venues ( neighborhood )")
      .eq("user_id", user.id)
      .eq("checkin_type", "scout")
      .eq("is_seed", false),
    supabaseAdmin.from("user_profiles").select("is_scout").eq("id", user.id).maybeSingle(),
  ]);

  const failed = [eventsRes, venuesRes, visitsRes, checkinsRes, profileRes].find((r) => r.error);
  if (failed?.error) return NextResponse.json({ error: failed.error.message }, { status: 500 });

  const now = new Date();
  const today = getTonightDateString(now);

  // ---- visits / history
  const visits = (visitsRes.data ?? []) as unknown as {
    id: string;
    event_id: string | null;
    attended: boolean | null;
    rating: number | null;
    created_at: string;
    venues: One<{ name: string }>;
    pending_events: One<{ event_name: string; date: string; venue_name: string | null }>;
  }[];
  const answeredEventIds = new Set(visits.map((v) => v.event_id).filter(Boolean) as string[]);
  const attended = visits.filter((v) => v.attended);
  const ratedNights = attended.filter((v) => v.rating != null).length;
  const history: NightHistoryItem[] = attended.slice(0, MAX_HISTORY).map((v) => {
    const venue = firstOf(v.venues);
    const event = firstOf(v.pending_events);
    return {
      id: v.id,
      venueName: event?.event_name ?? venue?.name ?? event?.venue_name ?? "A night out",
      rating: (v.rating as VisitRating | null) ?? null,
      date: event?.date ?? v.created_at.slice(0, 10),
    };
  });

  // ---- saved events → going / how was it
  const going: { item: GoingItem; sortKey: number }[] = [];
  const howWasIt: PendingVisit[] = [];
  for (const row of (eventsRes.data ?? []) as unknown as { pending_events: One<SavedEventRow> }[]) {
    const raw = firstOf(row.pending_events);
    if (!raw) continue;
    const ev = canonicalVenueRow(raw);
    const timing = (date: string) => ({ date, start_time: ev.start_time, end_time: ev.end_time });

    if (ev.is_recurring) {
      // A saved weekly night is a standing plan: always show the next real
      // occurrence, never ask "How was it?" about a stale anchor date.
      if (ev.status !== "approved") continue;
      let next = getEffectiveDate(ev, today);
      if (next && isEventOver(timing(next), now)) next = getEffectiveDate(ev, addDaysToDateString(next, 1));
      if (!next) continue;
      going.push(toGoing(ev, next, now));
      continue;
    }

    if (!isEventOver(timing(ev.date), now)) {
      if (ev.status === "approved") going.push(toGoing(ev, ev.date, now));
      continue;
    }
    // "How was it?" only within 48h of the event ending — same window as
    // the feed's "Did you make it out?" card (lib/eventTiming).
    if ((ev.status === "approved" || ev.status === "expired") && isWithinFollowUpWindow(timing(ev.date), now) && !answeredEventIds.has(ev.id)) {
      howWasIt.push({
        id: ev.id,
        event_name: ev.event_name,
        date: ev.date,
        start_time: ev.start_time,
        end_time: ev.end_time,
        venue_name: ev.venue_name ?? "",
        venue_id: ev.venue_id,
        neighborhood: ev.neighborhood,
        image_url: ev.image_url,
      });
    }
  }
  going.sort((a, b) => a.sortKey - b.sortKey);
  howWasIt.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  // ---- saved spots
  const savedSpots: SavedSpot[] = [];
  for (const row of (venuesRes.data ?? []) as unknown as {
    place_id: string;
    venues: One<{ id: string; name: string; neighborhood: string | null; venue_category: string | null; types: string[] | null }>;
  }[]) {
    const v = firstOf(row.venues);
    if (!v) continue;
    savedSpots.push({ venueId: v.id, placeId: row.place_id, name: v.name, neighborhood: v.neighborhood, venueCategory: v.venue_category, types: v.types });
  }

  // ---- points & badges
  const checkins = (checkinsRes.data ?? []) as unknown as { venue_id: string; created_at: string; venues: One<{ neighborhood: string | null }> }[];
  const points = pointsForCheckins(checkins);
  const badges = badgesFor({
    checkins: checkins.map((c) => ({ venueId: c.venue_id, createdAt: c.created_at, neighborhood: firstOf(c.venues)?.neighborhood ?? null })),
    ratedNights,
    isFoundingScout: !!(profileRes.data as { is_scout?: boolean } | null)?.is_scout,
  });

  const body: ProfileOverview = {
    points,
    checkinCount: checkins.length,
    ratedNights,
    badges,
    going: going.map((g) => g.item),
    howWasIt: howWasIt.slice(0, MAX_HOW_WAS_IT),
    savedSpots,
    history,
  };
  return NextResponse.json(body);
}

function toGoing(ev: SavedEventRow, date: string, now: Date): { item: GoingItem; sortKey: number } {
  const { start, end } = getEventInstants({ date, start_time: ev.start_time, end_time: ev.end_time });
  const venueName = ev.venue_name && ev.venue_name.trim() !== ev.event_name.trim() ? ev.venue_name : null;
  return {
    item: {
      id: ev.id,
      name: ev.event_name,
      when: formatEventWhen(start, end, date, now),
      recurrence: formatRecurrenceBadge(ev),
      venueName,
      venueId: ev.venue_id,
      neighborhood: ev.neighborhood,
      imageUrl: ev.image_url,
      vibeTags: ev.vibe_tags ?? [],
    },
    sortKey: start?.getTime() ?? Date.parse(`${date}T23:59:00Z`),
  };
}
