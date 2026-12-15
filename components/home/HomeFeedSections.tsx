"use client";

import { useEffect, useMemo, useState } from "react";
import { PromoterEvent } from "@/lib/promoterEvent";
import { Venue } from "@/lib/types";
import { Coords } from "@/lib/geo";
import { getCincyDayAndMinutes } from "@/lib/cincyDate";
import { HomeWindow } from "@/lib/happening";
import { eventToRow, eatDrinkVenueToRow, venueToRow } from "@/lib/feedRows";
import { VENUE_DETAIL_BACK_KEY } from "@/lib/storageKeys";
import { track } from "@/lib/analytics";
import { getEventInstants } from "@/lib/eventTiming";
import { claimAcrossSections, showRunKey, uniqueSoonestById } from "@/lib/feedDedupe";
import { MIN_ROWS } from "@/components/feed/RowSection";
import RowSection from "@/components/feed/RowSection";
import { FeedRowData } from "@/components/feed/FeedRow";

/** Daytime Picks only exist before this hour (Cincinnati time). */
const DAYTIME_CUTOFF_HOUR = 17;

const LINEUP_ROWS = 6;
const BIG_SHOWS_ROWS = 4;
const EAT_DRINK_ROWS = 5;
const GOOD_TIME_ROWS = 5;
const DAYTIME_ROWS = 4;

interface Props {
  userId: string | null;
  /** Query coords — may be the downtown fallback. */
  coords: Coords;
  /** Only set when the location is a real fix; gates distance display and distance sorting. */
  preciseCoords: Coords | null;
  /** Hero time chip. On Weekend the right-now sections (Eat & drink — open
   *  now; Daytime Picks — today) hide: they'd read as weekend picks. */
  homeWindow?: HomeWindow;
}

/** POST JSON, returning `pick(data)` or [] on any failure. null while loading. */
function usePostList<T>(url: string | null, body: Record<string, unknown>, pick: (data: unknown) => T[]): T[] | null {
  const bodyKey = JSON.stringify(body);
  const [items, setItems] = useState<T[] | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    setItems(null);
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: bodyKey })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setItems(data ? pick(data) : []);
      })
      .catch((err) => {
        console.error(`Home feed: ${url} failed`, err);
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, bodyKey]);

  return items;
}

const pickEvents = (d: unknown) => ((d as { events?: PromoterEvent[] }).events ?? []);
const pickVenues = (d: unknown) => ((d as { venues?: Venue[] }).venues ?? []);

/** Each event once per rail — its soonest occurrence (see lib/feedDedupe). */
function uniqueEvents(events: PromoterEvent[]): PromoterEvent[] {
  return uniqueSoonestById(events, (e) => e.id, (e) => getEventInstants(e).start?.getTime() ?? Date.parse(`${e.date}T12:00:00Z`));
}

/** Big Shows: one row per show run (its soonest date), not one per night. */
function uniqueShowRuns(events: PromoterEvent[]): PromoterEvent[] {
  return uniqueSoonestById(uniqueEvents(events), showRunKey, (e) => getEventInstants(e).start?.getTime() ?? Date.parse(`${e.date}T12:00:00Z`));
}

function isDaytime(): boolean {
  return getCincyDayAndMinutes().minutes < DAYTIME_CUTOFF_HOUR * 60;
}

function rememberBackUrl() {
  try {
    sessionStorage.setItem(VENUE_DETAIL_BACK_KEY, window.location.pathname + window.location.search);
  } catch {}
}

/**
 * Home feed below the Find My Night banner: The Lineup → Eat & drink first
 * → Always a good time → (before 5 PM) Daytime Picks → Big Shows. Each
 * section fetches on its own and hides itself when it has fewer than 2
 * rows. "See more" only appears when the fuller list has more than we show.
 * On the Weekend chip, the right-now sections (Eat & drink, Daytime Picks)
 * hide; Lineup and Big Shows stay — every row carries its own date.
 */
