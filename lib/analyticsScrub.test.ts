import { describe, expect, it } from "vitest";
import { scrubCoords, scrubPostHogEvent, scrubVercelEvent, stripCoordParams } from "./analyticsScrub";

const R = "https://findyournight.app/results";

describe("stripCoordParams", () => {
  it.each([
    [`${R}?lat=39.1096&lng=-84.5148&precise=1`, R],
    [`${R}?lat=39.1&lng=-84.5&precise=1&utm_source=nye&utm_content=tent-3`, `${R}?utm_source=nye&utm_content=tent-3`],
    [`${R}?utm_source=nye&lat=39.1&utm_content=tent-3&lng=-84.5`, `${R}?utm_source=nye&utm_content=tent-3`],
    [`${R}?utm_source=nye&lat=39.1&lng=-84.5`, `${R}?utm_source=nye`],
    [`${R}?lat=39.1&lng=-84.5#top`, `${R}#top`],
    ["/results?precise=1&lat=1&lng=2", "/results"],
    [`${R}?LAT=39.1&Lng=-84.5`, R],
  ])("%s", (input, expected) => {
    expect(stripCoordParams(input)).toBe(expected);
  });

  it("leaves URLs and text without those params untouched", () => {
    for (const s of [`${R}?utm_source=nye`, "https://x.com/?platform=ios&plat=1", "?latitude=1", "lat=39.1 near me", R]) {
      expect(stripCoordParams(s)).toBe(s);
    }
  });

  it("strips URLs inside other strings (autocapture element chains)", () => {
    const chain = 'a:text="Tonight"href="/results?lat=39.1&lng=-84.5&precise=1"nth-child="2";div.card';
    expect(stripCoordParams(chain)).toBe('a:text="Tonight"href="/results"nth-child="2";div.card');
  });

  it("strips a percent-encoded URL nested in another URL's query", () => {
    const nested = `${R}?next=%2Fresults%3Flat%3D39.1%26lng%3D-84.5%26utm_source%3Dnye`;
    expect(stripCoordParams(nested)).toBe(`${R}?next=%2Fresults%3Futm_source%3Dnye`);
  });
});

describe("scrubPostHogEvent", () => {
  it("cleans every URL property, $set and $set_once; keeps utm_* and non-strings", () => {
    const url = `${R}?lat=39.1&lng=-84.5&precise=1&utm_source=nye&utm_content=tent-3`;
    const clean = `${R}?utm_source=nye&utm_content=tent-3`;
    const out = scrubPostHogEvent({
      uuid: "u",
      event: "$pageview",
      properties: {
        $current_url: url,
        $referrer: url,
        $session_entry_url: url,
        $initial_current_url: url,
        $pathname: "/results",
        utm_source: "nye",
        $set: { $current_url: url },
        nested: { list: [url, 3, true, null] },
        count: 7,
      },
      $set: { $initial_current_url: url, $current_url: url },
      $set_once: { $initial_current_url: url, $initial_referrer: url, $initial_utm_source: "nye" },
    });
    expect(out!.properties).toEqual({
      $current_url: clean,
      $referrer: clean,
      $session_entry_url: clean,
      $initial_current_url: clean,
      $pathname: "/results",
      utm_source: "nye",
      $set: { $current_url: clean },
      nested: { list: [clean, 3, true, null] },
      count: 7,
    });
    expect(out!.$set).toEqual({ $initial_current_url: clean, $current_url: clean });
    expect(out!.$set_once).toEqual({ $initial_current_url: clean, $initial_referrer: clean, $initial_utm_source: "nye" });
    expect(JSON.stringify(out)).not.toMatch(/39\.1|-84\.5|precise/);
  });

  it("passes null (an event another hook dropped) through", () => {
    expect(scrubPostHogEvent(null)).toBeNull();
  });

  it("doesn't mutate the original event", () => {
    const props = { $current_url: `${R}?lat=1&lng=2` };
    scrubPostHogEvent({ properties: props });
    expect(props.$current_url).toBe(`${R}?lat=1&lng=2`);
  });
});

describe("scrubVercelEvent / scrubCoords", () => {
  it("cleans the pageview url, keeps utm_* and the event type", () => {
    expect(scrubVercelEvent({ type: "pageview", url: `${R}?lat=1&lng=2&precise=1&utm_source=nye` })).toEqual({
      type: "pageview",
      url: `${R}?utm_source=nye`,
    });
  });

  it("cleans object keys too ($$heatmap data is keyed by page URL)", () => {
    expect(scrubCoords({ $heatmap_data: { [`${R}?lat=1&lng=2&utm_source=nye`]: [{ x: 1 }] } })).toEqual({
      $heatmap_data: { [`${R}?utm_source=nye`]: [{ x: 1 }] },
    });
  });

  it("keeps Dates and numbers as they are", () => {
    const d = new Date(0);
    expect(scrubCoords({ d, n: 39.1 })).toEqual({ d, n: 39.1 });
  });
});
