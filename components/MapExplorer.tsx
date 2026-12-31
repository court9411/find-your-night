"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, MapPin, X } from "lucide-react";
import { readCachedCoords, GEO_COORDS_KEY } from "@/lib/geoStorage";
import { NearbyVenue, SelectedVenue, VenuePin } from "@/lib/checkin";
import { useLocation, getLocationPermission } from "@/lib/useLocation";
import { track } from "@/lib/analytics";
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
import { AreaHeat, areaHeatKey, getAreaHeat, nyeStartCenter } from "@/lib/nyeAreaHeat";
import MapView from "@/components/MapView";
import NearbySheet, { SHEET_PEEK_PX } from "@/components/map/NearbySheet";
import Chip from "@/components/ui/Chip";
import CheckInVenuePicker from "@/components/CheckInVenuePicker";
import CheckInConfirmVenue from "@/components/CheckInConfirmVenue";
import MapVenueDetailSheet from "@/components/MapVenueDetailSheet";
import CheckInSheet from "@/components/checkin/CheckInSheet";
import NearbyCheckInCard from "@/components/checkin/NearbyCheckInCard";
import Toast from "@/components/ui/Toast";
import { CheckinPosted, checkinPostedToast } from "@/lib/checkinPrompt";
import { preloadLiveMap, takePins } from "@/lib/mapPreload";
import AddToPhonePrompt from "@/components/checkin/AddToPhonePrompt";
import SaveProgressPrompt from "@/components/checkin/SaveProgressPrompt";

// Kick off the Maps script and the pins request as soon as this module
// loads — before React mounts — so tiles and venues load side by side.
preloadLiveMap();

type Sheet =
  | { name: "closed" }
  | { name: "picker" }
  | { name: "confirm"; venue: NearbyVenue }
  | { name: "info"; venue: SelectedVenue }
  | { name: "checkin"; venue: SelectedVenue };

/** "ask" = not answered yet — show the explainer card before any system prompt. */
type LocationStatus = "pending" | "granted" | "denied" | "ask";

const PINS_REFRESH_MS = 60_000;
const AREA_HEAT_CHECK_MS = 60_000;

function nearCincinnati(c: Coords): boolean {
  return haversineMiles(c, NIGHTLIFE_CENTER) <= MAX_CENTER_ON_USER_MILES;
}

/** Start on a known nearby fix if there is one, else the OTR/Downtown cluster
 *  (further south early on NYE, so The Banks haze is in view). */
