import { describe, expect, it } from "vitest";
import { VenuePin } from "./checkin";
import { pinMatchesFilter, pinMetaLine, nearbyPins, liveLevel, NIGHTLIFE_CENTER } from "./mapPins";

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
    coverAmount: null,
    musicTags: [],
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

  it("writes the row line, or 'No recent reports'", () => {
    expect(pinMetaLine(pin({ crowdLevel: "packed", minutesAgo: 12, coverAmount: 10, musicTags: ["Hip-Hop"] }))).toBe(
      "Packed · 12m ago · $10 cover · Hip-Hop"
    );
    expect(pinMetaLine(pin({ crowdLevel: "filling_up", minutesAgo: 5, coverAmount: 0 }))).toBe(
      "Filling Up · 5m ago · No cover"
    );
    expect(pinMetaLine(pin({}))).toBe("No recent reports");
  });

  it("lists live spots first, then nearest", () => {
    const far = pin({ id: "far", lat: NIGHTLIFE_CENTER.lat + 0.05 });
    const near = pin({ id: "near" });
    const liveFar = pin({ id: "liveFar", lat: NIGHTLIFE_CENTER.lat + 0.08, crowdLevel: "busy", minutesAgo: 3 });
    expect(nearbyPins([far, near, liveFar], NIGHTLIFE_CENTER).map((r) => r.pin.id)).toEqual(["liveFar", "near", "far"]);
  });
});
