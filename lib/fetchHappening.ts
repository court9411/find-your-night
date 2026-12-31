import { HappeningItem, HappeningResponse } from "@/lib/happening";

/** How long the page waits before its one retry of tonight's events. */
export const HAPPENING_RETRY_MS = 2000;

/** The request failed, so what's on is unknown. Not the same as "nothing on". */
export class HappeningError extends Error {
  /** Live reports load separately, so they can arrive even when tonight's events didn't. */
  live: HappeningItem[] | null;

  constructor(message: string, live: HappeningItem[] | null = null) {
    super(message);
    this.name = "HappeningError";
    this.live = live;
  }
}

/** Throws HappeningError on any non-2xx; an empty `items` really means none. */
export async function fetchHappening(body: Record<string, unknown>): Promise<HappeningResponse> {
  const res = await fetch("/api/home/happening", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new HappeningError(`/api/home/happening returned ${res.status}`, data?.live ?? null);
  }
  return res.json();
}

/**
 * fetchHappening with one retry. `onRetry` runs once the first try fails.
 * No retry is sent if `isCurrent` says the page has moved on.
 */
export async function fetchHappeningWithRetry(
  body: Record<string, unknown>,
  isCurrent: () => boolean,
  onRetry: () => void
): Promise<HappeningResponse> {
  try {
    return await fetchHappening(body);
  } catch (err) {
    if (!isCurrent()) throw err;
    onRetry();
    await new Promise((resolve) => setTimeout(resolve, HAPPENING_RETRY_MS));
    if (!isCurrent()) throw err;
    return fetchHappening(body);
  }
}
