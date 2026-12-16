import { CrowdLevel } from "@/lib/checkin";
import { getCincyDayAndMinutes } from "@/lib/cincyDate";
import { RegularHours, isVenueOpenNow } from "@/lib/venueHours";

/**
 * Estimated busyness — the fallback for venues with no live check-in.
 *
 * Trust rule: an estimate is NEVER a report. It carries no crowd color,
 * renders as a ghost/dashed pin, and always reads "Usually … around now".
 * It only exists when there's no fresh (≤90 min) check-in.
 *
 * Built behind BusynessProvider so a real foot-traffic source (BestTime.app)
 * can replace the heuristic without touching the map: implement estimate()
 * server-side (API key stays on the server) and return it from
 * getBusynessProvider().
 */

export interface BusynessVenue {
  id: string;
  venueCategory: string | null;
  types: string[];
  regularHours: RegularHours | null;
}

export interface BusynessEstimate {
  /** Same four levels as check-ins so the filter chips can include estimates. */
  level: CrowdLevel;
  source: "heuristic" | "besttime";
}

export interface BusynessProvider {
  readonly source: BusynessEstimate["source"];
  /** Venue id → estimate. Venues it can't estimate are simply absent. */
  estimate(venues: BusynessVenue[], at: Date): Promise<Map<string, BusynessEstimate>>;
}

type Kind = "club" | "bar" | "entertainment";

function kindOf(v: BusynessVenue): Kind {
  if (v.types.includes("night_club")) return "club";
  if (v.types.includes("bar") || v.venueCategory === "nightlife") return "bar";
  return "entertainment";
}

const H = (h: number, m = 0) => h * 60 + m;

/**
 * Typical crowd for a kind of venue at a local day/time. Nights run past
 * midnight, so 0:00–4:00 counts as the previous evening (minutes 1440+).
 * Deliberately conservative: only clubs at weekend peak ever estimate
 * "packed"; outside 4 PM–2:30 AM there's no estimate at all.
 */
export function typicalLevel(kind: Kind, day: number, minutes: number): CrowdLevel | null {
  let night = day;
  let m = minutes;
  if (minutes < H(4)) {
    night = (day + 6) % 7;
    m = minutes + H(24);
  }
  if (m < H(16) || m > H(26, 30)) return null;

  const weekend = night === 5 || night === 6; // Fri, Sat nights
  const thursday = night === 4;

  if (kind === "club") {
    if (weekend) {
      if (m < H(22, 30)) return "empty";
      if (m < H(23, 30)) return "filling_up";
      if (m < H(25, 30)) return "packed";
      return "busy";
    }
    if (thursday) {
      if (m < H(22, 30)) return "empty";
      if (m < H(23, 30)) return "filling_up";
      if (m < H(25, 30)) return "busy";
      return "filling_up";
    }
    return m >= H(23) && m < H(25) ? "filling_up" : "empty";
  }

  if (kind === "bar") {
    if (weekend) {
      if (m < H(18)) return "filling_up";
      if (m < H(25)) return "busy";
      return "filling_up";
    }
    if (thursday) {
      if (m < H(20)) return "filling_up";
      if (m < H(24)) return "busy";
      return "filling_up";
    }
    return m < H(22) ? "filling_up" : "empty";
  }

  // entertainment: comedy, bowling, venues — early-evening peaks
  if (weekend) {
    if (m < H(19)) return "filling_up";
    if (m < H(23)) return "busy";
    return "empty";
  }
  return m >= H(18) && m < H(22) ? "filling_up" : "empty";
}

/** Day of week + time of night + venue category. No external data. */
export const heuristicBusynessProvider: BusynessProvider = {
  source: "heuristic",
  async estimate(venues, at) {
    const { day, minutes } = getCincyDayAndMinutes(at);
    const out = new Map<string, BusynessEstimate>();
    for (const v of venues) {
      // Known closed → no "usually busy" on a dark building.
      if (isVenueOpenNow(v.regularHours, at) === false) continue;
      const level = typicalLevel(kindOf(v), day, minutes);
      if (level) out.set(v.id, { level, source: "heuristic" });
    }
    return out;
  },
};

/** The active provider. Swap in a BestTime provider here when it exists. */
export function getBusynessProvider(): BusynessProvider {
  return heuristicBusynessProvider;
}
