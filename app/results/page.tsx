"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { Venue } from "@/lib/types";
import { sortByProximity, Coords } from "@/lib/geo";
import { readCachedCoords, GEO_COORDS_KEY, GEO_DENIED_KEY } from "@/lib/geoStorage";
import { useLocation } from "@/lib/useLocation";
import { RESULTS_KEY, RESULT_BACK_KEY } from "@/lib/storageKeys";
import { LineupSection } from "@/components/LineupSection";
import { BigShowsSection } from "@/components/BigShowsSection";
import { RailSection } from "@/components/RailSection";
import { RailConfig } from "@/lib/homeRails";
import { track } from "@/lib/analytics";
import { getRankedVenues } from "@/lib/scoring";
import { getAnonId } from "@/lib/anon";
import { createClient } from "@/lib/supabase/client";
import HostEventLink from "@/components/HostEventLink";
import PicksSearch from "@/components/PicksSearch";
import AppHeader from "@/components/AppHeader";
import LocationPill from "@/components/home/LocationPill";
import HappeningSection from "@/components/home/HappeningSection";
import FindMyNightBanner from "@/components/home/FindMyNightBanner";
import Chip from "@/components/ui/Chip";
import { HappeningResponse, HappeningItem, HomeWindow, isHappeningNow, MIN_SECTION_ITEMS } from "@/lib/happening";
import DidYouGoCard from "@/components/DidYouGoCard";
import VisitSurveyModal from "@/components/VisitSurveyModal";
import { PendingVisit } from "@/lib/visitSurvey";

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
  tonight: "Nothing posted for tonight yet — check back soon.",
  weekend: "Nothing posted for this weekend yet.",
};

const HEADER_DATE_FMT = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

