import { getTonightDateString } from "@/lib/cincyDate";

// Returns "today" as YYYY-MM-DD, matching the `date` column's format.
// Anchored to Cincinnati's clock and held on last night's date until 4am —
// a plain UTC date rolls over around 7-8pm Eastern.
//
// Expiry is handled DB-side: expire_past_events() sets status = 'expired'.
// Events are never deleted from here — saved events, Night History, likes
// and visit surveys all reference them.
export function todayDateString(): string {
  return getTonightDateString();
}
