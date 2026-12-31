import { AreaHeat, HeatState } from "@/lib/nyeAreaHeat";
import { CROWD_LEVEL_PIN_COLORS } from "@/lib/checkin";

// Soft haze over a whole area (lib/nyeAreaHeat), under the pins and the
// per-venue glow. Sized in meters, so it covers the same blocks at any zoom.

const hexToRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",");

const HAZE: Record<HeatState, { rgb: string; opacity: number }> = {
  expected: { rgb: "255,107,53", opacity: 0.4 }, // never a crowd color
  packed: { rgb: hexToRgb(CROWD_LEVEL_PIN_COLORS.packed), opacity: 0.42 },
};

const METERS_PER_DEGREE = 111_320;

function hazeBackground(state: HeatState): string {
  const { rgb, opacity } = HAZE[state];
  const stop = (share: number, at: number) => `rgba(${rgb},${(opacity * share).toFixed(3)}) ${at}%`;
  // Eases out to nothing at the zone's edge, so there's no visible circle.
  return `radial-gradient(closest-side, ${stop(1, 0)}, ${stop(0.85, 35)}, ${stop(0.5, 62)}, ${stop(0.17, 84)}, ${stop(0, 100)})`;
}

export interface AreaHeatOverlayHandle {
  setHeat: (heat: AreaHeat[]) => void;
  remove: () => void;
}

/**
 * Never throws: on any error it clears the haze for good and calls `onError`
 * (so the key can go too), and the rest of the map carries on.
 */
export function createAreaHeatOverlay(map: google.maps.Map, onError: () => void): AreaHeatOverlayHandle {
  const root = document.createElement("div");
  root.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;";
  let heat: AreaHeat[] = [];
  let failed = false;

  function safely(fn: () => void) {
    if (failed) return;
    try {
      fn();
    } catch (err) {
      failed = true;
      root.remove();
      console.error("Area haze failed, map continues without it:", err);
      onError();
    }
  }

  let draw = () => {};
  let detach = () => {};

  safely(() => {
    // Defined here because google.maps only exists once Maps JS has loaded.
    class AreaHeatOverlay extends google.maps.OverlayView {
      onAdd() {
        // First in the pane, so the existing glow paints on top of it.
        safely(() => this.getPanes()?.overlayLayer.prepend(root));
      }
      onRemove() {
        root.remove();
      }
      draw() {
        safely(() => {
          const projection = this.getProjection();
          if (!projection) return;
          const hazes: HTMLDivElement[] = [];
          for (const { zone, state } of heat) {
            const { lat, lng } = zone.center;
            const degrees = zone.radiusM / (METERS_PER_DEGREE * Math.cos((lat * Math.PI) / 180));
            const center = projection.fromLatLngToDivPixel(new google.maps.LatLng(lat, lng));
            const edge = projection.fromLatLngToDivPixel(new google.maps.LatLng(lat, lng + degrees));
            if (!center || !edge) continue;
            const r = Math.abs(edge.x - center.x);
            const haze = document.createElement("div");
            haze.dataset.areaHeat = `${zone.id}:${state}`;
            haze.style.cssText = `position:absolute;pointer-events:none;left:${center.x - r}px;top:${center.y - r}px;width:${r * 2}px;height:${r * 2}px;`;
            haze.style.background = hazeBackground(state);
            hazes.push(haze);
          }
          root.replaceChildren(...hazes);
        });
      }
    }
    const overlay = new AreaHeatOverlay();
    overlay.setMap(map);
    // Same as the pin layer: redraw once the map settles after a pan.
    const idle = map.addListener("idle", () => overlay.draw());
    draw = () => overlay.draw();
    detach = () => {
      idle.remove();
      overlay.setMap(null);
    };
  });

  return {
    setHeat(next) {
      heat = next;
      draw();
    },
    remove: () => detach(),
  };
}
