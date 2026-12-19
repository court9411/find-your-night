import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendEventApprovedEmail } from "@/lib/sendEventApprovedEmail";
import { parseTimeToHourMinute } from "@/lib/eventTiming";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const dynamic = "force-dynamic";

// GET: List events, with the linked venue and the DB's needs-venue queue
// (events_needing_venue: unlinked, pending/approved, not private).
export async function GET() {
  try {
    const [{ data, error }, needs] = await Promise.all([
      supabaseAdmin
        .from("pending_events")
        .select("*, venue:venues(id, name, neighborhood, address)")
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: false }),
      supabaseAdmin.from("events_needing_venue").select("id"),
    ]);

    if (error) {
      throw error;
    }
    if (needs.error) {
      console.error("events_needing_venue error:", needs.error);
    }

    return NextResponse.json({
      events: data,
      needsVenueIds: (needs.data ?? []).map((r: { id: string }) => r.id),
    });
  } catch (error) {
    console.error("Get pending events error:", error);
    return NextResponse.json(
      { error: "Failed to load pending events" },
      { status: 500 }
    );
  }
}

// PATCH: Update status, order, featured pin, category, vibe tags, or fix the
// event's details (name, date, times, linked venue). Setting or clearing
// venue_id is final — the DB trigger never overrides it, and a new venue_id
// moves the event's lat/lng to that venue.
export async function PATCH(request: Request) {
  try {
    const { id, status, display_order, featured, category, vibe_tags, event_name, date, start_time, end_time, venue_id } =
      await request.json();

    if (!id) {
      return NextResponse.json(
        { error: "Event ID is required" },
        { status: 400 }
      );
    }

    if (status !== undefined && !["approved", "rejected"].includes(status)) {
      return NextResponse.json(
        { error: "Invalid status" },
        { status: 400 }
      );
    }

    const update: Record<string, unknown> = {};
    if (status !== undefined) update.status = status;
    if (display_order !== undefined) update.display_order = display_order;
    if (featured !== undefined) update.featured = featured;
    if (category !== undefined) update.category = category;
    if (vibe_tags !== undefined) update.vibe_tags = vibe_tags;

    if (event_name !== undefined) {
      const name = typeof event_name === "string" ? event_name.trim() : "";
      if (!name) return NextResponse.json({ error: "Event name can't be empty" }, { status: 400 });
      update.event_name = name;
    }
    if (date !== undefined) {
      if (typeof date !== "string" || !DATE.test(date)) {
        return NextResponse.json({ error: "Date must be YYYY-MM-DD" }, { status: 400 });
      }
      update.date = date;
    }
    if (start_time !== undefined) {
      if (typeof start_time !== "string" || !parseTimeToHourMinute(start_time)) {
        return NextResponse.json({ error: "Start time isn't a valid time" }, { status: 400 });
      }
      update.start_time = start_time;
    }
    if (end_time !== undefined) {
      if (end_time !== null && (typeof end_time !== "string" || !parseTimeToHourMinute(end_time))) {
        return NextResponse.json({ error: "End time isn't a valid time" }, { status: 400 });
      }
      update.end_time = end_time;
    }
    if (venue_id !== undefined) {
      if (venue_id !== null && (typeof venue_id !== "string" || !UUID.test(venue_id))) {
        return NextResponse.json({ error: "Invalid venue" }, { status: 400 });
      }
      update.venue_id = venue_id;
    }

    if (Object.keys(update).length === 0) {
      return NextResponse.json(
        { error: "No fields to update" },
        { status: 400 }
      );
    }

    let previousStatus: string | undefined;
    if (status === "approved") {
      const { data: existing } = await supabaseAdmin
        .from("pending_events")
        .select("status")
        .eq("id", id)
        .single();
      previousStatus = existing?.status;
    }

    const { data: updated, error } = await supabaseAdmin
      .from("pending_events")
      .update(update)
      .eq("id", id)
      .select("id, event_name, submitter_email")
      .single();

    if (error) {
      throw error;
    }

    if (status === "approved" && previousStatus !== "approved" && updated?.submitter_email) {
      await sendEventApprovedEmail(updated.submitter_email, updated.event_name, updated.id);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Update pending event error:", error);
    return NextResponse.json(
      { error: "Failed to update event" },
      { status: 500 }
    );
  }
}

// DELETE: Remove event
export async function DELETE(request: Request) {
  try {
    const { id } = await request.json();

    if (!id) {
      return NextResponse.json(
        { error: "Event ID is required" },
        { status: 400 }
      );
    }

    const { error } = await supabaseAdmin
      .from("pending_events")
      .delete()
      .eq("id", id);

    if (error) {
      throw error;
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete pending event error:", error);
    return NextResponse.json(
      { error: "Failed to delete event" },
      { status: 500 }
    );
  }
}
