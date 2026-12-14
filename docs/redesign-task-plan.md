# Find Your Night — Claude Code Task Plan

How to use this: do **one task at a time**, in order. Paste the context block + the task prompt into Claude Code, review the diff, test on your phone, then commit before moving on. Tasks 0–8 get you to something you're comfortable sharing. Tasks 9–11 are the next layer.

**Revised 2026-12-14:** context block shortened (design rules now live in CLAUDE.md, which Claude Code loads automatically) · Task 0 adds tool updates + a clean baseline build · Task 3 adds a fallback for when nobody has checked in recently · Task 5 marks which rules need database changes · Task 8 (picker) moved before the share checkpoint · Task 9 trimmed to the flyer path + share pages; paid flyer/invites parked.

Rules that keep Claude Code on rails:
- One task = one commit. If a task goes sideways, revert that commit, not the whole redesign.
- Work on a branch (e.g. `redesign-v2`) until Task 7 passes.
- If Claude wants to change backend/data logic outside a task's scope, say no and note it for later.
- Anything marked **[DB]** is a Supabase change (schema, RPC, RLS). Claude Code should stop and describe what it needs; take it to the database chat.
- After each task, screenshot the result on your phone. Compare against the mockup, not against perfection.

## Context block (paste at the start of every task)

```
You are redesigning Find Your Night (findyournight.app). Follow CLAUDE.md, especially "Design direction", "Feed trust rules" and "Division of labor". We are on branch redesign-v2.

Before writing code: inspect the relevant existing files, tell me which files you will change and why, and flag any data fields you need that don't exist yet instead of inventing them. After coding: run the build/lint/tests, fix what breaks, and summarize what changed and how to test it. Do not change backend or data logic except where the task explicitly says so. Never write migrations or rewrite Supabase RPCs — describe what's needed instead.
```

---

## Task 0 — Audit + safety net (size: S)

**Goal:** Know what you're working with before touching anything.

**Prompt:**
```
[context block]

Task 0: Audit only, no UI changes yet.
0. On main: run npm install and npm run build. Report the Node version and the Next.js / React / Supabase client versions from package.json. If the build fails, stop and report why — do not upgrade packages to fix it without asking.
1. Create a branch called redesign-v2.
2. Map the codebase: routes/pages, components for home feed, live map, picker, add-event, and profile; where venue/event/check-in data comes from; how images are stored and rendered.
3. List the fields available on venues, events, and check-ins. Specifically confirm whether we have: neighborhood, distance or coordinates, start/end times, cover charge, age restriction, vibe/music tags, crowd level + timestamp, saved state.
4. Find every place the floating "+ Submit" button and the duplicate profile icon are rendered.
5. Report: file map, available fields, missing fields, and anything risky about the redesign. Do not change any files except creating the branch.
```

**Before Task 0 (you, not Claude):** update VS Code and the Claude Code extension, then make sure Claude Code is signed in with your subscription (not an API key). Commit CLAUDE.md and this plan to `docs/` on main.

**Done when:** You have a written map of the code and know which fields exist. Save Claude's report — you'll reference it in later tasks.

---

## Task 1 — App shell: navigation (size: S)

**Goal:** New bottom nav, floating Submit gone, nothing overlaps content.

**Prompt:**
```
[context block]

Task 1: App shell and navigation only. Do not redesign page content yet.
1. Remove the floating "+ Submit" button from every screen. Keep the existing add-event flow reachable via the new nav (below).
2. Replace the bottom nav with five items: Tonight (home icon), Live Map (map icon), a raised circular green + Add button in the center, Plan (sparkle icon), You (profile icon). Active item is green; inactive items are muted gray. Labels under icons, 11px.
3. Wire Tonight → existing home/results page, Live Map → existing map page, + → existing add-event flow, Plan → existing picker, You → existing profile.
4. Remove the duplicate profile icon from the home header.
5. Add bottom padding to page content so the nav never covers cards or buttons, and respect the iPhone safe-area inset.
```

**Test:** Every screen: no Submit pill, nav visible and tappable, nothing hidden behind the nav, all five destinations open.
**Commit:** `redesign: new bottom nav, remove floating submit`

---

## Task 2 — Design tokens + shared components (size: M)

**Goal:** One source of truth for color/type, and reusable chips/cards so later tasks stay consistent.

