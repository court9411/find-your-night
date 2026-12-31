"use client";

import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps } from "@/lib/googleMaps";
import { DARK_MAP_STYLE, MAP_BACKGROUND } from "@/lib/mapStyle";
import { shortName } from "@/lib/shortName";
import { VenuePin, crowdLevelPinColor, crowdLevelLabel, NO_DATA_PIN_COLOR } from "@/lib/checkin";
import { Coords } from "@/lib/geo";
import { MapFilter, estimateText, estimatedLevel, glowScore, liveLevel, pinLabelDetail, pinMatchesFilter } from "@/lib/mapPins";
import { createLiveDensityOverlay, LiveDensityOverlayHandle } from "@/lib/liveDensityOverlay";
import { AreaHeatOverlayHandle, createAreaHeatOverlay } from "@/lib/areaHeatOverlay";
import { AreaHeat } from "@/lib/nyeAreaHeat";
import { GlowSpot, clusterBubbleSize, clusterGlowSpots, clusterPoints, clusterRadius, crowdHeat, levelForHeat } from "@/lib/mapClusters";

interface Props {
  venues: VenuePin[];
  /** Initial viewport only — later moves go through focusCoords. */
  center: Coords;
  zoom: number;
  focusCoords: Coords | null;
  /** Real device fix — drawn as the "you are here" dot. */
  userLocation: Coords | null;
  filter: MapFilter;
  /** px from the map's top edge covered by floating controls (search,
   *  chips) — labels never go under them. */
  labelTopInset?: number;
  onPinClick: (venue: VenuePin) => void;
  /** Map came to rest — new center (drives the nearby list). */
  onIdle?: (center: Coords) => void;
  /** User dragged/zoomed the map themselves. */
  onUserMove?: () => void;
  onLoadError: (message: string) => void;
  /** Whole-area haze, under everything else (lib/nyeAreaHeat). */
  areaHeat: AreaHeat[];
  /** The haze couldn't be drawn; the map itself is fine. */
  onAreaHeatError: () => void;
}

/**
 * Full-bleed Live Map. Pins are drawn by one custom overlay (PinLayer)
 * instead of stock markers so each can carry a name label pill:
 * - dot color = crowd level from a ≤90-min report; neutral = no report
 * - estimate ("Usually busy") = hollow dashed ghost, never a crowd color
 * - labels: reported spots from zoom 14, every spot from zoom 15 (the
 *   default). A label is only drawn where it fits: fully on screen, below
 *   the floating controls, not over another label and not over another
 *   spot's dot. Reported (freshest first) spots win the space, then the
 *   spots nearest the middle of the map. Names are shortened for labels.
 * - zoomed out, dots shrink instead of cluttering; overlapping dots merge
 *   into a count bubble ringed in the hottest live crowd color inside it
 *   (tap = zoom in). Clustered pins carry no label.
 * - filtered-out pins dim and lose their label (hidden when zoomed out)
 */
