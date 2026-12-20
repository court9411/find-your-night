import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { deriveType, mapPriceLevel, pickVenuePhoto, VenuePhotoRow } from "@/lib/venueMappers";
import { getHoursStatus, isOpenTonight, isVenueOpenNow, RegularHours } from "@/lib/venueHours";
import { capPerKey, cuisineKey } from "@/lib/cuisine";
import { haversineMiles } from "@/lib/geo";
import { Venue } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * "Eat & drink first" on the home feed: food/drink spots open right now.
 *
 * Read-only, no RPC. venue_category has no food/drink value (only
 * nightlife / daytime_outdoor / entertainment) and get_rail_venues can't
 * filter on Google `types`, so this selects on `types` directly. A proper
 * DB-side rail type would be the long-term home — flagged for the DB
 * session. Venues without stored hours are skipped: the feed never claims
 * a place is open when it doesn't know.
 */

const CINCINNATI_MARKET_ID = "25230814-dd6c-4694-b69f-feb41e118a3d";
const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 30;
const FETCH_CAP = 400;
/** "Eat & drink" variety: never more than this many of one cuisine. */
const MAX_PER_CUISINE = 2;

const EAT_DRINK_TYPES = ["restaurant", "bar_and_grill", "wine_bar", "cocktail_bar", "brewery", "meal_takeaway", "cafe", "bakery"];
// Google tags gas stations and grocery stores as "food" too; night clubs
// already lead the main feed.
const EXCLUDED_TYPES = new Set(["gas_station", "convenience_store", "grocery_or_supermarket", "supermarket", "lodging", "night_club", "liquor_store"]);

interface VenueRow {
  id: string;
  place_id: string | null;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  types: string[] | null;
  rating: number | null;
  review_count: number | null;
  price_level: number | null;
  vibe_tags: string[] | null;
  neighborhood: string | null;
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

  const { data, error } = await supabaseAdmin
    .from("venues")
    .select(
      "id, place_id, name, address, lat, lng, types, rating, review_count, price_level, vibe_tags, neighborhood, regular_hours, venue_photos(photo_url, attribution_name, attribution_uri, photo_source)"
    )
    .eq("market_id", CINCINNATI_MARKET_ID)
    .overlaps("types", EAT_DRINK_TYPES)
    .not("regular_hours", "is", null)
    .limit(FETCH_CAP);

  if (error) {
    console.error("eat-drink venues fetch error:", error);
    return NextResponse.json({ venues: [] });
  }

  const now = new Date();
  const here = lat != null && lng != null ? { lat, lng } : null;

  const candidates = ((data ?? []) as unknown as VenueRow[])
    .filter((v) => !(v.types ?? []).some((t) => EXCLUDED_TYPES.has(t)))
    .filter((v) => isVenueOpenNow(v.regular_hours, now) === true)
    // A tonight rail: a café that closes at 5 PM isn't "eat & drink first".
    .filter((v) => isOpenTonight(v.regular_hours, now) !== false)
    .map((v) => ({
      row: v,
      distanceMi: here && v.lat != null && v.lng != null ? haversineMiles(here, { lat: v.lat, lng: v.lng }) : null,
    }))
    // Closest first when we know where the user is; otherwise best-reviewed
    // (rating weighted by review volume so a 5.0 with 3 reviews doesn't lead).
    .sort((a, b) => {
      if (a.distanceMi != null && b.distanceMi != null) return a.distanceMi - b.distanceMi;
      return qualityScore(b.row) - qualityScore(a.row);
    });

  // Variety: at most 2 of one cuisine (see lib/cuisine), then the limit.
  const venues: Venue[] = capPerKey(candidates, ({ row }) => cuisineKey(row.types), MAX_PER_CUISINE)
    .slice(0, limit)
    .map(({ row, distanceMi }) => {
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
      };
    });

  return NextResponse.json({ venues });
}

function qualityScore(v: VenueRow): number {
  const rating = v.rating ?? 0;
  const reviews = v.review_count ?? 0;
  return rating * Math.log10(reviews + 10);
}