**Prompt:**
```
[context block]

Task 2: Design system foundations.
1. Define design tokens (CSS variables or the project's existing theme system): bg, surface, border, text, secondary text, green, pink, crowd colors, radius scale, spacing scale. Replace hard-coded colors in shared components with tokens where practical; don't churn every file.
2. Set the type scale: page title ~31px/850, section heading ~19px, card title ~15px, meta ~12.5px secondary. Remove the wide sci-fi display font from headings; keep neon script only for a logo/hero word if already loaded.
3. Build/reuse these components with the new styling: Chip (default + active-green), CrowdPill (colored dot + label + optional "· 8m ago"), SectionHeader (title + optional "See more →"), Tag, SaveButton (heart, filled pink when saved).
4. Raise secondary text contrast app-wide to #B9B9C7 or lighter.
5. Show me each component rendered somewhere (a temporary styleguide route is fine) so I can eyeball them.
```

**Test:** Components look like the mockup; body text is comfortably readable outdoors-brightness.
**Commit:** `redesign: design tokens and shared components`

---

## Task 3 — Home: header, time chips, Live right now, Plan banner (size: M)

**Goal:** Actual places to go above the fold.

**Prompt:**
```
[context block]

Task 3: Rebuild the top of the home (Tonight) page. Keep existing data fetching; this is layout + presentation.
1. Compact header row: moon logo mark + "FIND YOUR NIGHT" small caps left; right side a "Cincinnati ▾" location pill (opens existing location behavior if any, otherwise a placeholder menu) and a search icon button.
2. Title: "Tonight in Cincinnati" with "Cincinnati" in neon pink script/glow. Subtitle line: current date · neighborhood context · count of live spots (only if real data supports it).
3. Time chips: Now / Tonight / Weekend. Tonight selected by default. Wire to existing filtering if it exists; if not, filter client-side by event start/end times and tell me what you did.
4. "Live right now" section with a pulsing red dot (only when at least 2 spots have a check-in from the last 90 minutes — live reports are rare right now, so this will usually be hidden). When it's hidden, the first section is instead "Happening tonight": the same cards built from tonight's approved events and open venues, no crowd pill, no pulsing dot, no claim of live data. Card spec for both: horizontal scroll-snap cards (~224px wide). Each card: flyer/photo filling the top (object-fit: cover, no letterbox bars), CrowdPill overlaid top-left with freshness ("Packed · 8m ago"), venue name, neighborhood · distance · closing time, tags for cover and music/vibe.
5. Compact "Find My Night" banner below: sparkle icon, "Not sure what tonight is?" + "3 quick swipes. One solid answer." and a green "Find My Night" button linking to the picker. One row tall, gradient pink→green border.
6. Remove the old giant neon hero, stars, moon graphic, tagline, and the old oversized picker card.
```

**Test:** On your phone, first screen shows header, title, chips, and at least one live card with crowd info. Chips switch content. Banner opens the picker.
**Commit:** `redesign: home header, live-now cards, plan banner`

---

## Task 4 — Home: The Lineup rows + Eat & drink + Always a good time (size: M)

**Goal:** Decision-ready event rows; no tall empty cards.

**Prompt:**
```
[context block]

Task 4: Rebuild the home feed sections below the Plan banner.
1. "The Lineup": vertical list of event rows. Each row: flyer thumbnail (~64×76, rounded, object-fit: cover) left; title; meta line with relative date/time ("Tonight 10 PM–2 AM"), venue, neighborhood, distance; tags (cover, age, vibe); SaveButton right wired to existing save behavior.
2. "Eat & drink first": same row component for food/drink spots, meta shows open-until time, distance, price level.
3. "Always a good time": trusted evergreen spots (arcades etc.), same rows.
4. Daytime Picks: only render before 5 PM local time, and only with real photos or the designed fallback from Task 5. If it's evening, the section does not exist.
5. Every section uses SectionHeader with "See more →" only if a fuller list actually exists.
6. No truncated venue names as the only detail — if a field is missing, omit it cleanly rather than showing "…" or blank gaps.
```

**Test:** You can decide where to go from the rows alone. Saving a spot persists. No section looks empty or broken.
**Commit:** `redesign: lineup rows and home sections`

---

## Task 5 — Data rules: freshness, hiding, image fallbacks (size: M)

**Goal:** The feed never lies and never looks broken. This is the trust task.

