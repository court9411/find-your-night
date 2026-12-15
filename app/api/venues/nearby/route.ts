import { NextResponse } from "next/server";
import { findNearestCheckinVenue } from "@/lib/checkinContext";

// "reasonable proximity" for the GPS check-in entry point — wide enough to
// tolerate phone GPS drift, tight enough that the confirmation card is
// almost always the venue the user is actually standing at.
const MAX_CANDIDATE_METERS = 400;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: "lat and lng are required" }, { status: 400 });
  }

  try {
    const venue = await findNearestCheckinVenue(lat, lng, MAX_CANDIDATE_METERS);
    return NextResponse.json({ venue });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Lookup failed" }, { status: 500 });
  }
}
