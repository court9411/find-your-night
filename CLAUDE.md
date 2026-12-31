# Find Your Night — Claude Code Context

Root context for this repo. Apply it to every task. Older detail (July audit, partner-dashboard spec, add-venue build notes) lives in [docs/claude-md-archive-2026-07.md](docs/claude-md-archive-2026-07.md) — read it when a task touches those areas.

## The App
Find Your Night (findyournight.app) is a mobile-first nightlife and going-out discovery app for Cincinnati, and eventually everywhere. Goal: be the #1 place people check for anything about going out. All-inclusive by design: anyone should be able to open it and find a night that's right for them.

**Launch strategy**: start with Black Cincinnati — the community the founder knows and can get real content from. Nail it, then expand into other niches (LGBTQ+, foodies, live music), then new cities.

Built by Courtney (solo founder).

## The differentiator: reduce uncertainty about tonight
FYN doesn't compete with Yelp/Google/Instagram on venue coverage. It answers what they structurally can't: **"what's it like there right now?"** That answer decays in hours and needs a real person there tonight. Every feature gets filtered through: **does this reduce uncertainty about tonight?**

- ❌ 1,000 venue descriptions → ✅ "It's dead tonight."
- ❌ Generic star reviews → ✅ "Crowd starts around 10:30."
- ❌ Stock photos → ✅ "A scout uploaded this photo 37 minutes ago."
- ❌ "4.6 stars" → ✅ "Mostly 25–35 tonight."

Live Map check-ins are the mechanism the whole differentiator depends on — not one feature among many.

## Two user types
- **Explorers** (~90–95%) — want the answer, low effort. "Just tell me."
- **Scouts** (~5–10%) — love being first, posting, recognition. 50–100 great Cincinnati scouts keeps the app alive for everyone.

**Explorer retention is gated behind Scout density.** Building for Scouts *is* building for Explorers.

## Business model (sequenced — don't skip ahead)
1. **FYN (free)** — recommendations, live map, check-ins, reviews. Usage is the asset.
2. **Venue Intelligence (paid)** — owner dashboard; only sellable once check-in density is credible.
3. **Promotion** — featured placement, spotlights.
4. **Data** — aggregate behavioral patterns.
5. **Tickets & reservations** — take rate.

Layers 2+ don't work without real density from layer 1.

---

## Current focus (updated 2026-12-14)
Project was paused Aug–Dec 2026; nothing shipped in that window. **App Store submission did not happen** and is deferred until the redesign reaches the "comfortable sharing" bar.

Active work: the redesign is merged into **`master`** (2026-12-19); new work goes on `master` unless told otherwise. Redesign plan: [docs/redesign-task-plan.md](docs/redesign-task-plan.md). Deferred until after NYE (PostHog identity merge, NYE readout method, Jan 2 repo move out of OneDrive): [docs/post-nye.md](docs/post-nye.md).
- One task at a time, in order. One task = one commit.
- Stay inside the task's scope. If you want to change something outside it, say so and stop — don't do it.
- Don't upgrade major dependency versions (Next, React, Supabase client) as part of any task.

## Division of labor — read before touching data
- **Claude Code (here)**: frontend — pages, components, styling, client logic, Next.js API route handlers.
- **Database (schema, migrations, RPCs, RLS, ranking/scoring logic)**: handled in a separate Claude chat with direct Supabase access. Reading the schema or calling existing RPCs from here is fine. **Do not write migrations or rewrite RPCs from here.** If a task needs a new field, a changed RPC, or new DB-side logic, stop and write out exactly what's needed so Courtney can take it to the DB session.
- **`pending_events` anon reads are column-level** (since 2026-12-19, to hide `submitter_email`). A **new column** on `pending_events` is NOT readable with the anon key until the DB session grants it: `grant select (new_col) on public.pending_events to anon;`. If an anon/browser read of a new column comes back empty or errors, that's why — ask for the grant, don't switch the read to the service role to work around it.

