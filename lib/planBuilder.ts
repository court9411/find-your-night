import { Coords, haversineMiles } from "@/lib/geo";
import { isVenueOpenNow, getHoursStatus, RegularHours } from "@/lib/venueHours";
import { addDaysToDateString, getCincyDateString, getCincyDayAndMinutes, getCincyWeekday } from "@/lib/cincyDate";
import { easternWallClockToInstant } from "@/lib/eventTiming";
import { formatClock } from "@/lib/happening";
import { closesLabelFromStatus, formatMiles, priceLevelLabel, shortCover } from "@/lib/feedFormat";
import { CrowdLevel, crowdLevelLabel, formatReportAge, LIVE_REPORT_MAX_MINUTES } from "@/lib/checkin";
import { FallbackHints } from "@/lib/fallbackImages";

/**
 * Plan My Night: turns the picker's 3 answers into three plans (Easy /
 * Big / Cheap & Fun), each a short timeline food → main → late. Pure — the
 * /api/plan route gathers candidates, this decides.
 *
 * Never empty: candidates go through a fallback ladder (widen radius →
 * loosen budget → relax vibe → trusted evergreen spots), stopping at the
 * first step that yields three full plans, and the result says which step
 * it landed on so the UI can tell the user what was widened.
 */

export type PlanMode = "night" | "day";
export type PlanGroup = "solo" | "2" | "3-5" | "6+";
export type PlanBudget = "cheap" | "mid" | "splurge" | "any";
export type PlanKind = "easy" | "big" | "cheap";
export type StopRole = "food" | "main" | "late";

/** Sent to rank_venues_for_user as session vibes; also the "strict vibe" filter. */
export const MODE_VIBES: Record<PlanMode, string[]> = {
  night: ["dancing", "hype", "cocktails", "live-music", "date-night", "late-night", "dj-nights", "karaoke", "comedy"],
  day: ["arts-culture", "casual", "family-friendly", "low-key", "outdoor"],
};

export interface PlanVenueInput {
  id: string;
  placeId: string | null;
  name: string;
  neighborhood: string | null;
  lat: number;
  lng: number;
  types: string[];
  category: string | null;
  priceLevel: number | null;
  vibeTags: string[];
  rating: number | null;
  whyTonight: string | null;
  regularHours: RegularHours | null;
  imageUrl: string | null;
  /** rank_venues_for_user match score (personalization, vibe, group, crowd); 0 if unranked. */
  score: number;
  crowd: { level: CrowdLevel; minutesAgo: number } | null;
  evergreen: boolean;
}

export interface PlanEventInput {
  id: string;
  name: string;
  venueId: string | null;
  venueName: string | null;
  neighborhood: string | null;
  lat: number;
  lng: number;
  start: string;
  end: string | null;
  price: string | null;
  vibeTags: string[];
  imageUrl: string | null;
  href: string;
}

export interface PlanStop {
  role: StopRole;
  roleLabel: string;
  time: string;
  timeLabel: string;
  kind: "venue" | "event";
  id: string;
  title: string;
  /** "Venue · Neighborhood" for events, neighborhood for venues. */
  place: string | null;
  href: string;
  save: { itemType: "venue" | "event"; itemId: string; scoringTargetId?: string } | null;
  imageUrl: string | null;
  hints: FallbackHints;
  cost: string | null;
  why: string;
  /** Distance from the previous stop (or from the user, for the first). */
  hop: string | null;
}

export interface Plan {
  kind: PlanKind;
  title: string;
  tagline: string;
  cost: string | null;
  stops: PlanStop[];
}

export interface PlanResult {
  plans: Plan[];
  /** "Tonight" / "Today" / "Tomorrow" / "Sat night". */
  when: string;
  notice: string | null;
  step: number;
}

export interface PlanInput {
  mode: PlanMode;
  group: PlanGroup | null;
  budget: PlanBudget;
  origin: Coords | null;
  now: Date;
  seed: number;
  venues: PlanVenueInput[];
  events: PlanEventInput[];
  /** Stop ids from the plan being shuffled away from — avoided, not banned. */
  avoidIds?: string[];
}

