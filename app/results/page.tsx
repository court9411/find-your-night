"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { Coords } from "@/lib/geo";
import { readCachedCoords, GEO_COORDS_KEY, GEO_DENIED_KEY } from "@/lib/geoStorage";
import { useLocation } from "@/lib/useLocation";
import { track } from "@/lib/analytics";
import { getAnonId } from "@/lib/anon";
import { createClient } from "@/lib/supabase/client";
import HostEventLink from "@/components/HostEventLink";
import PicksSearch from "@/components/PicksSearch";
import AppHeader from "@/components/AppHeader";
import LocationPill from "@/components/home/LocationPill";
import HappeningSection from "@/components/home/HappeningSection";
import FindMyNightBanner from "@/components/home/FindMyNightBanner";
import HomeFeedSections from "@/components/home/HomeFeedSections";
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
  // request below has resolved/denied/failed. Gates the happening fetch and
  // mounting the feed sections, so nothing ever queries against the
  // downtown fallback and then silently re-queries once real coords land —
  // that's the "flash wrong distance then jump" bug. The top section's
  // skeleton doubles as the "resolving location" state.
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

  const [userId, setUserId] = useState<string | null>(null);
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

  // Top-of-page section: tonight's items + live reports. Gated on
  // locationReady — never query against the fallback coords mid-resolve.
  // isPrecise only changes together with userCoords, so it's not a dep.
  useEffect(() => {
    if (!locationReady) return;
    let cancelled = false;
    setHappening(null);
    fetchHappening({ window: "tonight", userId, anonId: getAnonId(), lat: userCoords.lat, lng: userCoords.lng })
      .then((data) => {
        if (cancelled) return;
        setHappening(data);
        track("results_viewed", { venue_count: data.items.length, precise_location: isPrecise });
      })
      .catch((err) => {
        console.error("Failed to load happening section:", err);
        if (!cancelled) setHappening({ items: [], live: [] });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
          <HomeFeedSections userId={userId} coords={userCoords} preciseCoords={distanceCoords} />
        )}
      </div>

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
