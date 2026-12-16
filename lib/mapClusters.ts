import { CrowdLevel } from "@/lib/checkin";

/**
 * Screen-space clustering for the Live Map's custom pin layer (no
 * markerclusterer — our pins aren't Google markers). Pins whose dots would
 * overlap at the current zoom merge into one count bubble; the bubble takes
 * the color of the hottest LIVE report inside it. Estimates never color a
 * cluster (they never get a crowd color anywhere).
 */

export interface ClusterPoint {
  id: string;
  x: number;
  y: number;
  /** Live crowd heat (see crowdHeat) — 0 for estimates / no report. */
  heat: number;
}

export interface Cluster {
  members: ClusterPoint[];
  x: number;
  y: number;
  /** Highest member heat. */
  heat: number;
}

const HEAT: Record<CrowdLevel, number> = { empty: 1, filling_up: 2, busy: 3, packed: 4 };
const LEVEL_BY_HEAT: (CrowdLevel | null)[] = [null, "empty", "filling_up", "busy", "packed"];

export function crowdHeat(level: CrowdLevel | null | undefined): number {
  return level ? HEAT[level] : 0;
}

export function levelForHeat(heat: number): CrowdLevel | null {
  return LEVEL_BY_HEAT[heat] ?? null;
}

/**
 * Merge radius in px by zoom: none when zoomed in, only true overlaps at the
 * default zoom (15, 14px dots), wider as the map zooms out.
 */
export function clusterRadius(zoom: number): number {
  if (zoom >= 16) return 0;
  if (zoom >= 15) return 14;
  if (zoom >= 14) return 22;
  return 40;
}

/**
 * Greedy clustering: hottest points seed first (so a packed spot anchors
 * its cluster), each seed absorbs every unassigned point within `radius`.
 * Singletons come back as one-member clusters.
 */
export function clusterPoints(points: ClusterPoint[], radius: number): Cluster[] {
  if (radius <= 0) return points.map((p) => ({ members: [p], x: p.x, y: p.y, heat: p.heat }));
  const order = [...points].sort((a, b) => b.heat - a.heat || a.id.localeCompare(b.id));
  const taken = new Set<string>();
  const r2 = radius * radius;
  const out: Cluster[] = [];
  for (const seed of order) {
    if (taken.has(seed.id)) continue;
    taken.add(seed.id);
    const members = [seed];
    for (const p of order) {
      if (taken.has(p.id)) continue;
      const dx = p.x - seed.x;
      const dy = p.y - seed.y;
      if (dx * dx + dy * dy <= r2) {
        taken.add(p.id);
        members.push(p);
      }
    }
    out.push({
      members,
      x: members.reduce((s, m) => s + m.x, 0) / members.length,
      y: members.reduce((s, m) => s + m.y, 0) / members.length,
      heat: Math.max(...members.map((m) => m.heat)),
    });
  }
  return out;
}
