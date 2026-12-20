import { GlowPoint } from "@/lib/mapPins";

// Google removed the Maps JS visualization library's HeatmapLayer as of
// v3.65 (May 2026) — it now throws at construction time. This is a
// hand-rolled replacement: one radial-gradient glow div per venue with
// recent check-ins, positioned via OverlayView's own projection so it stays
// correct across pan/zoom, same as HeatmapLayer would have.
//
// The glow means "people are here" and is warm white (--glow), never a
// crowd color: the pin's dot is the crowd signal (Filling Up is green, so a
// green glow read as a crowd level — why the July glow was removed).
const GLOW_TOKEN = "--glow";
const GLOW_FALLBACK_RGB = "255, 233, 199"; // #FFE9C7, same as --glow in app/globals.css

// live_score: each check-in counts 1 when fresh and halves every 45 min
// (get_venue_live_density), so it's roughly "people here lately". One
// check-in gets a faint but visible glow; 5+ is full brightness (a busy bar
// on NYE).
export const LIVE_SCORE_SATURATION = 5;

const MIN_RADIUS_PX = 36;
const MAX_RADIUS_PX = 64;
const MIN_OPACITY = 0.34;
const MAX_OPACITY = 0.62;

/** Glow size/strength for a live_score. score ≤ 0 → null (no glow). */
export function glowStyle(score: number): { radius: number; opacity: number } | null {
  if (!(score > 0)) return null;
  const intensity = Math.min(1, score / LIVE_SCORE_SATURATION);
  return {
    radius: MIN_RADIUS_PX + intensity * (MAX_RADIUS_PX - MIN_RADIUS_PX),
    opacity: MIN_OPACITY + intensity * (MAX_OPACITY - MIN_OPACITY),
  };
}

/** "255 233 199" from the CSS token → "255, 233, 199" for rgba(). */
function glowRgb(): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(GLOW_TOKEN).trim();
  const parts = raw.split(/[\s,]+/).filter(Boolean);
  return parts.length === 3 ? parts.join(", ") : GLOW_FALLBACK_RGB;
}

// Lazily defined so `google.maps.OverlayView` is only referenced once Maps
// JS has actually loaded — referencing it at module-eval time (before the
// script tag resolves) would throw.
function buildOverlayClass() {
  return class LiveDensityOverlay extends google.maps.OverlayView {
    private div: HTMLDivElement | null = null;
    private points: GlowPoint[] = [];
    private rgb = GLOW_FALLBACK_RGB;

    onAdd() {
      const div = document.createElement("div");
      div.style.position = "absolute";
      div.style.inset = "0";
      div.style.pointerEvents = "none";
      this.div = div;
      this.rgb = glowRgb();
      // overlayLayer sits under the pin layer (overlayMouseTarget), so the
      // glow is always behind the pins and their labels.
      this.getPanes()?.overlayLayer.appendChild(div);
    }

    onRemove() {
      this.div?.remove();
      this.div = null;
    }

    setPoints(points: GlowPoint[]) {
      this.points = points;
      this.draw();
    }

    draw() {
      const div = this.div;
      const projection = this.getProjection();
      if (!div || !projection) return;

      div.innerHTML = "";
      for (const p of this.points) {
        const style = glowStyle(p.score);
        if (!style) continue;
        const point = projection.fromLatLngToDivPixel(new google.maps.LatLng(p.lat, p.lng));
        if (!point) continue;

        const { radius, opacity } = style;
        const glow = document.createElement("div");
        glow.style.position = "absolute";
        glow.style.left = `${point.x - radius}px`;
        glow.style.top = `${point.y - radius}px`;
        glow.style.width = `${radius * 2}px`;
        glow.style.height = `${radius * 2}px`;
        glow.style.borderRadius = "50%";
        glow.style.background = `radial-gradient(circle, rgba(${this.rgb}, ${opacity}) 0%, rgba(${this.rgb}, 0) 70%)`;
        div.appendChild(glow);
      }
    }
  };
}

export interface LiveDensityOverlayHandle {
  setPoints: (points: GlowPoint[]) => void;
  remove: () => void;
}

// Attaches the glow overlay to `map` and returns a small handle so callers
// don't need to touch the underlying OverlayView instance directly.
export function createLiveDensityOverlay(map: google.maps.Map): LiveDensityOverlayHandle {
  const Overlay = buildOverlayClass();
  const overlay = new Overlay();
  overlay.setMap(map);
  return {
    setPoints: (points) => overlay.setPoints(points),
    remove: () => overlay.setMap(null),
  };
}
