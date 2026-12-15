import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

/**
 * Daily: flips past approved events to status = 'expired' by calling the
 * existing DB function expire_past_events() (owned by the DB session —
 * this route only schedules it; there's no pg_cron on the project).
 * Never deletes anything. Scheduled in vercel.json for ~4–5am ET, after
 * the night-out rollover, so last night's events expire and tonight's don't.
 *
 * The feed also filters ended events in-app (isEventOver), so this is the
 * belt to that suspenders: it keeps stale rows out of every query.
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin.rpc("expire_past_events");
  if (error) {
    console.error("expire-events cron error:", error);
    return NextResponse.json({ error: "Expire failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, expired: data ?? 0 });
}