// ---------------------------------------------------------------- ladder

interface LadderStep {
  radius: number | null;
  budget: "strict" | "loose";
  vibe: "strict" | "relaxed";
  evergreen: boolean;
  /** Allow venues whose hours we don't know. */
  unknownHours: boolean;
}

const METRO_MILES = 25;

export const LADDER: LadderStep[] = [
  { radius: 2, budget: "strict", vibe: "strict", evergreen: false, unknownHours: false },
  { radius: 4, budget: "strict", vibe: "strict", evergreen: false, unknownHours: false },
  { radius: 8, budget: "strict", vibe: "strict", evergreen: false, unknownHours: false },
  { radius: METRO_MILES, budget: "strict", vibe: "strict", evergreen: false, unknownHours: false },
  { radius: METRO_MILES, budget: "loose", vibe: "strict", evergreen: false, unknownHours: false },
  { radius: METRO_MILES, budget: "loose", vibe: "relaxed", evergreen: false, unknownHours: true },
  { radius: null, budget: "loose", vibe: "relaxed", evergreen: true, unknownHours: true },
];

const FIRST_STEP_WITHOUT_LOCATION = 3;

export function ladderNotice(step: number, hasOrigin: boolean): string | null {
  switch (step) {
    case 0:
      return null;
    case 1:
      return "Not enough within 2 miles — here's what's 4 miles out.";
    case 2:
      return "Not enough within 4 miles — here's what's 8 miles out.";
    case 3:
      return hasOrigin
        ? "Not much within 8 miles — these spots are farther out."
        : "Turn on location for plans close to you.";
    case 4:
      return "Not enough in your budget — a few stops cost a bit more.";
    case 5:
      return "We loosened the vibe a little to fill out your night.";
    default:
      return "Slim pickings right now — here are trusted spots that are always a good time.";
  }
}

// ---------------------------------------------------------------- timing

const MIN = 60_000;
const HALF_HOUR = 30 * MIN;

function roundUpHalfHour(t: number): Date {
  return new Date(Math.ceil(t / HALF_HOUR) * HALF_HOUR);
}

export interface PlanSchedule {
  /** The night (or day) the plan is for, YYYY-MM-DD. */
  date: string;
  start: Date;
  when: string;
  /** Latest a late-night stop may start. */
  lateCap: Date;
}

/**
 * When the plan starts. Night: 7 PM if it's still daytime, now (rounded up
 * to the half hour) during the evening, and the coming evening if it's
 * already 1–4 AM. Day: 11 AM, or now through the afternoon, else tomorrow.
 */
export function planSchedule(mode: PlanMode, now: Date): PlanSchedule {
  const { minutes } = getCincyDayAndMinutes(now);
  const today = getCincyDateString(now);
  const soon = () => roundUpHalfHour(now.getTime() + 10 * MIN);

  if (mode === "night") {
    let date = today;
    let start: Date;
    let when = "Tonight";
    if (minutes < 60) {
      date = addDaysToDateString(today, -1);
      start = soon();
    } else if (minutes < 4 * 60) {
      start = easternWallClockToInstant(today, 19, 0);
      when = `${getCincyWeekday(now).slice(0, 3)} night`;
    } else if (minutes < 17 * 60) {
      start = easternWallClockToInstant(today, 19, 0);
    } else {
      start = soon();
    }
    return { date, start, when, lateCap: easternWallClockToInstant(addDaysToDateString(date, 1), 1, 30) };
  }

  let date = today;
  let start: Date;
  let when = "Today";
  if (minutes < 4 * 60) {
    start = easternWallClockToInstant(today, 11, 0);
    when = getCincyWeekday(now).slice(0, 3);
  } else if (minutes < 10 * 60 + 30) {
    start = easternWallClockToInstant(today, 11, 0);
  } else if (minutes < 17 * 60) {
    start = soon();
  } else {
    date = addDaysToDateString(today, 1);
    start = easternWallClockToInstant(date, 11, 0);
    when = "Tomorrow";
  }
  return { date, start, when, lateCap: easternWallClockToInstant(date, 20, 0) };
}

