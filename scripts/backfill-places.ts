/**
 * One-command Google Places backfill: photos (stored as photo *names*),
 * opening hours and business status for every venue.
 *
 *   node --env-file=.env.local scripts/backfill-places.ts            # skip venues refreshed in the last 7 days
 *   node --env-file=.env.local scripts/backfill-places.ts --force    # refresh everything
 *   node --env-file=.env.local scripts/backfill-places.ts --limit=20 # try a few first
 *   node --env-file=.env.local scripts/backfill-places.ts --no-lookup  # skip Text Search for synthetic ids
 *
 * Needs Node 22.18+ / 23.6+ (runs .ts natively — no tsx/ts-node).
 *
 * Venues with a synthetic place_id ("curated-…", "manual_…") are looked up
 * with Text Search, but matches are only WRITTEN TO A REVIEW FILE, never
 * saved: venues.place_id is a foreign-key target (user_venue_interactions)
 * without ON UPDATE CASCADE, so changing it here would break saves. Take the
 * reviewed list to the DB session to apply.
 */
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import {
  runPlacesRefresh,
  textSearchPlace,
  matchConfidence,
} from "../lib/placesRefresh.ts";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const GOOGLE_KEY = process.env.GOOGLE_MAPS_SERVER_KEY;

const missing = [
  ["NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL],
  ["SUPABASE_SERVICE_ROLE_KEY", SERVICE_KEY],
  ["GOOGLE_MAPS_SERVER_KEY", GOOGLE_KEY],
].filter(([, v]) => !v);
if (missing.length) {
  console.error(
    `Missing env: ${missing.map(([k]) => k).join(", ")}. Run with --env-file=.env.local`,
  );
  process.exit(1);
}

const args = process.argv.slice(2);
const force = args.includes("--force");
const lookup = !args.includes("--no-lookup");
const limitArg = args.find((a) => a.startsWith("--limit="));
const limit = limitArg ? Number(limitArg.split("=")[1]) : Infinity;

const supabase = createClient(SUPABASE_URL!, SERVICE_KEY!, {
  auth: { persistSession: false },
});

console.log(
  `Places backfill — ${force ? "force (all venues)" : "skipping venues refreshed in the last 7 days"}${Number.isFinite(limit) ? `, limit ${limit}` : ""}\n`,
);

async function main() {
  const summary = await runPlacesRefresh({
    supabase,
    apiKey: GOOGLE_KEY!,
    force,
    limit,
    delayMs: 200, // ~5 req/s — well under Places quotas
    onProgress: (msg) => console.log(msg),
  });

  // ── Text Search for venues with no real Google id (review only) ─────────────
  interface ReviewRow {
    venueId: string;
    venue: string;
    address: string | null;
    confidence: "high" | "low" | "none";
    match: {
      placeId: string;
      name: string;
      address: string | null;
      distanceM: number | null;
    } | null;
    otherCandidates: {
      placeId: string;
      name: string;
      address: string | null;
    }[];
  }
  const review: ReviewRow[] = [];
  if (lookup && summary.noRealPlaceId.length) {
    console.log(
      `\nLooking up ${summary.noRealPlaceId.length} venue(s) with no real Google place id…`,
    );
    for (const v of summary.noRealPlaceId) {
      try {
        const near =
          v.lat != null && v.lng != null ? { lat: v.lat, lng: v.lng } : null;
        const candidates = await textSearchPlace(
          [v.name, v.address].filter(Boolean).join(", "),
          GOOGLE_KEY!,
          near,
        );
        const top = candidates[0];
        review.push({
          venueId: v.id,
          venue: v.name,
          address: v.address,
          confidence: top ? matchConfidence(v, top) : "none",
          match: top
            ? {
                placeId: top.id,
                name: top.name,
                address: top.address,
                distanceM:
                  top.distanceM != null ? Math.round(top.distanceM) : null,
              }
            : null,
          otherCandidates: candidates
            .slice(1)
            .map((c) => ({ placeId: c.id, name: c.name, address: c.address })),
        });
      } catch (err) {
        console.error(
          `  lookup failed for ${v.name}: ${err instanceof Error ? err.message : err}`,
        );
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  // ── Summary ─────────────────────────────────────────────────────────────────
  const line = (label: string, n: number | string) =>
    console.log(`  ${label.padEnd(30)} ${n}`);
  console.log("\n=== Summary ===");
  line("Venues total", summary.totalVenues);
  line("Skipped (fresh < 7 days)", summary.skippedFresh);
  line("Updated", summary.updated);
  line("  …with a photo", summary.withPhoto);
  line("  …with opening hours", summary.withHours);
  line("Not found on Google", summary.notFound.length);
  line("Closed permanently", summary.closedPermanently.length);
  line("Closed temporarily", summary.closedTemporarily.length);
  line("Place id changed", summary.idChanged.length);
  line("No real place id (lookup)", summary.noRealPlaceId.length);
  line("Failed", summary.failed.length);
  if (summary.remaining) line("Not reached (limit)", summary.remaining);

  const list = (title: string, rows: string[]) => {
    if (!rows.length) return;
    console.log(`\n${title}`);
    rows.forEach((r) => console.log(`  - ${r}`));
  };
  list(
    "CLOSED PERMANENTLY (hide these):",
    summary.closedPermanently.map((v) => `${v.name}  (${v.id})`),
  );
  list(
    "Closed temporarily:",
    summary.closedTemporarily.map((v) => v.name),
  );
  list(
    "Not found on Google:",
    summary.notFound.map((v) => `${v.name}  (${v.placeId})`),
  );
  list(
    "Google returned a new place id (DB session should update):",
    summary.idChanged.map(
      (v) => `${v.name}: ${v.oldPlaceId} → ${v.newPlaceId}`,
    ),
  );
  list(
    "Failed:",
    summary.failed.map((f) => `${f.name}: ${f.message}`),
  );
  list(
    "Text Search matches — REVIEW, nothing was saved:",
    review.map((r) =>
      r.match
        ? `[${r.confidence.toUpperCase()}] ${r.venue} → ${r.match.name}, ${r.match.address ?? "?"}${r.match.distanceM != null ? ` (${r.match.distanceM} m)` : ""}  ${r.match.placeId}`
        : `[NONE] ${r.venue} — no Google result`,
    ),
  );

  if (
    review.length ||
    summary.idChanged.length ||
    summary.notFound.length ||
    summary.closedPermanently.length
  ) {
    mkdirSync("scripts/output", { recursive: true });
    const file = `scripts/output/places-review-${new Date().toISOString().slice(0, 10)}.json`;
    writeFileSync(
      file,
      JSON.stringify(
        {
          textSearchMatches: review,
          idChanged: summary.idChanged,
          notFound: summary.notFound,
          closedPermanently: summary.closedPermanently,
          closedTemporarily: summary.closedTemporarily,
        },
        null,
        2,
      ),
    );
    console.log(`\nReview file: ${file}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
