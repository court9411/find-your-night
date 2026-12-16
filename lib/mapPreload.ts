import { loadGoogleMaps } from "@/lib/googleMaps";
import { VenuePin } from "@/lib/checkin";

/**
 * Starts the two slow things the Live Map needs — the Maps JS script and the
 * venue pins — the moment the map's code loads, in parallel, instead of
 * waiting for React to mount and run effects one after the other.
 */

const PREFETCH_MAX_AGE_MS = 30_000;
let prefetched: { at: number; promise: Promise<VenuePin[]> } | null = null;

export function fetchPins(): Promise<VenuePin[]> {
  return fetch("/api/venues/pins")
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
    .then((data) => (data.venues ?? []) as VenuePin[]);
}

export function preloadLiveMap(): void {
  if (typeof window === "undefined") return;
  // Errors surface later through MapView's own loadGoogleMaps() call.
  loadGoogleMaps().catch(() => {});
  if (!prefetched) {
    const promise = fetchPins();
    promise.catch(() => {}); // consumer handles it; don't warn as unhandled
    prefetched = { at: Date.now(), promise };
  }
}

/** The prefetched pins if they're fresh (one use), else a new fetch. */
export function takePins(): Promise<VenuePin[]> {
  const p = prefetched;
  prefetched = null;
  if (p && Date.now() - p.at < PREFETCH_MAX_AGE_MS) return p.promise;
  return fetchPins();
}
