import { describe, it, expect } from "vitest";
import { CHECKIN_POINTS, nightOf, pointsForCheckins, tonightStartInstant } from "@/lib/checkinPoints";

describe("nightOf", () => {
  it("counts 1am ET as the previous night", () => {
    // 2026-12-13 06:00Z = 1:00 AM ET on the 13th → night of the 12th
    expect(nightOf("2026-12-13T06:00:00Z")).toBe("2026-12-12");
  });
  it("rolls over at 4am ET", () => {
    // 09:30Z = 4:30 AM ET
    expect(nightOf("2026-12-13T09:30:00Z")).toBe("2026-12-13");
  });
});

describe("tonightStartInstant", () => {
  it("is 4am ET of tonight's date", () => {
    // 11 PM ET on the 13th → started 4am ET the 13th (09:00Z in December)
    expect(tonightStartInstant(new Date("2026-12-14T04:00:00Z")).toISOString()).toBe("2026-12-13T09:00:00.000Z");
    // 2 AM ET on the 14th still belongs to the 13th
    expect(tonightStartInstant(new Date("2026-12-14T07:00:00Z")).toISOString()).toBe("2026-12-13T09:00:00.000Z");
  });
});

describe("pointsForCheckins", () => {
  it("awards once per venue per night", () => {
    const rows = [
      { venue_id: "a", created_at: "2026-12-13T02:00:00Z" }, // 9 PM ET 12th
      { venue_id: "a", created_at: "2026-12-13T05:30:00Z" }, // 12:30 AM ET, same night
      { venue_id: "b", created_at: "2026-12-13T05:45:00Z" }, // other venue, same night
      { venue_id: "a", created_at: "2026-12-14T02:00:00Z" }, // next night
    ];
    expect(pointsForCheckins(rows)).toBe(3 * CHECKIN_POINTS);
  });
  it("is zero with no check-ins", () => {
    expect(pointsForCheckins([])).toBe(0);
  });
});
