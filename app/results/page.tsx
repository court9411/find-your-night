"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MapPin, Search, X } from "lucide-react";
import { Coords } from "@/lib/geo";
import { readCachedCoords, GEO_COORDS_KEY, GEO_DENIED_KEY } from "@/lib/geoStorage";
import { useLocation, getLocationPermission } from "@/lib/useLocation";
import LocationPrimer from "@/components/LocationPrimer";
import { track } from "@/lib/analytics";
import { getAnonId } from "@/lib/anon";
import { createClient } from "@/lib/supabase/client";
import HostEventLink from "@/components/HostEventLink";
import PicksSearch from "@/components/PicksSearch";
import AppHeader from "@/components/AppHeader";
import LocationPill from "@/components/home/LocationPill";
import HappeningSection from "@/components/home/HappeningSection";
import NyePicks from "@/components/home/NyePicks";
import FindMyNightBanner from "@/components/home/FindMyNightBanner";
import HomeFeedSections from "@/components/home/HomeFeedSections";
import Chip from "@/components/ui/Chip";
import { HappeningResponse, HappeningItem, HomeWindow, isHappeningNow, MIN_SECTION_ITEMS } from "@/lib/happening";
import { fetchHappening, fetchHappeningWithRetry, HappeningError } from "@/lib/fetchHappening";
import DidYouGoCard from "@/components/DidYouGoCard";
import VisitSurveyModal from "@/components/VisitSurveyModal";
import { PendingVisit } from "@/lib/visitSurvey";
import NearbyCheckInCard from "@/components/checkin/NearbyCheckInCard";
import CheckInSheet from "@/components/checkin/CheckInSheet";
import Toast from "@/components/ui/Toast";
import { CheckinPosted, checkinPostedToast } from "@/lib/checkinPrompt";
import { eventOccurrenceKey, uniqueSoonestById } from "@/lib/feedDedupe";
import { isNyePicksWindow, matchNyePicks, NyePickRow } from "@/lib/nyePicks";
import HappeningSkeleton from "@/components/home/HappeningSkeleton";
import AddToPhonePrompt from "@/components/checkin/AddToPhonePrompt";
import SaveProgressPrompt from "@/components/checkin/SaveProgressPrompt";

/** Each item once per rail — its soonest occurrence (see lib/feedDedupe). */
function uniqueItems(items: HappeningItem[]): HappeningItem[] {
  return uniqueSoonestById(items, (i) => `${i.kind}-${i.id}`, (i) => (i.startAt ? Date.parse(i.startAt) : null));
}

const HOME_WINDOWS: { value: HomeWindow; label: string }[] = [
  { value: "now", label: "Now" },
  { value: "tonight", label: "Tonight" },
  { value: "weekend", label: "Weekend" },
];

const WINDOW_TITLES: Record<HomeWindow, string> = {
  now: "Happening now",
  tonight: "Happening tonight",
  weekend: "This weekend",
};

const EMPTY_COPY: Record<HomeWindow, string> = {
  now: "Nothing on in the next hour.",
  tonight: "No events posted for tonight yet.",
  weekend: "Nothing posted for this weekend yet.",
};

const HEADER_DATE_FMT = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

