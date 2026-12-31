import { beforeEach, describe, expect, it, vi } from "vitest";

// /api/home/happening must report a failure when tonight's events couldn't be
// loaded, so the page never says "No events posted" about a timeout.
type Result = { data: unknown; error: unknown };
const db: { rpc: Result; tables: Record<string, Result> } = { rpc: { data: [], error: null }, tables: {} };

vi.mock("@/lib/supabaseAdmin", () => {
  const builder = (table: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "in", "gt", "eq", "not", "order", "limit"]) b[m] = () => b;
    b.then = (resolve: (v: unknown) => unknown) => resolve(db.tables[table] ?? { data: [], error: null });
    return b;
  };
  return { supabaseAdmin: { from: builder, rpc: async () => db.rpc } };
});

const TIMEOUT = { code: "57014", message: "canceling statement due to statement timeout" };

async function post() {
  const { POST } = await import("@/app/api/home/happening/route");
  const res = await POST(new Request("http://x", { method: "POST", body: JSON.stringify({ window: "tonight" }) }));
  return { status: res.status, body: await res.json() };
}

describe("/api/home/happening failures", () => {
  beforeEach(() => {
    db.rpc = { data: [], error: null };
    db.tables = {};
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("returns an empty list when there really are no events", async () => {
    expect(await post()).toEqual({ status: 200, body: { items: [], live: [] } });
  });

  it("returns 503, not an empty list, when get_tonight_rail times out", async () => {
    db.rpc = { data: null, error: TIMEOUT };
    const { status, body } = await post();
    expect(status).toBe(503);
    expect(body.items).toBeUndefined();
    expect(body.live).toEqual([]);
  });

  it("returns 503 when the events behind the rail can't be read", async () => {
    db.rpc = { data: [{ item_type: "event", id: "e1" }], error: null };
    db.tables.pending_events = { data: null, error: TIMEOUT };
    expect((await post()).status).toBe(503);
  });

  it("returns 503 when the spots behind the rail can't be read", async () => {
    db.rpc = { data: [{ item_type: "venue", id: "v1" }], error: null };
    db.tables.venues = { data: null, error: TIMEOUT };
    expect((await post()).status).toBe(503);
  });
});
