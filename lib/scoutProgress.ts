import { nightOf } from "@/lib/checkinPoints";
import { getCincyDayAndMinutes } from "@/lib/cincyDate";

/**
 * Levels and badges on the You tab. Derived — like points (lib/checkinPoints)
 * there's no table behind them yet; everything is computed from the user's
 * check-ins and "How was it?" ratings, so it can't drift from what they did.
 */

export interface Level {
  name: string;
  minPoints: number;
}

export const LEVELS: Level[] = [
  { name: "Local", minPoints: 0 },
  { name: "Nightlife Scout", minPoints: 125 }, // 5 check-in nights
  { name: "City Legend", minPoints: 1000 }, // 40 check-in nights
];

export interface LevelProgress {
  level: Level;
  next: Level | null;
  points: number;
  /** 0..1 through the current level; 1 at the top level. */
  progress: number;
  pointsToNext: number | null;
}

export function levelFor(points: number): LevelProgress {
  const p = Math.max(0, Math.floor(points));
  let i = 0;
  while (i + 1 < LEVELS.length && p >= LEVELS[i + 1].minPoints) i++;
  const level = LEVELS[i];
  const next = LEVELS[i + 1] ?? null;
  if (!next) return { level, next: null, points: p, progress: 1, pointsToNext: null };
  const span = next.minPoints - level.minPoints;
  return { level, next, points: p, progress: (p - level.minPoints) / span, pointsToNext: next.minPoints - p };
}

// ---------------------------------------------------------------- badges

export interface BadgeInput {
  checkins: { venueId: string; createdAt: string; neighborhood: string | null }[];
  ratedNights: number;
  isFoundingScout: boolean;
}

export interface Badge {
  id: string;
  name: string;
  /** How to earn it — shown on locked badges. */
  how: string;
  earned: boolean;
  /** Only shown once earned (e.g. Founding Scout can't be earned anymore). */
  hiddenUntilEarned?: boolean;
}

const NIGHT_OWL_FROM_MIN = 60; // 1:00 AM
const NIGHT_OWL_TO_MIN = 4 * 60;

export function badgesFor({ checkins, ratedNights, isFoundingScout }: BadgeInput): Badge[] {
  const nightsByVenue = new Map<string, Set<string>>();
  const neighborhoods = new Set<string>();
  let nightOwl = false;
  for (const c of checkins) {
    const nights = nightsByVenue.get(c.venueId) ?? new Set<string>();
    nights.add(nightOf(c.createdAt));
    nightsByVenue.set(c.venueId, nights);
    if (c.neighborhood) neighborhoods.add(c.neighborhood.trim().toLowerCase());
    const { minutes } = getCincyDayAndMinutes(new Date(c.createdAt));
    if (minutes >= NIGHT_OWL_FROM_MIN && minutes < NIGHT_OWL_TO_MIN) nightOwl = true;
  }
  const regular = Array.from(nightsByVenue.values()).some((n) => n.size >= 3);

  const badges: Badge[] = [
    { id: "founding_scout", name: "Founding Scout", how: "One of the first scouts in Cincinnati", earned: isFoundingScout, hiddenUntilEarned: true },
    { id: "first_report", name: "First Report", how: "Check in somewhere for the first time", earned: checkins.length > 0 },
    { id: "night_owl", name: "Night Owl", how: "Check in after 1 AM", earned: nightOwl },
    { id: "regular", name: "Regular", how: "Check in at the same spot on 3 different nights", earned: regular },
    { id: "explorer", name: "Explorer", how: "Check in across 5 neighborhoods", earned: neighborhoods.size >= 5 },
    { id: "critic", name: "Critic", how: "Rate 5 nights out with “How was it?”", earned: ratedNights >= 5 },
  ];
  return badges.filter((b) => b.earned || !b.hiddenUntilEarned);
}
