import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { runPlacesRefresh } from "@/lib/placesRefresh";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily cron that refreshes every venue whose Places data is older than 7
 * days — i.e. each venue is re-fetched weekly, spread across the week so
 * one invocation stays inside the 60 s function limit (~630 venues / 7 ≈ 90
 * a day; the time budget stops early and the rest roll to tomorrow).
 * Google's terms limit how long Places content may be cached; this keeps
 * photos, hours and business status within a week of live.
 */
export async function GET(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const apiKey = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!apiKey) return NextResponse.json({ error: "GOOGLE_MAPS_SERVER_KEY is not set" }, { status: 500 });

  try {
    const summary = await runPlacesRefresh({
      supabase: supabaseAdmin,
      apiKey,
      timeBudgetMs: 45_000,
      delayMs: 100,
    });
    // The full noRealPlaceId rows aren't useful in a cron log — count only.
    const { noRealPlaceId, ...rest } = summary;
    return NextResponse.json({ ok: true, ...rest, noRealPlaceId: noRealPlaceId.length });
  } catch (err) {
    console.error("places-refresh cron error:", err);
    return NextResponse.json({ error: "Refresh failed" }, { status: 500 });
  }
}