// ---------------------------------------------------------------- venue kinds

const EXCLUDED_TYPES = new Set(["gas_station", "convenience_store", "grocery_or_supermarket", "supermarket", "lodging", "liquor_store"]);
const NIGHT_FOOD_TYPES = ["restaurant", "bar_and_grill", "meal_takeaway"];
const DAY_FOOD_TYPES = [...NIGHT_FOOD_TYPES, "cafe", "bakery"];
const DRINK_TYPES = ["bar", "night_club", "cocktail_bar", "wine_bar", "pub", "brewery"];
const DAY_WIND_DOWN_TYPES = ["cafe", "bakery", "brewery", "wine_bar", "bar", "ice_cream_shop"];

const hasAny = (list: string[], wanted: string[]) => list.some((t) => wanted.includes(t));
const excluded = (v: PlanVenueInput) => v.types.some((t) => EXCLUDED_TYPES.has(t));

function isFood(v: PlanVenueInput, mode: PlanMode): boolean {
  if (excluded(v) || v.types.includes("night_club")) return false;
  return hasAny(v.types, mode === "night" ? NIGHT_FOOD_TYPES : DAY_FOOD_TYPES);
}

function isMainVenue(v: PlanVenueInput, mode: PlanMode): boolean {
  if (excluded(v)) return false;
  if (mode === "night") return v.category === "nightlife" || v.category === "entertainment";
  return (v.category === "daytime_outdoor" || v.category === "entertainment") && !isFood(v, "day");
}

function isLate(v: PlanVenueInput, mode: PlanMode): boolean {
  if (excluded(v)) return false;
  if (mode === "night") return hasAny(v.types, DRINK_TYPES) || v.category === "nightlife";
  return hasAny(v.types, DAY_WIND_DOWN_TYPES);
}

// ---------------------------------------------------------------- budget

const BUDGET_MAX_LEVEL: Record<PlanBudget, number> = { cheap: 1, mid: 2, splurge: 4, any: 4 };
const BUDGET_MAX_COVER: Record<PlanBudget, number> = { cheap: 15, mid: 40, splurge: Infinity, any: Infinity };

