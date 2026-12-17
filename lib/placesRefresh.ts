/**
 * Google Places refresh: photos, opening hours and business status for every
 * venue, from ONE Place Details call per venue (tight field mask = one SKU).
 *
 * Shared by the weekly-per-venue cron (app/api/cron/places-refresh) and the
 * one-command backfill (scripts/backfill-places.ts). The script runs under
 * plain Node (native TS stripping), so this file uses no "@/" imports and no
 * TS-only runtime syntax (enums, parameter properties).
 *
 * Why photo *names*: Google's photoUri (lh3.googleusercontent.com/...) is a
 * short-lived signed URL — storing it is why venue photos went 403. The
 * resource name ("places/{id}/photos/{ref}") is what we keep; the browser
 * loads it through /api/place-photo, which resolves a fresh photoUri
 * server-side with the server key.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const PLACES_MAX_AGE_DAYS = 7;
const DETAILS_FIELD_MASK = "id,photos,regularOpeningHours,currentOpeningHours,businessStatus";
const PLACES_BASE = "https://places.googleapis.com/v1";

// ── Photo proxy helpers (also used by app/api/place-photo) ──────────────────

/** "places/ChIJ.../photos/AUc7..." — anything else is refused by the proxy. */
export const PLACE_PHOTO_NAME_RE = /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/;
/** Fixed widths so the CDN cache isn't fragmented by arbitrary sizes. */
export const PLACE_PHOTO_WIDTHS = [400, 800, 1200] as const;
export const DEFAULT_PLACE_PHOTO_WIDTH = 800;

export function snapPhotoWidth(w: number): number {
  if (!Number.isFinite(w) || w <= 0) return DEFAULT_PLACE_PHOTO_WIDTH;
  return PLACE_PHOTO_WIDTHS.find((allowed) => w <= allowed) ?? PLACE_PHOTO_WIDTHS[PLACE_PHOTO_WIDTHS.length - 1];
}

export function placePhotoProxyPath(photoName: string, width: number = DEFAULT_PLACE_PHOTO_WIDTH): string {
  return `/api/place-photo?name=${encodeURIComponent(photoName)}&w=${snapPhotoWidth(width)}`;
}

/** Curated venues use synthetic ids ("curated-…", "manual_…") Google 400s on. */
export function isRealPlaceId(placeId: string | null | undefined): placeId is string {
  return !!placeId && !/^(curated-|manual_)/.test(placeId);
}

// ── Google calls ─────────────────────────────────────────────────────────────

interface PlacePhoto {
  name: string;
  authorAttributions?: { displayName?: string; uri?: string }[];
}

interface PlaceDetails {
  id?: string;
  photos?: PlacePhoto[];
  regularOpeningHours?: unknown;
  currentOpeningHours?: unknown;
  businessStatus?: "OPERATIONAL" | "CLOSED_TEMPORARILY" | "CLOSED_PERMANENTLY" | string;
}

type DetailsResult = { ok: true; data: PlaceDetails } | { ok: false; notFound: boolean; message: string };

async function fetchPlaceDetails(placeId: string, apiKey: string): Promise<DetailsResult> {
  const res = await fetch(`${PLACES_BASE}/places/${encodeURIComponent(placeId)}`, {
    headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": DETAILS_FIELD_MASK },
    cache: "no-store",
  });
  if (res.ok) return { ok: true, data: (await res.json()) as PlaceDetails };
  const message = `Place Details ${res.status}: ${(await res.text()).slice(0, 200)}`;
  // 404 = gone; 400 = id Google no longer recognizes. Both mean "not found".
  return { ok: false, notFound: res.status === 404 || res.status === 400, message };
}

export interface TextSearchCandidate {
  id: string;
  name: string;
  address: string | null;
  distanceM: number | null;
}

