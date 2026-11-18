# Swipe And Play · Build plan

Board: https://claude.ai/artifact/CxqgeiXBJ4p5pxwsfhYwhc#swipe-and-play-o3gv (project id `swipe-and-play-o3gv`)
Written 2026-11-17 by the planning chat. The board's build record (`builds/swipe-and-play-o3gv`) is the live copy of this plan.

> Tagline: Swipe. Play. No more choosing.
> A mobile-first web app with a TikTok-style vertical feed where each card is a short game preview that becomes a playable HTML5 game in one tap. A built-in template engine lets casual creators make and publish games that feed the feed.

## Setup (checklist on the board; a step is only needed from the milestone named)

| # | Who | What | Needed from |
|---|-----|------|-------------|
| 1 | done | Hallmark design skill installed (`~/.claude/skills/hallmark`) | M0 step 3 |
| 2 | you | Free Supabase project `swipeandplay-dev`: Project URL + anon key into `apps/web/.env.local`; turn on Anonymous sign-ins | M3 step 23 |
| 3 | you | Google sign-in enabled in Supabase Auth (Google Cloud OAuth client) | M3 step 24 |
| 4 | you | Cloudflare account, R2 bucket `swipeandplay-media` on a custom domain; `VITE_MEDIA_BASE` in `.env.local` | M3 step 28, M6 step 42 |
| 5 | you | Anthropic API key as a Supabase Edge Function secret `ANTHROPIC_API_KEY` (never in the web app) | M5 step 38 |
| 6 | you | Apply to an ad network for HTML5 game ads (approval takes weeks; start now) | M4 step 34 |

Secrets go in `.env.local` files (git-ignored) or Supabase secrets, never in the chat, the board or git.

## Stack and layout (decided in the planning chat)

- Vite + React 19 + TypeScript, client-side PWA (`vite-plugin-pwa`), served as static files on Cloudflare. npm workspaces, Node 24.
- Supabase (Postgres, Auth, Edge Functions) for data and auth; Cloudflare R2 behind the CDN for media; third-party games and the engine player on a separate origin so the iframe sandbox stays cross-origin.
- Playwright (phone viewport) + Vitest test harness from day one; Hallmark's `sloplint` on every HTML screen.
- Design: Hallmark, one theme locked in `design.md` (Sticker, the loud print-shop material; Squeeze is the calmer fallback), tokens in `apps/web/src/styles/tokens.css`. Game canvases and template art are the engine's own.

```
C:\SwipeAndPlay
  apps/web          the feed PWA (port 5173)
  apps/games        the game origin: engine player page + third-party games (port 5174)
  packages/engine   runtime: canvas player, game JSON schema, bridge
  packages/templates template manifests + implementations (tap-timing, runner, flick)
  packages/sdk      @sap/sdk, the postMessage bridge for third-party games
  packages/shared   shared types, event schema
  tools/            preview recorder, checker CLI, internal catalog form
  supabase/         migrations, edge functions
  tests/e2e         Playwright
  design.md  PLAN.md  HANDOFF.md
```

## How to run

```bash
npm install
npm run dev        # web on http://localhost:5173, game origin on http://localhost:5174
npm test           # vitest (unit) + playwright (e2e, Pixel 7 viewport)
npm run e2e        # playwright only
npm run lint:design  # Hallmark sloplint over apps/web (static + rendered); fails on FAIL or unwaived REFLEX
```

## Milestones and steps (build order)

Scores are the board's. "Done" = tests pass, the step's own check below holds, board item set to `done` (or `review` when you must try it).

