import { describe, expect, it } from "vitest";
import { badgesFor, levelFor } from "@/lib/scoutProgress";

describe("levelFor", () => {
  it("starts everyone as a Local", () => {
    const l = levelFor(0);
    expect(l.level.name).toBe("Local");
    expect(l.next?.name).toBe("Nightlife Scout");
    expect(l.progress).toBe(0);
    expect(l.pointsToNext).toBe(125);
  });

  it("tracks progress within a level", () => {
    const l = levelFor(50);
    expect(l.level.name).toBe("Local");
    expect(l.progress).toBeCloseTo(0.4);
    expect(l.pointsToNext).toBe(75);
  });

  it("promotes at the threshold", () => {
    expect(levelFor(125).level.name).toBe("Nightlife Scout");
    expect(levelFor(999).level.name).toBe("Nightlife Scout");
    expect(levelFor(1000).level.name).toBe("City Legend");
  });

  it("caps at the top level", () => {
    const l = levelFor(5000);
    expect(l.next).toBeNull();
    expect(l.progress).toBe(1);
    expect(l.pointsToNext).toBeNull();
  });

  it("clamps junk input", () => {
    expect(levelFor(-10).points).toBe(0);
  });
});

const earned = (b: ReturnType<typeof badgesFor>) => b.filter((x) => x.earned).map((x) => x.id);

describe("badgesFor", () => {
  it("nothing earned for a new user, founding badge hidden", () => {
    const b = badgesFor({ checkins: [], ratedNights: 0, isFoundingScout: false });
    expect(earned(b)).toEqual([]);
    expect(b.find((x) => x.id === "founding_scout")).toBeUndefined();
    expect(b.length).toBeGreaterThan(3);
  });

  it("first report and founding scout", () => {
    const b = badgesFor({
      checkins: [{ venueId: "a", createdAt: "2026-12-12T03:00:00Z", neighborhood: "OTR" }], // 10 PM ET
      ratedNights: 0,
      isFoundingScout: true,
    });
    expect(earned(b)).toEqual(["founding_scout", "first_report"]);
  });

  it("night owl only between 1 and 4 AM Cincinnati time", () => {
    const at = (iso: string) => earned(badgesFor({ checkins: [{ venueId: "a", createdAt: iso, neighborhood: null }], ratedNights: 0, isFoundingScout: false }));
    expect(at("2026-12-12T06:30:00Z")).toContain("night_owl"); // 1:30 AM ET
    expect(at("2026-12-12T05:30:00Z")).not.toContain("night_owl"); // 12:30 AM ET
    expect(at("2026-12-12T10:00:00Z")).not.toContain("night_owl"); // 5 AM ET
  });

  it("regular needs 3 different nights, not 3 check-ins in one night", () => {
    const sameNight = ["2026-12-12T01:00:00Z", "2026-12-12T03:00:00Z", "2026-12-12T06:00:00Z"].map((createdAt) => ({ venueId: "a", createdAt, neighborhood: null }));
    expect(earned(badgesFor({ checkins: sameNight, ratedNights: 0, isFoundingScout: false }))).not.toContain("regular");
    const threeNights = ["2026-12-05T02:00:00Z", "2026-12-08T02:00:00Z", "2026-12-12T02:00:00Z"].map((createdAt) => ({ venueId: "a", createdAt, neighborhood: null }));
    expect(earned(badgesFor({ checkins: threeNights, ratedNights: 0, isFoundingScout: false }))).toContain("regular");
  });

  it("explorer counts distinct neighborhoods, case-insensitive", () => {
    const hoods = ["OTR", "otr", "Downtown", "Northside", "Walnut Hills", "Clifton"];
    const checkins = hoods.map((n, i) => ({ venueId: `v${i}`, createdAt: "2026-12-12T02:00:00Z", neighborhood: n }));
    expect(earned(badgesFor({ checkins, ratedNights: 0, isFoundingScout: false }))).toContain("explorer");
    expect(earned(badgesFor({ checkins: checkins.slice(0, 5), ratedNights: 0, isFoundingScout: false }))).not.toContain("explorer");
  });

  it("critic at 5 rated nights", () => {
    expect(earned(badgesFor({ checkins: [], ratedNights: 4, isFoundingScout: false }))).not.toContain("critic");
    expect(earned(badgesFor({ checkins: [], ratedNights: 5, isFoundingScout: false }))).toContain("critic");
  });
});
