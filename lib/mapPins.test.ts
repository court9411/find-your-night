import { describe, expect, it } from "vitest";
import { VenuePin } from "./checkin";
import {
  pinMatchesFilter,
  pinMetaLine,
  glowPoints,
  nearbyPins,
  liveLevel,
  estimatedLevel,
  pinLabelDetail,
  updatedAgo,
  FIRST_REPORT_TEXT,
  NIGHTLIFE_CENTER,
} from "./mapPins";
import { glowStyle, LIVE_SCORE_SATURATION } from "./liveDensityOverlay";

function pin(over: Partial<VenuePin>): VenuePin {
  return {
    id: over.id ?? "v",
    name: over.name ?? "Spot",
    neighborhood: null,
    lat: NIGHTLIFE_CENTER.lat,
    lng: NIGHTLIFE_CENTER.lng,
    crowdLevel: null,
    regularHours: null,
    minutesAgo: null,
    liveScore: 0,
    coverAmount: null,
    musicTags: [],
    estimate: null,
    ...over,
  };
}

describe("Live Map pins", () => {
  it("only counts reports from the last 90 minutes as live", () => {
    expect(liveLevel(pin({ crowdLevel: "busy", minutesAgo: 30 }))).toBe("busy");
    expect(liveLevel(pin({ crowdLevel: "busy", minutesAgo: 120 }))).toBeNull();
  });

  it("filters by crowd level and no-cover", () => {
    const busy = pin({ crowdLevel: "busy", minutesAgo: 10, coverAmount: 10 });
    const free = pin({ crowdLevel: "empty", minutesAgo: 10, coverAmount: 0 });
    const unknown = pin({});
    expect(pinMatchesFilter(busy, "busy")).toBe(true);
    expect(pinMatchesFilter(busy, "packed")).toBe(false);
    expect(pinMatchesFilter(free, "no_cover")).toBe(true);
    expect(pinMatchesFilter(unknown, "no_cover")).toBe(false);
    expect(pinMatchesFilter(unknown, "all")).toBe(true);
  });

  it("writes the row line, the estimate, or an invite to report", () => {
    expect(pinMetaLine(pin({ crowdLevel: "packed", minutesAgo: 12, coverAmount: 10, musicTags: ["Hip-Hop"] }))).toBe(
      "Packed · Updated 12 min ago · $10 cover · Hip-Hop"
    );
    expect(pinMetaLine(pin({ crowdLevel: "filling_up", minutesAgo: 5, coverAmount: 0 }))).toBe(
      "Filling Up · Updated 5 min ago · No cover"
    );
    expect(pinMetaLine(pin({ estimate: { level: "busy", source: "heuristic" } }))).toBe("Usually busy around now");
    expect(pinMetaLine(pin({ estimate: { level: "empty", source: "heuristic" } }))).toBe("Usually quiet around now");
    expect(pinMetaLine(pin({}))).toBe(FIRST_REPORT_TEXT);
  });

  it("says Closed now instead of inviting a report at a closed venue", () => {
    // Open Mon 17:00–23:00 only; ask on a Wednesday afternoon (Cincinnati time).
    const closed = pin({ regularHours: { periods: [{ open: { day: 1, hour: 17, minute: 0 }, close: { day: 1, hour: 23, minute: 0 } }] } });
    expect(pinMetaLine(closed, new Date("2026-12-16T20:00:00Z"))).toBe("Closed now");
  });

  it("formats freshness as 'Updated X ago'", () => {
    expect(updatedAgo(0)).toBe("Updated just now");
    expect(updatedAgo(12)).toBe("Updated 12 min ago");
    expect(updatedAgo(65)).toBe("Updated 1 hr 5 min ago");
    expect(pinLabelDetail(pin({ crowdLevel: "busy", minutesAgo: 12 }))).toBe("Busy · Updated 12m ago");
  });

  it("never treats an estimate as a live report", () => {
    const est = pin({ estimate: { level: "busy", source: "heuristic" } });
    expect(liveLevel(est)).toBeNull();
    expect(estimatedLevel(est)).toBe("busy");
    expect(pinLabelDetail(est)).toBe("Usually busy");
    // A live report wins over any estimate.
    const live = pin({ crowdLevel: "empty", minutesAgo: 4, estimate: { level: "busy", source: "heuristic" } });
    expect(estimatedLevel(live)).toBeNull();
  });

  it("crowd chips include estimates, no-cover only counts live reports", () => {
    const est = pin({ estimate: { level: "busy", source: "heuristic" }, coverAmount: 0 });
    expect(pinMatchesFilter(est, "busy")).toBe(true);
    expect(pinMatchesFilter(est, "packed")).toBe(false);
    expect(pinMatchesFilter(est, "no_cover")).toBe(false);
  });

  it("lists live spots first, then estimates, then nearest", () => {
    const far = pin({ id: "far", lat: NIGHTLIFE_CENTER.lat + 0.05 });
    const near = pin({ id: "near" });
    const liveFar = pin({ id: "liveFar", lat: NIGHTLIFE_CENTER.lat + 0.08, crowdLevel: "busy", minutesAgo: 3 });
    const estFar = pin({ id: "estFar", lat: NIGHTLIFE_CENTER.lat + 0.07, estimate: { level: "filling_up", source: "heuristic" } });
    expect(nearbyPins([far, near, estFar, liveFar], NIGHTLIFE_CENTER).map((r) => r.pin.id)).toEqual([
      "liveFar",
      "estFar",
      "near",
      "far",
    ]);
  });

  it("glows only for live Filling Up / Busy / Packed reports with a score", () => {
    const pins = [
      pin({ id: "filling", crowdLevel: "filling_up", minutesAgo: 2, liveScore: 1 }),
      pin({ id: "busy", crowdLevel: "busy", minutesAgo: 5, liveScore: 3 }),
      pin({ id: "packed", crowdLevel: "packed", minutesAgo: 1, liveScore: 6 }),
      pin({ id: "empty", crowdLevel: "empty", minutesAgo: 10, liveScore: 2 }),
      pin({ id: "stale", crowdLevel: "busy", minutesAgo: 120, liveScore: 1 }),
      pin({ id: "estimate", estimate: { level: "packed", source: "heuristic" }, liveScore: 0 }),
      pin({ id: "noScore", crowdLevel: "busy", minutesAgo: 5, liveScore: 0 }),
    ];
    expect(glowPoints(pins).map((g) => g.score)).toEqual([1, 3, 6]);
  });
});

describe("Live Map glow strength", () => {
  it("no glow without a score", () => {
    expect(glowStyle(0)).toBeNull();
    expect(glowStyle(-1)).toBeNull();
  });

  it("1 check-in is faint but visible, saturates at 5", () => {
    const one = glowStyle(1)!;
    const three = glowStyle(3)!;
    const five = glowStyle(LIVE_SCORE_SATURATION)!;
    expect(LIVE_SCORE_SATURATION).toBe(5);
    expect(one.opacity).toBeGreaterThanOrEqual(0.34);
    expect(one.radius).toBeLessThan(three.radius);
    expect(three.radius).toBeLessThan(five.radius);
    expect(glowStyle(12)).toEqual(five);
  });
});
