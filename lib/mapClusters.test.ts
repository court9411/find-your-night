import { describe, expect, it } from "vitest";
import { clusterPoints, clusterRadius, crowdHeat, levelForHeat } from "./mapClusters";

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
