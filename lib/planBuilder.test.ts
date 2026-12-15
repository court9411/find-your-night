import { describe, it, expect } from "vitest";
import { buildPlans, eventCost, hopLabel, planSchedule, PlanEventInput, PlanInput, PlanVenueInput } from "@/lib/planBuilder";

const ORIGIN = { lat: 39.1075, lng: -84.5145 };
// ~0.0145° latitude ≈ 1 mile
const north = (miles: number) => ({ lat: ORIGIN.lat + miles * 0.0145, lng: ORIGIN.lng });

// Open 11 AM – 2 AM every day.
const LATE_HOURS = {
  periods: Array.from({ length: 7 }, (_, d) => ({
    open: { day: d, hour: 11, minute: 0 },
    close: { day: (d + 1) % 7, hour: 2, minute: 0 },
  })),
};

let n = 0;
function venue(over: Partial<PlanVenueInput> & { miles?: number } = {}): PlanVenueInput {
  const { miles = 0.5, ...rest } = over;
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    placeId: `place-${n}`,
    name: `Venue ${n}`,
    neighborhood: "OTR",
    ...north(miles + n * 0.001),
    types: ["bar"],
    category: "nightlife",
    priceLevel: 2,
    vibeTags: ["cocktails"],
    rating: 4.5,
    whyTonight: null,
    regularHours: LATE_HOURS,
    imageUrl: null,
    score: 10,
    crowd: null,
    evergreen: false,
    ...rest,
  };
}

function cityPool(miles: number, over: Partial<PlanVenueInput> = {}): PlanVenueInput[] {
  return [
    ...Array.from({ length: 5 }, () => venue({ miles, types: ["restaurant"], vibeTags: ["date-night"], ...over })),
    ...Array.from({ length: 5 }, () => venue({ miles, types: ["bar"], vibeTags: ["cocktails"], ...over })),
    ...Array.from({ length: 5 }, () => venue({ miles, types: ["night_club"], vibeTags: ["dancing", "hype"], ...over })),
  ];
}

// Friday Dec 11 2026, 3 PM Eastern (EST = UTC-5)
const FRI_3PM = new Date("2026-12-11T20:00:00Z");

function input(over: Partial<PlanInput> = {}): PlanInput {
  return {
    mode: "night",
    group: "2",
    budget: "any",
    origin: ORIGIN,
    now: FRI_3PM,
    seed: 1,
    venues: cityPool(0.5),
    events: [],
    ...over,
  };
}

describe("planSchedule", () => {
  it("plans tonight from 7 PM during the day", () => {
    const s = planSchedule("night", FRI_3PM);
    expect(s.when).toBe("Tonight");
    expect(s.start.toISOString()).toBe("2026-12-12T00:00:00.000Z");
  });
  it("starts at the next half hour in the evening", () => {
    const s = planSchedule("night", new Date("2026-12-12T02:05:00Z")); // 9:05 PM
    expect(s.start.toISOString()).toBe("2026-12-12T02:30:00.000Z");
  });
  it("after 1 AM plans the coming evening", () => {
    const s = planSchedule("night", new Date("2026-12-12T08:00:00Z")); // Sat 3 AM
    expect(s.when).toBe("Sat night");
    expect(s.start.toISOString()).toBe("2026-12-13T00:00:00.000Z");
  });
  it("day mode after 5 PM plans tomorrow", () => {
    expect(planSchedule("day", new Date("2026-12-12T00:00:00Z")).when).toBe("Tomorrow");
  });
});