/** "Free" → 0, "$10 cover" → 10, "$10–$20" → 10; unknown → null. */
export function eventCost(price: string | null): number | null {
  if (!price) return null;
  if (/free/i.test(price)) return 0;
  const m = price.match(/\$\s?(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

// ---------------------------------------------------------------- scoring

const PLAN_TAGS: Record<PlanKind, string[]> = {
  easy: ["low-key", "date-night", "cocktails", "after-work", "neighborhood-bar", "casual", "patio", "outdoor-patio", "arts-culture"],
  big: ["hype", "dancing", "live-music", "dj-nights", "karaoke", "rooftop", "late-night", "comedy", "hip-hop", "loud-energy"],
  cheap: ["dive-bar", "sports", "sports-bar", "karaoke", "happy-hour", "taco", "casual", "social", "family-friendly"],
};

/** Distance penalty per mile from the previous stop — Easy hates driving around. */
const HOP_PENALTY: Record<PlanKind, number> = { easy: 6, big: 2.5, cheap: 4 };

const CROWD_BONUS: Record<PlanKind, Partial<Record<CrowdLevel, number>>> = {
  easy: { filling_up: 3, busy: 2, packed: -2 },
  big: { packed: 6, busy: 5, filling_up: 3 },
  cheap: { busy: 2, filling_up: 2 },
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const JITTER = 6;

function tagBonus(tags: string[], kind: PlanKind, per: number, cap: number): number {
  const n = tags.filter((t) => PLAN_TAGS[kind].includes(t)).length;
  return Math.min(cap, n * per);
}

function liveNear(crowd: PlanVenueInput["crowd"], at: Date, now: Date): PlanVenueInput["crowd"] {
  if (!crowd || crowd.minutesAgo > LIVE_REPORT_MAX_MINUTES) return null;
  // A report only says something about the stop if you'd be there soon.
  return at.getTime() - now.getTime() <= 60 * MIN ? crowd : null;
}

// ---------------------------------------------------------------- building

interface Ctx {
  input: PlanInput;
  step: LadderStep;
  schedule: PlanSchedule;
  rng: () => number;
  usedAcrossPlans: Set<string>;
  usedMains: Set<string>;
  avoid: Set<string>;
}

type Picked =
  | { kind: "venue"; v: PlanVenueInput; at: Date; leaveAt: Date }
  | { kind: "event"; e: PlanEventInput; at: Date; leaveAt: Date };

const pickedId = (p: Picked) => (p.kind === "venue" ? p.v.id : p.e.id);
const pickedCoords = (p: Picked): Coords => (p.kind === "venue" ? p.v : p.e);

function withinRadius(ctx: Ctx, c: Coords): boolean {
  const { origin } = ctx.input;
  if (!origin || ctx.step.radius == null) return true;
  return haversineMiles(origin, c) <= ctx.step.radius;
}

function venueBudgetOk(ctx: Ctx, v: PlanVenueInput, kind: PlanKind): boolean {
  if (v.priceLevel == null) return true;
  if (kind === "cheap" && v.priceLevel > 2) return false;
  if (ctx.step.budget === "loose") return true;
  return v.priceLevel <= BUDGET_MAX_LEVEL[ctx.input.budget];
}

function eventBudgetOk(ctx: Ctx, e: PlanEventInput, kind: PlanKind): boolean {
  const cost = eventCost(e.price);
  if (cost == null) return true;
  if (kind === "cheap" && cost > 20) return false;
  if (ctx.step.budget === "loose") return true;
  return cost <= BUDGET_MAX_COVER[ctx.input.budget];
}

/** Open at arrival and still open an hour later. Unknown hours only when the step allows. */
function openFor(ctx: Ctx, v: PlanVenueInput, at: Date, allowUnknown = false): boolean {
  const a = isVenueOpenNow(v.regularHours, at);
  if (a === null) return ctx.step.unknownHours || allowUnknown;
  return a && isVenueOpenNow(v.regularHours, new Date(at.getTime() + 60 * MIN)) === true;
}

function vibeOk(ctx: Ctx, v: { vibeTags: string[] }): boolean {
  if (ctx.step.vibe === "relaxed") return true;
  return v.vibeTags.some((t) => MODE_VIBES[ctx.input.mode].includes(t));
}

function evergreenOk(ctx: Ctx, v: PlanVenueInput): boolean {
  return !ctx.step.evergreen || v.evergreen;
}

function venueScore(ctx: Ctx, v: PlanVenueInput, kind: PlanKind, anchor: Coords | null, at: Date): number {
  let s = v.score;
  if (anchor) s -= haversineMiles(anchor, v) * HOP_PENALTY[kind];
  s += tagBonus(v.vibeTags, kind, kind === "big" ? 5 : 4, kind === "big" ? 10 : 8);
  const live = liveNear(v.crowd, at, ctx.input.now);
  if (live) s += CROWD_BONUS[kind][live.level] ?? 0;
  if (kind === "cheap") {
    if (v.priceLevel === 1) s += 6;
    else if (v.priceLevel === 2) s -= 2;
  }
  if (kind === "big" && v.types.includes("night_club")) s += 4;
  if (kind === "easy" && v.vibeTags.some((t) => t === "hype" || t === "dancing")) s -= 3;
  if (ctx.input.budget === "splurge" && kind !== "cheap" && (v.priceLevel ?? 0) >= 3) s += 3;
  if (v.evergreen && ctx.step.evergreen) s += 5;
  if (ctx.usedAcrossPlans.has(v.id)) s -= 30;
  if (ctx.avoid.has(v.id)) s -= 12;
  return s + ctx.rng() * JITTER;
}

function bestScored<T>(items: T[], score: (t: T) => number): { item: T; score: number } | null {
  let top: { item: T; score: number } | null = null;
  for (const item of items) {
    const s = score(item);
    if (!top || s > top.score) top = { item, score: s };
  }
  return top;
}

const best = <T,>(items: T[], score: (t: T) => number): T | null => bestScored(items, score)?.item ?? null;

const FOOD_MINUTES = 90;
const EVENT_BONUS: Record<PlanKind, number> = { big: 20, cheap: 8, easy: 2 };
const MAIN_MINUTES = 120;

function pickFood(ctx: Ctx, kind: PlanKind, at: Date, taken: Set<string>): Picked | null {
  const { mode, venues, origin } = ctx.input;
  const pool = venues.filter(
    (v) =>
      !taken.has(v.id) &&
      isFood(v, mode) &&
      withinRadius(ctx, v) &&
      venueBudgetOk(ctx, v, kind) &&
      evergreenOk(ctx, v) &&
      openFor(ctx, v, at)
  );
  const v = best(pool, (c) => venueScore(ctx, c, kind, origin, at));
  return v ? { kind: "venue", v, at, leaveAt: new Date(at.getTime() + FOOD_MINUTES * MIN) } : null;
}

function pickMain(ctx: Ctx, kind: PlanKind, at: Date, anchor: Coords | null, taken: Set<string>): Picked | null {
  const { mode, venues, events, now } = ctx.input;
  const free = (id: string) => !taken.has(id) && !ctx.usedMains.has(id);

  // Events: already going at `at`, or starting within 3 hours of it.
  const eventPool = events.filter((e) => {
    if (!free(e.id) || !withinRadius(ctx, e) || !eventBudgetOk(ctx, e, kind)) return false;
    if (ctx.step.vibe === "strict" && kind === "easy" && e.vibeTags.some((t) => t === "hype" || t === "dancing")) return false;
    const start = new Date(e.start).getTime();
    const end = e.end ? new Date(e.end).getTime() : start + 180 * MIN;
    return start <= at.getTime() + 180 * MIN && end >= at.getTime() + 45 * MIN && end > now.getTime();
  });
  const venuePool = venues.filter(
    (v) =>
      free(v.id) &&
      isMainVenue(v, mode) &&
      withinRadius(ctx, v) &&
      venueBudgetOk(ctx, v, kind) &&
      vibeOk(ctx, v) &&
      evergreenOk(ctx, v) &&
      // Parks and trails rarely list hours; daytime outdoor is fine without them.
      openFor(ctx, v, at, mode === "day" && v.category === "daytime_outdoor")
  );

  // Events are scored against the best venue on offer, so tonight's lineup
  // leads the Big Night and competes evenly elsewhere.
  const ref = venuePool.reduce((m, v) => Math.max(m, v.score), 0);
  const eventScore = (e: PlanEventInput) => {
    let s = ref + EVENT_BONUS[kind];
    if (anchor) s -= haversineMiles(anchor, e) * HOP_PENALTY[kind];
    const cost = eventCost(e.price);
    if (kind === "cheap") s += cost === 0 ? 10 : cost != null && cost <= 10 ? 5 : 0;
    s += tagBonus(e.vibeTags, kind, 3, 6);
    // Waiting around for a late start is worse than walking in.
    const wait = (new Date(e.start).getTime() - at.getTime()) / MIN;
    if (wait > 60) s -= (wait - 60) / 20;
    if (ctx.usedAcrossPlans.has(e.id)) s -= 20;
    if (ctx.avoid.has(e.id)) s -= 12;
    return s + ctx.rng() * JITTER;
  };

  const topEvent = bestScored(eventPool, eventScore);
  const topVenue = bestScored(venuePool, (c) => venueScore(ctx, c, kind, anchor, at) + 4);
  if (topEvent && (!topVenue || topEvent.score >= topVenue.score)) {
    const e = topEvent.item;
    const start = new Date(e.start);
    const arrive = start.getTime() > at.getTime() ? start : at;
    const end = e.end ? new Date(e.end) : null;
    const stay = end ? Math.min(240, Math.max(90, (end.getTime() - arrive.getTime()) / MIN)) : MAIN_MINUTES;
    return { kind: "event", e, at: arrive, leaveAt: new Date(arrive.getTime() + stay * MIN) };
  }
  if (!topVenue) return null;
  return { kind: "venue", v: topVenue.item, at, leaveAt: new Date(at.getTime() + MAIN_MINUTES * MIN) };
}

function pickLate(ctx: Ctx, kind: PlanKind, at: Date, anchor: Coords | null, taken: Set<string>): Picked | null {
  if (at.getTime() > ctx.schedule.lateCap.getTime()) return null;
  const { mode, venues } = ctx.input;
  const pool = venues.filter(
    (v) =>
      !taken.has(v.id) &&
      isLate(v, mode) &&
      withinRadius(ctx, v) &&
      venueBudgetOk(ctx, v, kind) &&
      (mode === "day" || vibeOk(ctx, v) || v.types.includes("night_club") || v.types.includes("bar")) &&
      evergreenOk(ctx, v) &&
      openFor(ctx, v, at)
  );
  const v = best(pool, (c) => venueScore(ctx, c, kind, anchor, at));
  return v ? { kind: "venue", v, at, leaveAt: new Date(at.getTime() + 90 * MIN) } : null;
}

interface Built {
  kind: PlanKind;
  stops: { p: Picked; role: StopRole }[];
  main: Picked | null;
}

function buildOne(ctx: Ctx, kind: PlanKind): Built {
  const taken = new Set<string>();
  const stops: Built["stops"] = [];
  let t = ctx.schedule.start;
  // No dinner if the plan starts at 11 PM or later — straight to the main.
  const startHour = getCincyDayAndMinutes(t).minutes / 60;
  const lateStart = ctx.input.mode === "night" && (startHour >= 23 || startHour < 4);

  const food = lateStart ? null : pickFood(ctx, kind, t, taken);
  if (food) {
    stops.push({ p: food, role: "food" });
    taken.add(pickedId(food));
    t = food.leaveAt;
  }
  const anchor = food ? pickedCoords(food) : ctx.input.origin;
  const main = pickMain(ctx, kind, t, anchor, taken);
  if (main) {
    stops.push({ p: main, role: "main" });
    taken.add(pickedId(main));
    t = main.leaveAt;
  }
  const late = pickLate(ctx, kind, t, main ? pickedCoords(main) : anchor, taken);
  if (late) stops.push({ p: late, role: "late" });
  return { kind, stops, main };
}

// ---------------------------------------------------------------- display

const PLAN_META: Record<PlanMode, Record<PlanKind, { title: string; tagline: string }>> = {
  night: {
    easy: { title: "Easy Night", tagline: "Low effort, close together" },
    big: { title: "Big Night", tagline: "Go out and go all in" },
    cheap: { title: "Cheap & Fun", tagline: "A good time on a small tab" },
  },
  day: {
    easy: { title: "Easy Day", tagline: "Low effort, close together" },
    big: { title: "Big Day", tagline: "Make a day of it" },
    cheap: { title: "Cheap & Fun", tagline: "A good time on a small tab" },
  },
};

function roleLabel(role: StopRole, mode: PlanMode, at: Date): string {
  const h = getCincyDayAndMinutes(at).minutes / 60;
  if (role === "main") return "Main event";
  if (mode === "night") {
    if (role === "food") return h >= 22 || h < 4 ? "Late bite" : "Dinner";
    return "Late night";
  }
  if (role === "food") return h < 11.5 ? "Brunch" : "Lunch";
  return "Wind down";
}

/** "0.3 mi · 6 min walk" / "3.1 mi · ~12 min drive" / "Next door". */
export function hopLabel(mi: number): string {
  if (mi < 0.1) return "Next door";
  if (mi <= 0.8) return `${formatMiles(mi)} · ${Math.max(2, Math.round(mi * 20))} min walk`;
  return `${formatMiles(mi)} · ~${Math.round(mi * 2.5 + 4)} min drive`;
}

const pretty = (tag: string) => tag.replace(/[-_]/g, " ");

function joinTags(tags: string[]): string {
  const t = tags.slice(0, 2).map(pretty);
  return t.length === 2 ? `${t[0]} and ${t[1]}` : t[0];
}

function whyFor(ctx: Ctx, p: Picked, role: StopRole, kind: PlanKind, hopMi: number | null): string {
  const { now, mode } = ctx.input;
  if (p.kind === "event") {
    const cost = eventCost(p.e.price);
    const day = mode === "night" ? "tonight's" : "today's";
    if (cost === 0) return `Free entry — on ${day} lineup`;
    if (p.e.start && new Date(p.e.start).getTime() > now.getTime()) {
      return `On ${day} lineup — starts ${formatClock(new Date(p.e.start))}`;
    }
    return `On ${day} lineup and already going`;
  }

  const v = p.v;
  const live = liveNear(v.crowd, p.at, now);
  if (live) return `${crowdLevelLabel(live.level)} right now — a scout reported it ${formatReportAge(live.minutesAgo)}`;

  if (role === "late") {
    const closes = closesLabelFromStatus(getHoursStatus(v.regularHours, p.at));
    const near = hopMi != null && hopMi <= 0.5 ? `, ${formatMiles(hopMi)} from your last stop` : "";
    if (closes && closes.startsWith("Open till")) return `${closes}${near} — keeps the ${mode === "night" ? "night" : "day"} going`;
    if (near) return `Close by${near}`;
  }

  if (v.whyTonight && v.whyTonight.length <= 90) return v.whyTonight;

  const planTags = v.vibeTags.filter((t) => PLAN_TAGS[kind].includes(t));
  if (kind === "cheap" && v.priceLevel === 1) return "$ — easy on the wallet";
  if (role === "food") {
    if (v.rating != null && v.rating >= 4.6) return `Rated ${v.rating.toFixed(1)} — a strong start`;
    return mode === "night" ? "Good food to start the night" : "Fuel up before the main event";
  }
  if (planTags.length > 0) return `Known for ${joinTags(planTags)}`;
  const modeTags = v.vibeTags.filter((t) => MODE_VIBES[mode].includes(t));
  if (modeTags.length > 0) return `Known for ${joinTags(modeTags)}`;
  if (v.category === "entertainment") return "Something to do, not just somewhere to sit";
  if (v.evergreen) return "A trusted spot that's always a good time";
  return v.rating != null && v.rating >= 4.5 ? `Rated ${v.rating.toFixed(1)} by people who've been` : "A solid stop for this plan";
}

function toStop(ctx: Ctx, p: Picked, role: StopRole, kind: PlanKind, prev: Coords | null, isFirst: boolean): PlanStop {
  const here = pickedCoords(p);
  const hopMi = prev ? haversineMiles(prev, here) : null;
  const hop = hopMi == null ? null : isFirst ? `${formatMiles(hopMi)} from you` : hopLabel(hopMi);
  const base = {
    role,
    roleLabel: roleLabel(role, ctx.input.mode, p.at),
    time: p.at.toISOString(),
    timeLabel: formatClock(p.at),
    why: whyFor(ctx, p, role, kind, isFirst ? null : hopMi),
    hop,
  };
  if (p.kind === "event") {
    const e = p.e;
    return {
      ...base,
      kind: "event",
      id: e.id,
      title: e.name,
      place: [e.venueName, e.neighborhood].filter(Boolean).join(" · ") || null,
      href: e.href,
      save: { itemType: "event", itemId: e.id },
      imageUrl: e.imageUrl,
      hints: { kind: "event", tags: e.vibeTags },
      cost: shortCover(e.price),
    };
  }
  const v = p.v;
  return {
    ...base,
    kind: "venue",
    id: v.id,
    title: v.name,
    place: v.neighborhood || null,
    href: `/venue/${v.id}`,
    save: v.placeId ? { itemType: "venue", itemId: v.placeId, scoringTargetId: v.id } : null,
    imageUrl: v.imageUrl,
    hints: { kind: "venue", types: v.types, venueCategory: v.category, tags: v.vibeTags },
    cost: priceLevelLabel(v.priceLevel),
  };
}

/** "$$ · $10 cover" — the priciest known venue level plus any event cover. */
function planCost(picked: Picked[]): string | null {
  const levels = picked.flatMap((p) => (p.kind === "venue" && p.v.priceLevel != null ? [p.v.priceLevel] : []));
  const level = levels.length ? priceLevelLabel(Math.max(...levels)) : null;
  const cover = picked.flatMap((p) => (p.kind === "event" ? [shortCover(p.e.price)] : [])).find(Boolean) ?? null;
  const coverText = cover ? (/^\$?\d/.test(cover) ? `${cover} cover` : cover) : null;
  return [level, coverText].filter(Boolean).join(" · ") || null;
}

const KINDS: PlanKind[] = ["big", "easy", "cheap"];
const DISPLAY_ORDER: PlanKind[] = ["easy", "big", "cheap"];

interface Attempt {
  step: number;
  built: Built[];
}

function attempt(input: PlanInput, stepIndex: number, schedule: PlanSchedule): Attempt {
  const ctx: Ctx = {
    input,
    step: LADDER[stepIndex],
    schedule,
    rng: mulberry32(input.seed * 7919 + stepIndex),
    usedAcrossPlans: new Set(),
    usedMains: new Set(),
    avoid: new Set(input.avoidIds ?? []),
  };
  // Big picks first so it gets first claim on tonight's events.
  const built = KINDS.map((kind) => {
    const b = buildOne(ctx, kind);
    if (b.main) ctx.usedMains.add(pickedId(b.main));
    b.stops.forEach(({ p }) => ctx.usedAcrossPlans.add(pickedId(p)));
    return b;
  });
  return { step: stepIndex, built };
}

const complete = (a: Attempt) => a.built.every((b) => b.main && b.stops.length >= 2);
const stopCount = (a: Attempt) => a.built.reduce((n, b) => n + (b.main ? b.stops.length : 0), 0);

export function buildPlans(input: PlanInput): PlanResult {
  const schedule = planSchedule(input.mode, input.now);
  const first = input.origin ? 0 : FIRST_STEP_WITHOUT_LOCATION;

  let chosen: Attempt | null = null;
  let fallback: Attempt | null = null;
  for (let i = first; i < LADDER.length; i++) {
    const a = attempt(input, i, schedule);
    if (complete(a)) {
      chosen = a;
      break;
    }
    if (!fallback || stopCount(a) > stopCount(fallback)) fallback = a;
  }
  const result = chosen ?? fallback!;

  // Re-derive display context for the winning step (whyFor reads it).
  const ctx: Ctx = {
    input,
    step: LADDER[result.step],
    schedule,
    rng: () => 0,
    usedAcrossPlans: new Set(),
    usedMains: new Set(),
    avoid: new Set(),
  };

  const plans: Plan[] = DISPLAY_ORDER.map((kind) => result.built.find((b) => b.kind === kind)!)
    .filter((b) => b.main)
    .map(({ kind, stops: picked }) => {
      let prev: Coords | null = input.origin;
      const stops = picked.map(({ p, role }, i) => {
        const stop = toStop(ctx, p, role, kind, prev, i === 0);
        prev = pickedCoords(p);
        return stop;
      });
      return { kind, ...PLAN_META[input.mode][kind], cost: planCost(picked.map(({ p }) => p)), stops };
    });

  return {
    plans,
    when: schedule.when,
    notice: plans.length > 0 ? ladderNotice(result.step, !!input.origin) : null,
    step: result.step,
  };
}
