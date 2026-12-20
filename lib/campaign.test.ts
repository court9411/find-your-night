import { describe, expect, it } from "vitest";
import { firstTouchUtm, rememberCampaign } from "./campaign";

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe("first-touch campaign", () => {
  it("saves the bar-tent QR's utm_* including the venue", () => {
    const s = memoryStorage();
    rememberCampaign("?utm_source=bar_tent&utm_medium=qr&utm_campaign=nye2026&utm_content=nicelifeotr", s);
    expect(firstTouchUtm(s)).toEqual({
      first_utm_source: "bar_tent",
      first_utm_medium: "qr",
      first_utm_campaign: "nye2026",
      first_utm_content: "nicelifeotr",
    });
  });

  it("first touch wins: a later page without (or with other) utm doesn't overwrite", () => {
    const s = memoryStorage();
    rememberCampaign("?utm_source=card&utm_medium=qr&utm_campaign=nye2026", s);
    rememberCampaign("", s);
    rememberCampaign("?utm_source=instagram", s);
    expect(firstTouchUtm(s).first_utm_source).toBe("card");
    expect(firstTouchUtm(s).first_utm_content).toBeNull();
  });

  it("direct visit: all null, and a later campaign link still counts", () => {
    const s = memoryStorage();
    rememberCampaign("?foo=1", s);
    expect(firstTouchUtm(s)).toEqual({ first_utm_source: null, first_utm_medium: null, first_utm_campaign: null, first_utm_content: null });
    rememberCampaign("?utm_source=card", s);
    expect(firstTouchUtm(s).first_utm_source).toBe("card");
  });

  it("no storage never throws", () => {
    expect(() => rememberCampaign("?utm_source=card", null)).not.toThrow();
    expect(firstTouchUtm(null).first_utm_source).toBeNull();
  });
});