export default function MapView({
  venues,
  center,
  zoom,
  focusCoords,
  userLocation,
  filter,
  labelTopInset = 0,
  onPinClick,
  onIdle,
  onUserMove,
  onLoadError,
  areaHeat,
  onAreaHeatError,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const layerRef = useRef<PinLayerApi | null>(null);
  const glowRef = useRef<LiveDensityOverlayHandle | null>(null);
  const areaHeatRef = useRef<AreaHeatOverlayHandle | null>(null);
  const callbacks = useRef({ onPinClick, onIdle, onUserMove });
  callbacks.current = { onPinClick, onIdle, onUserMove };
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Google calls this global when the API key is rejected (bad referrer,
    // billing off) — otherwise the user only sees Google's own grey error.
    const w = window as unknown as { gm_authFailure?: () => void };
    w.gm_authFailure = () => {
      console.error("Google Maps rejected the API key (gm_authFailure).");
      if (!cancelled) onLoadError("Check your connection and try again in a minute.");
    };
    loadGoogleMaps()
      .then((g) => {
        if (cancelled || !containerRef.current) return;
        const map = new g.maps.Map(containerRef.current, {
          center,
          zoom,
          styles: DARK_MAP_STYLE,
          // Shown under tiles while they load — Google's default is a pale
          // beige that flashes before the dark tiles arrive.
          backgroundColor: MAP_BACKGROUND,
          disableDefaultUI: true,
          clickableIcons: false,
          // One-finger pan on a full-bleed mobile map.
          gestureHandling: "greedy",
        });
        mapRef.current = map;
        areaHeatRef.current = createAreaHeatOverlay(map, onAreaHeatError);
        // Glow first: it paints in overlayLayer, under the pin layer. The pin
        // layer feeds it spots on every draw (it alone knows the clusters).
        glowRef.current = createLiveDensityOverlay(map);
        layerRef.current = createPinLayer(
          g,
          map,
          (pin) => callbacks.current.onPinClick(pin),
          (spots) => glowRef.current?.setSpots(spots)
        );
        map.addListener("idle", () => {
          const c = map.getCenter();
          if (c) callbacks.current.onIdle?.({ lat: c.lat(), lng: c.lng() });
        });
        map.addListener("dragstart", () => callbacks.current.onUserMove?.());
        setMapReady(true);
      })
      .catch((err) => {
        console.error("Failed to load Google Maps:", err);
        // Developer detail stays in the console; users get a next step.
        onLoadError("Check your connection and try again in a minute.");
      });
    return () => {
      cancelled = true;
      w.gm_authFailure = undefined;
      layerRef.current?.destroy();
      glowRef.current?.remove();
      glowRef.current = null;
      areaHeatRef.current?.remove();
      areaHeatRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mapReady) layerRef.current?.update(venues, filter, userLocation);
  }, [mapReady, venues, filter, userLocation]);

  useEffect(() => {
    if (mapReady) areaHeatRef.current?.setHeat(areaHeat);
  }, [mapReady, areaHeat]);

  useEffect(() => {
    if (mapReady) layerRef.current?.setTopInset(labelTopInset);
  }, [mapReady, labelTopInset]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !focusCoords) return;
    mapRef.current.panTo(focusCoords);
    if ((mapRef.current.getZoom() ?? 0) < 15) mapRef.current.setZoom(15);
  }, [mapReady, focusCoords]);

  return <div ref={containerRef} className="absolute inset-0" style={{ background: MAP_BACKGROUND }} />;
}

// ─── Pin layer ──────────────────────────────────────────────────────────

interface PinLayerApi {
  update: (pins: VenuePin[], filter: MapFilter, user: Coords | null) => void;
  setTopInset: (px: number) => void;
  destroy: () => void;
}

const HIT_SIZE = 44; // px — tap target per pin, per CLAUDE.md
const LABEL_HEIGHT = 24;
const LABEL_GAP = 4;
const LABEL_MAX_WIDTH = 230;
const LABEL_PAD_X = 10; // matches the pill's horizontal padding
const LABEL_SPACING = 4; // min px between two labels
const DOT_CLEARANCE = 3; // min px between a label and another spot's dot
const EDGE = 6; // min px between a label and the map edge
const NEUTRAL_RING = "#8A8A9A";

type Rect = { x1: number; y1: number; x2: number; y2: number };
const hits = (a: Rect, b: Rect, pad: number) =>
  a.x1 < b.x2 + pad && a.x2 + pad > b.x1 && a.y1 < b.y2 + pad && a.y2 + pad > b.y1;

function dotSize(zoom: number): number {
  if (zoom >= 15) return 14;
  if (zoom >= 13) return 10;
  if (zoom >= 11) return 7;
  return 5;
}

/** Estimate detail ("Usually busy") only from this zoom — below it the
 *  longer pills crowd out every name. The dashed pill still marks them. */
const ESTIMATE_LABEL_MIN_ZOOM = 16;