**Prompt:**
```
[context block]

Task 5: Feed data rules. This task may touch frontend filtering logic only. Before coding, tell me which of these rules are already enforced in the Supabase RPCs and which would need an RPC change — list the RPC changes for me instead of making them. [DB] items: expiry/cleanup of old events, recurring-event day matching, 90-minute check-in freshness inside the ranking RPCs.
1. "Live right now" / "Happening Now" only includes spots/events that are currently open/on, or starting within 60 minutes, using real start/end times in the venue's local timezone. Recurring events (e.g. Taco Tuesdays) only appear on their actual day.
2. Expired events never render anywhere in the feed. Add a cleanup/expiry path if events currently linger.
3. Hide any home section with fewer than 2 quality items. Never show a lone card next to empty space.
4. Image fallback component: if a venue/event has no image or the image fails to load, render a designed gradient tile with the venue/event name — never a broken-image icon, never an empty black box. Apply everywhere images render (cards, rows, daytime picks, map sheet).
5. Relative date labels everywhere: "Tonight 10 PM", "Tomorrow 6 PM", "Tue 5 PM", "Sat Jul 17". No raw timestamps in the UI.
6. Crowd freshness: check-in reports older than 90 minutes no longer count as "live" — the spot drops out of Live right now and its pin/pill shows no crowd claim (or "No recent reports").
```

**Test:** Set your phone clock / seed data to tricky cases: a Tuesday event on a Monday, an event that ended an hour ago, a venue with a deleted image, a section with one item. None should appear wrongly.
**Commit:** `redesign: feed freshness rules and image fallbacks`

---

## Task 6 — Live Map: full-screen, labeled pins, bottom sheet (size: L)

**Goal:** The map looks alive and answers "where's the move?" at a glance.

**Prompt:**
```
[context block]

Task 6: Rebuild the Live Map screen. Keep the existing map library and data sources.
1. Full-bleed map: remove the brand header, the giant "Live Map" title, and any floating buttons. Bottom nav stays.
2. Top overlay: search pill "Find a spot to check in" (wired to existing search if present) and filter chips: All / Packed / Filling up / Chill / No cover. Filtering dims or hides non-matching pins.
3. Pins: colored dot by crowd level (Packed red, Filling up orange, Chill green; no recent report = neutral) with a name label pill above it showing venue name + crowd label/freshness. Labels visible at neighborhood zoom; cluster or shrink gracefully when zoomed out.
4. Default view: center on the user's location if permitted, else the Cincinnati nightlife cluster (OTR/Downtown), at a zoom where individual venues are distinguishable — not the suburbs.
5. Show the user's location dot when permission is granted. If denied, show a small, dismissible "Turn on location to see what's near you" prompt that explains why.
6. Bottom sheet above the nav: grab handle, then nearby spots sorted by distance/activity — crowd dot, name, crowd · cover · music line, distance. Tapping a pin or row opens the spot detail (existing page/sheet) with crowd, cover, drink prices, music, last-updated, and a Check In button.
```

**Test:** Open the map cold: you immediately see labeled, colored spots near the action. Filters work. Nothing is hidden behind the nav.
**Commit:** `redesign: full-screen live map with labeled crowd pins`

---

## Task 7 — Check-in flow (size: M)

**Goal:** Under 10 seconds from prompt to posted report.

**Prompt:**
```
[context block]

Task 7: Check-in experience.
1. When the user is near a venue (use existing proximity logic; if none, within ~150m), show a prominent card in the map bottom sheet and on home: "You're near [Venue] — how is it? Earn 25 pts." with a green Check in button. Never hidden behind the nav; dismissible, and don't re-nag for the same venue the same night.
2. Check-in sheet: "How's [Venue]?" with three big options — Chill / Filling up / Packed (colored dots + labels). Below, optional one-tap chips: cover charge, drink price level, music type, pre-filled from the venue's last report where possible.
3. Submit posts the report, updates the pin/pill immediately, awards points, and shows a confirmation toast ("Check-in posted · +25 pts"). After posting, the prompt becomes "You reported: [level]" with an Update option.
4. Guardrails: points only with verified location near the venue; one points-earning check-in per venue per night; reports decay per Task 5. Flag in your summary which guardrails need backend support you couldn't verify.
```

