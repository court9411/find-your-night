import { describe, expect, it } from "vitest";
import { shortName } from "./shortName";

describe("shortName", () => {
  it("leaves short names alone, even with asides", () => {
    expect(shortName("Mr. Sushi")).toBe("Mr. Sushi");
    expect(shortName("Six (Touring)")).toBe("Six (Touring)");
    expect(shortName("The Chase - Moxy")).toBe("The Chase - Moxy");
  });

  it("drops a trailing parenthetical", () => {
    expect(shortName("Shires' Rooftop (The View at Shires Garden)")).toBe("Shires' Rooftop");
    expect(shortName("Putt House (at The Foundry Cincinnati)")).toBe("Putt House");
  });

  it("drops a trailing city tag, then the subtitle", () => {
    expect(shortName("The Dinner Detective True Crime Murder Mystery Dinner Show - Cincinnati, OH")).toBe(
      "The Dinner Detective True Crime Murder Mystery Dinner Show"
    );
    expect(shortName("Comedy Showcase Night in Cincinnati")).toBe("Comedy Showcase Night");
  });

  it("keeps the headline of a long 'headline - subtitle' name", () => {
    expect(shortName("Whitechapel - 20th Anniversary Tour")).toBe("Whitechapel");
    expect(shortName("Disney's Beauty and the Beast: The Broadway Musical")).toBe("Disney's Beauty and the Beast");
  });

  it("never shortens to a stub", () => {
    expect(shortName("DJ - A Very Long Night of House and Techno Music")).toBe("DJ - A Very Long Night of House and Techno Music");
  });
});
