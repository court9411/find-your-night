import { describe, expect, it } from "vitest";
import { closesLabelFromStatus, priceLevelLabel, shortCover, topTags, formatMiles } from "./feedFormat";
import { formatEventWhen, formatRelativeDay } from "./happening";
import { getEventInstants } from "./eventTiming";

// Monday, Dec 14, 2026 — EST (UTC-5).
function est(date: string, hour: number, minute = 0): Date {
  const utc = new Date(`${date}T00:00:00Z`);
  utc.setUTCHours(hour + 5, minute);
  return utc;
}

describe("formatEventWhen", () => {
  const now = est("2026-12-14", 18); // 6 PM Monday

  it("shows tonight with an end time as a range", () => {
    const { start, end } = getEventInstants({ date: "2026-12-14", start_time: "10:00 PM", end_time: "2:00 AM" });
    expect(formatEventWhen(start, end, "2026-12-14", now)).toBe("Tonight 10 PM–2 AM");
  });

  it("shows tomorrow without an end time", () => {
    const { start, end } = getEventInstants({ date: "2026-12-15", start_time: "6:30 PM", end_time: null });
    expect(formatEventWhen(start, end, "2026-12-15", now)).toBe("Tomorrow 6:30 PM");
  });

  it("uses the weekday within a week, month + day beyond", () => {
    const sat = getEventInstants({ date: "2026-12-19", start_time: "9:00 PM", end_time: null });
    expect(formatEventWhen(sat.start, sat.end, "2026-12-19", now)).toBe("Sat 9 PM");
    const later = getEventInstants({ date: "2027-01-16", start_time: "7:30 PM", end_time: null });
    expect(formatEventWhen(later.start, later.end, "2027-01-16", now)).toBe("Sat Jan 16 7:30 PM");
  });

  it("says on now while it's running", () => {
    const { start, end } = getEventInstants({ date: "2026-12-14", start_time: "5:00 PM", end_time: "11:00 PM" });
    expect(formatEventWhen(start, end, "2026-12-14", now)).toBe("On now · till 11 PM");
  });

  it("says started, not a past time, for an old event with no end", () => {
    const { start, end } = getEventInstants({ date: "2026-12-14", start_time: "2:00 PM", end_time: null });
    expect(formatEventWhen(start, end, "2026-12-14", now)).toBe("Started 2 PM");
  });

  it("falls back to a day-only label when the start time is unknown", () => {
    expect(formatEventWhen(null, null, "2026-12-14", now)).toBe("Tonight");
    expect(formatRelativeDay("2026-12-15", now)).toBe("Tomorrow");
  });

  it("keeps an after-midnight start on tonight's night", () => {
    const { start, end } = getEventInstants({ date: "2026-12-15", start_time: "1:00 AM", end_time: null });
    expect(formatEventWhen(start, end, "2026-12-15", now)).toBe("Tonight 1 AM");
  });
});

describe("feed field helpers", () => {
  it("never guesses a price", () => {
    expect(priceLevelLabel(null)).toBeNull();
    expect(priceLevelLabel(2)).toBe("$$");
  });

  it("turns hours status into a short label, or nothing", () => {
    expect(closesLabelFromStatus({ text: "Open until 2:00 AM", closingSoon: false })).toBe("Open till 2 AM");
    expect(closesLabelFromStatus({ text: "Closes soon · 11:00 PM", closingSoon: true })).toBe("Closes soon");
    expect(closesLabelFromStatus({ text: "Opens at 5:00 PM", closingSoon: false })).toBeNull();
    expect(closesLabelFromStatus(null)).toBeNull();
  });

  it("drops long cover text and tags instead of truncating", () => {
    expect(shortCover("$10")).toBe("$10");
    expect(shortCover("Free before 11, $20 after with RSVP")).toBeNull();
    expect(topTags(["Hip-hop", "A very long vibe tag here", "R&B", "Chill"])).toEqual(["Hip-hop", "R&B"]);
  });

  it("formats distance", () => {
    expect(formatMiles(0.05)).toBe("Nearby");
    expect(formatMiles(1.234)).toBe("1.2 mi");
    expect(formatMiles(14.6)).toBe("15 mi");
  });
});

describe("Task 5 data rules", () => {
  it("treats a recurring event with days but no frequency as weekly", async () => {
    const { getNextOccurrence } = await import("./recurrence");
    const rule = {
      is_recurring: true,
      recurrence_frequency: null,
      recurrence_days: ["thursday"],
      recurrence_end_date: null,
      date: "2026-10-01",
    };
    // Mon Dec 14 → next Thursday is Dec 17.
    expect(getNextOccurrence(rule, "2026-12-14")).toBe("2026-12-17");
  });

  it("doesn't call a 10 PM–2 AM event over before it starts", async () => {
    const { isEventOver } = await import("./eventTiming");
    const ev = { date: "2026-12-14", start_time: "10:00 PM", end_time: "2:00 AM" };
    expect(isEventOver(ev, est("2026-12-14", 21))).toBe(false); // 9 PM, not started
    expect(isEventOver(ev, est("2026-12-15", 1))).toBe(false); // 1 AM, still on
    expect(isEventOver(ev, est("2026-12-15", 3))).toBe(true); // 3 AM, done
  });

  it("ends a same-evening event at its real end time", async () => {
    const { isEventOver } = await import("./eventTiming");
    const ev = { date: "2026-12-14", start_time: "5:00 PM", end_time: "8:00 PM" };
    expect(isEventOver(ev, est("2026-12-14", 19))).toBe(false);
    expect(isEventOver(ev, est("2026-12-14", 21))).toBe(true);
  });

  it("formats event date lines relatively, keeping unparseable times", async () => {
    const { formatEventDateLine } = await import("./formatEventDate");
    const now = est("2026-12-14", 18);
    expect(formatEventDateLine("2026-12-15", "6:00 PM", null, now)).toBe("Tomorrow 6 PM");
    expect(formatEventDateLine("2026-12-14", "Doors at 9ish", null, now)).toBe("Tonight · Doors at 9ish");
    expect(formatEventDateLine("2026-12-10", null, null, now)).toBe("Thu Dec 10");
  });
});
