import MapExplorer from "@/components/MapExplorer";
import { MAP_BACKGROUND } from "@/lib/mapStyle";

// Full-bleed: no header, no title — the map fills everything above the
// bottom nav (AppShell exposes the nav's height as --nav-space).
export default function MapPage() {
  return (
    // Map-dark from the first paint (server HTML), so there's no flash of
    // the page background/glow or Google's light default before tiles load.
    <main
      className="relative h-[calc(100dvh_-_var(--nav-space,0px))] overflow-hidden"
      style={{ background: MAP_BACKGROUND }}
    >
      <MapExplorer />
    </main>
  );
}
