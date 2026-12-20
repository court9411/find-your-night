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
 * Merge radius in px by zoom: none when zoomed in, tight at the default zoom
 * (15), wider as the map zooms out. Always ≥ the bubble diameter at that
 * zoom (clusterBubbleSize) so two bubbles can't sit on top of each other.
 */
export function clusterRadius(zoom: number): number {
  if (zoom >= 16) return 0;
  if (zoom >= 15) return 22;
  if (zoom >= 14) return 28;
  return 40;
}

/** Bubble diameter: small at street zoom, a bit bigger for big counts. */
export function clusterBubbleSize(zoom: number, count: number): number {
  const base = zoom >= 15 ? 22 : 28;
  return count < 10 ? base : count < 50 ? base + 4 : base + 8;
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
    out.push(makeCluster(members));
  }

  // A cluster's center moves to its members' average, so two neighbors can
  // end up closer than the radius — merge those until none overlap.
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const dx = out[i].x - out[j].x;
        const dy = out[i].y - out[j].y;
        if (dx * dx + dy * dy < r2) {
          out[i] = makeCluster([...out[i].members, ...out[j].members]);
          out.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
  }
  return out;
}

function makeCluster(members: ClusterPoint[]): Cluster {
  return {
    members,
    x: members.reduce((s, m) => s + m.x, 0) / members.length,
    y: members.reduce((s, m) => s + m.y, 0) / members.length,
    heat: Math.max(...members.map((m) => m.heat)),
  };
}

/** One Live Map glow, in the same div-pixel space as the clusters. */
export interface GlowSpot {
  x: number;
  y: number;
  /** live_score driving size/brightness (see glowStyle). */
  score: number;
}

/**
 * Glow spots for the current clustering: one per cluster (a lone pin is a
 * one-member cluster), centered where the bubble or pin is drawn, sized by
 * the STRONGEST member's glow score — not the sum, so three bars with one
 * report each never look like three people at one place. A cluster with no
 * glowing member (only Empty, estimates or no reports) gets no glow, which
 * keeps the glow in step with the bubble's ring color.
 */
export function clusterGlowSpots(clusters: Cluster[], glowScoreOf: (id: string) => number): GlowSpot[] {
  const spots: GlowSpot[] = [];
  for (const c of clusters) {
    const score = Math.max(0, ...c.members.map((m) => glowScoreOf(m.id)));
    if (score > 0) spots.push({ x: c.x, y: c.y, score });
  }
  return spots;
}
