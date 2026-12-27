/**
 * Strip location query params (lat, lng, precise) from anything we send to
 * analytics. /results?lat=…&lng=… carries the user's exact GPS fix in its
 * URL, and PostHog / Vercel Analytics record page URLs — so every outgoing
 * event goes through here first. Only these three params are removed;
 * utm_* and everything else are kept. Page URLs themselves don't change.
 *
 * Works on any string, not just whole URLs: a URL can sit inside another
 * value (autocapture's $elements_chain href attributes, a referrer, a URL
 * nested percent-encoded inside another URL's query).
 */

const NAMES = "lat|lng|precise";
// A param starts after "?" or "&" (or their percent-encodings) and runs to
// the next separator, fragment, quote or whitespace.
const SEP = "\\?|&|%3F|%26";
const EQ = "=|%3D";
const VALUE = "(?:(?!%26|%23)[^&#\\s\"'])*";
const NEXT = "&|%26";
const PARAM = new RegExp(`(${SEP})(?:${NAMES})(?:${EQ})${VALUE}(${NEXT})?`, "gi");
const HAS_PARAM = new RegExp(`(?:${SEP})(?:${NAMES})(?:${EQ})`, "i");

export function stripCoordParams(input: string): string {
  if (!HAS_PARAM.test(input)) return input;
  let out = input;
  let prev: string;
  do {
    prev = out;
    // "?lat=1&x=2" → "?x=2"; "?x=2&lat=1" → "?x=2"; "?lat=1" → "".
    // Each pass removes params that start right after a separator; the
    // loop catches the next one, whose separator the previous match used.
    out = out.replace(PARAM, (_m, sep: string, next: string | undefined) => (next ? sep : ""));
  } while (out !== prev);
  return out;
}

/** Deep copy of `value` with stripCoordParams applied to every string in it,
 *  object keys included ($$heatmap events key their data by page URL). */
export function scrubCoords<T>(value: T): T {
  if (typeof value === "string") return stripCoordParams(value) as T;
  if (Array.isArray(value)) return value.map(scrubCoords) as T;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[stripCoordParams(k)] = scrubCoords(v);
    return out as T;
  }
  return value;
}

type PostHogCapture = {
  properties?: Record<string, unknown>;
  $set?: Record<string, unknown>;
  $set_once?: Record<string, unknown>;
};

/** PostHog before_send: every property, plus $set / $set_once. */
export function scrubPostHogEvent<T extends PostHogCapture>(cr: T | null): T | null {
  if (!cr) return cr;
  const next = { ...cr };
  if (cr.properties) next.properties = scrubCoords(cr.properties);
  if (cr.$set) next.$set = scrubCoords(cr.$set);
  if (cr.$set_once) next.$set_once = scrubCoords(cr.$set_once);
  return next;
}

/** Vercel Analytics beforeSend: the event's url. */
export function scrubVercelEvent<T extends { url: string }>(event: T): T {
  return { ...event, url: stripCoordParams(event.url) };
}
