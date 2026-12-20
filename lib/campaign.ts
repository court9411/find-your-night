/**
 * First-touch campaign (utm_*) for this tab session — e.g. which NYE QR code
 * (card vs bar tent, and which venue's tent) brought someone in. Saved once,
 * from the landing URL, so a later event (checkin_completed) can report it
 * even after "/" redirects to /results without the query string, and even
 * if the PostHog person changes (anonymous sign-in on check-in).
 *
 * sessionStorage is fine here: losing it only loses attribution, never
 * anything the user cares about.
 */
const KEY = "fyn:first_utm";
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content"] as const;

export type FirstTouchUtm = {
  first_utm_source: string | null;
  first_utm_medium: string | null;
  first_utm_campaign: string | null;
  first_utm_content: string | null;
};

const EMPTY: FirstTouchUtm = { first_utm_source: null, first_utm_medium: null, first_utm_campaign: null, first_utm_content: null };

type KV = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): KV | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** Save utm_* from the landing URL, once per tab session (first touch wins). */
export function rememberCampaign(search?: string, storage: KV | null = defaultStorage()): void {
  if (!storage) return;
  try {
    if (storage.getItem(KEY)) return;
    const params = new URLSearchParams(search ?? (typeof window !== "undefined" ? window.location.search : ""));
    const found: FirstTouchUtm = { ...EMPTY };
    let any = false;
    for (const k of UTM_KEYS) {
      const v = params.get(k)?.trim();
      if (v) {
        found[`first_${k}`] = v.slice(0, 100);
        any = true;
      }
    }
    if (any) storage.setItem(KEY, JSON.stringify(found));
  } catch {
    // never break the app for analytics
  }
}

/** This tab session's first-touch utm_* (all null for a direct/organic visit). */
export function firstTouchUtm(storage: KV | null = defaultStorage()): FirstTouchUtm {
  try {
    const raw = storage?.getItem(KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}
