import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isCheckinReportReason } from "@/lib/checkinReports";
import { isAccountUser } from "@/lib/authUser";

/**
 * POST { checkinId, reason } — report someone's check-in for moderation.
 * Inserted with the user-scoped client so RLS enforces the rules (reporter
 * is you, not your own check-in); the unique (checkin_id, reporter_id)
 * constraint makes a repeat report a no-op.
 */
export async function POST(request: Request) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // Anonymous check-in users can't report (RLS blocks them too).
  if (!isAccountUser(user)) return NextResponse.json({ error: "Sign in to report a check-in." }, { status: 401 });

  let body: { checkinId?: unknown; reason?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  if (typeof body.checkinId !== "string" || !body.checkinId) {
    return NextResponse.json({ error: "checkinId is required" }, { status: 400 });
  }
  if (!isCheckinReportReason(body.reason)) {
    return NextResponse.json({ error: "Pick a reason" }, { status: 400 });
  }

  const { error } = await supabase
    .from("checkin_reports")
    .insert({ checkin_id: body.checkinId, reporter_id: user.id, reason: body.reason });

  if (error) {
    // Already reported this one — treat as success, nothing new to record.
    if (error.code === "23505") return NextResponse.json({ ok: true, alreadyReported: true });
    if (/row-level security/i.test(error.message)) {
      return NextResponse.json({ error: "You can't report your own check-in." }, { status: 403 });
    }
    if (error.code === "23503") return NextResponse.json({ error: "That check-in no longer exists." }, { status: 404 });
    console.error("checkin report insert failed:", error);
    return NextResponse.json({ error: "Couldn't send the report. Try again." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
