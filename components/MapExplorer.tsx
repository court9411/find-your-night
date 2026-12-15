"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, MapPin, X } from "lucide-react";
import { readCachedCoords, GEO_COORDS_KEY } from "@/lib/geoStorage";
import { NearbyVenue, SelectedVenue, VenuePin } from "@/lib/checkin";
import { useLocation } from "@/lib/useLocation";
import { Coords, haversineMiles } from "@/lib/geo";
import {
  MAP_FILTERS,
  MapFilter,
  NIGHTLIFE_CENTER,
  DEFAULT_MAP_ZOOM,
  MAX_CENTER_ON_USER_MILES,
  nearbyPins,
  pinMatchesFilter,
} from "@/lib/mapPins";
import MapView from "@/components/MapView";
import NearbySheet, { SHEET_PEEK_PX } from "@/components/map/NearbySheet";
import Chip from "@/components/ui/Chip";
import CheckInVenuePicker from "@/components/CheckInVenuePicker";
import CheckInConfirmVenue from "@/components/CheckInConfirmVenue";
import MapVenueDetailSheet from "@/components/MapVenueDetailSheet";
import CheckInForm from "@/components/CheckInForm";
import CheckInSuccess from "@/components/CheckInSuccess";

type Sheet =
  | { name: "closed" }
  | { name: "picker" }
  | { name: "confirm"; venue: NearbyVenue }
  | { name: "info"; venue: SelectedVenue }
  | { name: "checkin"; venue: SelectedVenue }
  | { name: "success"; venue: SelectedVenue };

type LocationStatus = "pending" | "granted" | "denied";

const PINS_REFRESH_MS = 60_000;

function nearCincinnati(c: Coords): boolean {
  return haversineMiles(c, NIGHTLIFE_CENTER) <= MAX_CENTER_ON_USER_MILES;
}

/** Start on a known nearby fix if there is one, else the OTR/Downtown cluster. */
function initialCenter(): Coords {
  const cached = readCachedCoords();
  if (cached.precise && nearCincinnati(cached)) return { lat: cached.lat, lng: cached.lng };
  return NIGHTLIFE_CENTER;
}

