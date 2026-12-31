import { describe, expect, it } from "vitest";
import { isNyePicksWindow, matchNyePicks, NYE_DATE, NYE_PICKS } from "@/lib/nyePicks";
import { PromoterEvent } from "@/lib/promoterEvent";

const [concert, fireworks, bengals, noCover] = NYE_PICKS.map((p) => p.id);

const event = (id: string, date = NYE_DATE) => ({ id, date, event_name: id, venue_name: "Venue" }) as PromoterEvent;
const ids = (events: PromoterEvent[]) => matchNyePicks(events).map((r) => r.id);

describe("isNyePicksWindow", () => {
  // Cincinnati is UTC-5 in winter.
  it.each([
    ["Dec 29, 8 PM", "2026-12-29T20:00:00-05:00", false],
    ["Dec 30, 3:59 AM", "2026-12-30T03:59:00-05:00", false],
    ["Dec 30, noon", "2026-12-30T12:00:00-05:00", true],
    ["Dec 31, 9 PM", "2026-12-31T21:00:00-05:00", true],
    ["Jan 1, 3:59 AM", "2027-01-01T03:59:00-05:00", true],
    ["Jan 1, 4:00 AM", "2027-01-01T04:00:00-05:00", false],
  ])("%s → %s", (_label, iso, on) => {
    expect(isNyePicksWindow(new Date(iso))).toBe(on);
  });
});

describe("matchNyePicks", () => {
  it("keeps the pick order, whatever order the events come in", () => {
    expect(ids([event("other"), event(noCover), event(bengals), event(fireworks), event(concert)])).toEqual([
      concert,
      fireworks,
      bengals,
      noCover,
    ]);
  });

  it("shows the other 3 in order once the concert is no longer returned", () => {
    expect(ids([event(noCover), event(fireworks), event(bengals)])).toEqual([fireworks, bengals, noCover]);
  });

  it("skips a pick that's missing or on another date", () => {
    expect(ids([event(concert), event(fireworks, "2027-01-01"), event(noCover)])).toEqual([concert, noCover]);
  });

  it("hides with fewer than 2 picks", () => {
    expect(ids([event(fireworks), event("other")])).toEqual([]);
    expect(ids([])).toEqual([]);
  });
});
