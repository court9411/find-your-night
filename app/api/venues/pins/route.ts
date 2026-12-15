import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CHECKINABLE_VENUE_CATEGORIES, CrowdLevel, VenuePin } from "@/lib/checkin";
import { RegularHours } from "@/lib/venueHours";

export const dynamic = "force-dynamic";

export async function GET() {
  const [{ data: venues, error: venuesError }, { data: recent, error: recentError }] = await Promise.all([
    supabaseAdmin
      .from("venues")
      .select("id, name, neighborhood, lat, lng, regular_hours")
      .in("venue_category", [...CHECKINABLE_VENUE_CATEGORIES])
      .not("lat", "is", null)
      .not("lng", "is", null),
    // venue_checkins_recent already limits to reports from the last 90 min.
    supabaseAdmin.from("venue_checkins_recent").select("venue_id, crowd_level, minutes_ago, cover_amount, music_tags"),
  ]);

  if (venuesError) return NextResponse.json({ error: venuesError.message }, { status: 500 });
  if (recentError) return NextResponse.json({ error: recentError.message }, { status: 500 });

  interface RecentRow {
    venue_id: string;
    crowd_level: CrowdLevel | null;
    minutes_ago: number | string | null;
    cover_amount: number | string | null;
    music_tags: string[] | null;
  }
  const recentByVenue = new Map<string, RecentRow>(((recent ?? []) as RecentRow[]).map((r) => [r.venue_id, r]));

  const pins: VenuePin[] = (venues ?? []).map((v) => {
    const r = recentByVenue.get(v.id as string);
    return {
      id: v.id as string,
      name: v.name as string,
      neighborhood: v.neighborhood as string | null,
      lat: v.lat as number,
      lng: v.lng as number,
      crowdLevel: r?.crowd_level ?? null,
      regularHours: (v.regular_hours as RegularHours | null) ?? null,
      // numeric columns can arrive as strings from PostgREST
      minutesAgo: r?.minutes_ago != null ? Math.max(0, Math.round(Number(r.minutes_ago))) : null,
      coverAmount: r?.cover_amount != null ? Number(r.cover_amount) : null,
      musicTags: r?.music_tags ?? [],
    };
  });

  return NextResponse.json({ venues: pins });
}