async function fetchHappening(body: Record<string, unknown>): Promise<HappeningResponse> {
  const res = await fetch("/api/home/happening", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return { items: [], live: [] };
  return res.json();
}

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
  // URL-provided fix, an already-cached precise fix, or the geolocation
  // request below has resolved/denied/failed. Gates the Tonight fetch (and
  // therefore the rails, which only mount inside that same loading block)
  // so nothing ever queries get_ranked_venues/get_rail_venues against the
  // downtown fallback and then silently re-queries once real coords land —
  // that's the "flash wrong distance then jump" bug. The existing loading
  // skeleton doubles as the "resolving location" state for free.
  const [locationReady, setLocationReady] = useState<boolean>(hasParamCoords || !!cachedCoords?.precise);

  const { request: requestLocation } = useLocation();

  useEffect(() => {
    if (locationReady) return;
    if (typeof window !== "undefined" && sessionStorage.getItem(GEO_DENIED_KEY) === "1") {
      // Already said no this session — proceed on the fallback intentionally,
      // not silently: isPrecise stays false so distance is hidden downstream.
      setLocationReady(true);
      return;
    }

    let cancelled = false;
    requestLocation()
      .then((loc) => {
        if (cancelled) return;
        const next = { lat: loc.lat, lng: loc.lng };
        setUserCoords(next);
        setIsPrecise(true);
        try {
          sessionStorage.setItem(GEO_COORDS_KEY, JSON.stringify(next));
        } catch {}
      })
      .catch(() => {
        if (cancelled) return;
        try {
          sessionStorage.setItem(GEO_DENIED_KEY, "1");
        } catch {}
        // Denied or failed — stay on the fallback coords, isPrecise stays false.
      })
      .finally(() => {
        if (!cancelled) setLocationReady(true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [activeRails, setActiveRails] = useState<RailConfig[]>([]);
  const [pendingVisit, setPendingVisit] = useState<PendingVisit | null>(null);
  const [surveyOpen, setSurveyOpen] = useState(false);
  const [searchActive, setSearchActive] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [homeWindow, setHomeWindow] = useState<HomeWindow>("tonight");
  const [happening, setHappening] = useState<HappeningResponse | null>(null);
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

  useEffect(() => {
    // Which rail set to show (daytime vs. nightlife) has to come from the
    // server — the browser's Date() reflects the device's own timezone,
    // not Cincinnati's, and /api/rank/rail's day-of-week scoping needs to
    // agree with whichever set actually renders. See app/api/home-context.
    let cancelled = false;
    async function loadHomeContext() {
      try {
        const res = await fetch("/api/home-context");
        if (cancelled || !res.ok) return;
        const data = await res.json();
        if (!cancelled) setActiveRails(data.rails ?? []);
      } catch (err) {
        if (!cancelled) console.error("Failed to load home context:", err);
      }
    }
    loadHomeContext();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    // Don't fire against the fallback coords while the real fix (or an
    // intentional denial) is still in flight — loading just stays true
    // (its initial state) until locationReady flips, which doubles as the
    // "resolving location" UI with no extra state needed.
    if (!locationReady) return;

    const coords = userCoords;

    let cancelled = false;
    setLoading(true);
    setVenues(null);
    setErrorMsg("");

    async function fetchAll() {
      try {
        const anonId = getAnonId();
        const [submittedRes, rankedVenues] = await Promise.all([
          fetch("/api/featured", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ city: "Cincinnati" }),
          }),
          getRankedVenues({
            userId,
            anonId,
            lat: coords.lat,
            lng: coords.lng,
            limit: 20,
          }),
        ]);
        if (cancelled) return;

        const submittedData = await submittedRes.json();
        if (cancelled) return;

        const submitted: Venue[] = submittedRes.ok ? (submittedData.venues ?? []) : [];

        const sorted = sortByProximity([...submitted, ...rankedVenues], coords);
        // Recurring weekly specials (vibe_tags matching today's Cincinnati
        // weekday — see lib/dailySpecials.ts) float to the front of Tonight
        // rather than getting buried in proximity order. Stable sort, so
        // everything else keeps its existing relative order.
        sorted.sort((a, b) => (b.dailySpecial ? 1 : 0) - (a.dailySpecial ? 1 : 0));
        sessionStorage.setItem(RESULTS_KEY, JSON.stringify(sorted));
        sessionStorage.setItem(RESULT_BACK_KEY, `/results?${params.toString()}`);
        setVenues(sorted);
        track("results_viewed", { venue_count: sorted.length, precise_location: isPrecise });
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : "Something went wrong");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchAll();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userCoords.lat, userCoords.lng, userId, locationReady]);

  // Top-of-page section: tonight's items + live reports. Same gating as the
  // venues fetch — never query against the fallback coords mid-resolve.
  useEffect(() => {
    if (!locationReady) return;
    let cancelled = false;
    setHappening(null);
    fetchHappening({ window: "tonight", userId, anonId: getAnonId(), lat: userCoords.lat, lng: userCoords.lng })
      .then((data) => {
        if (!cancelled) setHappening(data);
      })
      .catch((err) => {
        console.error("Failed to load happening section:", err);
        if (!cancelled) setHappening({ items: [], live: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [userCoords.lat, userCoords.lng, userId, locationReady]);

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

  const windowItems: HappeningItem[] | null =
    homeWindow === "weekend"
      ? weekendItems
      : happening === null
        ? null
        : homeWindow === "now"
          ? happening.items.filter((i) => isHappeningNow(i))
          : happening.items;

  // Distance only when the location is a real fix, never the fallback.
  const distanceCoords = isPrecise ? userCoords : null;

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
    happening && happening.live.length >= MIN_SECTION_ITEMS ? `${happening.live.length} spots live` : null,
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

      {/* Search — hides the normal feed while a query is active */}
      {searchOpen && (
        <div className="pt-1">
          <PicksSearch userId={userId} onActiveChange={setSearchActive} autoFocus />
        </div>
      )}

      {!searchActive && (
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
      <div className="flex gap-2 px-gutter pt-4 pb-5" role="group" aria-label="When">
        {HOME_WINDOWS.map((w) => (
          <Chip key={w.value} active={homeWindow === w.value} onClick={() => setHomeWindow(w.value)}>
            {w.label}
          </Chip>
        ))}
      </div>

      <div className="flex flex-col gap-6">
        {happening && happening.live.length >= MIN_SECTION_ITEMS && (
          <HappeningSection
            title="Live right now"
            items={happening.live}
            userId={userId}
            userCoords={distanceCoords}
            live
          />
        )}

        {windowItems === null ? (
          <div className="flex gap-3 overflow-hidden px-gutter" aria-hidden>
            {[0, 1].map((i) => (
              <div key={i} className="flex-none w-56 h-64 rounded-card bg-surface animate-pulse" />
            ))}
          </div>
        ) : windowItems.length >= MIN_SECTION_ITEMS ? (
          <HappeningSection
            title={WINDOW_TITLES[homeWindow]}
            items={windowItems}
            userId={userId}
            userCoords={distanceCoords}
            seeMoreHref={homeWindow === "tonight" ? "/rail/tonight" : undefined}
          />
        ) : (
          <p className="px-gutter text-meta text-muted">
            {EMPTY_COPY[homeWindow]}
            {homeWindow !== "tonight" && (
              <>
                {" "}
                <button type="button" onClick={() => setHomeWindow("tonight")} className="text-accent font-semibold">
                  See tonight →
                </button>
              </>
            )}
          </p>
        )}

        <FindMyNightBanner />
      </div>

      {/* The Lineup — promoter events. Fully self-contained (fetches its
          own data on mount, self-hides when empty). Rebuilt in Task 4. */}
      <div className="pt-6">
        <LineupSection userId={userId} />
      </div>

      {/* Loading skeleton */}
      {loading && (
        <div className="flex flex-col gap-4 px-5 mt-2">
          <div className="h-5 w-32 bg-white/10 rounded-full animate-pulse" />
          <div className="flex gap-3 overflow-hidden">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="flex-none w-44 h-44 glass-card rounded-2xl animate-pulse"
                style={{ animationDelay: `${i * 80}ms` }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Error */}
      {!loading && errorMsg && (
        <div className="flex flex-col items-center gap-4 py-12 px-5 text-center">
          <p className="text-accent">{errorMsg}</p>
          <button
            onClick={() => window.location.reload()}
            className="rounded-2xl glass-card font-display text-xl tracking-wide px-8 py-3"
          >
            Try Again
          </button>
        </div>
      )}

      {/* "Did you go?" trigger — independent of the venues fetch below
          (separate data source), so it must not be gated behind venues
          loading/erroring/being empty. */}
      {pendingVisit && (
        <div className="pt-2 pb-4">
          <DidYouGoCard
            visit={pendingVisit}
            onDismissed={handleVisitPromptResolved}
            onStartSurvey={() => setSurveyOpen(true)}
          />
        </div>
      )}

      {/* Empty */}
      {!loading && !errorMsg && venues !== null && venues.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-3 min-h-[40vh] px-5 text-center">
          <span className="text-5xl">🌙</span>
          <p className="text-muted">No spots found nearby yet.</p>
        </div>
      )}

      {/* Results */}
      {!loading && !errorMsg && venues && venues.length > 0 && (
        <div className="flex flex-col gap-6">
          {activeRails.map((rail) => (
            <RailSection key={rail.id} config={rail} lat={userCoords.lat} lng={userCoords.lng} precise={isPrecise} userId={userId} />
          ))}

          <BigShowsSection userId={userId} />
        </div>
      )}

      <div className="flex justify-center pt-6 pb-2">
        <HostEventLink />
      </div>
        </>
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
        <div className="flex flex-col min-h-screen px-5 pt-12 gap-4">
          <div className="glass-card h-52 animate-pulse rounded-2xl" />
          <div className="flex gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex-none w-44 h-44 glass-card rounded-2xl animate-pulse" />
            ))}
          </div>
        </div>
      }
    >
      <TonightContent />
    </Suspense>
  );
}
