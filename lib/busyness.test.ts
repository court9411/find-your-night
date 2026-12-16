import { describe, expect, it } from "vitest";
import { heuristicBusynessProvider, typicalLevel } from "./busyness";

const H = (h: number, m = 0) => h * 60 + m;

describe("heuristic busyness", () => {
  it("treats after-midnight as the previous night", () => {
    // Sat 00:30 belongs to Friday night → peak for a club.
    expect(typicalLevel("club", 6, H(0, 30))).toBe("packed");
    // Mon 00:30 belongs to Sunday night → not a weekend.
    expect(typicalLevel("club", 1, H(0, 30))).toBe("filling_up");
  });

  it("only clubs at weekend peak ever estimate packed", () => {
    for (const kind of ["bar", "entertainment"] as const) {
      for (let day = 0; day < 7; day++) {
        for (let m = 0; m < H(24); m += 30) expect(typicalLevel(kind, day, m)).not.toBe("packed");
      }
    }
  });

  it("has no estimate in the daytime or after 2:30 AM", () => {
    expect(typicalLevel("bar", 5, H(13))).toBeNull();
    expect(typicalLevel("bar", 6, H(3))).toBeNull();
  });

  it("skips venues known to be closed right now", async () => {
    // Fri 2026-12-18 10 PM Eastern = Sat 03:00Z.
    const at = new Date("2026-12-19T03:00:00Z");
    const out = await heuristicBusynessProvider.estimate(
      [
        { id: "open", venueCategory: "nightlife", types: ["bar"], regularHours: null },
        {
          id: "closed",
          venueCategory: "nightlife",
          types: ["bar"],
          regularHours: { periods: [{ open: { day: 1, hour: 17, minute: 0 }, close: { day: 1, hour: 23, minute: 0 } }] },
        },
      ],
      at
    );
    expect(out.get("open")?.level).toBe("busy");
    expect(out.has("closed")).toBe(false);
  });
});
