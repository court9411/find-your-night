import { describe, expect, it } from "vitest";
import { isOpenTonight, RegularHours } from "./venueHours";

// Every day 0..6 with the same hours; close may wrap past midnight.
function daily(openH: number, closeH: number, closeDayOffset = 0): RegularHours {
  return {
    periods: Array.from({ length: 7 }, (_, d) => ({
      open: { day: d, hour: openH, minute: 0 },
      close: { day: (d + closeDayOffset) % 7, hour: closeH, minute: 0 },
    })),
  };
}
// Sunday Dec 20 2026, 1:30 PM Eastern (EST = UTC-5).
const sundayAfternoon = new Date("2026-12-20T18:30:00Z");
// Monday Dec 21 2026, 1:00 AM Eastern — still "Sunday night".
const lateSundayNight = new Date("2026-12-21T06:00:00Z");

describe("isOpenTonight (tonight rails leave out spots that close before 6 PM)", () => {
  it("a lunch spot closing at 2:30 PM or 5 PM is not a tonight pick", () => {
    expect(isOpenTonight(daily(10, 14), sundayAfternoon)).toBe(false);
    expect(isOpenTonight(daily(7, 17), sundayAfternoon)).toBe(false);
  });

  it("closing exactly at 6 PM is not open tonight either", () => {
    expect(isOpenTonight(daily(9, 18), sundayAfternoon)).toBe(false);
  });

  it("open past 6 PM, opening later tonight, or open past midnight all count", () => {
    expect(isOpenTonight(daily(11, 22), sundayAfternoon)).toBe(true);
    expect(isOpenTonight(daily(21, 2, 1), sundayAfternoon)).toBe(true);
    expect(isOpenTonight(daily(16, 1, 1), sundayAfternoon)).toBe(true);
  });

  it("closed all day today is not open tonight", () => {
    const monToSat: RegularHours = { periods: daily(17, 23).periods.filter((p) => p.open.day !== 0) };
    expect(isOpenTonight(monToSat, sundayAfternoon)).toBe(false);
  });

  it("at 1 AM, tonight still means the night that started yesterday", () => {
    // Bar open Sun 8 PM → Mon 2 AM only.
    const sunNight: RegularHours = { periods: [{ open: { day: 0, hour: 20, minute: 0 }, close: { day: 1, hour: 2, minute: 0 } }] };
    expect(isOpenTonight(sunNight, lateSundayNight)).toBe(true);
  });

  it("Saturday night wrapping into Sunday morning", () => {
    const satNight: RegularHours = { periods: [{ open: { day: 6, hour: 22, minute: 0 }, close: { day: 0, hour: 3, minute: 0 } }] };
    expect(isOpenTonight(satNight, new Date("2026-12-19T23:00:00Z"))).toBe(true); // Sat 6 PM
    expect(isOpenTonight(satNight, sundayAfternoon)).toBe(false); // Sunday: closed tonight
  });

  it("24/7 is open; no hours is unknown (kept, never hidden on a guess)", () => {
    expect(isOpenTonight({ periods: [{ open: { day: 0, hour: 0, minute: 0 } }] }, sundayAfternoon)).toBe(true);
    expect(isOpenTonight(null, sundayAfternoon)).toBeNull();
    expect(isOpenTonight({ periods: [] }, sundayAfternoon)).toBeNull();
  });
});
