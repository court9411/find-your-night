"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Venue } from "@/lib/types";
import { PromoterEvent } from "@/lib/promoterEvent";
import { Coords } from "@/lib/geo";
import { eventToRow, venueToRow } from "@/lib/feedRows";
import { getEventInstants } from "@/lib/eventTiming";
import { uniqueSoonestById } from "@/lib/feedDedupe";
import { VENUE_DETAIL_BACK_KEY } from "@/lib/storageKeys";
import SectionHeader from "@/components/ui/SectionHeader";
import FeedRow, { FeedRowData } from "@/components/feed/FeedRow";

const DEBOUNCE_MS = 300;
const MIN_QUERY = 2;
const SEARCH_QUEUE_KEY = "fyn_search_queue";

interface Props {
  userId: string | null;
  /** Lets the Picks page hide its normal rails while a search is active. */
  onActiveChange?: (active: boolean) => void;
  /** Focus the input on mount (opened from the header search button). */
  autoFocus?: boolean;
  /** Real location fix only (never the fallback) — gates distance in rows. */
  userCoords?: Coords | null;
}

interface Results {
  /** The query these results answer — they only render for that query. */
  q: string;
  venues: Venue[];
  events: PromoterEvent[];
}


function rememberBackUrl() {
  try {
    sessionStorage.setItem(VENUE_DETAIL_BACK_KEY, window.location.pathname + window.location.search);
  } catch {}
}

/**
 * Search results render as the same FeedRows the home feed uses — same
 * thumbnail (object-cover, never letterboxed) and the same FallbackImage
 * name-tile when there's no usable image.
 */
export default function PicksSearch({ userId, onActiveChange, autoFocus = false, userCoords = null }: Props) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const active = query.trim().length > 0;

  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);

  // Debounce the query before it drives a fetch.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebounced(query.trim()), DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  useEffect(() => {
    if (debounced.length < MIN_QUERY) {
      setResults(null);
      setLoading(false);
      return;
    }
    // A new query cancels the previous request outright, so an older, slower
    // response can never land after (and flash over) the newer one.
    const controller = new AbortController();
    const q = debounced;
    setLoading(true);
    fetch(`/api/picks/search?q=${encodeURIComponent(q)}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : { venues: [], events: [] }))
      .then((data) => {
        if (!controller.signal.aborted) setResults({ q, venues: data.venues ?? [], events: data.events ?? [] });
      })
      .catch(() => {
        // Aborted = superseded by a newer query; that one sets the results.
        if (!controller.signal.aborted) setResults({ q, venues: [], events: [] });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [debounced]);

  function clear() {
    setQuery("");
    setDebounced("");
    setResults(null);
  }

  function hideRow(row: FeedRowData) {
    setResults((prev) =>
      prev
        ? row.kind === "event"
          ? { ...prev, events: prev.events.filter((e) => e.id !== row.id) }
          : { ...prev, venues: prev.venues.filter((v) => v.id !== row.id) }
        : prev
    );
  }

  // Only results for the query on screen ever render; while a new query is
  // still debouncing or loading, the skeleton shows instead of old rows.
  const typed = query.trim();
  const pending = typed !== debounced && typed.length >= MIN_QUERY;
  const current = results && results.q === debounced && !pending ? results : null;
  const showLoading = loading || pending;

  const venueRows = useMemo(
    () => (current?.venues ?? []).map((v) => venueToRow(v, userCoords)).filter((r): r is FeedRowData => r !== null),
    [current, userCoords]
  );
  // Each event once — its soonest occurrence (see lib/feedDedupe).
  const events = useMemo(
    () =>
      uniqueSoonestById(
        current?.events ?? [],
        (e) => e.id,
        (e) => getEventInstants(e).start?.getTime() ?? Date.parse(`${e.date}T12:00:00Z`)
      ),
    [current]
  );
  const eventRows = useMemo(() => events.map((e) => eventToRow(e, userCoords)), [events, userCoords]);

  function handleEventClick(index: number) {
    try {
      // Event pages read this to swipe through the rest of the results.
      sessionStorage.setItem(SEARCH_QUEUE_KEY, JSON.stringify({ ids: eventRows.map((r) => r.id), index }));
    } catch {}
    if (events[index]?.venue_id) rememberBackUrl();
  }

  const hasResults = !!current && (current.venues.length > 0 || current.events.length > 0);
  const noResults =
    active && !showLoading && debounced.length >= MIN_QUERY && !!current && !hasResults;

  return (
    <div className="pb-3">
      {/* Input */}
      <div className="relative mx-gutter">
        <Search
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
          size={18}
          aria-hidden
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search venues & events…"
          autoFocus={autoFocus}
          aria-label="Search venues and events"
          className="w-full rounded-2xl bg-white/[0.06] border border-card-border pl-11 pr-10 py-3 text-sm placeholder:text-muted/60 focus:outline-none focus:border-accent/60 transition-colors"
        />
        {active && (
          <button
            onClick={clear}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-muted active:opacity-70"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Results (only while searching) */}
      {active && (
        <div className="mt-4 flex flex-col gap-6">
          {showLoading && (
            <div className="flex flex-col" aria-hidden>
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3 px-gutter py-2">
                  <div className="w-16 h-[76px] rounded-thumb bg-surface animate-pulse" />
                  <div className="flex-1 flex flex-col gap-2">
                    <div className="h-4 w-3/4 rounded bg-surface animate-pulse" />
                    <div className="h-3 w-1/2 rounded bg-surface animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!showLoading && debounced.length < MIN_QUERY && typed.length < MIN_QUERY && (
            <p className="text-meta text-muted px-gutter">Keep typing to search…</p>
          )}

          {noResults && (
            <div className="flex flex-col items-center justify-center gap-2 py-10 px-gutter text-center">
              <p className="text-[15px] font-semibold text-foreground">No matches for &ldquo;{debounced}&rdquo;.</p>
              <p className="text-meta text-muted">Try a venue name, event, or a vibe like &ldquo;rooftop.&rdquo;</p>
            </div>
          )}

          {!showLoading && venueRows.length > 0 && (
            <section className="flex flex-col gap-1">
              <SectionHeader title="Venues" className="mb-1" />
              <ul className="flex flex-col">
                {venueRows.map((row, i) => (
                  <FeedRow
                    key={`venue-${row.id}`}
                    row={row}
                    userId={userId}
                    section="Search"
                    position={i}
                    onClick={rememberBackUrl}
                    onHide={() => hideRow(row)}
                  />
                ))}
              </ul>
            </section>
          )}
          {!showLoading && eventRows.length > 0 && (
            <section className="flex flex-col gap-1">
              <SectionHeader title="Events" className="mb-1" />
              <ul className="flex flex-col">
                {eventRows.map((row, i) => (
                  <FeedRow
                    key={`event-${row.id}`}
                    row={row}
                    userId={userId}
                    section="Search"
                    position={i}
                    onClick={() => handleEventClick(i)}
                    onHide={() => hideRow(row)}
                  />
                ))}
              </ul>
            </section>
          )}

        </div>
      )}
    </div>
  );
}
