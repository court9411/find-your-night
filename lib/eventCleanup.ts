import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getTonightDateString } from "@/lib/cincyDate";

// Returns "today" as YYYY-MM-DD, matching the `date` column's format.
// Anchored to Cincinnati's clock and held on last night's date until 4am —
// a plain UTC date rolls over around 7-8pm Eastern, which made the delete
// below wipe out events on the very night they were happening.
export function todayDateString(): string {
  return getTonightDateString();
}

// Permanently removes non-recurring pending_events whose night has passed.
// Recurring templates are excluded: their `date` is just the original
// anchor and is routinely in the past while the series is still live.
export async function deleteExpiredEvents(): Promise<void> {
  const { error } = await supabaseAdmin
    .from("pending_events")
    .delete()
    .lt("date", todayDateString())
    .or("is_recurring.is.null,is_recurring.eq.false");

  if (error) {
    console.error("Failed to delete expired events:", error);
  }
}