function TonightContent() {
  const params = useSearchParams();

  const latParam = params.get("lat");
  const lngParam = params.get("lng");
  const hasParamCoords = latParam !== null && lngParam !== null;

  // Picks (via usePicksHref) falls back to a bare "/results" when nothing's
  // cached yet, and this page used to redirect to "/" when that happened —
  // which then bounced bypassed/onboarded users straight to Live Map,
  // making the Picks tab look broken. Degrade to a cached or fallback
  // location instead, same as MapExplorer already does, so Picks always
  // renders something.
  const cachedCoords = !hasParamCoords ? readCachedCoords() : null;

  const initialCoords: Coords = hasParamCoords
    ? { lat: Number(latParam), lng: Number(lngParam) }
    : { lat: cachedCoords!.lat, lng: cachedCoords!.lng };

  const initialIsPrecise = hasParamCoords ? params.get("precise") === "1" : (cachedCoords?.precise ?? false);

  // Both start pinned to whatever's immediately available (URL params, or a
  // cached-or-fallback read) so the page paints instantly, but neither is
  // trustworthy for rail/distance queries until locationReady flips true —
  // see the geolocation effect below, which is the only thing allowed to
  // move them off that starting point.
  const [userCoords, setUserCoords] = useState<Coords>(initialCoords);
  const [isPrecise, setIsPrecise] = useState<boolean>(initialIsPrecise);
  // True once we have a coordinate worth querying with: either an explicit
  // URL-provided fix, an already-cached precise fix, the geolocation request
  // below has resolved/denied/failed, or location hasn't been answered yet
  // (then the fallback is used on purpose until "Near me" is tapped). Gates
  // the happening fetch and mounting the feed sections, so nothing queries
  // the downtown fallback while a real fix is on its way — that's the
  // "flash wrong distance then jump" bug. The top section's
  // skeleton doubles as the "resolving location" state.
  const [locationReady, setLocationReady] = useState<boolean>(hasParamCoords || !!cachedCoords?.precise);

  const { request: requestLocation } = useLocation();
  // The nearby check-in prompt needs a fresh device fix, not the
  // session-cached one the feed paints from (the user may have moved bars).
  const [promptCoords, setPromptCoords] = useState<Coords | null>(null);

  // First fix: if they've already allowed location, just get it. Otherwise
  // the feed loads without it, and "Near me" explains why (LocationPrimer)
  // before triggering the system prompt. Never opened by itself.
  const [showPrimer, setShowPrimer] = useState(false);
  // Location hasn't been answered yet → offer "Near me".
  const [canAskLocation, setCanAskLocation] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    // Set on every mount, not only at init: React dev mode (StrictMode)
    // mounts, unmounts and remounts, which left this false for good and
    // stopped the location step, so the feed never loaded under next dev.
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function markDenied() {
    try {
      sessionStorage.setItem(GEO_DENIED_KEY, "1");
    } catch {}
  }

  function getFirstFix() {
    requestLocation()
      .then((loc) => {
        if (!mounted.current) return;
        const next = { lat: loc.lat, lng: loc.lng };
        setUserCoords(next);
        setIsPrecise(true);
        setPromptCoords(next);
        track("location_granted", { source: "tonight" });
        try {
          sessionStorage.setItem(GEO_COORDS_KEY, JSON.stringify(next));
        } catch {}
      })
      .catch(() => {
        if (!mounted.current) return;
        // Denied or failed — stay on the fallback coords, isPrecise stays false.
        markDenied();
        track("location_denied", { source: "tonight" });
      })
      .finally(() => {
        if (mounted.current) setLocationReady(true);
      });
  }

  useEffect(() => {
    if (initialIsPrecise) return;
    // Already said no this session — proceed on the fallback intentionally,
    // not silently: isPrecise stays false so distance is hidden downstream.
    const saidNo = sessionStorage.getItem(GEO_DENIED_KEY) === "1";
    if (saidNo) setLocationReady(true);
    getLocationPermission().then((state) => {
      if (!mounted.current) return;
      // "Not now" also sets the session flag, so trust the browser's
      // "prompt" over it; the flag only decides when the browser can't say.
      if (state === "prompt" || (state === "unknown" && !saidNo)) {
        setCanAskLocation(true);
        setLocationReady(true);
        return;
      }
      if (locationReady || saidNo) return;
      if (state === "granted") getFirstFix();
      else {
        markDenied();
        setLocationReady(true);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Feed started from a cached precise fix — refresh quietly for the prompt
  // only (permission was already granted, so this doesn't re-ask).
  useEffect(() => {
    if (hasParamCoords || !cachedCoords?.precise) return;
    let cancelled = false;
    requestLocation()
      .then((loc) => {
        if (!cancelled) setPromptCoords({ lat: loc.lat, lng: loc.lng });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [checkinVenue, setCheckinVenue] = useState<{ id: string; name: string } | null>(null);
  const [promptRefresh, setPromptRefresh] = useState(0);
  const [happeningRefresh, setHappeningRefresh] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  // Checked in without an account → offer to save the Scout progress.
  const [saveProgressPoints, setSaveProgressPoints] = useState<number | null>(null);
  // Any check-in, admin tests included → then offer the home screen.
  const [addToPhone, setAddToPhone] = useState(false);

  // Landing here right after account deletion: confirm it, then drop the
  // flag from the URL so a refresh or share doesn't repeat the toast.
  const justDeleted = params.get("deleted") === "1";
  useEffect(() => {
    if (!justDeleted) return;
    setToast("Your account was deleted.");
    const url = new URL(window.location.href);
    url.searchParams.delete("deleted");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
  }, [justDeleted]);

  function handleCheckinPosted(result: CheckinPosted) {
    setCheckinVenue(null);
    setPromptRefresh((n) => n + 1);
    setHappeningRefresh((n) => n + 1);
    setToast(checkinPostedToast(result));
    if (result.anonymous && !result.seed) setSaveProgressPoints(result.pointsAwarded);
    setAddToPhone(true);
  }

  const [userId, setUserId] = useState<string | null>(null);
  const [pendingVisit, setPendingVisit] = useState<PendingVisit | null>(null);
  const [surveyOpen, setSurveyOpen] = useState(false);
  const [searchActive, setSearchActive] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [homeWindow, setHomeWindow] = useState<HomeWindow>("tonight");
  const [happening, setHappening] = useState<HappeningResponse | null>(null);
  const [happeningFailed, setHappeningFailed] = useState(false);
  // First try failed, one retry on its way: The Lineup stops waiting for it.
  const [happeningRetrying, setHappeningRetrying] = useState(false);
  const [weekendItems, setWeekendItems] = useState<HappeningItem[] | null>(null);

  async function fetchPendingVisit() {
    try {
      const res = await fetch("/api/visits/pending");
      if (!res.ok) return;
      const data = await res.json();
      setPendingVisit(data.visit ?? null);
    } catch (err) {
      console.error("Failed to load pending visit prompt:", err);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function loadUser() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!cancelled) setUserId(user?.id ?? null);
    }
    loadUser();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!userId) {
      setPendingVisit(null);
      return;
    }
    fetchPendingVisit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Top-of-page section: tonight's items + live reports. Gated on
  // locationReady — never query against the fallback coords mid-resolve.
  // isPrecise only changes together with userCoords, so it's not a dep.
  useEffect(() => {
    if (!locationReady) return;
    let cancelled = false;
    // A post-check-in refresh keeps the current sections on screen.
    if (happeningRefresh === 0) setHappening(null);
    setHappeningRetrying(false);
    fetchHappeningWithRetry(
      { window: "tonight", userId, anonId: getAnonId(), lat: userCoords.lat, lng: userCoords.lng },
      () => !cancelled,
      () => setHappeningRetrying(true)
    )
      .then((data) => {
        if (cancelled) return;
        setHappening(data);
        setHappeningFailed(false);
        track("results_viewed", { venue_count: data.items.length, precise_location: isPrecise });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Failed to load happening section:", err);
        const live = err instanceof HappeningError ? err.live : null;
        // A failed refresh keeps what's already on screen.
        setHappening((prev) => ({ items: prev?.items ?? [], live: live ?? prev?.live ?? [] }));
        setHappeningFailed(true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userCoords.lat, userCoords.lng, userId, locationReady, happeningRefresh]);

  // Weekend loads lazily, the first time its chip is picked.
  useEffect(() => {
    if (homeWindow !== "weekend" || weekendItems !== null) return;
    let cancelled = false;
    fetchHappening({ window: "weekend" })
      .then((data) => {
        if (!cancelled) setWeekendItems(data.items);
      })
      .catch(() => {
        if (!cancelled) setWeekendItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [homeWindow, weekendItems]);

  // NYE picks load on their own: nothing waits for them, and a failure just
  // leaves the block hidden.
  const nyeWindow = isNyePicksWindow();
  const [loadedNyePicks, setLoadedNyePicks] = useState<NyePickRow[]>([]);
  useEffect(() => {
    if (!nyeWindow) return;
    let cancelled = false;
    fetch("/api/events/lineup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ limit: 200 }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setLoadedNyePicks(matchNyePicks(data?.events ?? []));
      })
      .catch((err) => console.error("Failed to load NYE picks:", err));
    return () => {
      cancelled = true;
    };
  }, [nyeWindow]);
  const showNyePicks = nyeWindow && homeWindow === "tonight" && loadedNyePicks.length > 0;
  const nyeKeys = useMemo(
    () => (showNyePicks ? loadedNyePicks.map((p) => eventOccurrenceKey(p.event)) : []),
    [showNyePicks, loadedNyePicks]
  );

  const rawWindowItems: HappeningItem[] | null =
    homeWindow === "weekend"
      ? weekendItems
      : happening === null
        ? null
        : homeWindow === "now"
          ? happening.items.filter((i) => isHappeningNow(i))
          : happening.items;
  const windowItems = useMemo(() => (rawWindowItems ? uniqueItems(rawWindowItems) : null), [rawWindowItems]);
  const liveItems = useMemo(() => (happening ? uniqueItems(happening.live) : []), [happening]);

  // "Now" is empty but tonight isn't: show what starts later instead of a
  // dead end. Tonight's items that aren't on yet, soonest first.
  const laterTonight = useMemo(() => {
    if (homeWindow !== "now" || !happening || !windowItems || windowItems.length >= MIN_SECTION_ITEMS) return null;
    const later = uniqueItems(happening.items.filter((i) => !isHappeningNow(i)));
    later.sort((a, b) => (a.startAt ?? "9999").localeCompare(b.startAt ?? "9999"));
    return later.length >= MIN_SECTION_ITEMS ? later : null;
  }, [homeWindow, happening, windowItems]);

  // The top rail without the NYE picks above it. If that leaves too few for a
  // rail, the rail hides (not the empty state) and The Lineup picks them up.
  const topRailItems = useMemo(
    () => windowItems?.filter((i) => i.kind !== "event" || !nyeKeys.includes(eventOccurrenceKey(i))) ?? null,
    [windowItems, nyeKeys]
  );

  // What the NYE block and the top rail actually show — The Lineup and Big
  // Shows skip these event occurrences (one per screen). null while the rail
  // loads, so they wait instead of showing a duplicate that then vanishes.
  const heroEventKeys = useMemo(() => {
    if (windowItems === null) return happeningRetrying && homeWindow !== "weekend" ? nyeKeys : null;
    const shown = windowItems.length >= MIN_SECTION_ITEMS ? (topRailItems ?? []) : (laterTonight ?? []);
    // A rail under the minimum hides itself, so it claims nothing.
    const claimed = shown.length >= MIN_SECTION_ITEMS ? shown : [];
    return [...nyeKeys, ...claimed.filter((i) => i.kind === "event").map((i) => eventOccurrenceKey(i))];
  }, [windowItems, topRailItems, laterTonight, nyeKeys, happeningRetrying, homeWindow]);

  // Distance only when the location is a real fix, never the fallback.
  const distanceCoords = useMemo(() => (isPrecise ? userCoords : null), [isPrecise, userCoords]);

  // Re-fetch after any outcome — "not this time" writes a row so the next
  // saved-and-passed event (if any) surfaces; abandoning the survey writes
  // nothing, so the same prompt correctly reappears.
  function handleVisitPromptResolved() {
    setPendingVisit(null);
    setSurveyOpen(false);
    fetchPendingVisit();
  }

  const subtitle = [
    HEADER_DATE_FMT.format(new Date()),
    liveItems.length >= MIN_SECTION_ITEMS ? `${liveItems.length} spots live` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <main className="flex flex-col min-h-screen pb-12">
      <AppHeader
        right={
          <>
            <LocationPill />
            <button
              type="button"
              onClick={() => setSearchOpen((o) => !o)}
              aria-label={searchOpen ? "Close search" : "Search venues and events"}
              aria-expanded={searchOpen}
              className="w-11 h-11 -mr-2 flex items-center justify-center rounded-full text-foreground active:opacity-70"
            >
              {searchOpen ? <X size={20} aria-hidden /> : <Search size={20} aria-hidden />}
            </button>
          </>
        }
      />

      {/* Search — hides the normal feed while a query is active. Derived
          from searchOpen too: closing unmounts PicksSearch before it can
          report "inactive", which used to leave the feed hidden. */}
      {searchOpen && (
        <div className="pt-1">
          <PicksSearch userId={userId} onActiveChange={setSearchActive} autoFocus userCoords={distanceCoords} />
        </div>
      )}

      {!(searchOpen && searchActive) && (
        <>
      <div className="px-gutter pt-3">
        <h1 className="text-title">
          Tonight in{" "}
          <span className="font-script font-normal text-neon-pink text-[36px] leading-none">Cincinnati</span>
        </h1>
        <p className="mt-1.5 text-meta text-muted">{subtitle}</p>
      </div>

      {/* Time chips — Now filters tonight's items client-side; Weekend
          loads its own set (see app/api/home/happening). */}
      <div className="flex gap-2 px-gutter pt-4 pb-5 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
        <div className="flex shrink-0 gap-2" role="group" aria-label="When">
          {HOME_WINDOWS.map((w) => (
            <Chip
              key={w.value}
              active={homeWindow === w.value}
              onClick={() => {
                if (w.value !== homeWindow) track("time_window_changed", { from: homeWindow, to: w.value });
                setHomeWindow(w.value);
              }}
            >
              {w.label}
            </Chip>
          ))}
        </div>
        {canAskLocation && (
          <Chip className="shrink-0" aria-pressed={undefined} aria-haspopup="dialog" onClick={() => setShowPrimer(true)}>
            {/* No room for the icon on 360px phones. */}
            <MapPin size={14} className="max-[379px]:hidden" aria-hidden />
            Near me
          </Chip>
        )}
      </div>

      <NearbyCheckInCard
        coords={promptCoords}
        refreshKey={promptRefresh}
        onCheckIn={(v) => setCheckinVenue({ id: v.id, name: v.name })}
        className="mx-gutter mb-5"
      />

      <div className="flex flex-col gap-6">
        {showNyePicks && <NyePicks picks={loadedNyePicks} userId={userId} />}

        {/* Live right now is about this minute — not a weekend pick. */}
        {homeWindow !== "weekend" && liveItems.length >= MIN_SECTION_ITEMS && (
          <HappeningSection
            title="Live right now"
            items={liveItems}
            userId={userId}
            userCoords={distanceCoords}
            live
          />
        )}

        {windowItems === null ? (
          <HappeningSkeleton />
        ) : windowItems.length >= MIN_SECTION_ITEMS ? (
          <HappeningSection
            title={WINDOW_TITLES[homeWindow]}
            items={topRailItems ?? windowItems}
            userId={userId}
            userCoords={distanceCoords}
            seeMoreHref={homeWindow === "tonight" ? "/rail/tonight" : undefined}
          />
        ) : laterTonight ? (
          <div className="flex flex-col gap-2">
            <p className="px-gutter text-[15px] font-semibold text-foreground">Nothing live yet — here&apos;s what starts later.</p>
            <HappeningSection title="Later tonight" items={laterTonight} userId={userId} userCoords={distanceCoords} seeMoreHref="/rail/tonight" />
          </div>
        ) : homeWindow === "tonight" && (happeningFailed || windowItems.length > 0) ? null : ( // The Lineup has them.
          <div className="mx-gutter rounded-card border border-dashed border-line p-4">
            {happeningFailed && homeWindow !== "weekend" ? (
              <>
                <p className="text-[15px] font-semibold text-foreground">Couldn&apos;t load what&apos;s on</p>
                <p className="mt-0.5 text-meta text-muted">Check your connection and try again.</p>
                <button
                  type="button"
                  onClick={() => {
                    setHappeningFailed(false);
                    setHappening(null);
                    setHappeningRefresh((n) => n + 1);
                  }}
                  className="mt-3 h-11 px-5 rounded-full border border-line text-[14px] font-semibold text-foreground active:scale-[0.98] transition-transform"
                >
                  Try again
                </button>
              </>
            ) : (
              <>
                <p className="text-[15px] font-semibold text-foreground">{EMPTY_COPY[homeWindow]}</p>
                <p className="mt-0.5 text-meta text-muted">
                  {homeWindow === "tonight"
                    ? "Spots are still open — get a plan built from what's around you."
                    : "There's still plenty going on tonight."}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {homeWindow === "tonight" ? (
                    <>
                      <Link
                        href="/picker"
                        className="h-11 px-5 inline-flex items-center rounded-full bg-accent text-black text-[14px] font-bold active:scale-[0.98] transition-transform"
                      >
                        Plan my night
                      </Link>
                      <Link
                        href="/map"
                        className="h-11 px-5 inline-flex items-center rounded-full border border-line text-[14px] font-semibold text-foreground active:scale-[0.98] transition-transform"
                      >
                        Open Live Map
                      </Link>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setHomeWindow("tonight")}
                      className="h-11 px-5 rounded-full border border-line text-[14px] font-semibold text-foreground active:scale-[0.98] transition-transform"
                    >
                      See tonight
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        <FindMyNightBanner />
      </div>

      {/* "Did you go?" trigger — independent of the feed below. */}
      {pendingVisit && (
        <div className="pt-6">
          <DidYouGoCard
            visit={pendingVisit}
            onDismissed={handleVisitPromptResolved}
            onStartSurvey={() => setSurveyOpen(true)}
          />
        </div>
      )}

      {/* The Lineup → Eat & drink → Always a good time → Daytime Picks
          (before 5 PM) → Big Shows. Self-contained; gated on locationReady
          like everything else so nothing queries the fallback mid-resolve. */}
      <div className="pt-7">
        {locationReady && (
          <HomeFeedSections
            userId={userId}
            coords={userCoords}
            preciseCoords={distanceCoords}
            homeWindow={homeWindow}
            heroEventKeys={heroEventKeys}
          />
        )}
      </div>

      <div className="flex justify-center pt-6 pb-2">
        <HostEventLink />
      </div>
        </>
      )}

      {checkinVenue && (
        <CheckInSheet
          venue={checkinVenue}
          onClose={() => setCheckinVenue(null)}
          onPosted={handleCheckinPosted}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
      {saveProgressPoints != null && !toast && (
        <SaveProgressPrompt points={saveProgressPoints} onDone={() => setSaveProgressPoints(null)} />
      )}
      {addToPhone && (
        <AddToPhonePrompt
          waiting={!!toast || saveProgressPoints != null || !!checkinVenue || showPrimer || surveyOpen}
          onDone={() => setAddToPhone(false)}
        />
      )}

      {showPrimer && (
        <LocationPrimer
          where="tonight"
          onAllow={() => {
            setShowPrimer(false);
            setCanAskLocation(false);
            getFirstFix();
          }}
          onNotNow={() => {
            setShowPrimer(false);
            markDenied();
          }}
        />
      )}

      {surveyOpen && pendingVisit && (
        <VisitSurveyModal
          visit={pendingVisit}
          onClose={() => setSurveyOpen(false)}
          onComplete={handleVisitPromptResolved}
        />
      )}
    </main>
  );
}

export default function TonightPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col min-h-screen pt-24 gap-6">
          <div className="px-gutter flex flex-col gap-2">
            <div className="h-8 w-64 rounded-full bg-surface animate-pulse" />
            <div className="h-4 w-32 rounded-full bg-surface animate-pulse" />
          </div>
          <HappeningSkeleton />
        </div>
      }
    >
      <TonightContent />
    </Suspense>
  );
}
