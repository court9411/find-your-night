import { describe, expect, it } from "vitest";
import { clusterGlowSpots, clusterPoints, clusterRadius, crowdHeat, levelForHeat } from "./mapClusters";

describe("map clustering", () => {
  it("merges points inside the radius and keeps the rest single", () => {
    const out = clusterPoints(
      [
        { id: "a", x: 0, y: 0, heat: 0 },
        { id: "b", x: 10, y: 0, heat: 0 },
        { id: "c", x: 200, y: 0, heat: 0 },
      ],
      20
    );
    expect(out.map((c) => c.members.map((m) => m.id).sort())).toEqual([["a", "b"], ["c"]]);
  });

  it("colors a cluster by its hottest live member", () => {
    const [cluster] = clusterPoints(
      [
        { id: "quiet", x: 0, y: 0, heat: crowdHeat("empty") },
        { id: "packed", x: 5, y: 5, heat: crowdHeat("packed") },
        { id: "estimate", x: 3, y: 0, heat: crowdHeat(null) },
      ],
      40
    );
    expect(cluster.members).toHaveLength(3);
    expect(levelForHeat(cluster.heat)).toBe("packed");
  });

  it("estimates and unreported spots never color a cluster", () => {
    const [cluster] = clusterPoints(
      [
        { id: "a", x: 0, y: 0, heat: 0 },
        { id: "b", x: 1, y: 1, heat: 0 },
      ],
      40
    );
    expect(levelForHeat(cluster.heat)).toBeNull();
  });

  it("never leaves two clusters closer than the radius", () => {
    // Chain of points 15px apart: greedy seeding alone would leave
    // neighboring clusters overlapping.
    const pts = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, x: i * 15, y: 0, heat: 0 }));
    const out = clusterPoints(pts, 22);
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) expect(Math.hypot(out[i].x - out[j].x, out[i].y - out[j].y)).toBeGreaterThanOrEqual(22);
    expect(out.reduce((n, c) => n + c.members.length, 0)).toBe(8);
  });

  it("stops clustering when zoomed in", () => {
    expect(clusterRadius(16)).toBe(0);
    expect(clusterRadius(12)).toBeGreaterThan(clusterRadius(15));
    const pts = [
      { id: "a", x: 0, y: 0, heat: 0 },
      { id: "b", x: 0, y: 0, heat: 0 },
    ];
    expect(clusterPoints(pts, 0)).toHaveLength(2);
  });
});

describe("cluster glow", () => {
  // Glow scores per venue (0 = doesn't glow: Empty, estimate, no report).
  const scores: Record<string, number> = { motr: 1, pitiful: 4, woodward: 0, alice: 0, quiet: 0, leo: 0.3 };
  const scoreOf = (id: string) => scores[id] ?? 0;
  const p = (id: string, x: number, y: number, heat = 0) => ({ id, x, y, heat });

  it("one glow per bubble, centered on it, at the strongest member's score", () => {
    const clusters = clusterPoints([p("motr", 0, 0, 2), p("pitiful", 10, 0, 3), p("woodward", 5, 8)], 22);
    expect(clusters).toHaveLength(1);
    const spots = clusterGlowSpots(clusters, scoreOf);
    expect(spots).toEqual([{ x: clusters[0].x, y: clusters[0].y, score: 4 }]);
  });

  it("strongest, not the sum", () => {
    const spots = clusterGlowSpots(clusterPoints([p("motr", 0, 0, 2), p("leo", 5, 0, 2)], 22), scoreOf);
    expect(spots.map((s) => s.score)).toEqual([1]);
  });

  it("no glow for a bubble with no glowing member", () => {
    expect(clusterGlowSpots(clusterPoints([p("alice", 0, 0, 1), p("quiet", 5, 0)], 22), scoreOf)).toEqual([]);
  });

  it("lone pins glow at their own spot; clustered members don't glow twice", () => {
    const clusters = clusterPoints([p("motr", 0, 0, 2), p("pitiful", 10, 0, 3), p("leo", 300, 40, 2)], 22);
    const spots = clusterGlowSpots(clusters, scoreOf);
    expect(spots).toHaveLength(2);
    expect(spots).toContainEqual({ x: 300, y: 40, score: 0.3 });
  });
});