export default function HomeFeedSections({ userId, coords, preciseCoords, homeWindow = "tonight" }: Props) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [daytime] = useState(isDaytime);
  const rightNow = homeWindow !== "weekend";

  const lineup = usePostList<PromoterEvent>("/api/events/lineup", { limit: 20 }, pickEvents);
  const bigShows = usePostList<PromoterEvent>("/api/events/big-shows", { limit: 15 }, pickEvents);
  const eatDrink = usePostList<Venue>(
    "/api/home/eat-drink",
    { lat: preciseCoords?.lat ?? null, lng: preciseCoords?.lng ?? null, limit: EAT_DRINK_ROWS },
    pickVenues
  );
  const goodTime = usePostList<Venue>(
    "/api/rank/rail",
    { railType: "casual_fun", categories: ["entertainment"], userId, lat: coords.lat, lng: coords.lng, limit: GOOD_TIME_ROWS + 5 },
    pickVenues
  );
  const daytimePicks = usePostList<Venue>(
    daytime ? "/api/home/daytime" : null,
    { lat: coords.lat, lng: coords.lng, limit: 12 },
    pickVenues
  );

  const visible = (rows: FeedRowData[]) => rows.filter((r) => !hidden.has(`${r.kind}-${r.id}`));
  const hide = (row: FeedRowData) => setHidden((prev) => new Set(prev).add(`${row.kind}-${row.id}`));

  const lineupRows = useMemo(
    () => (lineup ? visible(uniqueEvents(lineup).map((e) => eventToRow(e, preciseCoords))) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lineup, preciseCoords, hidden]
  );
  const bigShowRows = useMemo(
    () => (bigShows ? visible(uniqueShowRuns(bigShows).map((e) => eventToRow(e, preciseCoords))) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bigShows, preciseCoords, hidden]
  );
  const eatDrinkRows = useMemo(
    () => (eatDrink ? visible(eatDrink.map((v) => eatDrinkVenueToRow(v, preciseCoords)).filter(isRow)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eatDrink, preciseCoords, hidden]
  );
  const goodTimeRows = useMemo(
    () => (goodTime ? visible(goodTime.map((v) => venueToRow(v, preciseCoords)).filter(isRow)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [goodTime, preciseCoords, hidden]
  );
  const daytimeRows = useMemo(
    () => (daytimePicks ? visible(daytimePicks.map((v) => venueToRow(v, preciseCoords)).filter(isRow)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [daytimePicks, preciseCoords, hidden]
  );

  function eventClickHandler(section: "lineup" | "big_shows", queueKey: string, shown: FeedRowData[], events: PromoterEvent[] | null) {
    return (row: FeedRowData, index: number) => {
      try {
        // Event pages read this to swipe through the rest of the section.
        sessionStorage.setItem(queueKey, JSON.stringify({ ids: shown.map((r) => r.id), index }));
      } catch {}
      const event = events?.find((e) => e.id === row.id);
      if (event?.venue_id) rememberBackUrl();
      track("event_card_clicked", { event_id: row.id, event_name: row.title, position_in_carousel: index, section });
    };
  }

  const lineupShown = lineupRows?.slice(0, LINEUP_ROWS) ?? null;
  const bigShowsShown = bigShowRows?.slice(0, BIG_SHOWS_ROWS) ?? null;
  // A venue shows in only one venue section — the first one rendered
  // (Eat & drink → Always a good time → Daytime Picks); later sections
  // backfill from their own lists.
  const [eatDrinkShown, goodTimeShown, daytimeShown] = claimAcrossSections(
    [
      { rows: rightNow ? eatDrinkRows : [], show: EAT_DRINK_ROWS },
      { rows: goodTimeRows, show: GOOD_TIME_ROWS },
      { rows: daytime && rightNow ? daytimeRows : [], show: DAYTIME_ROWS },
    ],
    (r) => r.id,
    MIN_ROWS
  );

  return (
    <div className="flex flex-col gap-7">
      <RowSection
        title="The Lineup"
        rows={lineupShown}
        userId={userId}
        seeMoreHref={lineupRows && lineupRows.length > LINEUP_ROWS ? "/events" : undefined}
        onRowClick={lineupShown ? eventClickHandler("lineup", "fyn_lineup_queue", lineupShown, lineup) : undefined}
        onRowHide={hide}
      />

      {rightNow && (
        <RowSection
          title="Eat & drink first"
          rows={eatDrinkShown}
          userId={userId}
          onRowClick={rememberBackUrl}
          onRowHide={hide}
        />
      )}

      <RowSection
        title="Always a good time"
        rows={goodTimeShown}
        userId={userId}
        seeMoreHref={goodTimeRows && goodTimeRows.length > GOOD_TIME_ROWS ? "/rail/casual_fun" : undefined}
        onRowClick={rememberBackUrl}
        onRowHide={hide}
      />

      {daytime && rightNow && (
        <RowSection
          title="Daytime Picks"
          rows={daytimeShown}
          userId={userId}
          onRowClick={rememberBackUrl}
          onRowHide={hide}
        />
      )}

      <RowSection
        title="Big Shows"
        rows={bigShowsShown}
        userId={userId}
        seeMoreHref={bigShowRows && bigShowRows.length > BIG_SHOWS_ROWS ? "/events/big-shows" : undefined}
        onRowClick={bigShowsShown ? eventClickHandler("big_shows", "fyn_big_shows_queue", bigShowsShown, bigShows) : undefined}
        onRowHide={hide}
      />
    </div>
  );
}

function isRow(r: FeedRowData | null): r is FeedRowData {
  return r !== null;
}
