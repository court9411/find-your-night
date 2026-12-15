import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { deriveType, mapPriceLevel, pickVenuePhoto, VenuePhotoRow } from "@/lib/venueMappers";
import { getHoursStatus, isVenueOpenNow, RegularHours } from "@/lib/venueHours";
import { haversineMiles } from "@/lib/geo";
import { DAYTIME_TYPES, DaytimeKind, daytimeKind, mixByKind } from "@/lib/daytimePicks";
import { Venue } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * "Daytime Picks" on the home feed (before 5 PM): a mix of museums,
 * galleries, parks, attractions, markets, bookshops — open right now.
 *
 * Read-only, no RPC — same approach as /api/home/eat-drink. The old source,
 * get_rail_venues('free', daytime_outdoor), ranks cheap food first (coffee,
 * then fast food), so the section was all cafés. A proper DB-side daytime
 * rail would be the long-term home — flagged for the DB session. Venues
 * without stored hours are skipped: the feed never claims a place is open
 * when it doesn't know.
 */

const CINCINNATI_MARKET_ID = "25230814-dd6c-4694-b69f-feb41e118a3d";
const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 20;
const FETCH_CAP = 600;
/** Rating points traded per mile of distance when ranking within a kind. */
const MILE_PENALTY = 0.12;
/** With a real location, nothing further than this. */
const MAX_MILES = 8;
// Almost no venue has review_count (11 of 626 on 2026-12-15), so a 5.0
// gallery with 4 reviews would outrank the Art Museum. Google's
// tourist_attraction tag is the best "well-known" signal we have.
const LANDMARK_BONUS = 0.6;
// Water play shows Google hours year-round but is shut in the cold months.
const SUMMER_ONLY = /\bspray ?grounds?\b|\bsplash\b|\bpool\b|\bwater ?park\b/i;
const VENUE_SELECT =
  "id, place_id, name, address, lat, lng, types, rating, price_level, vibe_tags, neighborhood, venue_category, regular_hours, venue_photos(photo_url, attribution_name, attribution_uri, photo_source)";

interface VenueRow {
  id: string;
  place_id: string | null;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  types: string[] | null;
  rating: number | null;
  price_level: number | null;
  vibe_tags: string[] | null;
  neighborhood: string | null;
  venue_category: string | null;
  regular_hours: RegularHours | null;
  venue_photos: VenuePhotoRow | VenuePhotoRow[] | null;
}

export async function POST(request: Request) {
  let body: { lat?: unknown; lng?: unknown; limit?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    // no body — defaults
  }
  const lat = typeof body.lat === "number" ? body.lat : null;
  const lng = typeof body.lng === "number" ? body.lng : null;
  const limit = typeof body.limit === "number" ? Math.min(Math.max(1, body.limit), MAX_LIMIT) : DEFAULT_LIMIT;

  // Open-hours venues of a daytime type, plus anything named "market"
  // (Google has no market type; Findlay-style markets are store/food).
  const base = () =>
    supabaseAdmin
      .from("venues")
      .select(VENUE_SELECT)
      .eq("market_id", CINCINNATI_MARKET_ID)
      .not("regular_hours", "is", null);
  const [{ data: byType, error }, { data: byName }] = await Promise.all([
    base().overlaps("types", DAYTIME_TYPES).limit(FETCH_CAP),
    base().ilike("name", "%market%").limit(50),
  ]);

  if (error) {
    console.error("daytime venues fetch error:", error);
    return NextResponse.json({ venues: [] });
  }

  const now = new Date();
  const here = lat != null && lng != null ? { lat, lng } : null;
  const rows = new Map<string, VenueRow>();
  for (const r of [...(byType ?? []), ...(byName ?? [])] as unknown as VenueRow[]) rows.set(r.id, r);

  const coldMonth = [10, 11, 0, 1, 2].includes(now.getMonth()); // Nov–Mar
  const candidates = Array.from(rows.values())
    .filter((row) => !(coldMonth && SUMMER_ONLY.test(row.name)))
    .map((row) => ({ row, kind: daytimeKind(row) }))
    .filter((c): c is { row: VenueRow; kind: DaytimeKind } => c.kind !== null)
    .filter(({ row }) => isVenueOpenNow(row.regular_hours, now) === true)
    .map((c) => {
      const distanceMi =
        here && c.row.lat != null && c.row.lng != null ? haversineMiles(here, { lat: c.row.lat, lng: c.row.lng }) : null;
      const landmark = (c.row.types ?? []).includes("tourist_attraction") ? LANDMARK_BONUS : 0;
      // Unrated places sit just under an average rating instead of vanishing.
      const score = (c.row.rating ?? 3.8) + landmark - (distanceMi ?? 0) * MILE_PENALTY;
      return { ...c, distanceMi, score };
    })
    .filter((c) => c.distanceMi == null || c.distanceMi <= MAX_MILES)
    .sort((a, b) => b.score - a.score);

  const venues: Venue[] = mixByKind(candidates, (c) => c.kind, limit).map(({ row, distanceMi }) => {
    const photo = pickVenuePhoto(row.venue_photos);
    return {
      id: row.id,
      placeId: row.place_id,
      name: row.name,
      type: deriveType(row.types),
      neighborhood: row.neighborhood || "",
      description: "",
      whyTonight: "",
      price: mapPriceLevel(row.price_level),
      priceLevel: row.price_level,
      tags: row.vibe_tags ?? [],
      address: row.address,
      lat: row.lat,
      lng: row.lng,
      imageUrl: photo?.photo_url ?? null,
      photoAttribution: photo ? { name: photo.attribution_name, uri: photo.attribution_uri } : null,
      isOpenNow: true,
      hoursStatus: getHoursStatus(row.regular_hours, now),
      distanceMi,
      venueCategory: row.venue_category,
    };
  });

  return NextResponse.json({ venues });
}
