import { describe, expect, it } from "vitest";
import { VenuePin } from "./checkin";
import { areaHeatKey, getAreaHeat, NYE_HEAT_ZONES, nyeStartCenter } from "./nyeAreaHeat";

const [BANKS, ELM, OTR, FINDLAY] = NYE_HEAT_ZONES;
const at = (iso: string) => new Date(`${iso}-05:00`);
const QUIET = at("2026-12-31T12:00:00"); // outside every window

function pin(id: string, over: Partial<VenuePin> = {}): VenuePin {
  return {
    id,
    name: id,
    neighborhood: null,
    ...OTR.center,
    crowdLevel: "packed",
    regularHours: null,
    minutesAgo: 10,
    liveScore: 1,
    coverAmount: null,
    musicTags: [],
    estimate: null,
    ...over,
  };
}
const states = (pins: VenuePin[], now: Date, opts = {}) =>
  Object.fromEntries(getAreaHeat(pins, now, opts).map((h) => [h.zone.id, h.state]));

describe("expected windows (ET)", () => {
  it.each([
    [BANKS, "2026-12-31T16:00:00", "2026-12-31T20:15:00"],
    [BANKS, "2026-12-31T23:00:00", "2027-01-01T02:00:00"],
    [ELM, "2026-12-31T18:00:00", "2027-01-01T00:30:00"],
    [OTR, "2026-12-31T21:00:00", "2027-01-01T02:30:00"],
    [FINDLAY, "2026-12-31T20:00:00", "2027-01-01T01:00:00"],
  ])("$name is on from %s until %s", (zone, start, end) => {
    const on = (d: Date) => zone.id in states([], d);
    expect(on(new Date(at(start).getTime() - 1000))).toBe(false);
    expect(on(at(start))).toBe(true);
    expect(on(new Date(at(end).getTime() - 1000))).toBe(true);
    expect(on(at(end))).toBe(false);
  });

  it("stays on across midnight", () => {
    const all = { banks: "expected", "elm-street-plaza": "expected", otr: "expected", "findlay-market": "expected" };
    expect(states([], at("2026-12-31T23:59:59"))).toEqual(all);
    expect(states([], at("2027-01-01T00:00:00"))).toEqual(all);
  });

  it("shows nothing before 4 PM, except in the preview", () => {
    expect(states([], at("2026-12-31T15:59:59"))).toEqual({});
    expect(states([], QUIET, { preview: true })).toEqual({ banks: "expected", "elm-street-plaza": "expected", otr: "expected", "findlay-market": "expected" });
  });

  it("is all off from 2:30 AM Jan 1, packed reports and preview included", () => {
    const pins = [pin("a"), pin("b")];
    expect(states(pins, at("2027-01-01T02:29:59"), { preview: true }).otr).toBe("packed");
    expect(states(pins, at("2027-01-01T02:30:00"), { preview: true })).toEqual({});
    expect(states(pins, at("2027-12-31T22:00:00"))).toEqual({});
  });
});

describe("packed", () => {
  it("needs two different venues", () => {
    expect(states([pin("a")], QUIET)).toEqual({});
    expect(states([pin("a"), pin("a")], QUIET)).toEqual({});
    expect(states([pin("a"), pin("b")], QUIET)).toEqual({ otr: "packed" });
  });

  it("wins over expected, for its own zone only", () => {
    expect(states([pin("a"), pin("b")], at("2026-12-31T23:30:00"))).toEqual({
      banks: "expected",
      "elm-street-plaza": "expected",
      otr: "packed",
      "findlay-market": "expected",
    });
  });

  it("turns Findlay Market red without touching OTR next door", () => {
    expect(states([pin("a", FINDLAY.center), pin("b", FINDLAY.center)], QUIET)).toEqual({ "findlay-market": "packed" });
  });

  it("ignores reports over 90 min old", () => {
    expect(states([pin("a"), pin("b", { minutesAgo: 90 })], QUIET)).toEqual({ otr: "packed" });
    expect(states([pin("a"), pin("b", { minutesAgo: 91 })], QUIET)).toEqual({});
    // Pins that loaded a while ago keep aging.
    expect(states([pin("a"), pin("b", { minutesAgo: 80 })], QUIET, { pinsAgeMinutes: 11 })).toEqual({});
  });

  it("ignores Busy reports, estimates and venues outside the zone", () => {
    expect(states([pin("a"), pin("b", { crowdLevel: "busy" })], QUIET)).toEqual({});
    const estimate = { level: "packed" } as unknown as VenuePin["estimate"];
    expect(states([pin("a"), pin("b", { crowdLevel: null, minutesAgo: null, estimate })], QUIET)).toEqual({});
    // ~0.0045° of latitude is 500 m; OTR's radius is 450 m.
    expect(states([pin("a"), pin("b", { lat: OTR.center.lat + 0.0045 })], QUIET)).toEqual({});
  });
});

describe("nyeStartCenter", () => {
  const SOUTH = { lat: 39.1018, lng: -84.513 };

  it("is on from 4 PM until 8:15 PM on Dec 31", () => {
    expect(nyeStartCenter(at("2026-12-31T15:59:59"))).toBeNull();
    expect(nyeStartCenter(at("2026-12-31T16:00:00"))).toEqual(SOUTH);
    expect(nyeStartCenter(at("2026-12-31T20:14:59"))).toEqual(SOUTH);
    expect(nyeStartCenter(at("2026-12-31T20:15:00"))).toBeNull();
  });

  it("is on in the preview until 2:30 AM Jan 1", () => {
    expect(nyeStartCenter(QUIET, true)).toEqual(SOUTH);
    expect(nyeStartCenter(at("2027-01-01T02:29:59"), true)).toEqual(SOUTH);
    expect(nyeStartCenter(at("2027-01-01T02:30:00"), true)).toBeNull();
  });
});

describe("areaHeatKey", () => {
  it("mentions red only when a zone is packed", () => {
    expect(areaHeatKey([])).toBeNull();
    expect(areaHeatKey([{ zone: ELM, state: "expected" }])).toBe("Orange: expected busy tonight");
    expect(areaHeatKey([{ zone: ELM, state: "expected" }, { zone: OTR, state: "packed" }])).toBe(
      "Orange: expected busy tonight · Red: packed right now"
    );
  });
});
