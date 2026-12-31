import { getTonightDateString } from "@/lib/cincyDate";
import { MIN_SECTION_ITEMS } from "@/lib/happening";
import { PromoterEvent } from "@/lib/promoterEvent";

/** "Best bets for NYE" on Tonight: hand-picked events, Dec 30–31 2026 only. */
export const NYE_DATE = "2026-12-31";
const SHOW_ON_NIGHTS = ["2026-12-30", NYE_DATE];

interface NyePick {
  id: string;
  label: string;
  line: string;
}

export interface NyePickRow extends NyePick {
  event: PromoterEvent;
}

export const NYE_PICKS: NyePick[] = [
  {
    id: "ffc3840b-a4f3-4907-9b2b-195fdb5446a1",
    label: "Free concert",
    line: "Mike Posner + Brody Jenner at The Banks, before the game",
  },
  {
    id: "5d251dc6-bd46-4062-93a4-053480b5978c",
    label: "Fireworks",
    line: "Free. Fireworks at 7:30 and midnight",
  },
  {
    id: "8c5c3815-8ff4-4a3a-9ce9-4d8bb8b44a66",
    label: "Bengals + party",
    line: "Watch party, DJs, free before 10 PM with RSVP",
  },
  {
    id: "d996ccb4-302e-4e2d-860e-eff196012cf6",
    label: "No cover",
    line: "DJ from 9:30 and a free champagne toast at midnight",
  },
];

/** True on the nights of Dec 30 and 31 (nights roll over at 4 AM). */
export function isNyePicksWindow(now: Date = new Date()): boolean {
  return SHOW_ON_NIGHTS.includes(getTonightDateString(now));
}

/**
 * The picks the lineup route returned for NYE, in pick order. A pick it left
 * out (unapproved, finished) is skipped; fewer than 2 left → none at all.
 */
export function matchNyePicks(events: PromoterEvent[]): NyePickRow[] {
  const rows = NYE_PICKS.flatMap((pick) => {
    const event = events.find((e) => e.id === pick.id && e.date === NYE_DATE);
    return event ? [{ ...pick, event }] : [];
  });
  return rows.length >= MIN_SECTION_ITEMS ? rows : [];
}
