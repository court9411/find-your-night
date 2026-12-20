import { describe, expect, it, vi } from "vitest";

// /api/venues/pins must send liveScore for ANY live venue — including one with
// a single, aging check-in (score < 1, confidence_tier 'none') — so one report
// is enough to light the Live Map glow. These are fixtures, not real reports.
const minutesAgo = (m: number) => new Date(Date.now() - m * 60000).toISOString();

const VENUES = [
  { id: "v-single", name: "Single", neighborhood: null, lat: 39.1, lng: -84.5, regular_hours: null, venue_category: "bar", types: [] },
  { id: "v-busy", name: "Busy", neighborhood: null, lat: 39.11, lng: -84.51, regular_hours: null, venue_category: "bar", types: [] },
  { id: "v-quiet", name: "Quiet", neighborhood: null, lat: 39.12, lng: -84.52, regular_hours: null, venue_category: "bar", types: [] },
];
const RECENT = [
  { venue_id: "v-single", crowd_level: "filling_up", cover_amount: null, music_tags: [] },
  { venue_id: "v-busy", crowd_level: "busy", cover_amount: "10", music_tags: [] },
];
const DENSITY = [
  // One check-in ~40 min old: 2^(-40/45) ≈ 0.54, below the 'live' tier of 3.
  { venue_id: "v-single", last_checkin_at: minutesAgo(40), live_score: "0.54", confidence_tier: "none" },
  { venue_id: "v-busy", last_checkin_at: minutesAgo(5), live_score: 4.2, confidence_tier: "live" },
  { venue_id: "v-quiet", last_checkin_at: null, live_score: 0, confidence_tier: "none" },
];

vi.mock("@/lib/supabaseAdmin", () => {
  // Chainable stand-in for the venues query builder; awaiting it yields rows.
  const builder = (data: unknown[]) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "in", "not", "eq"]) b[m] = () => b;
    b.then = (resolve: (v: unknown) => unknown) => resolve({ data, error: null });
    return b;
  };
  return {
    supabaseAdmin: {
      from: (table: string) => builder(table === "venues" ? VENUES : RECENT),
      rpc: async () => ({ data: DENSITY, error: null }),
    },
  };
});

vi.mock("@/lib/busyness", () => ({
  getBusynessProvider: () => ({ estimate: async () => new Map() }),
}));

describe("/api/venues/pins liveScore", () => {
  it("sends the score for a single check-in below the 'live' tier", async () => {
    const { GET } = await import("@/app/api/venues/pins/route");
    const body = await (await GET()).json();
    const byId = Object.fromEntries(body.venues.map((v: { id: string }) => [v.id, v]));

    expect(byId["v-single"].crowdLevel).toBe("filling_up");
    expect(byId["v-single"].liveScore).toBeGreaterThanOrEqual(0.5);
    expect(byId["v-single"].liveScore).toBeLessThanOrEqual(1);
    expect(byId["v-busy"].liveScore).toBe(4.2);
    expect(byId["v-quiet"].liveScore).toBe(0);
  });
});