function labelText(pin: VenuePin, zoom: number): string {
  const name = shortName(pin.name);
  if (!liveLevel(pin) && zoom < ESTIMATE_LABEL_MIN_ZOOM) return name;
  const detail = pinLabelDetail(pin);
  return detail ? `${name} · ${detail}` : name;
}

/** Pill width as rendered: measured text (in the label's real font) + padding, capped. */
function makeLabelMeasurer() {
  const cache = new Map<string, number>();
  let ctx: CanvasRenderingContext2D | null = null;
  return (text: string, labelEl: HTMLElement): number => {
    const hit = cache.get(text);
    if (hit != null) return hit;
    if (!ctx) {
      ctx = document.createElement("canvas").getContext("2d");
      if (ctx) {
        const cs = getComputedStyle(labelEl);
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      }
    }
    // +2 for the 1px border on each side; 7px/char fallback if canvas is unavailable.
    const textW = ctx ? ctx.measureText(text).width : text.length * 7;
    const w = Math.min(LABEL_MAX_WIDTH, Math.ceil(textW) + LABEL_PAD_X * 2 + 2);
    cache.set(text, w);
    return w;
  };
}

interface PinEls {
  root: HTMLDivElement;
  button: HTMLButtonElement;
  dot: HTMLSpanElement;
  label: HTMLSpanElement;
}

