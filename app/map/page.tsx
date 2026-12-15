import MapExplorer from "@/components/MapExplorer";

// Full-bleed: no header, no title — the map fills everything above the
// bottom nav (AppShell exposes the nav's height as --nav-space).
export default function MapPage() {
  return (
    <main className="relative h-[calc(100dvh_-_var(--nav-space,0px))] overflow-hidden">
      <MapExplorer />
    </main>
  );
}
