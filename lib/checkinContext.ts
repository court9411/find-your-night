import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { haversineMeters } from "@/lib/geo";
import { CHECKINABLE_VENUE_CATEGORIES, CrowdLevel, NearbyVenue } from "@/lib/checkin";
import { CHECKIN_UPDATE_COOLDOWN_MINUTES, tonightStartInstant } from "@/lib/checkinPoints";
import { isAdminUser } from "@/lib/adminProfile";

/**
 * Server-only helpers behind the check-in prompt and sheet. Read-only.
 */

/** Nearest check-in-able venue within maxMeters of a point, or null. */
export async function findNearestCheckinVenue(lat: number, lng: number, maxMeters: number): Promise<NearbyVenue | null> {
  const latDelta = maxMeters / 111320;
  const lngDelta = maxMeters / (111320 * Math.cos((lat * Math.PI) / 180) || 1);

  const { data, error } = await supabaseAdmin
    .from("venues")
    .select("id, name, neighborhood, place_id, lat, lng")
    .in("venue_category", [...CHECKINABLE_VENUE_CATEGORIES])
    .not("lat", "is", null)
    .not("lng", "is", null)
    .gte("lat", lat - latDelta)
    .lte("lat", lat + latDelta)
    .gte("lng", lng - lngDelta)
    .lte("lng", lng + lngDelta);

  if (error) throw new Error(error.message);

  const candidates: NearbyVenue[] = (data ?? [])
    .map((v) => ({
      id: v.id as string,
      name: v.name as string,
      neighborhood: v.neighborhood as string | null,
      place_id: v.place_id as string | null,
      distanceMeters: haversineMeters({ lat, lng }, { lat: v.lat as number, lng: v.lng as number }),
    }))
    .filter((v) => v.distanceMeters <= maxMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters);

  return candidates[0] ?? null;
}

export interface CheckinContext {
  /** The signed-in user's latest report at this venue tonight. */
  myReport: { crowdLevel: CrowdLevel | null; createdAt: string } | null;
  /** When the user may post again (server cooldown); null = now. */
  canUpdateAt: string | null;
  /** True when a check-in now would earn points (none here yet tonight). */
  pointsAvailable: boolean;
  /** Latest report here tonight by anyone — prefills cover/line/music. */
  lastReport: { coverAmount: number | null; waitMinutes: number | null; musicTags: string[] } | null;
  /** user_profiles.is_admin — shows the seed/test check-in toggle. Server-checked again on post. */
  isAdmin: boolean;
}

export async function getCheckinContext(venueId: string, userId: string | null, now: Date = new Date()): Promise<CheckinContext> {
  const since = tonightStartInstant(now).toISOString();

  const [mine, anyone, isAdmin] = await Promise.all([
    userId
      ? supabaseAdmin
          .from("venue_checkins")
          .select("crowd_level, created_at")
          .eq("user_id", userId)
          .eq("venue_id", venueId)
          // Admin test check-ins don't count as "my report" or use up points.
          .eq("is_seed", false)
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabaseAdmin
      .from("venue_checkins")
      .select("cover_amount, wait_minutes, music_tags")
      .eq("venue_id", venueId)
      .eq("hidden", false)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    isAdminUser(userId),
  ]);

  const my = mine.data as { crowd_level: CrowdLevel | null; created_at: string } | null;
  const last = anyone.data as { cover_amount: number | string | null; wait_minutes: number | null; music_tags: string[] | null } | null;

  let canUpdateAt: string | null = null;
  if (my) {
    const at = new Date(my.created_at).getTime() + CHECKIN_UPDATE_COOLDOWN_MINUTES * 60000;
    if (at > now.getTime()) canUpdateAt = new Date(at).toISOString();
  }

  return {
    myReport: my ? { crowdLevel: my.crowd_level, createdAt: my.created_at } : null,
    canUpdateAt,
    pointsAvailable: !my,
    lastReport: last
      ? {
          coverAmount: last.cover_amount != null ? Number(last.cover_amount) : null,
          waitMinutes: last.wait_minutes,
          musicTags: last.music_tags ?? [],
        }
      : null,
    isAdmin,
  };
}