export async function textSearchPlace(
  query: string,
  apiKey: string,
  near?: { lat: number; lng: number } | null
): Promise<TextSearchCandidate[]> {
  const body: Record<string, unknown> = { textQuery: query, pageSize: 3 };
  if (near) body.locationBias = { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 2000 } };
  const res = await fetch(`${PLACES_BASE}/places:searchText`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Text Search ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as {
    places?: { id: string; displayName?: { text?: string }; formattedAddress?: string; location?: { latitude: number; longitude: number } }[];
  };
  return (data.places ?? []).map((p) => ({
    id: p.id,
    name: p.displayName?.text ?? "",
    address: p.formattedAddress ?? null,
    distanceM: near && p.location ? metersBetween(near, { lat: p.location.latitude, lng: p.location.longitude }) : null,
  }));
}

function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function nameTokens(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .replace(/\(.*?\)/g, " ")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9 ]/g, " ")
      .split(/\s+/)
      .filter((t) => t && !["the", "and", "of", "cincinnati", "bar", "grill"].includes(t))
  );
}

/** Share of the shorter name's tokens found in the other (0–1). */
export function nameSimilarity(a: string, b: string): number {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  ta.forEach((t) => {
    if (tb.has(t)) shared++;
  });
  return shared / Math.min(ta.size, tb.size);
}

function streetNumber(address: string | null | undefined): string | null {
  return address?.trim().match(/^(\d+)/)?.[1] ?? null;
}

/**
 * High confidence only when the name clearly matches AND the location agrees
 * (≤150 m from our stored coords, or the same street number when we have none).
 * Everything else is "low" — logged for review, never applied.
 */
export function matchConfidence(
  venue: { name: string; address: string | null; lat: number | null; lng: number | null },
  candidate: TextSearchCandidate
): "high" | "low" {
  const nameOk = nameSimilarity(venue.name, candidate.name) >= 0.8;
  const locationOk =
    candidate.distanceM != null
      ? candidate.distanceM <= 150
      : !!streetNumber(venue.address) && streetNumber(venue.address) === streetNumber(candidate.address);
  return nameOk && locationOk ? "high" : "low";
}

// ── Refresh run ──────────────────────────────────────────────────────────────

interface VenueRow {
  id: string;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  place_id: string | null;
  places_refreshed_at: string | null;
}

export interface PlacesRefreshSummary {
  totalVenues: number;
  skippedFresh: number;
  updated: number;
  withPhoto: number;
  withHours: number;
  notFound: { id: string; name: string; placeId: string }[];
  closedPermanently: { id: string; name: string }[];
  closedTemporarily: { id: string; name: string }[];
  /** Google returned a different id for this place — needs a DB-side place_id update. */
  idChanged: { id: string; name: string; oldPlaceId: string; newPlaceId: string }[];
  /** Synthetic place_id — not refreshable until a real id is set DB-side. */
  noRealPlaceId: VenueRow[];
  failed: { name: string; message: string }[];
  /** Stopped early (time budget / limit) — remaining venues roll to the next run. */
  remaining: number;
}

export interface PlacesRefreshOptions {
  supabase: SupabaseClient;
  apiKey: string;
  /** Refresh even if refreshed within PLACES_MAX_AGE_DAYS. */
  force?: boolean;
  /** Max venues to refresh this run. */
  limit?: number;
  /** Stop starting new venues after this many ms (serverless timeout guard). */
  timeBudgetMs?: number;
  /** Pause between Google calls. */
  delayMs?: number;
  onProgress?: (msg: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Supabase errors are plain objects, not Error instances. */
function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    const e = err as { message?: string; code?: string; details?: string };
    return [e.code, e.message, e.details].filter(Boolean).join(" — ");
  }
  return String(err);
}

