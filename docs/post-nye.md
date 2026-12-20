# Post-NYE list

Deferred until after the NYE 2026 bar-tent / card QR campaign. Don't start these before Jan 1, 2027 unless Courtney says so.

## Jan 2: move the repo out of OneDrive

Move the repo from `C:\Users\user\OneDrive\Desktop\FindYourNight` to `C:\dev\FindYourNight`.

Why: OneDrive locks files while it syncs them. Deleting or rebuilding `.next` fails with EBUSY and breaks the dev server until it's restarted.

After the move:
- Run `npm ci` fresh. Don't copy `node_modules` across.
- Check `git status` is clean and the remote is unchanged.
- Run vitest, lint and build once.
- Re-open the folder in VS Code.
- Claude Code's per-project memory is keyed to the folder path, so ask Claude to carry it over.

## PostHog identity merge

Today, `components/PostHogProvider.tsx` calls `posthog.identify(getAnonId())` for logged-out visitors. PostHog then treats them as identified. When that visitor later signs in anonymously at check-in, or signs up, `identify(user.id)` does not merge the two. PostHog starts a new person with no link to the scan visit and no `$initial_utm_*`.

Fix: stop identifying logged-out visitors (let PostHog stay anonymous, so the later `identify(user.id)` merges), or `alias` them.

This changes identity for every visitor, so make it its own task. Test merge behavior with the PostHog payload harness: a real phone user agent, `--disable-blink-features=AutomationControlled`, and record-and-abort PostHog POSTs. Without those, PostHog drops headless traffic as bots.

Until this ships, don't rely on PostHog person funnels that cross a sign-in.

## NYE readout method

QR destinations, all with `utm_campaign=nye2026`:
- Card: `/?utm_source=card&utm_medium=qr`
- Bar tent: `/map?utm_source=bar_tent&utm_medium=qr`
- Per-venue tent: the bar tent URL plus `&utm_content=<venue>`, e.g. `nicelifeotr`

To compare card vs tent conversion, use this instead of a funnel, because of the identity issue above:
- **Visitors:** unique users on `$pageview`, filtered to `utm_campaign = nye2026`, broken down by `utm_source` and `utm_content`. Use unique users, not pageview totals.
- **Check-ins:** `checkin_completed`, broken down by `first_utm_source` and `first_utm_content`. These come from the tab's landing URL (`lib/campaign.ts`), so they survive the `/` → `/results` redirect and the anonymous sign-in. The event also carries `venue_id`, `venue_name` and `is_anonymous`.
- **Conversion** per source and venue = check-ins ÷ visitors.
