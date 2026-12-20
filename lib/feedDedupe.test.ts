import { describe, expect, it } from "vitest";
import { claimAcrossSections, eventOccurrenceKey, showRunKey, uniqueSoonestById } from "./feedDedupe";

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

describe("events once per screen (hero → Lineup → Big Shows)", () => {
  type Ev = { id: string; date: string; name: string };
  const ev = (id: string, date: string, name = id): Ev => ({ id, date, name });

  it("later rails skip what the hero shows and backfill from their own list", () => {
    const hero = [ev("brunch", "2026-12-20"), ev("watch", "2026-12-20")].map(eventOccurrenceKey);
    const lineup = [ev("brunch", "2026-12-20"), ev("watch", "2026-12-20"), ev("a", "2026-12-21"), ev("b", "2026-12-22"), ev("c", "2026-12-23")];
    const big = [ev("a", "2026-12-21"), ev("six", "2027-01-05"), ev("tell", "2027-01-29")];
    const [l, b] = claimAcrossSections([{ rows: lineup, show: 2 }, { rows: big, show: 2 }], eventOccurrenceKey, 2, hero);
    expect(l!.map((e) => e.id)).toEqual(["a", "b"]);
    expect(b!.map((e) => e.id)).toEqual(["six", "tell"]);
  });

  it("never collapses separate performances: same id on another night, or same name with another id", () => {
    const hero = [ev("karaoke", "2026-12-20", "Sunday Karaoke")].map(eventOccurrenceKey);
    const lineup = [ev("karaoke", "2026-12-27", "Sunday Karaoke"), ev("six-1", "2027-01-05", "Six"), ev("six-2", "2027-01-06", "Six")];
    const [l] = claimAcrossSections([{ rows: lineup, show: 3 }], eventOccurrenceKey, 2, hero);
    expect(l!.map((e) => `${e.id}@${e.date}`)).toEqual(["karaoke@2026-12-27", "six-1@2027-01-05", "six-2@2027-01-06"]);
  });

  it("big night (NYE): every event tonight the hero doesn't show stays, ahead of tomorrow", () => {
    const night = "2026-12-31";
    const tonight = Array.from({ length: 30 }, (_, i) => ev(`t${i + 1}`, night));
    const hero = tonight.filter((_, i) => i % 2 === 0).slice(0, 16).map(eventOccurrenceKey); // 15 of them
    const lineup = [...tonight, ev("m1", "2027-01-01"), ev("m2", "2027-01-01")];
    const isTonight = (e: Ev) => e.date === night;
    const [l] = claimAcrossSections([{ rows: lineup, show: 6, keepAll: isTonight }], eventOccurrenceKey, 2, hero);
    expect(l!.length).toBe(15);
    expect(l!.every(isTonight)).toBe(true);
    const onScreen = new Set([...hero, ...l!.map(eventOccurrenceKey)]);
    expect(tonight.every((e) => onScreen.has(eventOccurrenceKey(e)))).toBe(true);
  });

  it("quiet night: tonight's leftovers first, then later dates up to the cap", () => {
    const hero = [ev("a", "2026-12-20")].map(eventOccurrenceKey);
    const lineup = [ev("a", "2026-12-20"), ev("b", "2026-12-20"), ev("c", "2026-12-21"), ev("d", "2026-12-22"), ev("e", "2026-12-23")];
    const [l] = claimAcrossSections([{ rows: lineup, show: 3, keepAll: (e) => e.date === "2026-12-20" }], eventOccurrenceKey, 2, hero);
    expect(l!.map((e) => e.id)).toEqual(["b", "c", "d"]);
  });

  it("waits while the hero is still loading", () => {
    expect(claimAcrossSections([{ rows: [ev("a", "2026-12-21")], show: 2 }], eventOccurrenceKey, 2, null)).toEqual([null]);
  });
});
