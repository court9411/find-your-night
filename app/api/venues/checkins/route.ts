import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

interface RpcRow {
  checkin_id: string;
  [key: string]: unknown;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const venueId = url.searchParams.get("venueId");
  const hoursBackRaw = Number(url.searchParams.get("hoursBack"));
  const hoursBack = Number.isFinite(hoursBackRaw) && hoursBackRaw > 0 ? hoursBackRaw : 2;

  if (!venueId) {
    return NextResponse.json({ error: "venueId is required" }, { status: 400 });
  }

  // Go through get_venue_checkins (security definer). It applies the "Scout"
  // display-name fallback server-side and returns is_scout, WITHOUT exposing
  // the underlying user_profiles row (no email, no home location). Don't
  // hand-roll a venue_checkins + user_profiles join here — that path dropped
  // is_scout (so the scout badge couldn't render) and duplicated the fallback.
  const [{ data, error }, { data: { user } }] = await Promise.all([
    supabaseAdmin.rpc("get_venue_checkins", { p_venue_id: venueId, p_hours_back: hoursBack }),
    createClient().auth.getUser(),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (data ?? []) as RpcRow[];
  if (rows.length === 0) return NextResponse.json({ checkins: [] });

  // get_venue_checkins doesn't skip reported-away (hidden) check-ins yet
  // (flagged for the DB session), and it doesn't say whose or which are
  // admin tests — read those flags here. user_id itself is never returned.
  const { data: flags, error: flagsError } = await supabaseAdmin
    .from("venue_checkins")
    .select("id, user_id, hidden, is_seed")
    .in(
      "id",
      rows.map((r) => r.checkin_id)
    );
  if (flagsError) return NextResponse.json({ error: flagsError.message }, { status: 500 });

  const byId = new Map((flags ?? []).map((f) => [f.id as string, f]));
  const checkins = rows
    .filter((r) => byId.get(r.checkin_id)?.hidden !== true)
    .map((r) => {
      const f = byId.get(r.checkin_id);
      return { ...r, is_mine: !!user && f?.user_id === user.id, is_seed: f?.is_seed === true };
    });

  return NextResponse.json({ checkins });
}
