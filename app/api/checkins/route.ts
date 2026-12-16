import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { storeVisitPhoto } from "@/lib/visitPhotoStorage";
import { haversineMeters } from "@/lib/geo";
import { CROWD_LEVEL_OPTIONS, CrowdLevel } from "@/lib/checkin";
import { isAdminUser } from "@/lib/adminProfile";
import {
  CHECKIN_POINTS,
  CHECKIN_RADIUS_METERS,
  CHECKIN_UPDATE_COOLDOWN_MINUTES,
  CHECKINS_PER_HOUR,
  tonightStartInstant,
} from "@/lib/checkinPoints";

// Mirrors the RLS policy on venue_checkins (75 m proximity, one check-in per
// venue per user per 2 h, at most 6 per user per hour) so we can give a
// specific, friendly error instead of a raw policy violation. The real
// insert still goes through the user-scoped client so RLS enforces all of it
// for real (defense in depth).
//
// Seed check-ins (admins testing the map) take a separate path: verified
// is_admin server-side, inserted with the service role, marked is_seed and
// seeded_by so they can be purged later. They skip proximity and the limits
// and never earn points.

interface CheckInBody {
  venueId?: string;
  crowdLevel?: CrowdLevel | null;
  waitMinutes?: number | null;
  coverAmount?: number | null;
  musicTags?: string[];
  checkinLat?: number;
  checkinLng?: number;
  photo?: { base64: string; mimeType: string } | null;
  /** Admin-only test check-in. */
  seed?: boolean;
}

const minutesUntil = (fromIso: string, windowMinutes: number) =>
  Math.max(1, Math.ceil((new Date(fromIso).getTime() + windowMinutes * 60000 - Date.now()) / 60000));

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export async function POST(request: Request) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: CheckInBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  if (!body.venueId) return NextResponse.json({ error: "Missing venue" }, { status: 400 });
  if (body.crowdLevel && !CROWD_LEVEL_OPTIONS.some((o) => o.value === body.crowdLevel)) {
    return NextResponse.json({ error: "Invalid crowd level" }, { status: 400 });
  }

  const { data: venue, error: venueError } = await supabaseAdmin
    .from("venues")
    .select("id, lat, lng")
    .eq("id", body.venueId)
    .single();
  if (venueError || !venue) return NextResponse.json({ error: "Venue not found" }, { status: 404 });

  const hasCoords = Number.isFinite(body.checkinLat) && Number.isFinite(body.checkinLng);
  const fields = {
    venue_id: body.venueId,
    checkin_type: "scout",
    crowd_level: body.crowdLevel || null,
    wait_minutes: body.waitMinutes ?? null,
    cover_amount: body.coverAmount ?? null,
    music_tags: body.musicTags && body.musicTags.length > 0 ? body.musicTags : null,
    checkin_lat: hasCoords ? (body.checkinLat as number) : null,
    checkin_lng: hasCoords ? (body.checkinLng as number) : null,
  };

  // ── Admin seed path ──────────────────────────────────────────────────────
  if (body.seed === true) {
    if (!(await isAdminUser(user.id))) {
      return NextResponse.json({ error: "Test check-ins are admin-only." }, { status: 403 });
    }
    const photoUrl = body.photo ? await storeVisitPhoto(body.photo.base64, body.photo.mimeType) : null;
    const { error } = await supabaseAdmin.from("venue_checkins").insert({
      ...fields,
      user_id: user.id,
      photo_url: photoUrl,
      is_seed: true,
      seeded_by: user.id,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, seed: true, pointsAwarded: 0, crowdLevel: body.crowdLevel ?? null });
  }

  // ── Normal scout check-in ────────────────────────────────────────────────
  if (!hasCoords) return NextResponse.json({ error: "Missing location" }, { status: 400 });
  if (venue.lat == null || venue.lng == null) {
    return NextResponse.json({ error: "This spot can't take check-ins yet." }, { status: 400 });
  }

  const distance = haversineMeters(
    { lat: body.checkinLat as number, lng: body.checkinLng as number },
    { lat: venue.lat, lng: venue.lng }
  );
  if (distance > CHECKIN_RADIUS_METERS) {
    return NextResponse.json({ error: "You need to be at the venue to check in." }, { status: 403 });
  }

  const now = Date.now();
  const venueWindowStart = new Date(now - CHECKIN_UPDATE_COOLDOWN_MINUTES * 60000).toISOString();
  const hourStart = new Date(now - 60 * 60000).toISOString();

  const [{ data: recentHere }, { data: lastHour }, { data: earlierTonight }] = await Promise.all([
    supabaseAdmin
      .from("venue_checkins")
      .select("created_at")
      .eq("user_id", user.id)
      .eq("venue_id", body.venueId)
      .gt("created_at", venueWindowStart)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabaseAdmin
      .from("venue_checkins")
      .select("created_at")
      .eq("user_id", user.id)
      .gt("created_at", hourStart)
      .order("created_at", { ascending: true }),
    // Points: first real (non-seed) check-in at this venue tonight.
    supabaseAdmin
      .from("venue_checkins")
      .select("id")
      .eq("user_id", user.id)
      .eq("venue_id", body.venueId)
      .eq("is_seed", false)
      .gte("created_at", tonightStartInstant().toISOString())
      .limit(1)
      .maybeSingle(),
  ]);

  if (recentHere) {
    const wait = minutesUntil(recentHere.created_at as string, CHECKIN_UPDATE_COOLDOWN_MINUTES);
    return NextResponse.json(
      { error: `You already reported here — you can update in ${plural(wait, "min")}.`, retryInMinutes: wait },
      { status: 429 }
    );
  }

  const hourRows = (lastHour ?? []) as { created_at: string }[];
  if (hourRows.length >= CHECKINS_PER_HOUR) {
    // The cap frees up when the oldest of the last N check-ins ages past an hour.
    const oldestCounted = hourRows[hourRows.length - CHECKINS_PER_HOUR];
    const wait = minutesUntil(oldestCounted.created_at, 60);
    return NextResponse.json(
      {
        error: `That's ${CHECKINS_PER_HOUR} check-ins this hour — nice scouting! You can post again in ${plural(wait, "min")}.`,
        retryInMinutes: wait,
      },
      { status: 429 }
    );
  }

  const pointsAwarded = earlierTonight ? 0 : CHECKIN_POINTS;
  const photoUrl = body.photo ? await storeVisitPhoto(body.photo.base64, body.photo.mimeType) : null;

  const { error: insertError } = await supabase.from("venue_checkins").insert({
    ...fields,
    user_id: user.id,
    photo_url: photoUrl,
  });

  if (insertError) {
    const isRlsViolation = /row-level security/i.test(insertError.message);
    return NextResponse.json(
      {
        error: isRlsViolation
          ? "You need to be at the venue to check in, or you've checked in recently — try again in a bit."
          : insertError.message,
      },
      { status: isRlsViolation ? 403 : 500 }
    );
  }

  return NextResponse.json({ ok: true, pointsAwarded, crowdLevel: body.crowdLevel ?? null });
}
