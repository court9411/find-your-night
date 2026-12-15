import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { findNearestCheckinVenue, getCheckinContext } from "@/lib/checkinContext";

/**
 * GET ?lat=&lng= — the "You're near X — how is it?" card. A venue within
 * PROMPT_RADIUS_METERS (tighter than the 400m GPS-match search, looser than
 * the 75m check-in radius to tolerate GPS drift), plus my report/points
 * state there tonight. { venue: null } when nothing's close.
 */
const PROMPT_RADIUS_METERS = 150;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: "lat and lng are required" }, { status: 400 });
  }

  try {
    const venue = await findNearestCheckinVenue(lat, lng, PROMPT_RADIUS_METERS);
    if (!venue) return NextResponse.json({ venue: null });

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const context = await getCheckinContext(venue.id, user?.id ?? null);
    return NextResponse.json({ venue, ...context });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Lookup failed" }, { status: 500 });
  }
}