describe("buildPlans", () => {
  it("returns three full plans when the neighborhood has enough", () => {
    const r = buildPlans(input());
    expect(r.plans.map((p) => p.kind)).toEqual(["easy", "big", "cheap"]);
    expect(r.step).toBe(0);
    expect(r.notice).toBeNull();
    for (const p of r.plans) {
      expect(p.stops.map((s) => s.role)).toEqual(["food", "main", "late"]);
      for (const s of p.stops) expect(s.why.length).toBeGreaterThan(0);
    }
  });

  it("never repeats a main stop across plans", () => {
    const mains = buildPlans(input()).plans.map((p) => p.stops.find((s) => s.role === "main")!.id);
    expect(new Set(mains).size).toBe(3);
  });

  it("widens the radius and says so", () => {
    const r = buildPlans(input({ venues: cityPool(3) }));
    expect(r.step).toBe(1);
    expect(r.notice).toBe("Not enough within 2 miles — here's what's 4 miles out.");
    expect(r.plans).toHaveLength(3);
  });

  it("loosens the budget when nothing fits it", () => {
    const r = buildPlans(input({ budget: "cheap", venues: cityPool(0.5, { priceLevel: 2 }) }));
    expect(r.step).toBe(4);
    expect(r.plans).toHaveLength(3);
  });

  it("relaxes the vibe when nothing matches it", () => {
    const r = buildPlans(input({ venues: cityPool(0.5, { vibeTags: [] }) }));
    expect(r.step).toBe(5);
    expect(r.plans).toHaveLength(3);
  });

  it("still returns plans for the most restrictive answers at an odd hour", () => {
    const r = buildPlans(
      input({
        budget: "cheap",
        group: "6+",
        now: new Date("2026-12-12T08:30:00Z"), // 3:30 AM
        venues: cityPool(12, { priceLevel: 3, vibeTags: [] }),
      })
    );
    expect(r.plans.length).toBeGreaterThan(0);
    for (const p of r.plans) expect(p.stops.length).toBeGreaterThanOrEqual(2);
  });

  it("falls back to evergreen spots with unknown hours", () => {
    const r = buildPlans(input({ origin: null, venues: cityPool(30, { regularHours: null, vibeTags: [], evergreen: true }) }));
    expect(r.plans.length).toBeGreaterThan(0);
  });

  it("never sends anyone to a closed venue", () => {
    const closedAtNight = {
      periods: Array.from({ length: 7 }, (_, d) => ({ open: { day: d, hour: 9, minute: 0 }, close: { day: d, hour: 17, minute: 0 } })),
    };
    const closed = cityPool(0.2, { regularHours: closedAtNight, score: 99 });
    const closedIds = new Set(closed.map((v) => v.id));
    const r = buildPlans(input({ venues: [...cityPool(0.5), ...closed] }));
    expect(r.plans).toHaveLength(3);
    for (const s of r.plans.flatMap((p) => p.stops)) expect(closedIds.has(s.id)).toBe(false);
  });

  it("puts tonight's event on the Big Night", () => {
    const ev: PlanEventInput = {
      id: "00000000-0000-4000-8000-999999999999",
      name: "Friday Night Live",
      venueId: null,
      venueName: "The Spot",
      neighborhood: "OTR",
      ...north(0.4),
      start: "2026-12-12T02:00:00Z", // 9 PM
      end: "2026-12-12T06:00:00Z",
      price: "$10",
      vibeTags: ["hype"],
      imageUrl: null,
      href: "/event/x",
    };
    const big = buildPlans(input({ events: [ev] })).plans.find((p) => p.kind === "big")!;
    const main = big.stops.find((s) => s.role === "main")!;
    expect(main.id).toBe(ev.id);
    expect(main.timeLabel).toBe("9 PM");
    expect(main.why).toBe("On tonight's lineup — starts 9 PM");
    expect(big.cost).toContain("$10 cover");
  });

  it("shuffle with a new seed and the old stops avoided changes the plans", () => {
    const venues = [...cityPool(0.5), ...cityPool(0.6)];
    const a = buildPlans(input({ venues }));
    const ids = a.plans.flatMap((p) => p.stops.map((s) => s.id));
    const b = buildPlans(input({ venues, seed: 2, avoidIds: ids }));
    const bIds = b.plans.flatMap((p) => p.stops.map((s) => s.id));
    expect(bIds.filter((id) => ids.includes(id)).length).toBeLessThan(ids.length / 2);
  });
});

describe("helpers", () => {
  it("eventCost", () => {
    expect(eventCost("Free")).toBe(0);
    expect(eventCost("$10 cover")).toBe(10);
    expect(eventCost("$15-$25")).toBe(15);
    expect(eventCost("Tickets at door")).toBeNull();
  });
  it("hopLabel", () => {
    expect(hopLabel(0.05)).toBe("Next door");
    expect(hopLabel(0.3)).toBe("0.3 mi · 6 min walk");
    expect(hopLabel(3)).toBe("3.0 mi · ~12 min drive");
  });
});
