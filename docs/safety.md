# Safety: moderation and minors

Step 32 (`wuu4zho`, "Risk: moderation and minors"). The audience is young and the app has social features, so the defaults are safe ones, chat is absent and reporting is one tap away. Safety and legality stay the platform's job, never the creator's. This page records what is in place now (local-first, guests only), how it was checked, and what waits for the server or for the owner.

## Safe defaults, checked

| Default | Where it holds | Checked by |
| --- | --- | --- |
| No public profile | The profile (`/?profile=1`) is the device's own history, shown to the player only (step 30). Nothing about a player is ever shown to another player. | `Profile.test.tsx`, `profile.spec.ts` |
| No display names | A guest has a random id and nothing else: no name, no avatar, no email (`identity/guest.ts`). | `guest.test.ts` |
| No free text shown to other players | Share and challenge texts are generated ("Beat my 1,240 on Dune Dash"), never typed (steps 29, 31). The one free text field in the app is the report's optional note: at most 200 characters, kept in the device's report queue for the review team, never in an event, never shown to anyone. | `share.test.ts`, `challengeLink.test.ts`, `ReportSheet.test.tsx`, `reports.test.ts`, `safety.spec.ts` |
| No chat | There is no messaging of any kind; a challenge is a link carrying a game, a score, a random id and a time. | `docs/challenges.md` |
| No third-party scripts or trackers | The web app loads its own bundle and self-hosted fonts only; no analytics service, no ads SDK, no social plugins. Events go to the device's own queue (nothing is sent until step 23's sink). Third-party games run sandboxed on the game origin (`allow-scripts` alone). | `docs/events.md` (Privacy), `docs/game-host.md` |
| Deep links carry no personal data | `/?g=<game id>`, `&s=share`, `&c=<challenge token>` (game, score, random id, time, check): no guest id, no name. | `share.test.ts`, `challenge.test.ts` |
| Guest ids are random and rotate | A v4 UUID made on the first visit. Settings' "Clear everything on this device" removes every `sap:` key, the event queue and the guest; the next load makes a new, unlinked guest (`app-open` says `first`). | `clear.test.ts`, `guest.test.ts`, `safety.spec.ts` |
| A not personalized feed is one switch away | Settings' "Personalized feed" (on by default, see below). Off, every player gets the same seeded shuffle, nothing about the player used (`feed-order.mode: 'non-personalized'`). | `order.test.ts`, `session.test.ts`, `App.test.tsx` |
| Reporting on every card | The rail's Report on the feed, the grid's player, Saved's and the profile's players opens a one-step sheet; "Report and hide" hides the game on this device at once and queues the report. | `App.test.tsx`, `Feed.test.tsx`, `safety.spec.ts` |
| Calm, controllable experience | Sound on or off for every game (a running one included); "Reduce motion" beside the system's own setting. | `GameHost.test.tsx`, `motion.test.ts`, `safety.spec.ts` |

## What the device keeps (and Clear everything removes)

The guest id, the welcome flag, the visit and seen-games memory, the swipe-versus-grid arm, the moods, likes and saves, the play history, challenges, settings (`sap:settings`), hidden games and queued reports (`sap:reports:<guest id>`), the tab's feed session, and the event queue (IndexedDB). Nothing leaves the device until accounts and the server exist (steps 23, 24).

## Reports today (local) and at step 33 (server)

- **Now:** a report hides the game from this device's feed, grid, Saved and profile at once (Settings lists it with Unhide; unhiding keeps the report). The report (`{id, game, reason, note?, at}`) waits in the device's queue behind the `ReportsSync` seam (`apps/web/src/moderation/reports.ts`). The `report` event carries the reason only. Reasons (closed, `@sap/shared` `REPORT_REASONS`): broken or won't load, scary or violent, rude or hateful, sexual, copies someone else's game, something else.
- **Step 33 (needs step 23):** `ReportsSync.push` inserts the queued reports (keyed on `id`, so a resend is harmless) into a `reports` table; the server pulls a game from every feed on its FIRST report, pending review (the board's rule), and a review queue lets the platform restore or remove it. Unhide stays a device choice.

## Waits for the server

- Pull on first report and the review queue: step 33 (after step 23).
- Image screening of uploaded art: step 37.
- Creator accounts under 16 limited to library assets and their own drawings: steps 36 and 37 (the board's decision, recorded here so those steps enforce it in the editor and on upload).
- Server-side checks of scores before anything is shown to others (leaderboards): after step 23 (`docs/challenges.md`).

## For the owner to decide later

- **An age question at account creation (step 24).** Needed to apply the under-16 creator limits (steps 36, 37) and to choose defaults per age. Guests are not asked (nothing about them leaves the device).
- **The personalized feed's default once step 25 ranks on the server.** Today "Personalized feed" is on by default because everything it uses stays on the device and nothing is inferred (the mood picks are used as said; the seen-games freshness rule is computed locally), which the board's rule (a not personalized option stays available) allows. Step 25's server ranking is profiling: under the UK Children's Code it should default to off for players under 18 (or of unknown age) unless the owner records a compelling reason; decide with step 24's age question (`PERSONALIZED_DEFAULT` in `apps/web/src/settings/prefs.ts`).
- **Ads (step 34).** No ad tracking for minors (EU DSA art. 28: no ads based on profiling for a recipient known to be a minor); contextual placeholders only.
- **Retention of reports and notes** on the server (step 33): how long a note is kept after review.
