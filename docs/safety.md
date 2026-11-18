# Safety: moderation and minors

Step 32 (`wuu4zho`, "Risk: moderation and minors"). The audience is young and the app has social features, so the defaults are safe ones, chat is absent and reporting is one tap away. Safety and legality stay the platform's job, never the creator's. This page records what is in place now, how it was checked, and what waits for the server or for the owner. Step 33 (`crqual9`) added the server's part: pull on first report, the review, and first impressions from proven games ("The server's part" below). Step 24 (`uk5ydpn`) added accounts, the age question and Delete my data ("Accounts and age" below). Step 35 (`engmakr`) added creator games: made in the editor, published on the device at once, reviewed by hand before anyone else sees them ("Creator games" below).

## Safe defaults, checked

| Default | Where it holds | Checked by |
| --- | --- | --- |
| No public profile | The profile (`/?profile=1`) is the device's own history, shown to the player only (step 30). Nothing about a player is ever shown to another player. | `Profile.test.tsx`, `profile.spec.ts` |
| No display names | A guest has a random id and nothing else: no name, no avatar, no email (`identity/guest.ts`). An account (step 24) shows its first name to the player only, on the device that signed in; the email is never shown, and nothing about an account is shown to anyone else. | `guest.test.ts`, `Profile.account.test.tsx` |
| Accounts ask the age, keep only a band | Before linking Google: a neutral age question; under 13 makes no account, 13 to 15 is marked `teen`, 16 and over `adult` (below). | `age.test.ts`, `account.test.ts`, `account.spec.ts`, `supabase/tests/accounts.sql` |
| No free text shown to other players | Share and challenge texts are generated ("Beat my 1,240 on Dune Dash"), never typed (steps 29, 31). The one free text field in the app is the report's optional note: at most 200 characters, kept in the device's report queue for the review team, never in an event, never shown to anyone. | `share.test.ts`, `challengeLink.test.ts`, `ReportSheet.test.tsx`, `reports.test.ts`, `safety.spec.ts` |
| No chat | There is no messaging of any kind; a challenge is a link carrying a game, a score, a random id and a time. | `docs/challenges.md` |
| No third-party scripts or trackers | The web app loads its own bundle and self-hosted fonts only; no analytics service, no ads SDK (step 34's ad slots show the app's own placeholder cards), no social plugins. Events go to the device's own queue and, when the app is configured for Supabase (step 23), to the project's database only, stored per anonymous user and readable by that user alone (`docs/supabase.md`). Third-party games run sandboxed on the game origin (`allow-scripts` alone). | `docs/events.md` (Privacy), `docs/game-host.md` |
| Deep links carry no personal data | `/?g=<game id>`, `&s=share`, `&c=<challenge token>` (game, score, random id, time, check): no guest id, no name. | `share.test.ts`, `challenge.test.ts` |
| Guest ids are random and rotate | A v4 UUID made on the first visit. Settings' "Clear everything on this device" removes every `sap:` key, the event queue and the guest; the next load makes a new, unlinked guest (`app-open` says `first`). | `clear.test.ts`, `guest.test.ts`, `safety.spec.ts` |
| A not personalized feed is one switch away | Settings' "Personalized feed" (on by default, see below). Off, every player gets the same seeded shuffle, nothing about the player used (`feed-order.mode: 'non-personalized'`). | `order.test.ts`, `session.test.ts`, `App.test.tsx` |
| Reporting on every card | The rail's Report on the feed, the grid's player, Saved's and the profile's players opens a one-step sheet; "Report and hide" hides the game on this device at once and queues the report; on the server the first report pulls the game from every feed pending review (step 33). | `App.test.tsx`, `Feed.test.tsx`, `safety.spec.ts`, `supabase/tests/moderation.sql` |
| Calm, controllable experience | Sound on or off for every game (a running one included); "Reduce motion" beside the system's own setting. | `GameHost.test.tsx`, `motion.test.ts`, `safety.spec.ts` |
| No personalized ads, no ad trackers | Step 34 (`docs/ads.md`): the ad slots show the app's own placeholder cards (an "Ad" label, the app's own features, never a fake third-party ad); no ad network code, script or request in this build. A real provider must serve contextual, non-personalized ads to every player, in its own sandboxed frame on an ads origin, never in the feed's document or a game frame, and is told nothing about the player. Light by rule: never in a session's first games, never mid-play, at most one break every 3 games and 2 minutes; a rewarded ad only when the player taps for it. | `policy.test.ts`, `placeholder.test.ts`, `Feed.test.tsx`, `Grid.test.tsx`, `GameCard.rewarded.test.tsx`, `ads.spec.ts` |