**Test:** Stand near (or simulate near) a venue: prompt → 2 taps → pin updates → points increase. Try checking in from far away: no points.
**Commit:** `redesign: check-in prompt and flow`

## Task 8 — Plan My Night picker: never empty (size: M)

**Prompt:**
```
[context block]

Task 8: Picker reliability and results. First, find why the picker sometimes returns nothing ("No spots found nearby yet") and report the cause before fixing — if it's inside an RPC, describe it as a [DB] item and build the frontend fallback anyway.
1. The 3-question flow stays, but results must never be empty. Fallback ladder: widen radius → loosen budget → relax vibe → fall back to trusted evergreen spots. Tell the user when you widened ("Nothing within 2 miles — here's what's 4 miles out").
2. Return 3 plans: Easy Night / Big Night / Cheap & Fun. Each is a timeline (food → main event → late-night) with time, distance between stops, cost signals, and one line on why each stop was picked.
3. Each stop links to its venue/event detail and can be saved. Add "Shuffle" to regenerate and "Share plan" using the native share sheet if available.
```

**Test:** Answer the questions with the most restrictive combo possible at an odd hour. You still get three sane plans.
**Commit:** `picker: fallback ladder and three-plan results`

---

**→ Checkpoint: Tasks 0–8 done = shareable.** Send it to a few friends in Cincinnati, watch where they get confused, fix that before Task 9.

---

## Task 9 — Add flow: flyer post + shareable event pages (size: M)

**Prompt:**
```
[context block]

Task 9: Add-event entry experience (the + button).
1. Tapping + opens a sheet: "Post an event (flyer or link)" → the existing upload/extract/review flow, and "Add a venue" → existing /submit/venue. Make the review-and-confirm screen clean and fast on mobile.
2. Every approved event gets a clean shareable page with proper link-preview metadata (title, image, date, venue) so links look good in iMessage/Instagram, plus a Share button using the native share sheet.
3. Add a "Report" action on public events that flags them for review in the existing /admin page. [DB] if a reports table is needed — describe it, don't create it.
Out of scope (parked): "Create a flyer + invite", payments, private events, contact-list invites.
```

**Test:** Post a flyer end-to-end; approve it in /admin; share the link to yourself; the preview looks right.
**Commit:** `add: add sheet and shareable event pages`

---

## Task 10 — Profile / You (size: M)

**Prompt:**
```
[context block]

Task 10: Profile screen.
1. Signed-out: sell the value — preview cards for Saved spots, Points & level, and Your taste — with Sign in with Apple/Google (whatever auth exists) and "Continue as guest". No lone silhouette, no dead end.
2. Signed-in: saved events, "going" list, points with level progress (Local → Nightlife Scout → City Legend), badges, taste preferences, and next-morning "How was it?" rating prompts for places they said they were going to.
3. "Hosting an event?" entry point linking to the Add flow (future promoter dashboard placeholder).
```

**Test:** Signed out, you understand why you'd sign in. Signed in, saved spots and points from earlier tasks show up.
**Commit:** `redesign: profile signed-out and signed-in states`

---

## Task 11 — Polish + launch readiness (size: M)

**Prompt:**
```
[context block]

Task 11: Polish and launch checklist. Report findings first, fix the quick wins.
1. Accessibility: contrast, tap targets, labels on icon buttons, crowd never conveyed by color alone.
2. Performance: image sizing/lazy-loading, map load time, no layout shift from late-loading flyers.
3. Empty/loading/error states for feed, map, picker, profile — designed, on-brand, with a next action.
4. Location permission copy: explain it's for nearby spots + check-in verification, shown before the system prompt.
5. Analytics events: app open, chip switch, card tap, save, map open, pin tap, check-in start/complete, picker complete, event posted, share. List what you added.
6. App Store readiness notes: what would block review (moderation, privacy policy, account deletion, age rating for alcohol venues) — list, don't build.
```

**Commit:** `polish: accessibility, states, analytics`

---

## Definition of "comfortable sharing"

- [ ] First screen shows real, current places with crowd info — no scrolling past decoration
- [ ] Nothing overlaps; nav never covers content
- [ ] No broken images, no expired events, no "Happening Now" lies
- [ ] Map opens on the action with labeled, colored pins
- [ ] Check-in takes under 10 seconds and updates the map
- [ ] Picker always returns a plan
- [ ] A friend can open it cold and explain what it does in one sentence
