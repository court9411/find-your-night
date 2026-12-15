import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { createClient } from "@/lib/supabase/server";
import { isMissingTable, isReportReason, REPORT_DETAILS_MAX, REPORTS_PER_HOUR } from "@/lib/eventReports";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST { reason, details?, anonId? } — flag a public event for review in
 * /admin. Signed-in or anonymous (anon id), one open report per reporter
 * per event, REPORTS_PER_HOUR per reporter. Writes via the service role;
 * event_reports has no public policies.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) return NextResponse.json({ error: "Event not found" }, { status: 404 });

  let body: { reason?: unknown; details?: unknown; anonId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!isReportReason(body.reason)) return NextResponse.json({ error: "Pick a reason" }, { status: 400 });
  const details = typeof body.details === "string" ? body.details.trim().slice(0, REPORT_DETAILS_MAX) || null : null;

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user?.id ?? null;
  const anonId = !userId && typeof body.anonId === "string" ? body.anonId.slice(0, 100) : null;
  if (!userId && !anonId) return NextResponse.json({ error: "Couldn't identify this device" }, { status: 400 });

  const { data: event } = await supabaseAdmin
    .from("pending_events")
    .select("id")
    .eq("id", params.id)
    .eq("status", "approved")
    .maybeSingle();
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });

  /** This reporter's reports — on this event while still open, or anywhere since `since`. */
  async function countMine(opts: { eventId?: string; since?: string }) {
    let q = supabaseAdmin.from("event_reports").select("id", { count: "exact", head: true });
    q = userId ? q.eq("reporter_user_id", userId) : q.eq("reporter_anon_id", anonId as string);
    if (opts.eventId) q = q.eq("event_id", opts.eventId).eq("status", "open");
    if (opts.since) q = q.gte("created_at", opts.since);
    return q;
  }

  // Same person reporting the same event again → already on file.
  const existing = await countMine({ eventId: params.id });
  if (isMissingTable(existing.error)) {
    return NextResponse.json({ error: "Reporting isn't switched on yet." }, { status: 503 });
  }
  if ((existing.count ?? 0) > 0) return NextResponse.json({ ok: true, duplicate: true });

  const recent = await countMine({ since: new Date(Date.now() - 60 * 60 * 1000).toISOString() });
  if ((recent.count ?? 0) >= REPORTS_PER_HOUR) {
    return NextResponse.json({ error: "Too many reports — try again later." }, { status: 429 });
  }

  const { error } = await supabaseAdmin.from("event_reports").insert({
    event_id: params.id,
    reporter_user_id: userId,
    reporter_anon_id: anonId,
    reason: body.reason,
    details,
  });
  if (error) {
    if (isMissingTable(error)) return NextResponse.json({ error: "Reporting isn't switched on yet." }, { status: 503 });
    console.error("event report insert failed:", error);
    return NextResponse.json({ error: "Couldn't send the report." }, { status: 500 });
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