## App structure (redesign target)
Bottom nav, 5 items. Existing routes stay; only the shell changes.
- **Tonight** (`/results`, default landing) — the feed: Live right now → Find My Night banner → The Lineup → Eat & drink first → Always a good time. Daytime Picks only before 5 PM.
- **Live Map** (`/map`) — full-bleed map, crowd-colored labeled pins, nearby bottom sheet, check-in entry point.
- **+ Add** (raised center button) — opens the add-event flow (`/submit`; `/submit/venue` linked from it). Replaces the old floating "+ Submit" pill, which is removed everywhere.
- **Plan** — the 3-question Find My Night picker.
- **You** — profile: saved, going, points/level, taste, next-morning "How was it?" prompts.

## Design direction
Keep the dark neon identity, make it content-first. **This section supersedes the July "Tonight's Picks" neon header spec** (hot-pink #FF2E92 / cocktail divider / picker as hero). If `fyn-uiux` or `fyn-branding` skill files disagree with this section, this section wins until the skills are synced — and flag the conflict.

- Background `#09090F`, card surface `#14141D`, borders `#262633`
- Primary green `#2EE66B`: CTAs and active states **only**
- Neon pink `#FF4FD8`: brand accent (logo / hero word), not body UI
- Crowd uses the 4 levels `venue_checkins.crowd_level` already stores: Packed `#FF3B57`, Busy `#FF9F1C`, Filling Up `#2EE66B`, Empty `#8A8A9A`; no recent report = no crowd dot ("No recent reports" on feed pills; on the map and venue "Right now", an invite: "Be the first to report tonight" + points + Check in). **Always paired with a text label**, never color alone. (Crowd dots are the one allowed non-CTA use of green.)
- Estimated busyness (no live report; `lib/busyness.ts` `BusynessProvider`, heuristic now, BestTime later) **never uses a crowd color**: hollow dashed ghost pin, "Usually busy around now", own "Usually" group in lists. Crowd filter chips include estimates.
- Area haze on the Live Map may show "expected busy" on a schedule (`lib/nyeAreaHeat.ts`): always labeled, never in a crowd color. Red haze only from live Packed reports.
- Secondary text `#B9B9C7` or lighter on dark
- Two typefaces max: display for headings, clean sans for UI. Neon script only for logo/hero word. No wide sci-fi display font.
- No decorative stars/sparkles. Real flyer/photo imagery carries the color.
- Mobile-first: design at ~390px, respect safe-area insets, tap targets ≥ 44px, nav never covers content.

## Feed trust rules (the feed never lies, never looks broken)
- "Live right now" = open/on now or starting within 60 min, using real start/end times in the venue's timezone. Recurring events only on their actual day.
- Expired events never render.
- Check-in reports older than 90 min don't count as live — no stale crowd claim. Reported-away check-ins (`hidden`) never count. An estimate is never presented as a report.
- Hide any section with fewer than 2 quality items. A thin rail reads as broken.
- Images never block an event or venue from showing. No image, or an image that fails to load → designed gradient tile with the name, styled per category (`components/ui/FallbackImage.tsx` + `lib/fallbackImages.ts`). Every venue/event image renders through `FallbackImage`. Never a broken-image icon or empty box.
- Venue photos from Google (`lh3.googleusercontent.com`) expire after a while — never treat a stored Google photo URL as permanent; always render through the fallback.
- Relative dates everywhere ("Tonight 10 PM", "Tomorrow 6 PM", "Sat Jul 17"). No raw timestamps.
- Missing field → omit it cleanly. No "…" or blank gaps.

If enforcing one of these needs an RPC change, it's a DB-session item (see Division of labor).

## Content supply
- **Event submission (built)**: paste URL or upload flyer → Claude API extracts details → user confirms → `pending_events` → Courtney approves in `/admin`. Surfaces with `status = 'approved'` (image optional since 2026-12-14). Past events are set to `status = 'expired'` by the `expire_past_events()` RPC — **never delete events**; saved events, history and likes point at them. Why: the "Did you go?" / "How was it?" survey fires *after* the event, Night History and reviews reference the event row, and past events are the raw material for the layer-4 data business. Expired rows never render, so keeping them costs nothing. If pruning is ever wanted, it's a DB-side job with a 30–90 day grace window, limited to events with no saves, likes or visits.
- **Venue submission (built)**: `/submit/venue` → `pending_venues` → `approve_pending_venue()` (server-only; never callable by anon/authenticated).
- **Muse (testing)**: Meta's personal AI agent is being tested as an automated submitter. It uses the public `/submit` flow under its own dedicated account; everything still goes through `/admin` approval. **No Muse-specific code** unless Courtney asks after the test. Duplicate detection in the approval queue is a planned DB-side item.

## Known open issues
- **Picker / empty state**: "No spots found nearby yet" on the picker and Nearby. Likely rooted in the RPCs (DB side); the frontend never-empty fallback ladder is redesign Task 8.
- **Check-ins don't feed ranking**: `get_ranked_venues`, `get_rail_venues`, `get_ranked_events` don't reference `venue_checkins` / `venue_visits`. Highest-priority backend item — DB session owns it. Don't rewrite these from here.
- Events submitted without a matching venue have no coordinates, so no map pin or distance. Auto-matching submissions to venues is a planned DB-side item.
- "Did You Go?" survey only triggers for date-bound saved events, not venue-only saves.
- "New Venues" rail intentionally not built until `venues.opened_date` has enough density.

## Parked — not this phase
- **Partner dashboard** for venues/DJs/promoters — separate repo, same Supabase project. Starts after the redesign. MVP scope in the archive doc.
- **Paid "create a flyer + invite" / Partiful-style private events** — good idea, separate product surface (payments, contacts, messaging). After the partner dashboard.
- Capacitor native wrap + App Store, push notifications, gamification extras (Night Score, "Who's Going", confidence badges), full profile stats dashboard.

## Stack
- Next.js (App Router) — check `package.json` for the actual version; was 14 as of July
- Supabase · Anthropic API (Claude) · Vercel
- Google Maps Places API + Maps JS
- Dev: Claude Code in VS Code
- Native wrap later: Capacitor (Android first, iOS pending Mac + Xcode)

### Gotcha — GET route handlers can silently static-cache
A `GET` route handler with no `Request` param and no `cookies()`/`headers()` call (e.g. a route using only `supabaseAdmin`) gets statically cached in production — `next dev` never shows it. This froze `/api/venues/pins` once. Any no-auth GET route needs `export const dynamic = "force-dynamic"` unless it's genuinely static.

### Native-wrap guardrails (follow now)
- Camera: `<input type="file" capture="environment">` behind one hook (`usePhotoCapture()`).
- Geolocation: always via `useLocation()` ([lib/useLocation.ts](lib/useLocation.ts)). Never call `navigator.geolocation` directly from a component.
- No localStorage/sessionStorage for anything that matters (auth, in-progress forms). Supabase-backed state is fine.
- Push: no browser push polyfills; Capacitor plugin later.

## Skills
In `.claude/skills/`. Use them when relevant instead of guessing.
- **fyn-uiux** — design tokens, components, mobile rules, flows
- **fyn-branding** — brand identity source of truth
- **fyn-database** — schema, RPCs, conventions, safe migrations (reference only from here)
- **fyn-marketing** — voice, social, campaigns
- **fyn-venue-intel** — venue/event research, Cincinnati sources
- **fyn-build-next** — strategic advisor

If a color, font, or major decision gets locked, update the relevant skill file in the same session, not just this doc.

## Ground rules
- Mobile-first in every UI decision
- LGBTQ+-inclusive by default
- Every feature passes the uncertainty-reduction filter or generates signal for recommendations — otherwise it's not this phase
- Scouting is open to all; trust comes from location verification + rate limiting, not invite-gating
- Always ask: does this add friction for a user or promoter? If yes, simplify.
- Before coding: list the files you'll change and why; flag missing data fields instead of inventing them
- After coding: run build/lint, fix what breaks, summarize what changed and how to test it on a phone
- Prefer shipping over perfecting
