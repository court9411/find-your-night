import { VenuePin } from "@/lib/checkin";
import { Coords, haversineMeters } from "@/lib/geo";
import { liveLevel } from "@/lib/mapPins";

/**
 * NYE 2026 area haze on the Live Map. "expected" is a schedule, so it never
 * uses a crowd color and is always labeled. "packed" only ever comes from live
 * Packed reports at two or more different venues in the zone.
 */
export type HeatState = "expected" | "packed";

export interface HeatZone {
  id: string;
  name: string;
  center: Coords;
  radiusM: number;
  /** [start, end) — on at the start minute, off at the end minute. */
  windows: [start: string, end: string][];
}

export interface AreaHeat {
  zone: HeatZone;
  state: HeatState;
}

export const NYE_HEAT_ZONES: HeatZone[] = [
  {
    id: "banks",
    name: "The Banks",
    center: { lat: 39.097, lng: -84.51 },
    radiusM: 330,
    windows: [
      ["2026-12-31T16:00:00-05:00", "2026-12-31T20:15:00-05:00"],
      ["2026-12-31T23:00:00-05:00", "2027-01-01T02:00:00-05:00"],
    ],
  },
  {
    id: "elm-street-plaza",
    name: "Elm Street Plaza",
    center: { lat: 39.1018, lng: -84.5159 },
    radiusM: 200,
    windows: [["2026-12-31T18:00:00-05:00", "2027-01-01T00:30:00-05:00"]],
  },
  {
    id: "otr",
    name: "OTR",
    center: { lat: 39.1097, lng: -84.5135 },
    radiusM: 450,
    windows: [["2026-12-31T21:00:00-05:00", "2027-01-01T02:30:00-05:00"]],
  },
  {
    id: "findlay-market",
    name: "Findlay Market",
    center: { lat: 39.1168, lng: -84.5195 },
    radiusM: 220,
    windows: [["2026-12-31T20:00:00-05:00", "2027-01-01T01:00:00-05:00"]],
  },
];

/** The whole feature is off from here on, live reports included. */
export const NYE_HEAT_END = "2027-01-01T02:30:00-05:00";

const MIN_PACKED_VENUES = 2;

function isExpected(zone: HeatZone, now: Date): boolean {
  const t = now.getTime();
  return zone.windows.some(([start, end]) => t >= Date.parse(start) && t < Date.parse(end));
}

function isPacked(zone: HeatZone, pins: VenuePin[], pinsAgeMinutes: number): boolean {
  const packed = new Set<string>();
  for (const pin of pins) {
    // Age the report by how long ago the pins loaded, so a phone that lost
    // its connection doesn't keep an old report "live".
    const aged = pin.minutesAgo == null ? pin : { ...pin, minutesAgo: pin.minutesAgo + pinsAgeMinutes };
    if (liveLevel(aged) !== "packed") continue;
    if (haversineMeters(zone.center, { lat: pin.lat, lng: pin.lng }) <= zone.radiusM) packed.add(pin.id);
  }
  return packed.size >= MIN_PACKED_VENUES;
}

/**
 * The zones to draw right now. `preview` (/map?heat=test) treats every zone as
 * inside its time window; the end time still applies.
 */
export function getAreaHeat(
  pins: VenuePin[],
  now: Date,
  { preview = false, pinsAgeMinutes = 0 }: { preview?: boolean; pinsAgeMinutes?: number } = {}
): AreaHeat[] {
  if (now.getTime() >= Date.parse(NYE_HEAT_END)) return [];
  const heat: AreaHeat[] = [];
  for (const zone of NYE_HEAT_ZONES) {
    if (isPacked(zone, pins, pinsAgeMinutes)) heat.push({ zone, state: "packed" });
    else if (preview || isExpected(zone, now)) heat.push({ zone, state: "expected" });
  }
  return heat;
}

/** Far enough south that The Banks clears the Nearby sheet. */
const EARLY_START_CENTER: Coords = { lat: 39.1018, lng: -84.513 };
const EARLY_START = { from: "2026-12-31T16:00:00-05:00", until: "2026-12-31T20:15:00-05:00" };

/**
 * Where the map opens until The Banks goes off at 8:15 PM, for people with no
 * saved location. The usual center hides The Banks behind the Nearby sheet, leaving
 * the key with no haze. null = use the usual center.
 */
export function nyeStartCenter(now: Date, preview = false): Coords | null {
  const t = now.getTime();
  const early = t >= Date.parse(EARLY_START.from) && t < Date.parse(EARLY_START.until);
  const previewing = preview && t < Date.parse(NYE_HEAT_END);
  return early || previewing ? EARLY_START_CENTER : null;
}

/** The map key, or null when no zone shows. */
export function areaHeatKey(heat: AreaHeat[]): string | null {
  if (heat.length === 0) return null;
  const expected = "Orange: expected busy tonight";
  return heat.some((h) => h.state === "packed") ? `${expected} · Red: packed right now` : expected;
}