function createPinLayer(
  g: typeof google,
  map: google.maps.Map,
  onClick: (pin: VenuePin) => void,
  onGlow: (spots: GlowSpot[]) => void
): PinLayerApi {
  let pins: VenuePin[] = [];
  // Latest data per id — click handlers read from here so they never hold a stale pin.
  const pinById = new Map<string, VenuePin>();
  let filter: MapFilter = "all";
  let user: Coords | null = null;
  let topInset = 0;
  const measureLabel = makeLabelMeasurer();
  const els = new Map<string, PinEls>();
  const container = document.createElement("div");
  container.style.position = "absolute";
  container.style.left = "0";
  container.style.top = "0";
  const userDot = document.createElement("div");
  userDot.setAttribute("aria-label", "Your location");
  userDot.style.cssText =
    "position:absolute;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:9999px;background:#fff;border:3px solid #09090F;box-shadow:0 0 0 6px rgba(255,255,255,0.18);pointer-events:none;display:none;z-index:3;";
  container.appendChild(userDot);

  function buildEls(id: string): PinEls {
    const root = document.createElement("div");
    root.style.cssText = "position:absolute;width:0;height:0;";

    const label = document.createElement("span");
    label.style.cssText = `position:absolute;left:0;transform:translateX(-50%);height:${LABEL_HEIGHT}px;line-height:${LABEL_HEIGHT}px;padding:0 10px;border-radius:9999px;background:rgba(20,20,29,0.92);border:1px solid #262633;color:#fff;font-size:12px;font-weight:600;white-space:nowrap;max-width:${LABEL_MAX_WIDTH}px;box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,0.5);`;

    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText = `position:absolute;left:${-HIT_SIZE / 2}px;top:${-HIT_SIZE / 2}px;width:${HIT_SIZE}px;height:${HIT_SIZE}px;display:flex;align-items:center;justify-content:center;background:transparent;border:0;padding:0;cursor:pointer;`;
    const dot = document.createElement("span");
    dot.style.cssText = "display:block;border-radius:9999px;border:2px solid #09090F;transition:width .15s,height .15s;";
    button.appendChild(dot);
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      const pin = pinById.get(id);
      if (pin) onClick(pin);
    });

    root.appendChild(label);
    root.appendChild(button);
    container.appendChild(root);
    return { root, button, dot, label };
  }

  // Cluster bubbles, pooled and reused across draws.
  interface ClusterEls {
    root: HTMLDivElement;
    button: HTMLButtonElement;
    bubble: HTMLSpanElement;
    memberIds: string[];
  }
  const clusterPool: ClusterEls[] = [];

  function zoomToMembers(ids: string[]) {
    const members = ids.map((id) => pinById.get(id)).filter((p): p is VenuePin => !!p);
    if (members.length === 0) return;
    const b = new g.maps.LatLngBounds();
    members.forEach((p) => b.extend({ lat: p.lat, lng: p.lng }));
    const ne = b.getNorthEast();
    const sw = b.getSouthWest();
    if (ne.equals(sw)) {
      map.panTo(ne);
      map.setZoom(Math.min((map.getZoom() ?? 13) + 2, 18));
    } else {
      map.fitBounds(b, 64);
    }
  }

  function clusterEl(i: number): ClusterEls {
    if (clusterPool[i]) return clusterPool[i];
    const root = document.createElement("div");
    root.style.cssText = "position:absolute;width:0;height:0;z-index:3;";
    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText = `position:absolute;left:${-HIT_SIZE / 2}px;top:${-HIT_SIZE / 2}px;width:${HIT_SIZE}px;height:${HIT_SIZE}px;display:flex;align-items:center;justify-content:center;background:transparent;border:0;padding:0;cursor:pointer;`;
    const bubble = document.createElement("span");
    bubble.style.cssText =
      "display:flex;align-items:center;justify-content:center;border-radius:9999px;background:#14141D;color:#fff;font-size:12px;font-weight:700;box-shadow:0 2px 8px rgba(0,0,0,0.5);box-sizing:border-box;";
    button.appendChild(bubble);
    const entry: ClusterEls = { root, button, bubble, memberIds: [] };
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      zoomToMembers(entry.memberIds);
    });
    root.appendChild(button);
    container.appendChild(root);
    clusterPool[i] = entry;
    return entry;
  }

  class PinLayer extends g.maps.OverlayView {
    onAdd() {
      this.getPanes()?.overlayMouseTarget.appendChild(container);
    }
    onRemove() {
      container.remove();
    }
    draw() {
      const projection = this.getProjection();
      const bounds = map.getBounds();
      if (!projection || !bounds) return;
      const zoom = map.getZoom() ?? 13;
      const size = dotSize(zoom);

      // Viewport rectangle in div-pixel space, with margin for culling.
      const ne = projection.fromLatLngToDivPixel(bounds.getNorthEast());
      const sw = projection.fromLatLngToDivPixel(bounds.getSouthWest());
      const margin = 120;
      const minX = (sw?.x ?? 0) - margin;
      const maxX = (ne?.x ?? 0) + margin;
      const minY = (ne?.y ?? 0) - margin;
      const maxY = (sw?.y ?? 0) + margin;

      // Label checks run in container pixels (what's actually on screen).
      const mapDiv = map.getDiv();
      const viewW = mapDiv.clientWidth;
      const viewH = mapDiv.clientHeight;
      const midX = viewW / 2;
      const midY = topInset + (viewH - topInset) / 2;

      // Pass 1: project every pin; cull off-screen ones.
      interface Item {
        pin: VenuePin;
        pinEls: PinEls;
        pt: google.maps.Point;
        screen: google.maps.Point;
        matches: boolean;
        level: ReturnType<typeof liveLevel>;
        estimated: boolean;
      }
      const items: Item[] = [];
      for (const pin of pins) {
        const pinEls = els.get(pin.id);
        if (!pinEls) continue;
        const latLng = new g.maps.LatLng(pin.lat, pin.lng);
        const pt = projection.fromLatLngToDivPixel(latLng);
        const screen = projection.fromLatLngToContainerPixel(latLng);
        const matches = pinMatchesFilter(pin, filter);
        // Zoomed out, filtered-out pins are just noise under the clusters.
        if (!pt || !screen || pt.x < minX || pt.x > maxX || pt.y < minY || pt.y > maxY || (!matches && zoom < 15)) {
          pinEls.root.style.display = "none";
          continue;
        }
        const level = liveLevel(pin);
        items.push({ pin, pinEls, pt, screen, matches, level, estimated: !level && !!estimatedLevel(pin) });
      }

      // Pass 2: merge overlapping matching pins into clusters.
      const dots: { id: string; rect: Rect }[] = [];
      const clustered = new Set<string>();
      const byId = new Map(items.map((it) => [it.pin.id, it]));
      const groups = clusterPoints(
        items.filter((it) => it.matches).map((it) => ({ id: it.pin.id, x: it.pt.x, y: it.pt.y, heat: crowdHeat(it.level) })),
        clusterRadius(zoom)
      );
      // "People are here" glow: one per bubble or lone pin, only for pins the
      // filter shows, sized by the strongest member (clusterGlowSpots).
      onGlow(clusterGlowSpots(groups, (id) => { const it = byId.get(id); return it ? glowScore(it.pin) : 0; }));
      let used = 0;
      for (const grp of groups) {
        if (grp.members.length < 2) continue;
        const c = clusterEl(used++);
        c.memberIds = grp.members.map((m) => m.id);
        c.memberIds.forEach((id) => clustered.add(id));
        const hottest = levelForHeat(grp.heat);
        const n = grp.members.length;
        const d = clusterBubbleSize(zoom, n);
        c.root.style.display = "block";
        c.root.style.left = `${grp.x}px`;
        c.root.style.top = `${grp.y}px`;
        c.bubble.style.width = `${d}px`;
        c.bubble.style.height = `${d}px`;
        // Ring = hottest LIVE report inside; neutral when nobody's reported.
        c.bubble.style.border = hottest ? `3px solid ${crowdLevelPinColor(hottest)}` : `2px solid ${NEUTRAL_RING}`;
        c.bubble.textContent = String(n);
        c.button.setAttribute(
          "aria-label",
          `${n} spots here${hottest ? `, hottest live report: ${crowdLevelLabel(hottest)}` : ", no live reports"}. Zoom in`
        );
        // Labels must not cover a cluster either.
        const sx = grp.members.reduce((acc, m) => acc + (byId.get(m.id)?.screen.x ?? 0), 0) / n;
        const sy = grp.members.reduce((acc, m) => acc + (byId.get(m.id)?.screen.y ?? 0), 0) / n;
        dots.push({ id: `cluster-${used}`, rect: { x1: sx - d / 2, y1: sy - d / 2, x2: sx + d / 2, y2: sy + d / 2 } });
      }
      for (let i = used; i < clusterPool.length; i++) clusterPool[i].root.style.display = "none";

      // Pass 3: style the pins still standing on their own.
      const onScreen: { pin: VenuePin; pinEls: PinEls; screen: google.maps.Point; matches: boolean; level: ReturnType<typeof liveLevel> }[] = [];
      for (const { pin, pinEls, pt, screen, matches, level, estimated } of items) {
        if (clustered.has(pin.id)) {
          pinEls.root.style.display = "none";
          continue;
        }
        pinEls.root.style.display = "block";
        pinEls.root.style.left = `${pt.x}px`;
        pinEls.root.style.top = `${pt.y}px`;
        pinEls.root.style.opacity = matches ? (estimated ? "0.8" : "1") : "0.25";
        pinEls.root.style.zIndex = matches ? (level ? "2" : "1") : "0";
        pinEls.dot.style.width = `${size}px`;
        pinEls.dot.style.height = `${size}px`;
        // Estimate: hollow + dashed so it can never be mistaken for a report.
        pinEls.dot.style.background = level ? crowdLevelPinColor(level) : estimated ? "rgba(9,9,15,0.6)" : NO_DATA_PIN_COLOR;
        pinEls.dot.style.borderColor = level ? "#09090F" : NEUTRAL_RING;
        pinEls.dot.style.borderStyle = estimated ? "dashed" : "solid";
        pinEls.label.style.display = "none";
        pinEls.label.style.borderStyle = estimated ? "dashed" : "solid";
        pinEls.label.style.color = estimated ? "#B9B9C7" : "#fff";

        onScreen.push({ pin, pinEls, screen, matches, level });
        if (matches) {
          const r = size / 2;
          dots.push({ id: pin.id, rect: { x1: screen.x - r, y1: screen.y - r, x2: screen.x + r, y2: screen.y + r } });
        }
      }

      // Pass 4: labels in priority order — reported (freshest first), then
      // the spots nearest the middle of the map. Dimmed pins never get one.
      const rank = (p: (typeof onScreen)[number]) =>
        p.level ? (p.pin.minutesAgo ?? 0) : 1e5 + Math.hypot(p.screen.x - midX, p.screen.y - midY);
      const candidates = onScreen
        .filter((p) => p.matches && (zoom >= 15 || (zoom >= 14 && !!p.level)))
        .sort((a, b) => rank(a) - rank(b));

      const placed: Rect[] = [];
      for (const { pin, pinEls, screen } of candidates) {
        // The pin itself has to be in the open part of the map.
        if (screen.x < 0 || screen.x > viewW || screen.y < topInset || screen.y > viewH) continue;
        const text = labelText(pin, zoom);
        const w = measureLabel(text, pinEls.label);
        // Slide sideways to stay on screen, but keep the pill over its pin.
        const cx = Math.min(Math.max(screen.x, EDGE + w / 2), viewW - EDGE - w / 2);
        if (Math.abs(cx - screen.x) > w / 2 - LABEL_HEIGHT / 2) continue;
        const y2 = screen.y - size / 2 - LABEL_GAP;
        const rect: Rect = { x1: cx - w / 2, y1: y2 - LABEL_HEIGHT, x2: cx + w / 2, y2 };
        if (rect.y1 < topInset + EDGE) continue;
        if (placed.some((r) => hits(rect, r, LABEL_SPACING))) continue;
        if (dots.some((d) => d.id !== pin.id && hits(rect, d.rect, DOT_CLEARANCE))) continue;

        placed.push(rect);
        if (pinEls.label.textContent !== text) pinEls.label.textContent = text;
        pinEls.label.style.left = `${cx - screen.x}px`;
        pinEls.label.style.bottom = `${size / 2 + LABEL_GAP}px`;
        pinEls.label.style.display = "block";
      }

      if (user) {
        const pt = projection.fromLatLngToDivPixel(new g.maps.LatLng(user.lat, user.lng));
        if (pt) {
          userDot.style.display = "block";
          userDot.style.left = `${pt.x}px`;
          userDot.style.top = `${pt.y}px`;
        }
      } else {
        userDot.style.display = "none";
      }
    }
  }

  const layer = new PinLayer();
  layer.setMap(map);
  // draw() runs on zoom/projection changes; also re-cull after pans.
  const idle = map.addListener("idle", () => layer.draw());

  return {
    update(nextPins, nextFilter, nextUser) {
      filter = nextFilter;
      user = nextUser;
      const seen = new Set<string>();
      pinById.clear();
      for (const pin of nextPins) {
        seen.add(pin.id);
        pinById.set(pin.id, pin);
        let pinEls = els.get(pin.id);
        if (!pinEls) {
          pinEls = buildEls(pin.id);
          els.set(pin.id, pinEls);
        }
        const level = liveLevel(pin);
        const estimate = estimateText(pin);
        pinEls.button.setAttribute(
          "aria-label",
          level
            ? `${pin.name}, ${crowdLevelLabel(level)}`
            : estimate
              ? `${pin.name}, ${estimate.toLowerCase()} (estimate, no live reports)`
              : `${pin.name}, no reports yet tonight`
        );
      }
      els.forEach((pinEls, id) => {
        if (!seen.has(id)) {
          pinEls.root.remove();
          els.delete(id);
        }
      });
      pins = nextPins;
      layer.draw();
    },
    setTopInset(px) {
      if (px === topInset) return;
      topInset = px;
      layer.draw();
    },
    destroy() {
      idle.remove();
      layer.setMap(null);
    },
  };
}