function initialCenter(): Coords {
  const cached = readCachedCoords();
  if (cached.precise && nearCincinnati(cached)) return { lat: cached.lat, lng: cached.lng };
  if (!cached.precise) {
    try {
      const preview = new URLSearchParams(window.location.search).get("heat") === "test";
      return nyeStartCenter(new Date(), preview) ?? NIGHTLIFE_CENTER;
    } catch {}
  }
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
  const [peekPx, setPeekPx] = useState(SHEET_PEEK_PX);
  const [toast, setToast] = useState<string | null>(null);
  // Checked in without an account → offer to save the Scout progress.
  const [saveProgressPoints, setSaveProgressPoints] = useState<number | null>(null);
  // Any check-in, admin tests included → then offer the home screen.
  const [addToPhone, setAddToPhone] = useState(false);
  const [promptRefresh, setPromptRefresh] = useState(0);
  const [nearbyPromptShown, setNearbyPromptShown] = useState(false);
  const userMovedMap = useRef(false);
  // Map labels stay below the floating search + chips (and any card under them).
  const topOverlayRef = useRef<HTMLDivElement>(null);
  const [labelTopInset, setLabelTopInset] = useState(0);
  useEffect(() => {
    const el = topOverlayRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      // The bottom padding is just the fade-out gradient — labels may sit under it.
      const fade = parseFloat(getComputedStyle(el).paddingBottom) || 0;
      setLabelTopInset(Math.round(el.getBoundingClientRect().height - fade));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const location = useLocation();

  const [pinsState, setPinsState] = useState<"loading" | "ok" | "error">("loading");

  const pinsLoadedAt = useRef(0);

  function loadPins() {
    return takePins()
      .then((pins) => {
        pinsLoadedAt.current = Date.now();
        setVenues(pins);
        setPinsState("ok");
      })
      // A failed background refresh keeps the pins we have; only an empty
      // map shows the error.
      .catch(() => setPinsState((s) => (s === "ok" ? s : "error")));
  }

  // Pins on mount, then every minute so crowd colors and "12m ago" stay
  // honest while the map is open (reports age out at 90 min).
  useEffect(() => {
    track("map_opened");
    loadPins();
    const t = setInterval(loadPins, PINS_REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  // NYE area haze: worked out again whenever pins refresh, and every minute
  // in case they don't. /map?heat=test previews it early.
  const [areaHeat, setAreaHeat] = useState<AreaHeat[]>([]);
  const [areaHeatFailed, setAreaHeatFailed] = useState(false);
  useEffect(() => {
    function check() {
      try {
        const now = new Date();
        const preview = new URLSearchParams(window.location.search).get("heat") === "test";
        const pinsAgeMinutes = pinsLoadedAt.current ? (now.getTime() - pinsLoadedAt.current) / 60_000 : 0;
        setAreaHeat(getAreaHeat(venues, now, { preview, pinsAgeMinutes }));
      } catch (err) {
        console.error("Area haze check failed:", err);
        setAreaHeat([]);
      }
    }
    check();
    const t = setInterval(check, AREA_HEAT_CHECK_MS);
    return () => clearInterval(t);
  }, [venues]);
  const heatKey = areaHeatFailed || mapError ? null : areaHeatKey(areaHeat);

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
      })
      .catch((err: Error) => {
        setLocationStatus("denied");
        setLocationMessage(err.message);
      });
  }

  useEffect(() => {
    let cancelled = false;
    getLocationPermission().then((state) => {
      if (cancelled) return;
      if (state === "granted") requestLocation();
      else if (state === "denied") {
        setLocationStatus("denied");
        setLocationMessage("denied");
      } else setLocationStatus("ask");
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function focusOnVenueId(id: string) {
    const pin = venues.find((v) => v.id === id);
    if (pin) setFocusCoords({ lat: pin.lat, lng: pin.lng });
  }

  // Posted: recolor the pin right away (optimistic), then re-read the
  // real data; flip the prompt card to "You reported: …"; confirm.
  function handlePosted(result: CheckinPosted) {
    setVenues((prev) =>
      prev.map((v) =>
        v.id === result.venueId
          ? {
              ...v,
              crowdLevel: result.crowdLevel,
              minutesAgo: 0,
              coverAmount: result.coverAmount,
              musicTags: result.musicTags,
              estimate: null,
              // A fresh check-in counts 1 toward the glow; admin tests (seed)
              // never count, same as get_venue_live_density.
              liveScore: result.seed ? v.liveScore : v.liveScore + 1,
            }
          : v
      )
    );
    setSheet({ name: "closed" });
    setPromptRefresh((n) => n + 1);
    setToast(checkinPostedToast(result));
    if (result.anonymous && !result.seed) setSaveProgressPoints(result.pointsAwarded);
    setAddToPhone(true);
    loadPins();
  }

  function openVenue(venue: VenuePin, source: "pin" | "list" = "pin") {
    track("map_pin_tapped", { venue_id: venue.id, source, crowd_level: venue.crowdLevel ?? null });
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

  const showLocationPrompt = (locationStatus === "denied" || locationStatus === "ask") && !promptDismissed;

  return (
    <div className="absolute inset-0">
      {/* Map ends at the sheet's peek so Google's logo/credits stay visible. */}
      <div className="absolute left-0 right-0 top-0" style={{ bottom: peekPx }}>
        <MapView
          venues={venues}
          center={center}
          zoom={DEFAULT_MAP_ZOOM}
          focusCoords={focusCoords}
          userLocation={userLocation}
          filter={filter}
          labelTopInset={labelTopInset}
          onPinClick={openVenue}
          onIdle={setListCenter}
          onUserMove={() => {
            userMovedMap.current = true;
          }}
          onLoadError={setMapError}
          areaHeat={areaHeat}
          onAreaHeatError={() => setAreaHeatFailed(true)}
        />
      </div>

      {/* Top overlay: search pill + filter chips */}
      <div ref={topOverlayRef} className="absolute top-0 left-0 right-0 z-30 pointer-events-none bg-gradient-to-b from-background/90 via-background/50 to-transparent pb-6 pt-[max(12px,env(safe-area-inset-top))]">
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
            <Chip key={f.value} active={filter === f.value} onClick={() => {
                if (f.value !== filter) track("map_filter_changed", { from: filter, to: f.value });
                setFilter(f.value);
              }}
              className="shrink-0"
            >
              {f.label}
            </Chip>
          ))}
        </div>

        {/* In the overlay's flow, so it can't sit on the chips or the cards,
            and pin labels stay clear of it. Taps pass through to the map. */}
        {heatKey && (
          <p className="mx-gutter mt-2.5 w-fit rounded-full border border-line bg-surface/95 px-2.5 py-1 text-[12px] font-medium leading-4 text-foreground">
            {heatKey}
          </p>
        )}

        {showLocationPrompt && (
          <div className="mx-gutter mt-3 flex items-start gap-3 rounded-card bg-surface/95 border border-line p-3 pointer-events-auto backdrop-blur-md">
            <MapPin size={18} className="mt-0.5 shrink-0 text-foreground" aria-hidden />
            <div className="flex-1 min-w-0">
              <p className="text-[14px] font-semibold">Turn on location to see what&apos;s near you</p>
              <p className="mt-0.5 text-meta text-muted">
                {locationStatus === "denied" && locationMessage?.includes("denied")
                  ? "It's blocked right now — allow location for this site in your browser settings."
                  : "We use it to sort spots by distance and to confirm you're really there when you check in. It's never shown to anyone."}
              </p>
              {!(locationStatus === "denied" && locationMessage?.includes("denied")) && (
                <button
                  type="button"
                  onClick={() => {
                    track("location_primer_accepted", { where: "map" });
                    requestLocation();
                  }}
                  className="mt-2 h-11 px-4 rounded-full bg-accent text-black text-[14px] font-bold active:scale-95 transition-transform"
                >
                  Turn on location
                </button>
              )}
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
          <div role="alert" className="mx-gutter mt-3 rounded-card bg-surface/95 border border-crowd-packed/40 p-3 pointer-events-auto backdrop-blur-md">
            <p className="text-[14px] font-semibold text-foreground">The map didn&apos;t load</p>
            <p className="mt-0.5 text-meta text-muted">The list below still works. {mapError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-2 h-11 px-4 rounded-full border border-line text-[14px] font-semibold text-foreground active:scale-95 transition-transform"
            >
              Reload
            </button>
          </div>
        )}
      </div>

      <NearbySheet
        rows={rows}
        showDistance={!!userLocation && nearCincinnati(userLocation)}
        onSelect={(pin) => openVenue(pin, "list")}
        empty={
          pinsState === "loading" ? (
            <p className="px-gutter py-3 text-meta text-muted">Loading spots…</p>
          ) : pinsState === "error" ? (
            <div className="px-gutter py-3">
              <p className="text-meta text-muted">Couldn&apos;t load spots.</p>
              <button
                type="button"
                onClick={() => {
                  setPinsState("loading");
                  loadPins();
                }}
                className="mt-1 h-11 text-[14px] font-semibold text-foreground underline underline-offset-4"
              >
                Try again
              </button>
            </div>
          ) : filter !== "all" ? (
            <div className="px-gutter py-3">
              <p className="text-meta text-muted">Nothing matches this filter around here.</p>
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="mt-1 h-11 text-[14px] font-semibold text-foreground underline underline-offset-4"
              >
                Show all spots
              </button>
            </div>
          ) : (
            <p className="px-gutter py-3 text-meta text-muted">No spots in this area yet. Try moving the map.</p>
          )
        }
        onPeekChange={setPeekPx}
        onReportFirst={
          pinsState === "ok" && !nearbyPromptShown
            ? () => {
                track("map_report_first_tapped");
                setSheet({ name: "picker" });
              }
            : undefined
        }
        header={
          <NearbyCheckInCard
            coords={userLocation}
            refreshKey={promptRefresh}
            onCheckIn={(venue) => setSheet({ name: "checkin", venue })}
            onVisibleChange={setNearbyPromptShown}
            className="mx-gutter mb-2"
          />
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
        <CheckInSheet venue={sheet.venue} onClose={() => setSheet({ name: "closed" })} onPosted={handlePosted} />
      )}

      <Toast message={toast} onDone={() => setToast(null)} />
      {saveProgressPoints != null && !toast && (
        <SaveProgressPrompt points={saveProgressPoints} onDone={() => setSaveProgressPoints(null)} />
      )}
      {addToPhone && (
        <AddToPhonePrompt
          waiting={!!toast || saveProgressPoints != null || sheet.name !== "closed"}
          onDone={() => setAddToPhone(false)}
        />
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
