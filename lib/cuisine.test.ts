import { describe, expect, it } from "vitest";
import { capPerKey, cuisineKey } from "./cuisine";

describe("cuisine variety for Eat & drink", () => {
  it("uses the most specific type, else the generic one", () => {
    expect(cuisineKey(["mexican_restaurant", "restaurant", "food", "establishment"])).toBe("mexican_restaurant");
    expect(cuisineKey(["restaurant", "food", "point_of_interest"])).toBe("restaurant");
    expect(cuisineKey(["cafe", "food", "store"])).toBe("cafe");
    expect(cuisineKey(["bar", "point_of_interest"])).toBe("bar");
    expect(cuisineKey(["wine_bar", "bar", "restaurant"])).toBe("wine_bar");
    expect(cuisineKey(null)).toBe("other");
  });

  it("at most 2 per cuisine, keeping order", () => {
    const v = [
      { n: "a", t: ["cafe"] },
      { n: "b", t: ["cafe"] },
      { n: "c", t: ["cafe"] },
      { n: "d", t: ["mexican_restaurant", "restaurant"] },
      { n: "e", t: ["restaurant"] },
      { n: "f", t: ["restaurant"] },
      { n: "g", t: ["restaurant"] },
    ];
    expect(capPerKey(v, (x) => cuisineKey(x.t), 2).map((x) => x.n)).toEqual(["a", "b", "d", "e", "f"]);
  });
});
