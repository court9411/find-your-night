import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CHECKINABLE_VENUE_CATEGORIES, CrowdLevel, LIVE_REPORT_MAX_MINUTES, VenuePin } from "@/lib/checkin";
import { RegularHours } from "@/lib/venueHours";
import { getBusynessProvider } from "@/lib/busyness";

export const dynamic = "force-dynamic";

// Single-market app for now — same constant the other venue routes use.
const CINCINNATI_MARKET_ID = "25230814-dd6c-4694-b69f-feb41e118a3d";

interface RecentRow {
  venue_id: string;
  crowd_level: CrowdLevel | null;
  cover_amount: number | string | null;
  music_tags: string[] | null;
}

interface DensityRow {
  venue_id: string;
  last_checkin_at: string | null;
  // numeric — may arrive as a string from PostgREST
  live_score: number | string | null;
}

export async function GET() {
  const now = new Date();
  const [venuesRes, recentRes, densityRes] = await Promise.all([
    supabaseAdmin
      .from("venues")
      .select("id, name, neighborhood, lat, lng, regular_hours, venue_category, types")
      .in("venue_category", [...CHECKINABLE_VENUE_CATEGORIES])
      .not("lat", "is", null)
      .not("lng", "is", null),
    // Latest report per venue in the last 90 min, hidden reports skipped.
    supabaseAdmin.from("venue_checkins_recent").select("venue_id, crowd_level, cover_amount, music_tags"),
    // Freshness for "Updated X min ago" and live_score for the map glow.
    // Default window is 90 min and it skips hidden and admin-test (is_seed)
    // check-ins — no window passed, so the DB stays the one source of truth
    // for what "live" means.
    supabaseAdmin.rpc("get_venue_live_density", { p_market_id: CINCINNATI_MARKET_ID }),
  ]);

  if (venuesRes.error) return NextResponse.json({ error: venuesRes.error.message }, { status: 500 });
  if (recentRes.error) return NextResponse.json({ error: recentRes.error.message }, { status: 500 });
  if (densityRes.error) return NextResponse.json({ error: densityRes.error.message }, { status: 500 });

  const recentByVenue = new Map(((recentRes.data ?? []) as RecentRow[]).map((r) => [r.venue_id, r]));
  const lastCheckinByVenue = new Map(
    ((densityRes.data ?? []) as DensityRow[]).filter((d) => d.last_checkin_at).map((d) => [d.venue_id, d.last_checkin_at as string])
  );

  const liveScoreByVenue = new Map(
    ((densityRes.data ?? []) as DensityRow[]).map((d) => [d.venue_id, Number(d.live_score) || 0])
  );

  const minutesSince = (iso: string) => Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));

  const venues = venuesRes.data ?? [];

  // Live = a report inside the window. Everything else may get an estimate.
  const isLive = (id: string) => {
    const at = lastCheckinByVenue.get(id);
    return !!recentByVenue.get(id)?.crowd_level && !!at && minutesSince(at) <= LIVE_REPORT_MAX_MINUTES;
  };

  let estimates = new Map<string, NonNullable<VenuePin["estimate"]>>();
  try {
    estimates = await getBusynessProvider().estimate(
      venues
        .filter((v) => !isLive(v.id as string))
        .map((v) => ({
          id: v.id as string,
          venueCategory: (v.venue_category as string | null) ?? null,
          types: (v.types as string[] | null) ?? [],
          regularHours: (v.regular_hours as RegularHours | null) ?? null,
        })),
      now
    );
  } catch (err) {
    // An estimate source failing must never take the live map down.
    console.error("busyness provider failed:", err);
  }

  const pins: VenuePin[] = venues.map((v) => {
    const id = v.id as string;
    const live = isLive(id);
    const r = live ? recentByVenue.get(id) : undefined;
    const lastAt = live ? lastCheckinByVenue.get(id) : undefined;
    return {
      id,
      name: v.name as string,
      neighborhood: v.neighborhood as string | null,
      lat: v.lat as number,
      lng: v.lng as number,
      crowdLevel: r?.crowd_level ?? null,
      regularHours: (v.regular_hours as RegularHours | null) ?? null,
      minutesAgo: lastAt ? minutesSince(lastAt) : null,
      liveScore: live ? liveScoreByVenue.get(id) ?? 0 : 0,
      // numeric columns can arrive as strings from PostgREST
      coverAmount: r?.cover_amount != null ? Number(r.cover_amount) : null,
      musicTags: r?.music_tags ?? [],
      estimate: live ? null : estimates.get(id) ?? null,
    };
  });

  return NextResponse.json({ venues: pins });
}
