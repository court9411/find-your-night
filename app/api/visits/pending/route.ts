import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isWithinFollowUpWindow } from "@/lib/eventTiming";
import { PendingVisit } from "@/lib/visitSurvey";
import { canonicalVenueRow, VENUE_EMBED } from "@/lib/canonicalVenue";

interface SavedEventJoinRow {
  event_id: string;
  pending_events: PendingVisit | null;
}

/**
 * Returns the single most relevant "Did you go?" prompt for the current
 * user: the most recently passed saved event with no venue_visits row yet,
 * and only within 48h of the event ending (isWithinFollowUpWindow) — a
 * months-old "Did you make it out Jul 31?" is noise, not a follow-up.
 * Venue-only saves (no event, no date) never trigger this — only date-bound
 * saved events do.
 */
export async function GET() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ visit: null });

  const now = new Date();

  const { data: saved, error } = await supabaseAdmin
    .from("user_event_interactions")
    .select(`
      event_id,
      pending_events (
        id, event_name, date, start_time, end_time, venue_name, venue_id, neighborhood, image_url, ${VENUE_EMBED}
      )
    `)
    .eq("user_id", user.id)
    .eq("interaction_type", "saved");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // "Passed" is the shared isEventOver check (inside isWithinFollowUpWindow) —
  // real end_time when the promoter set one, otherwise the same 4am-rollover
  // heuristic used everywhere else, so this can't disagree with the feed.
  const passed = ((saved ?? []) as unknown as SavedEventJoinRow[])
    .map((row) => (row.pending_events ? canonicalVenueRow(row.pending_events) : null))
    .filter((ev): ev is PendingVisit => !!ev && isWithinFollowUpWindow(ev, now))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  if (passed.length === 0) return NextResponse.json({ visit: null });

  const eventIds = passed.map((ev) => ev.id);
  const { data: existingVisits, error: visitsError } = await supabaseAdmin
    .from("venue_visits")
    .select("event_id")
    .eq("user_id", user.id)
    .in("event_id", eventIds);

  if (visitsError) return NextResponse.json({ error: visitsError.message }, { status: 500 });

  const answeredIds = new Set((existingVisits ?? []).map((v) => v.event_id));
  const next = passed.find((ev) => !answeredIds.has(ev.id));

  return NextResponse.json({ visit: next ?? null });
}
