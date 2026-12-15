import { describe, expect, it } from "vitest";
import { daytimeKind, mixByKind, DaytimeKind } from "./daytimePicks";

describe("daytimeKind", () => {
  it("sorts places into kinds, museum before café", () => {
    expect(daytimeKind({ name: "Taft Museum of Art", types: ["cafe", "museum", "food"] })).toBe("arts");
    expect(daytimeKind({ name: "Eden Park", types: ["tourist_attraction", "park"] })).toBe("outdoors");
    expect(daytimeKind({ name: "Newport Aquarium", types: ["aquarium", "tourist_attraction"] })).toBe("attraction");
    expect(daytimeKind({ name: "BLOC Coffee Company", types: ["cafe", "food"] })).toBe("cafe");
    expect(daytimeKind({ name: "Findlay Market", types: ["store", "food"] })).toBe("market");
  });

  it("drops things that aren't daytime outings", () => {
    expect(daytimeKind({ name: "Fountain Square South Garage", types: ["parking", "park"] })).toBeNull();
    expect(daytimeKind({ name: "21c Museum Hotel Cincinnati", types: ["museum", "lodging"] })).toBeNull();
    expect(daytimeKind({ name: "Vent Haven Museum (by appointment only)", types: ["museum"] })).toBeNull();
    expect(daytimeKind({ name: "Pins Mechanical Co.", types: ["bar", "bowling_alley"] })).toBeNull();
    expect(daytimeKind({ name: "Kroger Marketplace", types: ["grocery_or_supermarket"] })).toBeNull();
    expect(daytimeKind({ name: "McDonald's", types: ["restaurant", "food"] })).toBeNull();
  });
});

describe("mixByKind", () => {
  type I = { n: string; k: DaytimeKind };
  const k = (i: I) => i.k;
  const items: I[] = [
    { n: "cafe1", k: "cafe" },
    { n: "cafe2", k: "cafe" },
    { n: "art1", k: "arts" },
    { n: "cafe3", k: "cafe" },
    { n: "art2", k: "arts" },
    { n: "park1", k: "outdoors" },
    { n: "art3", k: "arts" },
  ];

  it("takes turns between kinds, cafés last and capped at one", () => {
    expect(mixByKind(items, k, 10).map((i) => i.n)).toEqual(["art1", "park1", "cafe1", "art2", "art3"]);
  });

  it("respects the limit", () => {
    expect(mixByKind(items, k, 3).map((i) => i.n)).toEqual(["art1", "park1", "cafe1"]);
  });

  it("returns nothing when only one kind is open", () => {
    expect(mixByKind(items.filter((i) => i.k === "cafe"), k, 5)).toEqual([]);
  });
});