async function saveDetails(supabase: SupabaseClient, venueId: string, d: PlaceDetails, nowIso: string) {
  const { error: venueError } = await supabase
    .from("venues")
    .update({
      regular_hours: d.regularOpeningHours ?? null,
      regular_hours_fetched_at: nowIso,
      current_opening_hours: d.currentOpeningHours ?? null,
      business_status: d.businessStatus ?? null,
      places_refreshed_at: nowIso,
    })
    .eq("id", venueId);
  if (venueError) throw venueError;

  const photo = d.photos?.[0];
  if (photo && PLACE_PHOTO_NAME_RE.test(photo.name)) {
    const author = photo.authorAttributions?.[0];
    const { error } = await supabase.from("venue_photos").upsert(
      {
        venue_id: venueId,
        photo_source: "google",
        photo_name: photo.name,
        // photo_url is NOT NULL; store the proxy path so every existing
        // reader of photo_url gets a working, non-expiring URL.
        photo_url: placePhotoProxyPath(photo.name),
        attribution_name: author?.displayName ?? null,
        attribution_uri: author?.uri ?? null,
        fetched_at: nowIso,
      },
      { onConflict: "venue_id,photo_source" }
    );
    if (error) throw error;
  } else {
    // Google has no photo for it any more — drop our cached Google row so the
    // card falls back cleanly instead of requesting a dead photo name.
    // Promoter/user/FYN photos are untouched.
    const { error } = await supabase.from("venue_photos").delete().eq("venue_id", venueId).eq("photo_source", "google");
    if (error) throw error;
  }
}

export async function runPlacesRefresh(opts: PlacesRefreshOptions): Promise<PlacesRefreshSummary> {
  const { supabase, apiKey, force = false, limit = Infinity, timeBudgetMs = Infinity, delayMs = 200, onProgress } = opts;
  const started = Date.now();

  const { data, error } = await supabase
    .from("venues")
    .select("id, name, address, lat, lng, place_id, places_refreshed_at")
    .order("places_refreshed_at", { ascending: true, nullsFirst: true })
    .range(0, 4999);
  if (error) throw error;
  const venues = (data ?? []) as VenueRow[];

  const summary: PlacesRefreshSummary = {
    totalVenues: venues.length,
    skippedFresh: 0,
    updated: 0,
    withPhoto: 0,
    withHours: 0,
    notFound: [],
    closedPermanently: [],
    closedTemporarily: [],
    idChanged: [],
    noRealPlaceId: [],
    failed: [],
    remaining: 0,
  };

  const cutoff = Date.now() - PLACES_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  const due: (VenueRow & { place_id: string })[] = [];
  for (const v of venues) {
    if (!isRealPlaceId(v.place_id)) {
      summary.noRealPlaceId.push(v);
    } else if (!force && v.places_refreshed_at && new Date(v.places_refreshed_at).getTime() > cutoff) {
      summary.skippedFresh++;
    } else {
      due.push(v as VenueRow & { place_id: string });
    }
  }

  let processed = 0;
  for (const venue of due) {
    if (processed >= limit || Date.now() - started > timeBudgetMs) break;
    processed++;
    try {
      const result = await fetchPlaceDetails(venue.place_id, apiKey);
      const nowIso = new Date().toISOString();
      if (!result.ok) {
        if (!result.notFound) throw new Error(result.message);
        summary.notFound.push({ id: venue.id, name: venue.name, placeId: venue.place_id });
        // Stamp it so a dead id isn't re-billed every run; it resurfaces weekly.
        await supabase.from("venues").update({ places_refreshed_at: nowIso }).eq("id", venue.id);
      } else {
        const d = result.data;
        await saveDetails(supabase, venue.id, d, nowIso);
        summary.updated++;
        if (d.photos?.length) summary.withPhoto++;
        if (d.regularOpeningHours) summary.withHours++;
        if (d.businessStatus === "CLOSED_PERMANENTLY") summary.closedPermanently.push({ id: venue.id, name: venue.name });
        if (d.businessStatus === "CLOSED_TEMPORARILY") summary.closedTemporarily.push({ id: venue.id, name: venue.name });
        if (d.id && d.id !== venue.place_id) {
          summary.idChanged.push({ id: venue.id, name: venue.name, oldPlaceId: venue.place_id, newPlaceId: d.id });
        }
      }
      onProgress?.(`[${processed}/${due.length}] ${venue.name}`);
    } catch (err) {
      summary.failed.push({ name: venue.name, message: errorMessage(err) });
      onProgress?.(`[${processed}/${due.length}] FAILED ${venue.name}`);
    }
    if (delayMs > 0) await sleep(delayMs);
  }
  summary.remaining = due.length - processed;

  return summary;
}