## What the device keeps (and Clear everything removes)

The guest id, the welcome flag, the visit and seen-games memory, the swipe-versus-grid arm, the moods, likes and saves, the play history, challenges, settings (`sap:settings`), hidden games and queued reports (`sap:reports:<guest id>`), the tab's feed session, and the event queue (IndexedDB); since step 23 also the anonymous Supabase session (`sap:auth`), which Supabase user the guest is (`sap:cloud`), the likes and saves not yet stored (`sap:outbox:reactions`) and a copy of the sent events the results page reads (`sap:sent`). With Supabase configured (step 23) the events, likes, saves and reports (the note included) are stored in the project under an anonymous user that maps to the random guest id and nothing else, each readable back by that user only (`docs/supabase.md`); a guest's play history, challenges, settings and hidden games stay on the device. Clear everything starts a new anonymous user; the old one keeps what it sent, unlinked (its clean-up is an open owner decision in `docs/supabase.md`). Step 24 adds, for a player who signs in: the pending sign-in during the trip to Google (`sap:link`), the account and its first name (`sap:account`), an under-13 answer (`sap:age-gate`, its time only), the prompt's once-a-session mark (`sap:signin-prompt`, session storage) and one line said after a restart (`sap:account-note`, session storage); an account's history and challenges are then stored on the server too (`play_history`, `challenges`). For an account, Clear everything signs the device out and leaves the account's server data alone (Delete my data is the way to erase it).

## Reports: the device and the server

- **On the device (step 32):** a report hides the game from this device's feed, grid, Saved and profile at once (Settings lists it with Unhide; unhiding keeps the report). The report (`{id, game, reason, note?, at}`) waits in the device's queue behind the `ReportsSync` seam (`apps/web/src/moderation/reports.ts`); since step 23, with Supabase configured, the queue is stored in the `reports` table (keyed on `id`, so a resend is harmless; status `open`; only the reporter can read it back) and leaves the device. The `report` event carries the reason only. Reasons (closed, `@sap/shared` `REPORT_REASONS`): broken or won't load, scary or violent, rude or hateful, sexual, copies someone else's game, something else. Unhide stays a device choice.
- **On the server (step 33):** the first report pulls the game from every feed, pending review (below).

## The server's part (step 33): quality is the creator's, safety is the platform's

The board's decision (`crqual9`): there is no human quality gate, as on TikTok. A game that feels wrong or looks bad is on its creator; every published game gets its trial in the feed's exploration slot and its own numbers decide its reach (step 25). That works because of four things the platform owns.

