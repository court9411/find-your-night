import { describe, expect, it } from "vitest";
import { claimAcrossSections, showRunKey, uniqueSoonestById } from "./feedDedupe";

type E = { id: string; name: string; start: number | null };
const id = (e: E) => e.id;
const start = (e: E) => e.start;

describe("uniqueSoonestById", () => {
  it("keeps one copy per id — the soonest — in its first position", () => {
    const out = uniqueSoonestById<E>(
      [
        { id: "a", name: "A late", start: 300 },
        { id: "b", name: "B", start: 200 },
        { id: "a", name: "A early", start: 100 },
      ],
      id,
      start
    );
    expect(out.map((e) => e.name)).toEqual(["A early", "B"]);
  });

  it("never merges different ids with the same name (multi-date shows stay separate)", () => {
    const out = uniqueSoonestById<E>(
      [
        { id: "x1", name: "Beauty and the Beast", start: 100 },
        { id: "x2", name: "Beauty and the Beast", start: 200 },
      ],
      id,
      start
    );
    expect(out).toHaveLength(2);
  });

  it("prefers a known start over an unknown one", () => {
    const out = uniqueSoonestById<E>(
      [
        { id: "a", name: "no time", start: null },
        { id: "a", name: "timed", start: 500 },
      ],
      id,
      start
    );
    expect(out.map((e) => e.name)).toEqual(["timed"]);
  });
});

describe("claimAcrossSections", () => {
  const s = (x: string) => x;

  it("keeps a venue only in the first section that shows it, and backfills later ones", () => {
    const [eat, daytime] = claimAcrossSections(
      [
        { rows: ["bloc", "red-roost"], show: 5 },
        { rows: ["bloc", "museum", "market"], show: 2 },
      ],
      s,
      2
    );
    expect(eat).toEqual(["bloc", "red-roost"]);
    expect(daytime).toEqual(["museum", "market"]);
  });

  it("a thin (hidden) section claims nothing", () => {
    const [eat, daytime] = claimAcrossSections(
      [
        { rows: ["bloc"], show: 5 },
        { rows: ["bloc", "museum"], show: 4 },
      ],
      s,
      2
    );
    expect(eat).toEqual(["bloc"]);
    expect(daytime).toEqual(["bloc", "museum"]);
  });

  it("later sections wait while an earlier one is loading", () => {
    expect(claimAcrossSections([{ rows: null, show: 5 }, { rows: ["a", "b"], show: 4 }], s, 2)).toEqual([null, null]);
  });
});

describe("showRunKey", () => {
  const ev = (event_name: string, venue_id: string | null, venue_name = "Aronoff Center") => ({ event_name, venue_id, venue_name });

  it("groups the nights of one run at one venue", () => {
    expect(showRunKey(ev("Six (Touring)", "v1"))).toBe(showRunKey(ev("six  (touring) ", "v1")));
  });

  it("keeps the same title at different venues apart", () => {
    expect(showRunKey(ev("Six (Touring)", "v1"))).not.toBe(showRunKey(ev("Six (Touring)", "v2")));
  });

  it("falls back to the venue name when there is no venue id", () => {
    expect(showRunKey(ev("Comedy Night", null, "Go Bananas"))).toBe(showRunKey(ev("Comedy Night", null, "go bananas")));
    expect(showRunKey(ev("Comedy Night", null, "Go Bananas"))).not.toBe(showRunKey(ev("Comedy Night", null, "Liberty Funny Bone")));
  });
});
