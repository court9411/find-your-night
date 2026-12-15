import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isMissingTable } from "@/lib/eventReports";

export const dynamic = "force-dynamic";

// Admin-only: middleware gates /api/admin/* behind the admin session.

// GET: open reports, newest first, with the event they're about.
export async function GET() {
  const { data, error } = await supabaseAdmin
    .from("event_reports")
    .select("id, event_id, reason, details, status, created_at, reporter_user_id, event:pending_events(id, event_name, date, start_time, venue_name, status, image_url)")
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    if (isMissingTable(error)) return NextResponse.json({ reports: [], setupNeeded: true });
    console.error("admin reports fetch failed:", error);
    return NextResponse.json({ error: "Failed to load reports" }, { status: 500 });
  }
  return NextResponse.json({ reports: data ?? [], setupNeeded: false });
}

// PATCH { eventId, action }: "dismiss" closes the event's open reports;
// "hide" also takes the event off the site (status → rejected). Never deletes.
export async function PATCH(request: Request) {
  let body: { eventId?: unknown; action?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const eventId = typeof body.eventId === "string" ? body.eventId : null;
  const action = body.action === "hide" || body.action === "dismiss" ? body.action : null;
  if (!eventId || !action) return NextResponse.json({ error: "eventId and action are required" }, { status: 400 });

  if (action === "hide") {
    const { error } = await supabaseAdmin.from("pending_events").update({ status: "rejected" }).eq("id", eventId);
    if (error) {
      console.error("hide reported event failed:", error);
      return NextResponse.json({ error: "Couldn't hide the event" }, { status: 500 });
    }
  }

  const { error } = await supabaseAdmin
    .from("event_reports")
    .update({ status: action === "hide" ? "resolved" : "dismissed", resolved_at: new Date().toISOString() })
    .eq("event_id", eventId)
    .eq("status", "open");
  if (error) {
    console.error("close reports failed:", error);
    return NextResponse.json({ error: "Couldn't update the reports" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