export default function MapExplorer() {
  const [center] = useState(initialCenter);
  const [venues, setVenues] = useState<VenuePin[]>([]);
  const [filter, setFilter] = useState<MapFilter>("all");
  const [focusCoords, setFocusCoords] = useState<Coords | null>(null);
  const [listCenter, setListCenter] = useState<Coords>(center);
  const [userLocation, setUserLocation] = useState<Coords | null>(null);
  const [locationStatus, setLocationStatus] = useState<LocationStatus>("pending");
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [sheet, setSheet] = useState<Sheet>({ name: "closed" });
  const [mapError, setMapError] = useState<string | null>(null);
  const [proactiveVenue, setProactiveVenue] = useState<NearbyVenue | null>(null);
  const userMovedMap = useRef(false);
  const location = useLocation();

  function loadPins() {
    return fetch("/api/venues/pins")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setVenues(data.venues ?? []);
      })
      .catch(() => {});
  }

  // Pins on mount, then every minute so crowd colors and "12m ago" stay
  // honest while the map is open (reports age out at 90 min).
  useEffect(() => {
    loadPins();
    const t = setInterval(loadPins, PINS_REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  function requestLocation() {
    setLocationStatus("pending");
    location
      .request()
      .then((coords) => {
        const here = { lat: coords.lat, lng: coords.lng };
        setUserLocation(here);
        setLocationStatus("granted");
        setLocationMessage(null);
        try {
          sessionStorage.setItem(GEO_COORDS_KEY, JSON.stringify(here));
        } catch {}
        // Center on the user unless they've already moved the map, or
        // they're far from Cincinnati (nothing to see there yet).
        if (!userMovedMap.current && nearCincinnati(here)) setFocusCoords(here);
        // Best-effort "you're already at a venue" check — silent on failure.
        fetch(`/api/venues/nearby?lat=${here.lat}&lng=${here.lng}`)
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data?.venue) setProactiveVenue(data.venue);
          })
          .catch(() => {});
      })
      .catch((err: Error) => {
        setLocationStatus("denied");
        setLocationMessage(err.message);
      });
  }

  useEffect(() => {
    requestLocation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function focusOnVenueId(id: string) {
    const pin = venues.find((v) => v.id === id);
    if (pin) setFocusCoords({ lat: pin.lat, lng: pin.lng });
  }

  function openVenue(venue: VenuePin) {
    setFocusCoords({ lat: venue.lat, lng: venue.lng });
    setSheet({ name: "info", venue: { id: venue.id, name: venue.name, neighborhood: venue.neighborhood } });
  }

  // Nearby list: measured from the user when we have a real fix nearby,
  // otherwise from wherever the map is looking.
  const distanceFrom = userLocation && nearCincinnati(userLocation) ? userLocation : listCenter;
  const rows = useMemo(
    () => nearbyPins(venues.filter((v) => pinMatchesFilter(v, filter)), distanceFrom),
    [venues, filter, distanceFrom]
  );

  const showLocationPrompt = locationStatus === "denied" && !promptDismissed;

  return (
    <div className="absolute inset-0">
      {/* Map ends at the sheet's peek so Google's logo/credits stay visible. */}
      <div className="absolute left-0 right-0 top-0" style={{ bottom: SHEET_PEEK_PX }}>
        <MapView
          venues={venues}
          center={center}
          zoom={DEFAULT_MAP_ZOOM}
          focusCoords={focusCoords}
          userLocation={userLocation}
          filter={filter}
          onPinClick={openVenue}
          onIdle={setListCenter}
          onUserMove={() => {
            userMovedMap.current = true;
          }}
          onLoadError={setMapError}
        />
      </div>

      {/* Top overlay: search pill + filter chips */}
      <div className="absolute top-0 left-0 right-0 z-30 pointer-events-none bg-gradient-to-b from-background/90 via-background/50 to-transparent pb-6 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="px-gutter pointer-events-auto">
          <button
            type="button"
            onClick={() => setSheet({ name: "picker" })}
            className="w-full h-12 flex items-center gap-2.5 px-4 rounded-full bg-surface/95 border border-line text-left text-muted backdrop-blur-md shadow-lg active:scale-[0.99] transition-transform"
          >
            <Search size={18} aria-hidden className="text-foreground" />
            <span className="text-[15px]">Find a spot to check in</span>
          </button>
        </div>
        <div
          className="mt-2.5 flex gap-2 overflow-x-auto px-gutter pointer-events-auto"
          style={{ scrollbarWidth: "none" }}
          role="group"
          aria-label="Filter spots"
        >
          {MAP_FILTERS.map((f) => (
            <Chip key={f.value} active={filter === f.value} onClick={() => setFilter(f.value)} className="shrink-0">
              {f.label}
            </Chip>
          ))}
        </div>

        {showLocationPrompt && (
          <div className="mx-gutter mt-3 flex items-start gap-3 rounded-card bg-surface/95 border border-line p-3 pointer-events-auto backdrop-blur-md">
            <MapPin size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
            <div className="flex-1 min-w-0">
              <p className="text-[14px] font-semibold">Turn on location to see what&apos;s near you</p>
              <p className="mt-0.5 text-meta text-muted">
                {locationMessage?.includes("denied")
                  ? "It's blocked right now — allow location for this site in your browser settings."
                  : "We use it to sort spots by distance and to match you to the spot you're at when you check in. It's never shown to anyone."}
              </p>
              <button
                type="button"
                onClick={requestLocation}
                className="mt-2 h-9 px-4 rounded-full bg-accent text-black text-[13px] font-bold active:scale-95 transition-transform"
              >
                Turn on location
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPromptDismissed(true)}
              aria-label="Dismiss"
              className="-m-2 w-11 h-11 flex items-center justify-center text-muted shrink-0"
            >
              <X size={18} aria-hidden />
            </button>
          </div>
        )}

        {mapError && (
          <div className="mx-gutter mt-3 rounded-card bg-red-900/80 border border-red-500/40 px-4 py-3 pointer-events-auto">
            <p className="text-red-200 text-xs">{mapError}</p>
          </div>
        )}
      </div>

      <NearbySheet
        rows={rows}
        showDistance={!!userLocation && nearCincinnati(userLocation)}
        onSelect={openVenue}
        header={
          proactiveVenue ? (
            <div className="mx-gutter mb-2 flex items-center gap-3 rounded-card bg-accent/10 border border-accent/30 p-3">
              <MapPin size={18} className="shrink-0 text-accent" aria-hidden />
              <p className="flex-1 min-w-0 text-[14px] leading-snug">
                You&apos;re at <span className="font-bold">{proactiveVenue.name}</span>. Be the first to report it?
              </p>
              <button
                type="button"
                onClick={() => {
                  focusOnVenueId(proactiveVenue.id);
                  setSheet({ name: "confirm", venue: proactiveVenue });
                  setProactiveVenue(null);
                }}
                className="shrink-0 h-9 px-3 rounded-full bg-accent text-black text-[13px] font-bold"
              >
                Check in
              </button>
              <button
                type="button"
                onClick={() => setProactiveVenue(null)}
                aria-label="Not now"
                className="-m-2 w-11 h-11 flex items-center justify-center text-muted shrink-0"
              >
                <X size={16} aria-hidden />
              </button>
            </div>
          ) : null
        }
      />

      {sheet.name === "picker" && (
        <SheetOverlay title="Check In" onClose={() => setSheet({ name: "closed" })}>
          <CheckInVenuePicker
            onNearbyMatch={(venue) => {
              focusOnVenueId(venue.id);
              setSheet({ name: "confirm", venue });
            }}
            onSelectVenue={(venue) => {
              focusOnVenueId(venue.id);
              setSheet({ name: "info", venue });
            }}
          />
        </SheetOverlay>
      )}

      {sheet.name === "confirm" && (
        <SheetOverlay title="Check In" onClose={() => setSheet({ name: "closed" })}>
          <CheckInConfirmVenue
            venue={sheet.venue}
            onConfirm={() => setSheet({ name: "checkin", venue: sheet.venue })}
            onNotThis={() => setSheet({ name: "picker" })}
          />
        </SheetOverlay>
      )}

      {sheet.name === "info" && (
        <MapVenueDetailSheet
          venue={sheet.venue}
          onClose={() => setSheet({ name: "closed" })}
          onCheckIn={() => setSheet({ name: "checkin", venue: sheet.venue })}
        />
      )}

      {sheet.name === "checkin" && (
        <SheetOverlay title="Check In" onClose={() => setSheet({ name: "closed" })}>
          <CheckInForm
            venue={sheet.venue}
            onBack={() => setSheet({ name: "info", venue: sheet.venue })}
            onSubmitted={() => {
              loadPins();
              setSheet({ name: "success", venue: sheet.venue });
            }}
          />
        </SheetOverlay>
      )}

      {sheet.name === "success" && (
        <SheetOverlay title="Check In" onClose={() => setSheet({ name: "closed" })}>
          <CheckInSuccess
            venue={sheet.venue}
            onRefresh={() => setSheet({ name: "checkin", venue: sheet.venue })}
            onDone={() => setSheet({ name: "closed" })}
          />
        </SheetOverlay>
      )}
    </div>
  );
}

function SheetOverlay({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-background flex flex-col">
      <div className="flex items-center justify-between px-5 pt-12 pb-2">
        <span className="font-display font-bold text-lg tracking-wide">{title}</span>
        <button
          onClick={onClose}
          aria-label="Close"
          className="w-11 h-11 rounded-full flex items-center justify-center text-muted active:opacity-70"
        >
          ✕
        </button>
      </div>
      <div className="flex-1 overflow-y-auto pt-4">{children}</div>
    </div>
  );
}
