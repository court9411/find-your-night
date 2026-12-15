"use client";

import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps } from "@/lib/googleMaps";
import { DARK_MAP_STYLE } from "@/lib/mapStyle";
import { VenuePin, crowdLevelPinColor, crowdLevelLabel } from "@/lib/checkin";
import { Coords } from "@/lib/geo";
import { MapFilter, crowdText, liveLevel, pinMatchesFilter } from "@/lib/mapPins";

interface Props {
  venues: VenuePin[];
  /** Initial viewport only — later moves go through focusCoords. */
  center: Coords;
  zoom: number;
  focusCoords: Coords | null;
  /** Real device fix — drawn as the "you are here" dot. */
  userLocation: Coords | null;
  filter: MapFilter;
  onPinClick: (venue: VenuePin) => void;
  /** Map came to rest — new center (drives the nearby list). */
  onIdle?: (center: Coords) => void;
  /** User dragged/zoomed the map themselves. */
  onUserMove?: () => void;
  onLoadError: (message: string) => void;
}

/**
 * Full-bleed Live Map. Pins are drawn by one custom overlay (PinLayer)
 * instead of stock markers so each can carry a name label pill:
 * - dot color = crowd level from a ≤90-min report; neutral = no report
 * - labels: reported spots from zoom 14, every spot from zoom 15 (the
 *   default); overlapping labels are skipped, never stacked — reported
 *   and freshest spots win the space
 * - zoomed out, dots shrink instead of cluttering
 * - filtered-out pins dim and lose their label
 */
export default function MapView({
  venues,
  center,
  zoom,
  focusCoords,
  userLocation,
  filter,
  onPinClick,
  onIdle,
  onUserMove,
  onLoadError,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const layerRef = useRef<PinLayerApi | null>(null);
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
          disableDefaultUI: true,
          clickableIcons: false,
          // One-finger pan on a full-bleed mobile map.
          gestureHandling: "greedy",
        });
        mapRef.current = map;
        layerRef.current = createPinLayer(g, map, (pin) => callbacks.current.onPinClick(pin));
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
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mapReady) layerRef.current?.update(venues, filter, userLocation);
  }, [mapReady, venues, filter, userLocation]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !focusCoords) return;
    mapRef.current.panTo(focusCoords);
    if ((mapRef.current.getZoom() ?? 0) < 15) mapRef.current.setZoom(15);
  }, [mapReady, focusCoords]);

  return <div ref={containerRef} className="absolute inset-0" />;
}

// ─── Pin layer ──────────────────────────────────────────────────────────

interface PinLayerApi {
  update: (pins: VenuePin[], filter: MapFilter, user: Coords | null) => void;
  destroy: () => void;
}

const HIT_SIZE = 44; // px — tap target per pin, per CLAUDE.md
const LABEL_HEIGHT = 24;
const LABEL_GAP = 4;
const NEUTRAL_RING = "#8A8A9A";

function dotSize(zoom: number): number {
  if (zoom >= 15) return 14;
  if (zoom >= 13) return 10;
  if (zoom >= 11) return 7;
  return 5;
}

function labelText(pin: VenuePin): string {
  const crowd = crowdText(pin);
  return crowd ? `${pin.name} · ${crowd}` : pin.name;
}

/** Rough pill width for collision checks (12px semibold ≈ 6.6px/char). */
function estimateLabelWidth(text: string): number {
  return Math.min(220, Math.round(text.length * 6.6) + 20);
}

interface PinEls {
  root: HTMLDivElement;
  button: HTMLButtonElement;
  dot: HTMLSpanElement;
  label: HTMLSpanElement;
}

function createPinLayer(g: typeof google, map: google.maps.Map, onClick: (pin: VenuePin) => void): PinLayerApi {
  let pins: VenuePin[] = [];
  // Latest data per id — click handlers read from here so they never hold a stale pin.
  const pinById = new Map<string, VenuePin>();
  let filter: MapFilter = "all";
  let user: Coords | null = null;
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
    label.style.cssText = `position:absolute;left:0;transform:translateX(-50%);height:${LABEL_HEIGHT}px;line-height:${LABEL_HEIGHT}px;padding:0 10px;border-radius:9999px;background:rgba(20,20,29,0.92);border:1px solid #262633;color:#fff;font-size:12px;font-weight:600;white-space:nowrap;max-width:220px;overflow:hidden;text-overflow:ellipsis;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,0.5);`;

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

      // Labels in priority order: matching + reported (freshest) first,
      // then matching unreported; dimmed pins never get one.
      const placed: { x1: number; y1: number; x2: number; y2: number }[] = [];
      const ordered = [...pins].sort((a, b) => priority(a) - priority(b));

      for (const pin of ordered) {
        const pinEls = els.get(pin.id);
        if (!pinEls) continue;
        const pt = projection.fromLatLngToDivPixel(new g.maps.LatLng(pin.lat, pin.lng));
        if (!pt || pt.x < minX || pt.x > maxX || pt.y < minY || pt.y > maxY) {
          pinEls.root.style.display = "none";
          continue;
        }
        pinEls.root.style.display = "block";
        pinEls.root.style.left = `${pt.x}px`;
        pinEls.root.style.top = `${pt.y}px`;

        const matches = pinMatchesFilter(pin, filter);
        const level = liveLevel(pin);
        pinEls.root.style.opacity = matches ? "1" : "0.25";
        pinEls.root.style.zIndex = matches ? (level ? "2" : "1") : "0";
        pinEls.dot.style.width = `${size}px`;
        pinEls.dot.style.height = `${size}px`;
        pinEls.dot.style.background = level ? crowdLevelPinColor(level) : "#4A4A58";
        pinEls.dot.style.borderColor = level ? "#09090F" : NEUTRAL_RING;

        const wantsLabel = matches && (zoom >= 15 || (zoom >= 14 && !!level));
        let showLabel = false;
        if (wantsLabel) {
          const text = labelText(pin);
          const w = estimateLabelWidth(text);
          const top = pt.y - size / 2 - LABEL_GAP - LABEL_HEIGHT;
          const rect = { x1: pt.x - w / 2, y1: top, x2: pt.x + w / 2, y2: top + LABEL_HEIGHT };
          if (!placed.some((r) => rect.x1 < r.x2 && rect.x2 > r.x1 && rect.y1 < r.y2 && rect.y2 > r.y1)) {
            placed.push(rect);
            showLabel = true;
            if (pinEls.label.textContent !== text) pinEls.label.textContent = text;
            pinEls.label.style.bottom = `${size / 2 + LABEL_GAP}px`;
          }
        }
        pinEls.label.style.display = showLabel ? "block" : "none";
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

  function priority(pin: VenuePin): number {
    const matches = pinMatchesFilter(pin, filter);
    if (!matches) return 1e6;
    if (liveLevel(pin)) return pin.minutesAgo ?? 0; // freshest report first
    return 1e5;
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
        pinEls.button.setAttribute(
          "aria-label",
          level ? `${pin.name}, ${crowdLevelLabel(level)}` : `${pin.name}, no recent reports`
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
    destroy() {
      idle.remove();
      layer.setMap(null);
    },
  };
}
