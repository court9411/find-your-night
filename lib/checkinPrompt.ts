import { getTonightDateString } from "@/lib/cincyDate";

/**
 * "Not tonight" memory for the "You're near X" prompt — per venue, per
 * night (4am rollover). Pure UI nicety, so device storage is fine here
 * (CLAUDE.md native-wrap rule only bars storage for things that matter).
 */
const KEY = "fyn:checkinPromptDismissed";

function read(): { night: string; venueIds: string[] } {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.night === getTonightDateString() && Array.isArray(parsed.venueIds)) return parsed;
    }
  } catch {}
  return { night: getTonightDateString(), venueIds: [] };
}

export function isPromptDismissed(venueId: string): boolean {
  return read().venueIds.includes(venueId);
}

export function dismissPrompt(venueId: string): void {
  const state = read();
  if (!state.venueIds.includes(venueId)) state.venueIds.push(venueId);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
}

export interface CheckinPromptData {
  venue: { id: string; name: string; neighborhood: string | null; place_id: string | null; distanceMeters: number } | null;
  myReport?: { crowdLevel: import("@/lib/checkin").CrowdLevel | null; createdAt: string } | null;
  canUpdateAt?: string | null;
  pointsAvailable?: boolean;
}

export interface CheckinPosted {
  venueId: string;
  crowdLevel: import("@/lib/checkin").CrowdLevel;
  pointsAwarded: number;
  coverAmount: number | null;
  musicTags: string[];
  /** Admin test check-in (is_seed). */
  seed?: boolean;
  /** Posted without an account (anonymous sign-in) — offer "Save your Scout progress". */
  anonymous?: boolean;
}

/** Toast after a check-in posts — same wording on the map and Tonight. */
export function checkinPostedToast(result: CheckinPosted): string {
  if (result.seed) return "Test check-in posted";
  return result.pointsAwarded > 0 ? `Check-in posted · +${result.pointsAwarded} pts` : "Report updated";
}