### M0 · Foundations
1. ✅ `jztj5jg` Next.js or React with PWA support (chat 1, 2026-11-17) → Vite + React + TS monorepo scaffold, PWA manifest + service worker, two dev origins. Done: `npm run dev` serves both, Lighthouse PWA installable.
2. ✅ `qa7hrns` Test harness from day one (chat 2, 2026-11-17) → Vitest, Playwright phone project, `npm test`, a smoke e2e that loads the shell. Done: harness green, documented in HANDOFF.
3. ✅ `hlmrk01` Design system: Hallmark (chat 3, 2026-11-17) → `design.md` (Sticker, colourway sheet, app scope), `tokens.css` + `base.css` + stamped `app.css`, shell restyled (top bar, tilted pink tagline fill, lime offline tag), fonts self-hosted, `npm run lint:design` (builds, serves, sloplint --render in Playwright's headless shell): 0 FAIL, 0 REFLEX, 1 waived, 1 dismissed.

### M1 · Engine and swipe prototype (v0.1)
4. ✅ `engmani` Template manifest (chat 4, 2026-11-17) → zod schema for manifests (asset slots, text slots, params with ranges, level patterns, allowed inputs: tap, hold, hdrag, tilt), validator, random valid-game generator for tests.
5. ✅ `engrunt` Engine runtime (chat 5, 2026-11-17) → `@sap/engine`: canvas `Player`, `GameBridge`/`HostBridge` (origin-checked postMessage: ready, mode preview/play, pause, resume, restart, score, over, event), input layer (tap, hold, hdrag, tilt; vertical never consumed), loader with issues by path, placeholder templates; `/play/?game=<url>` on the game origin; ready in < 1 s warm (e2e-measured).
6. ✅ `vswp7rl` Engine input rule (sub-agent 6, 2026-11-17) → one source of truth for the rule in `@sap/shared` (`INPUT_KINDS`, `FORBIDDEN_INPUTS`, `INPUT_RULE`), re-exported by `@sap/templates` (schema) and `@sap/engine` (`rules.ts`); `?debug=1` input log on the player page; `docs/input-rule.md`; e2e `input-rule.spec.ts` proves on a phone that vertical swipes and drags over a running game are never prevented and produce no input, that tap, hold and horizontal drag do, and that a vertical swipe over an embedded game scrolls the host page, same-origin and cross-origin.
7. ✅ `engfrst` First-party catalog (sub-agent 7, 2026-11-17) → real `tap-timing` (notes on a track, streak multiplier, lives), `runner` (tap to jump, hold to jump higher and glide, crates, hills, holes, coins, speed ramps) and `flick` (drag to aim, power meter on release, gravity, bounces, bank shots, limited shots) behind the `Template` interface, with self-playing previews; `tools/catalog-form` (`@sap/catalog-form`, `npm run catalog`) writes validated game JSON, `index.json` and SVG/WAV stand-ins into `apps/web/public/catalog`; 12 games, 4 per template, each loadable cross-origin from the feed origin (e2e-proved, CORS on `/catalog/*`).
8. ✅ `sgisdr3` Sandboxed iframes (sub-agent 8, 2026-11-17) → `GameHost` React component (`apps/web/src/game/`): one cross-origin iframe on the game origin with `sandbox="allow-scripts allow-same-origin"` (the engine player keeps its own origin; third-party games will get `allow-scripts` alone), `allow` sensors only, no referrer, eager/lazy; owns a `HostBridge`: ready handshake, `sap:mode` preview/play, pause/resume (prop, visibility), restart, score/over/event callbacks, ready timeout → error, kill on unmount; CSP on every game-origin page (header in dev/preview, `<meta>` + `dist/_headers` in the build, `frame-ancestors` = feed origins, no inline script or style); dev route `/?host=<id>`; `docs/game-host.md`; 19 unit tests, 4 e2e (cross-origin host, CSP, swipe over the hosted game, load error).
9. ✅ `1yv0p7x` Full-screen card with clear play button (sub-agent 9, 2026-11-17) → `GameCard` (`apps/web/src/feed/`): the game runs full-bleed behind the card through GameHost (preview on entry, `sap:mode play` on the one pink Play pill, 52px, thumb zone), a tilted white sticker with title, byline, lime tags and length, a rail of labelled side-action placeholders (like, save, share, report; `aria-disabled`, focusable), chrome fades and goes inert while playing, result sticker on over (score, time, Play again, Next placeholder), loading and error covers, `active` prop mounts the host only on the active card; `/` shows the first catalog game (tagline gone), `/?host=` kept. Unit 123, e2e 38 (card.spec: fills the viewport, Play in the bottom 40% and 48px+, tap plays and the result returns, Enter plays with visible focus, vertical swipe not prevented), lint:design 0 FAIL 0 REFLEX 0 WARN.
10. ✅ `im8sgdd` Vertical swipe feed of playable games (sub-agent 10, 2026-11-17) → `Feed` (`apps/web/src/feed/Feed.tsx`) replaces FirstCard on `/`: the stage is a vertical snap scroller (`scroll-snap-type: y mandatory`, one card per screen, `scroll-snap-stop: always`, the browser's own scroll, no touch handler anywhere) over the catalog in hand order, a window of about ten GameCards in the DOM around the active one (blank items keep the scroll length), the active card is the item the scroller settled on (`scrollend`, a settle timer where it is missing) and the only one that mounts a GameHost, the other items are `inert`; swipe back works; keyboard ArrowDown / PageDown / j, ArrowUp / PageUp / k, Home, End with focus following to the new card's Play; a polite live region names the active card; `/?g=<id>` carries the active game (reload and deep links), `/?host=` kept; Next on the result sticker pages on; a closing card "You've played them all" after the last game. Unit 138, e2e 45 (feed.spec: snap feed, finger swipe up and back with one frame at a time, keyboard, through all 12 to the end card, deep link and reload, swipes never prevented and no sideways overflow at 375 px, Next), lint:design 0 FAIL 0 REFLEX 0 WARN.
11. ✅ `7b6pbv5` Fast load with preloaded next game (sub-agent 11, 2026-11-18) → GameHost `mode="hold"` (frame loaded, `sap:ready` received, no `sap:mode` sent, the player never ticks); GameCard `warm` mounts the next card's host held and keeps the same frame when the card becomes active (activation is one `sap:mode preview`, no reload); Feed warms `index + 1` only, prefetches the next and previous cards' game JSON and assets into the HTTP cache (`feed/prefetch.ts`, `fetch` priority low, bodies read), `scrollend` commits synchronously (`flushSync`, memoised cards) and ignores a stale settle for 200 ms after a key move; catalog headers cacheable with `Timing-Allow-Origin` and no `Vary: Origin`, the player bundle immutable (`_headers` on both origins, preview servers), SW `runtimeCaching` for `/catalog/*`; engine player sends `sap:event first-frame {mode}` once per start and exposes `onFrame` (`window.__sapTicks` on the debug player page); iOS tilt permission asked on the first press of a tilt game (engine input layer); load times in `apps/web/src/perf/perf.ts` (`window.__sapPerf`: `warm-ready`, `preview-ready`, `time-to-play`). Measured on this PC: warm settle-to-first-frame 67 to 107 ms alone / 150 to 330 ms under the parallel suite, cold (swipe back) 240 ms alone / 390 to 730 ms under load, Play to first frame 70 to 120 ms, held frame mount-to-ready 250 ms alone / 440 to 540 ms under load. Unit 160, e2e 48 (preload.spec: held frame ready and never ticking while one game runs, the player's JSON from the cache, swipe starts the same frame within 500 ms, Play within 1 s, swipe back cold within 1 s), lint:design 0 FAIL 0 REFLEX.
12. ✅ `4n43956` Short video preview before each game (sub-agent 12, 2026-11-18) → game JSON gets an optional `preview {clip?, poster?, seconds?}` (`GamePreviewSchema` in `@sap/templates`: `.mp4` or `.webm` clips, 1 to 30 s, a clip's missing `seconds` defaults to 8; the engine loader resolves the URLs like assets); the catalog form draws a deterministic 540×960 poster per game (`posterFor`, `assets/<id>/poster.svg`) and names a recorded clip for `disco-drops`, `dune-dash` and `backyard-hoops` (`npm run catalog:clips` = `scripts/record-clips.mjs`: Playwright records the play page in preview mode at 480×854, its bundled ffmpeg cuts the lead-in and encodes 7 s of muted VP9 WebM, 43 to 204 KB; `catalog:check` asks only that a recorded file exists); GameCard shows the poster from the first paint, keeps the frame transparent until the game's `first-frame` (`data-revealed`), plays a clip game's `<video muted loop playsinline preload=metadata>` while active with the host HELD until Play (the first play frame swaps them), keeps still under reduced motion / data saver / a failed clip (`data-preview=clip|live|poster`), and records `preview-watch` (watched ms, ratio over the clip length or a 10 s cap, skipped under 1 s, ended left|play) in the perf ring (`window.__sapPerf`). Unit 181, e2e 53 (preview.spec: clip plays while the frame is held and never ticks, Play swaps them, poster then live preview revealed after the host start, swipe away stops the clip and records the watch, warm clip never autoplays, reduced motion and data saver), lint:design 0 FAIL 0 REFLEX.
13. ✅ `eanykym` Vertical swipe belongs to the feed (sub-agent 13, 2026-11-18) → during play the feed's snap is off (`.feed[data-play]`) so a drag peeks the next card and holds the game still (`paused` → `sap:pause` past 8px); where the scroller rests decides (`exitTarget`, `PLAY_EXIT_FRACTION` 0.5): short of half a screen the feed glides back and the game resumes, past it the feed glides on and commits on arrival; a card left mid-run keeps its host paused for `GRACE_MS` 5 s (`data-grace`, dimmed game, "Paused, swipe back to resume"; the page may hold three frames for those seconds, one running) and a swipe back resumes the same frame with no new `sap:mode`, after the grace it resets as before; Escape leaves a game in place (phase `paused`, chrome back with Resume); handle mode behind `handleMode` (game JSON schema + catalog index, forwarded by the engine player as `sap:ready {needsVerticalInput}`): the scroller is locked (`.feed[data-lock]`, `overflow-y: hidden`) while such a game plays, a vertical swipe over it reaches the game's document and the card stays, the slim white edge handle (44×52, right edge, chevron; drag 48px up or down, or tap) leaves, a hint sticker shows once per session (4 s); the catalog gains `rope-drop` (a flick game flagged `handleMode`, last in hand order) as the stand-in for a licensed vertical-input game. Unit 198, e2e 59 (exit.spec: short swipe peeks and glides back with pause then resume, long swipe leaves and the swipe back within 5 s reuses the frame, the frame is gone after the grace, Escape and Resume, handle mode lock / swipes reach the game / handle by tap and drag / hint once), lint:design 0 FAIL 0 REFLEX 0 WARN.
14. ✅ `2n3sp2t` Swipe-to-skip from inside a game (sub-agent 14, 2026-11-18) → the landing rule: the swipe (or a feed key) during play lands on the next card, the skip; Escape and the edge handle stop the run in place under the Paused sticker (`.card__result[data-testid=paused]`: "Paused", the score so far as the figure, Resume as the pink pill across the row, Play again and Next as ghosts) and Next or a second Escape pages on through `onNext`, dropping the run at once (no grace); Next on the result after game over pages on the same way, Play again restarts (from an effect, after the pause is lifted: `sap:resume`, `sap:restart`). Signals in the perf ring (`perf.ts`, for step 16): `play-start`, `replay`, and one `play-exit` per run (`exit: {reason: swipe|handle|escape|next|over, secondsPlayed (pauses excluded: the host's state drives the clock), exitSecond, score?, swipeOutUnder5s (left before the end, under 5 s, not replayed), heldPast20s, replayed}`), written when the run is final (game over at once; a swipe when its grace runs out, a swipe back forgives it; a stop in place when the paused run is dropped; a card leaving the DOM closes its run). Settle robustness: `feed/settle.ts` `createSettleTracker` decides for both paths (`scrollend`, or a `FEED_SETTLE_MS` quiet spell held while a finger is down, capped at `FEED_REST_MAX_MS` 2 s); the player page reports its touches as `sap:event finger {down}` and the card relays them (`onFinger`) since a touch over a cross-origin frame is invisible to the page; `Feed` gains `settle: 'auto'|'scrollend'|'timer'`. Unit 219 (+21: perf sessions, settle tracker, card landing/signals/finger, feed landing/lock/fallback), e2e 60 (exit.spec +1: Next from the result and Play again; Escape-Escape pages on; the swipe's deferred exit; the handle's Next), lint:design 0 FAIL 0 REFLEX.
15. ✅ `zvhfnhb` Guest play before signup (sub-agent 15, 2026-11-18) → the welcome on first open (`welcome/Welcome.tsx`: a tilted paper sticker with the tagline as the head and one line, Play as guest as the one pink pill, a ghost Sign in; shown until the visitor chooses Play as guest (`localStorage` `sap:welcomed`), `?welcome=1` and the wordmark (About, `pushState`) bring it back, a game link `/?g=<id>` skips it); while it is up the app loads the catalog and prefetches the first game so Play lands on a ready card (`Feed games`), focus on the card's Play. Guest identity (`identity/guest.ts`): `getGuest()` → `{id, createdAt, kind: 'guest'}` (a `crypto.randomUUID()` in `sap:guest`, a v4 built from `getRandomValues` in insecure contexts, memory when storage is refused), `upgrade(accountId)` for step 24 keeps the guest id as `formerGuestId`, `who()`; every perf sample carries `who`. Sign in: a compact ghost pill in the top bar on the feed and on the welcome, opening a modal placeholder sheet (`identity/SignInSheet.tsx`: accounts arrive soon, what one will keep, Back; the rest inert, keys stop at it, `Feed paused` holds the game). The offline tag hangs off the bar's edge (the bar stays one 56px row). Unit 236 (+17), e2e 67 (welcome.spec 6, theme +1; every spec that opens `/` for the feed seeds the flag with `helpers/welcome.ts` `skipWelcome`), lint:design 0 FAIL 0 REFLEX 0 WARN over `/` (the welcome) and `/?g=<first game>` (the feed).
16. ✅ `6pamex3` Event analytics from day one (sub-agent 16, 2026-11-18) → `@sap/shared` `events.ts`: a versioned envelope `{v: 1, id, at, who (the guest id), session (per app open), game?, template?, name, data}` over a closed set of names with typed data (`app-open` first/return with days since, `welcome-play`, `impression` with position and warm, `preview-watch` kind/seconds/ratio/ended, `skip` with `under1s`, `play-start`, `hold-20s`, `score`, `play-exit` with reason, seconds played, exit second, score and the two flags, `replay`, `return`, and the placeholders `like`, `save`, `share`, `challenge`), a hand validator and a hard 300-byte budget (compact ids, flags only when true); `docs/events.md` says what each means for ranking. Client pipeline in `apps/web/src/events/`: `track()` stamps, validates and queues in IndexedDB (memory fallback, capped at 2,000, oldest dropped); the flusher batches 50 at a time on size, a 10 s timer, page hidden and pagehide, retries with exponential backoff, flushes less often under data saver; `EventSink` with the dev sink (console + memory) and `nullSink`, production keeps events queued until step 23's Supabase sink. Emitters: App `app-open`, Welcome `welcome-play`, Feed `impression` / `skip` / `return`, GameCard `score` (debounced); the perf ring's `preview-watch`, `play-start`, `hold-20s` (new: a pause-aware timer), `replay` and `play-exit` are lifted into `track`; StrictMode no longer double-logs. Dev page `/?events=1` (dev builds only) and `window.__sapEvents`. Unit 302 (+66), e2e 70 (events.spec +3: the two-card order in the hook and on the dev page, the queue across a reload with app-open as a return, welcome-play), lint:design 0 FAIL 0 REFLEX 0 WARN.
17. `vjnli5q` Recommendation feed v0.1 → logged shuffle of the hand-ordered catalog, five different templates first for new players; the v0.2 scored feed lands in step 25.
18. `fznq864` Swipe vs grid test → grid variant behind an A/B switch, time to first play and games per session computed from events, a local results page.

### M2 · Catalog and previews
19. `englibr` Built-in asset library per template → code-generated SVG sprites and synthesized sounds, legally clean, named slots per manifest.
20. `k7tucep` Tags, categories, session length → in the game schema and the catalog form; a short mood-and-session onboarding that seeds the first feed.
21. `eng3way` Three ways a game enters the feed → `source: engine | submitted | licensed` in one game format, one loader, one card shape.
22. `glo8hkq` Auto-generated preview clips → Playwright-driven capture of the runtime's preview mode to WebM/MP4 + poster, run for the whole catalog.

### M3 · Accounts and ranked feed (v0.2) — needs setup 2 and 3
23. `b8nb7q2` Supabase schema and hosting config → migrations (profiles, games, events, likes, saves, follows, reports), RLS, `.env.example`, hourly event aggregation, 14-day raw retention.
24. `uk5ydpn` Account creation with social login → anonymous session upgraded to Google sign-in, age gate basics, guest progress carried over.
25. `rankpip` Feed ranking pipeline → events to Postgres, scoring job (Edge Function on cron), feed API returning the next 10 cards (quality × taste × freshness, diversity, exploration slot every 5th to 8th card), client preload.
26. `clkbait` Rank on hold and return → quality score from hold rate and return, Bayesian smoothing, penalty for high play / low hold.
27. `65346l7` Metrics: time to first play, D1/D7 → SQL views and a small internal dashboard page.
28. `um0od3s` Preview clips on R2 → upload script, `VITE_MEDIA_BASE`, local fallback in dev. Needs setup 4 (else `blocked`).

### M4 · Social and safety
29. `c5gw135` Like, save and share → side-rail actions, saves list, events.
30. `w6i926t` Profiles with scores and play history → private history by default, high scores from the bridge.
31. `zfhkcvs` Friend challenges via shareable links → challenge link opens the game as guest with the target score.
32. `wuu4zho` Moderation and minors → report flow, safe defaults, "not personalized" toggle, limited social for under-16.
33. `crqual9` Safety floor → first report pulls a game pending review, new users see proven games not the trial pool.
34. `wdgd3nc` Ads between games → interstitial and rewarded slots with placeholders, frequency cap, real network once approved. Needs setup 6 (else `review`).

### M5 · Creator engine (v0.5)
35. `engmakr` Built-in game engine for creators → editor page built from the manifest, live preview, test on phone, publish to the feed with the creator's name.
36. `engphot` Photo or picture as asset → upload or camera, client-side background removal, crop to the slot, place in the game.
37. `engpimg` Image screening before publish → classifier pass (nudity, violence, hate symbols), consent rule, under-16 limited to library assets.
38. `engagnt` Describe your game, press Enter → Edge Function calling Claude to fill a manifest (never free code), shown as a draft with the chosen template, quota per user. Needs setup 5 (else `blocked`).
39. `crstats` Creator analytics per game → impressions, play rate, hold rate, replays, exit-second histogram.

### M6 · Developers and launch (v1.0)
40. `dvtl9kq` Developer onboarding tool → `@sap/sdk` v1, checker CLI (sandbox, portrait, touch, load budget, external calls, autoplay audio, vertical-swipe use), wrap + package, handle-mode tagging.
41. `u70s587` Creator and developer submissions → upload a build, run the checker, wrap, publish behind a flag.
42. `7xeoepr` Web-first, no download required → deploy the PWA and the game origin to Cloudflare as static assets, install prompt, offline shell. Needs setup 4.

## Not in this build

- **Not a build task** (skipped on the board): 2pitfxb, n3s0xjh, 57nxwj0, 1w1gua1 (audience), z0rjtbr (curation), ucfp4py (licensing talks), 4my60u0 (revenue share), ovz1viy, n1xm489, engrisk (risks), oo0mjrc, rxah1ki, mt933sq, p94gv8x, df2js2z, ttlr8wq, engroad (roadmap).
- **Left for the next build** (after launch per the roadmap): v2c37dx premium subscription, tjchxp8 promoted games, engbizz paid asset store and AI draft perks.

## Decisions

- The prototype's **Use as the build's UI spec** box is off: the feature boxes decide the UI. The prototype is used for screen names and the main flow only: welcome, signup, taste, feed, play, handle, result, challenge, saved, profile, settings, report, create, editor, photo, publish, stats. Its "Swipe Night" colours are not binding; Hallmark's locked theme is.
- **Weak reviews**: the owner decided in the planning chat to build all 26 weak-review steps without pausing. Each gets the note "Built despite a weak review, approved in the planning chat". The build record lists them under `approvedWeak`.
- The build runs as a relay: one new chat per step, scheduled from this computer; `HANDOFF.md` is the memory between chats.

## End-to-end checks from the prototype's test tasks

1. From welcome, start playing as a guest without an account (reach play).
2. From play, leave the game and reach the next game in the feed as fast as possible.
3. From feed, play, finish, and send a challenge link to a friend (reach challenge).
4. From create, make a game starring your dog from a description, add the photo, publish (reach publish).
5. From profile, find at which second players leave "Dog Dash" (reach stats).