1. **The technical floor: bad means boring or ugly, never broken.** A template game always loads, runs and obeys the input rule (the engine and the manifests' schema, `docs/input-rule.md`). A catalog game reaches the server's games mirror, and so the feed, only through `npm run games:sql`, which writes nothing unless the catalog passes `npm run catalog:check` (the library and every catalog file exactly what the definitions build, every clip present and within budget) and each game's own JSON passes the engine's validator (`validateEntry`: the template's schema, the input rule, the length band; a build's entry) (`tools/catalog-form/src/games-sql.ts`, `catalogFloor`, `checkFloor`). The catalog e2e (`tests/e2e/catalog.spec.ts`: every game of the index loads in the real player, says ready and plays) runs over the same index in `npm test`, which must be green before anything is committed. Third-party builds (submitted, licensed) get the same floor from step 40's checker (sandbox, portrait, touch, load budget, external calls, autoplay audio, vertical-swipe use) and step 41's submission flow: until then the only build is the `pop-parade` fixture, which the e2e plays.
2. **Safety and legality: the platform's, never the creator's.** Moderation and the report button (here), image screening of uploaded art (step 37), the under-16 creator limits (steps 36, 37).
3. **Pull on first report.** A report stored on the server (`public.reports`, from any card's Report and hide) moves a PUBLISHED game to `review` for everyone at once (an AFTER INSERT trigger, `private.pull_reported_game`): the feed API deals published games only and clients read published games only, so the game is gone from every feed on the next deal (a deck already dealt on a device keeps its cards; the device's own order offline can still show it, as for any hidden game). A game already in review stays there; a hidden game stays hidden; each pull is logged in `private.moderation_log`. The threshold is `private.moderation_setting('pull_threshold')`, 1 (the board: the first report).
4. **First impressions.** The feed never shows a new player the trial pool: the first 10 cards (`private.rank_setting('first_cards_proven')`, a row of `private.rank_config` since step 26, like every ranking number) of a new player (fewer than 5 published games seen) and of the not personalized feed (which treats every session as a first visit) are PROVEN games, never an exploration slot (step 25's opening rules still apply among them). Proven = at least 300 impressions (`proven_min_impressions`: the trial is over) and a quality of at least the prior's (`proven_quality_ratio` 1 x `private.feed_prior.quality`, what an untested game is assumed to be worth). While proven games last they beat the creator cap and the template spread there; when none is left the page fills from the rest as before (a young catalog with no traffic, like dev today: nothing is proven, so nothing changes). A deep link's game still comes first, proven or not (the player asked for it). Returning players keep step 25's feed, exploration slots included: the trial pool's impressions come from them.

Creator analytics (step 39) close the loop: the creator sees where players leave, the feed decides the reach.

### The abuse guard, and its known gap

- **At most 10 reports a day per player** (`reports_per_day`), enforced in SQL before the row is stored (`private.limit_reports`, a BEFORE INSERT trigger, one report at a time per player): the 11th is refused with SQLSTATE 23514, which the app's reports sync treats as refused for good (dropped, never retried); the game stays hidden on that device. A report sent again (the same id) is not counted.
- **A dismissed reporter cannot pull the same game again alone**: after a review restores a game (its open reports dismissed), only players without a dismissed report on it count towards the next pull.
- **The gap, accepted as the board's rule: one account can pull any published game until it is reviewed.** An anonymous account costs nothing (the captcha for anonymous sign-ins is an open owner decision, `docs/supabase.md`), so a malicious player can take a good game out of every feed for as long as the review takes, ten games a day per account. **Owner decision:** raise the threshold for proven games (`pull_threshold_proven`, 1 today) to 2 or 3 so a hit needs several players' reports while new games still go at the first; or raise `pull_threshold` for every game. Either is one `create or replace function private.moderation_setting` in a new migration; `supabase/tests/moderation.sql` already checks the proven knob at 2.

### How to review (the SQL editor of the project, as the owner)

There is no admin account and no admin screen yet (both later, with step 24's accounts and a role check); the review runs in the dashboard's SQL editor, where the `private` schema is reachable. No client can read the queue or the log or call these functions (`supabase/tests/moderation.sql`, `npm run check:supabase`).

```sql
-- 1. The queue: games in review (pulled, or new and waiting) and games with open reports, pulled first, oldest first.
select game, title, creator, status, open_reports, reporters, reasons, first_report, last_report, pulled_at, notes
from private.review_queue;

-- 2. Play the game (/?g=<game> on the deployed app; a game in review is still in the catalog files), read the notes.

-- 3a. Fine: back in every feed; its open reports are dismissed (their reporters cannot pull it again alone).
select private.restore_game('<game id>', 'optional note');
-- 3b. Not fine: out of every feed for good; its open reports are upheld. The reason is required and logged.
select private.remove_game('<game id>', 'why, in a few words');

-- 4. What happened, newest first.
select at, game, action, from_status, to_status, reports, reason, actor from private.moderation_log order by at desc limit 50;
```

A removed engine game stays in the catalog files until the catalog form drops it (`tools/catalog-form/src/definitions.ts`, then `npm run catalog` and `npm run games:sql`): the mirror keeps its `hidden` status. The notes are free text from players who may be minors: read them in the editor, never copy them elsewhere.

## Creator games (step 35): made on the device, reviewed before anyone else sees them

The editor (`/?create=1`, from the profile's Create pill) lets anyone, guests included, make a game from a template: the library's pictures and sounds, the template's texts, params and level patterns, nothing else (no free-form logic, no uploads yet). What holds by construction, and what waits:

- **The technical floor, by construction.** A creator game is a template plus values: the form is generated from the manifest, so it cannot offer what the template lacks (a vertical input, a clip, a picture from elsewhere); `validateCreatorGame` checks the template's schema plus the creator rules (an engine game, no `preview`, no `handleMode`, every asset a library path of its own slot, at most 64 KB) in the editor, again in the game frame (`resolveInlineGame`) and as far as SQL can on the server (`private.creator_game_issue`). It always loads, runs and obeys the input rule (`docs/input-rule.md`), so it never needs the onboarding gate.
- **Published on this device at once, for everyone only after review.** Publish puts the game in the creator's own feed and grid (first when it opens on it, else every fifth card after the opening) and sends it to the server with `public.submit_game`, where it waits with status `review`: `feed_next` deals published games only and clients read published games only, so no other player sees it. **Published for everyone stays a manual review for now** (the owner, in the SQL editor, below), because two things it needs are not built: **image screening of uploaded art (step 37)** and **the preview recorder for creator games** (a clip from real play: a creator never supplies one; the catalog's clips are recorded by `npm run catalog:clips`). Until both exist, the review is the safety: the title and the start card's words are free text another player will read.
- **The name on the card is the server's**: an account's first name from its sign-in (never the email), else "a guest"; a creator never types it.
- **The abuse guard.** At most 10 submissions a day per player (`submits_per_day`, refused with 23514 `games_daily_limit`, the game stays published on the creator's device and goes again another day); a game belongs to its sender (`games.submitted_by`): no one else can overwrite it or take a catalog game's id; a game removed by the review cannot be sent again; `withdraw_game` takes one back while it is in review. Anonymous players can submit (the board: signed-in users, anonymous included), so the captcha for anonymous sign-ins (an open owner decision, `docs/supabase.md`) is also what keeps submission spam down.
- **Under 16.** The board's rule (creators under 16 limited to library assets and their own drawings, step 24 stores the age band) holds trivially today: the library is the only source of pictures and sounds. Steps 36 (photos) and 37 (screening) must read `profiles.age_band` (`teen`) before offering anything else.
- **Delete my data** deletes the caller's submitted games and submission rows too.

**How to review a creator game** (the SQL editor of the project, as the owner):

```sql
-- 1. The games waiting: every creator game in review, newest first (the review queue lists them too).
select id, title, creator, template, moods, length, submitted_by, updated_at, definition
from public.games where submitted_by is not null and status = 'review' order by updated_at desc;
-- 2. Read the title and the definition's texts; check every asset is a /library/ path (submit_game refuses anything else).
-- 3a. Fine: published for everyone (logged). Its trial in the exploration slot starts with the next scoring run.
select private.publish_game('<game id>', 'optional note');
-- 3b. Not fine: out for good (the reason is logged; the creator cannot send it again).
select private.remove_game('<game id>', 'why, in a few words');
```

A game published here reaches other players' feeds once their app can play a game it does not ship: today the app plays the catalog's games and its OWN creations only (a dealt id the app does not know is skipped), so loading a published creator game's `definition` from `games` is part of making publishing for everyone real (with the recorder, after step 37).

## Accounts and age (step 24)

A guest becomes an account without signing up: the Sign in screen (from the profile, the welcome, or the gentle prompt after a personal best or a saved game, at most once a session) links Google to the guest's own anonymous user, so everything the guest did stays with it (`docs/supabase.md` "Accounts"). Before linking, the player answers one question.

**The age rule as built (an owner decision to confirm with a lawyer before launch):**

- The question is neutral: "How old are you?" with three chips, Under 13, 13 to 15, 16 or over, none pre-picked, nothing on the screen hinting which answer "works" (the FTC's guidance for a neutral age screen). No birthdate is asked or kept.
- **Under 13: no account.** The player stays a guest and the app keeps working (games, likes, history, all on the device). The screen says it plainly once ("Accounts are for players 13 and over...") and this device remembers the answer (`sap:age-gate`, its time only), so the Sign in screen shows only that line afterwards and `start()` refuses a second try; nothing is sent anywhere. Clear everything on this device removes the memory (a parent who mis-tapped can start over that way).
- **13 to 15: an account**, its profile marked `age_band = 'teen'`; **16 and over: `adult`**. Only the band is stored, on the profile (`profiles.age_band`). A client can never lift a teen band (a trigger refuses it; the owner can, in the SQL editor), and when a second device answers younger, the younger band wins. Steps 36 and 37 read the band for the under-16 creator limits (library assets and own drawings only, image screening).
- The band is written when the player taps Continue with Google (on the guest's anonymous profile, which becomes the account's); a sign-in cancelled at Google leaves that band on the anonymous profile and nothing else.
- **The Personalized feed's default for teens is unchanged** (`PERSONALIZED_DEFAULT` on for everyone): still the owner's open decision below, now that the band exists to key it on.

**What the rule aims at, and what a lawyer must confirm before launch:**

- **US, COPPA:** a service directed to children, or with actual knowledge that a user is under 13, needs verifiable parental consent before collecting personal information. Under 13 makes no account here, and the age screen is neutral. Open: whether the app as a whole (cartoon games, a young audience) is "directed to children" or "mixed audience" under COPPA's factors: if directed to children, even a guest's events and the anonymous id may need the COPPA treatment (no persistent identifier for anything beyond support for internal operations without consent). A lawyer decides; the step-23 events and the step-34 ads plan depend on it.
- **UK, Age Appropriate Design Code (Children's Code):** applies to services likely to be accessed by under-18s: high privacy by default, profiling off by default unless there is a compelling reason, data minimisation, age-appropriate application (the band allows defaults per age). The Personalized feed default for teens and unknown ages is the open decision below.
- **EU, GDPR art. 8:** where processing rests on consent, a child's own consent counts only from the member state's digital age of consent (13 to 16: e.g. 16 in Germany, the Netherlands and Ireland, 15 in France, 14 in Spain and Italy, 13 in Belgium and the Nordics); below it a parent must consent. Accepting 13 to 15 without a parent is therefore safe only where the processing does not rest on the child's consent (for example, the account is a service the player asked for, art. 6(1)(b)) or in 13-countries. A lawyer must confirm the legal basis per country, or the rule becomes 16 in the EU (one constant: `bandOf` in `apps/web/src/identity/age.ts`).
- **EU, Digital Services Act art. 28:** online platforms accessible to minors must ensure a high level of privacy, safety and security, and must not show ads based on profiling to a recipient they know is a minor: the band is now that knowledge, and `docs/ads.md` already plans contextual ads for everyone.
- Age assurance stronger than self-declaration (the Children's Code and the DSA guidelines expect it for higher-risk features) is not built; the creator steps (36, 37) are where it may be needed.

**Delete my data** (the signed-in profile, asked first): `public.delete_my_data()` deletes the account's rows in every user table (events, likes, saves, follows, play history, challenges, the taste profile, and since step 27 its daily activity rows in `metrics.player_days`), keeps its reports for the review WITHOUT the reporter and without the note (the step 23 rule for a deleted user), and marks the profile deleted (`deleted_at`, no guest id, no band). The device then forgets the account's copies, signs out and starts again as a fresh guest. The hourly aggregates keep the counts they already had (no user in them). If the same Google account signs in again later, the account comes back empty and the deletion mark is cleared.

**The owner's manual step: delete the auth user.** Deleting a user from Supabase Auth needs an admin (service-role) key, which this project does not have on purpose. Until an Edge Function with that key exists (the owner's call), the owner deletes them in the dashboard, at least once a month (GDPR: without undue delay, within a month):

```sql
-- 1. The accounts that asked to be deleted and have not signed in since.
select p.id, p.deleted_at, u.last_sign_in_at
from public.profiles p join auth.users u on u.id = p.id
where p.deleted_at is not null and (u.last_sign_in_at is null or u.last_sign_in_at <= p.deleted_at)
order by p.deleted_at;
-- 2. Delete each in Authentication > Users (the row's menu > Delete user). Its profile goes with it
--    (on delete cascade), its reports stay without a reporter.
```

**Sign out** returns the device to a fresh guest (a new random id and anonymous user) without touching the account's server data; what was not saved yet stays on the device under the account until it signs in there again, and the player is told.

**Other sign-in methods (owner decisions):** Apple sign-in is not set up (it needs a paid Apple developer account): the board's "Google or Apple" is Google only for now; Apple would be a second provider in `SIGN_IN_PROVIDERS` (`identity/account.ts`) plus its setup in Supabase. Phone sign-in (an SMS one-time code) is the owner's later choice, staying on Supabase Auth: the seam is described in `identity/account.ts` (no phone option is shown). Google's OAuth app is in Testing mode (only the owner's listed test users can sign in); publishing it needs Google's verification, which also expects Google's own sign-in button style (the G logo), not the app's pink pill.

**How to try the Google round trip by hand** (the owner, with a Google account listed as a test user): on https://swipeandplay.pages.dev in a fresh browser profile, play a game to a score and save a game, open Profile, Sign in, pick an age, Continue with Google, choose the test account: the profile shows "Signed in as <first name>", the best and the saved game are still there, and the Supabase dashboard shows the same user id with a Google identity and `profiles.kind = 'account'`. Then in a second browser (another device), play as a guest, save another game, sign in with the same Google account: the line says "You already had an account..." and the profile shows both devices' games. Sign out (a fresh guest, empty profile), sign in again (the games come back). Delete my data on a throwaway test account last.

## Waits for the server

- An admin screen for the review (accounts exist since step 24; a role check in SQL is still to build): today the review is the SQL above.
- Image screening of uploaded art: step 37; with the preview recorder for creator games, the condition for publishing creator games for everyone without the manual review ("Creator games" above).
- Creator accounts under 16 limited to library assets and their own drawings: steps 36 and 37 (the board's decision, recorded here so those steps enforce it in the editor and on upload; step 35's editor offers the library only).
- Server-side checks of scores before anything is shown to others (leaderboards): after step 23 (`docs/challenges.md`).

## For the owner to decide later

- **The age rule (step 24, built, to confirm):** under 13 no account, 13 to 15 `teen`, 16 and over `adult`, self-declared on a neutral screen ("Accounts and age" above). Confirm with a lawyer before launch, in particular COPPA's "directed to children" question and the EU digital age of consent (13 to 15 may need a parent, or 16 in the EU). Guests are not asked.
- **Deleting auth users** after Delete my data: the monthly manual step above, or an Edge Function with the service-role key.
- **Apple sign-in** (a paid Apple developer account) and **phone sign-in** (later, on Supabase Auth): not built.
- **The personalized feed's default once step 25 ranks on the server.** Today "Personalized feed" is on by default because everything it uses stays on the device and nothing is inferred (the mood picks are used as said; the seen-games freshness rule is computed locally), which the board's rule (a not personalized option stays available) allows. Step 25's server ranking is profiling: under the UK Children's Code it should default to off for players under 18 (or of unknown age) unless the owner records a compelling reason; decide with step 24's age question (`PERSONALIZED_DEFAULT` in `apps/web/src/settings/prefs.ts`). Step 25 built it: with Supabase the personalized feed now uses a server-side taste profile (`player_taste`, from the player's own events of 14 days) and the seen games on the server; off, the server deals its non-personalized feed (the global quality order, nothing about the player). The default is unchanged (on): step 24's age band now exists to key a teen default on (`profiles.age_band`; a guest's age stays unknown), the choice is the owner's.
- **Ads, once a network approves the app (step 34 built the slots, `docs/ads.md`).** Configure the network for every player as if a minor: non-personalized and contextual only (EU DSA art. 28 forbids ads based on profiling for a recipient known to be a minor, and a guest's age is unknown), its child-directed or under-age-of-consent treatment and limited-ads mode where it has them, no third-party cookies, no device identifiers, no remarketing, sensitive categories (gambling, dating, alcohol and the like) blocked. Its script runs in a sandboxed frame on an ads origin of its own, never in the feed's document or a game frame; the feed's CSP adds only `frame-src <ads origin>`. Settle with the network whether an EU consent banner is still needed for its frequency capping (ePrivacy), and confirm the frequency numbers (`apps/web/src/ads/policy.ts`) from the `ad` events. An ad-free premium subscription comes after launch.
- **The pull threshold for proven games** (step 33, above): 1 today, the board's rule; raising it to 2 or 3 closes most of the one-account gap for hits.
- **Retention of reports and notes** on the server (step 33): how long a note is kept after review (today: for ever; a reviewed report could drop its note after, say, 90 days).
- **Captcha for anonymous sign-ins and the clean-up of old anonymous users** (step 23, `docs/supabase.md` "Open decisions").
