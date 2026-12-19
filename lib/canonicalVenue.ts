/**
 * One rule for every event surface: a linked event shows its venue's stored
 * name, so the card, the event page and the venue page it opens never
 * disagree. The flyer-typed venue_name is only for unlinked events.
 *
 * Event queries embed the linked venue with VENUE_EMBED (PostgREST join, same
 * query) and pass each row through canonicalVenueRow().
 */

/** Add to a pending_events select. Extra venue fields a route needs (lat/lng) can sit beside it. */
export const VENUE_EMBED = "venue:venues(name, neighborhood)";

export interface EmbeddedVenue {
  name?: string | null;
  neighborhood?: string | null;
}

/** A neighborhood worth showing — never a ZIP code or a bare number. */
export function cleanNeighborhood(value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v || /^\d/.test(v)) return null;
  return v;
}

type VenueFields = { venue_id?: string | null; venue_name?: string | null; neighborhood?: string | null };

export function withCanonicalVenue<T extends VenueFields>(row: T, venue: EmbeddedVenue | null | undefined): T {
  const linked = row.venue_id && venue ? venue : null;
  return {
    ...row,
    venue_name: linked?.name?.trim() || row.venue_name,
    neighborhood: cleanNeighborhood(linked?.neighborhood) ?? cleanNeighborhood(row.neighborhood),
  } as T;
}

/** For rows that carry the embed as `venue` (object, or a one-item array). */
export function canonicalVenueRow<T extends VenueFields & { venue?: unknown }>(row: T): T {
  const v = Array.isArray(row.venue) ? row.venue[0] : row.venue;
  return withCanonicalVenue(row, (v ?? null) as EmbeddedVenue | null);
}
