# Bring your HTML5 game to Swipe And Play: the SDK and the checker

Swipe And Play is a vertical feed of instant games: players swipe from one game to the next, every card previews its game playing itself, and a tap on Play starts a real run. This guide is for developers with an existing HTML5 game. Its public, shorter form is the page `/sdk/guide.html` on the app (`apps/web/public/sdk/guide.html`, linked from Submit a game and from the SDK file's first line): keep the two in step. It covers the SDK (`@sap/sdk` 1.1.0, step 40), the rules your build must follow and the checker that tests them (`npm run sap:check`), and packaging (`npm run sap:package`).

There are three ways in:

| You have | What happens |
|---|---|
| A web game with its source | Add the SDK by hand (this guide). An AI agent that integrates it for you is a later build. |
| A web build without source (Unity WebGL, Godot, Construct, GameMaker HTML5, Defold, Phaser...; WebAssembly is fine since step 41) | The checker checks it as is and wraps it: nothing is injected into your files. If it keeps vertical swipes it is tagged drag mode (`handleMode: true`). If it does not talk to the feed at all it fails the checker (no `sap:ready`): the SDK is one script tag to add to its page. |
| A native game (an .exe, .apk, .ipa, a Unity or Godot project without a web build) | Not supported. Export it to the web first (Unity: WebGL; Godot: Web; Construct: Web (HTML5); GameMaker: HTML5 or GX.games; Defold: HTML5), then check that folder. The checker says so when you give it a native file. |

## Install

Your game runs on the platform's game origin at `/builds/<your id>/`, framed by the feed. The game origin only runs scripts from itself, so the SDK is a file of your build, never a link to another site.

**One script tag (any game, any engine).** Copy `packages/sdk/bundle/sap-sdk.js` into your build folder and load it before your own code:

```html
<script src="sap-sdk.js"></script>
<script src="game.js"></script>
```

It sets `window.SAP`. TypeScript and editors: `packages/sdk/bundle/sap-sdk.d.ts` declares the module and the global `SAP`. A bundled game can import the module instead (`bundle/sap-sdk.mjs`, or `import { SAP } from '@sap/sdk'` inside this repository). The SDK has no dependencies and is about 16 KB unminified.

The smallest integration:

```js
SAP.onMode((mode) => startRun(mode));   // 'preview': the self-playing demo; 'play': a real run
SAP.onPause(() => stopLoop());
SAP.onResume(() => startLoop());
// ... during a run:
SAP.score(points);                      // on every change
SAP.over(points);                       // when the run ends
// once everything is loaded:
SAP.ready({ needsVerticalInput: false });
```

The reference build is Pop Parade, `apps/games/public/builds/pop-parade/`: four plain files (`index.html`, `pop-parade.css`, `pop-parade.js`, `sap-sdk.js`), the same in this repository as in production.

## How the feed runs your game

1. The card loads your page in a sandboxed frame and waits for `SAP.ready()` (at most 10 seconds, then it shows an error card).
2. It starts **preview** (`onMode('preview')`): the card shows your game playing itself, silent, while the player decides. The next card is already loaded and held: it gets no mode until the player arrives.
3. The player taps Play: **play** (`onMode('play')`). This is the only moment your game may start sound.
4. While the player drags towards the next card to peek, the feed sends **pause**, then **resume** if they come back. A run left mid-play stays paused for five seconds in case they swipe back.
5. The run ends: you call `SAP.over(score)`. The card shows the result with Play again (a **restart**: `onMode` again with `info.restart` true) and Next.

A page opened on its own (not in a frame) still works for development: it says ready to itself, and `?mode=play` or `?mode=preview` in its address starts that mode by itself.

## The API

| Call | What it does |
|---|---|
| `SAP.version` | `'1.1.0'`. |
| `SAP.ready({needsVerticalInput?, rewards?, firstFrame?})` | Tells the feed the game can start. `needsVerticalInput`: the game's touch mode (below): `true` for a game played with drags or swipes that go up or down (drag mode), `false` otherwise. `rewards: ['continue']` if a rewarded ad can continue a run. `firstFrame: 'manual'` if your first frame comes later than the first animation frame after a start (then call `SAP.firstFrame()`). |
| `SAP.onMode((mode, {restart}) => ...)` | Every start: `preview` or `play`, or the same mode again (`restart`). Start the run or the demo from scratch. |
| `SAP.onPause(fn)`, `SAP.onResume(fn)` | Hold everything still (no frames, no sound, no clock) and go on. |
| `SAP.onSound((on) => ...)` | The player's Sound setting. Respect it: mute when `on` is false. |
| `SAP.score(n)` | The live score, on every change (a finite number, 0 or more). Dropped in preview. |
| `SAP.over(n, {seconds?, rewards?})` | The run ended with this score. The SDK measures the seconds played (pauses left out) unless you pass them. Dropped in preview. |
| `SAP.event(name, data?)` | Any other event. `intro {mode, seconds}` marks a title card (kept out of your preview clip). |
| `SAP.firstFrame()` | The first frame of this start is on screen (only with `firstFrame: 'manual'`; the SDK sends it for you otherwise). |
| `SAP.rewarded()` | After `over`: a promise of the reward the player earned by watching a rewarded ad (`'continue'`: go on with the same run, score and time kept), or `null` once the offer is gone. `SAP.onReward(fn)` is the callback form. |
| `SAP.safeArea()` | `{top, right, bottom, left}` in CSS pixels: keep HUD text and buttons inside. The top 64 px is the feed's: its live score sticker sits at the top right. In drag mode the feed's Skip tab also hangs on the right edge (52×60 px, centred at 62% of the height; keep small buttons away from it). Nothing else is covered (until 1.1.0 drag mode also kept 48 px on the right for the edge handle). |
| `SAP.mode`, `SAP.paused`, `SAP.sound`, `SAP.framed` | The current state, read only. |

Things the SDK does by itself: `sap:event first-frame {mode}` on the first animation frame after each start (the card reveals your game on it and the clip recorder starts there), `sap:event finger {down}` on every touch start and end (where the browser has no `scrollend`, the feed waits for the finger to lift before it settles a swipe), and the play clock. It never touches your input: its touch listeners are passive and prevent nothing.

Ads: your game never shows or loads an ad. Every ad slot is the feed's, between games. Declare `rewards: ['continue']` only if your game can really continue a run that ended.

## Touch: swipe mode or drag mode

In a feed one finger does two jobs: it plays the game and it swipes to the next one. Every game picks one of two modes and says it in `SAP.ready()` (`docs/input-rule.md`). The question to ask: **does a finger ever move up or down on the screen to play the game?**

**Swipe mode** (`needsVerticalInput: false`, the default): for games played with taps, holds, sideways drags and tilt. A vertical swipe is the feed's in every state, during play too: a finger that sets off up or down is taken from the game and moves to the next card. Let it through:

- listen to pointer or touch events **passively** and never call `preventDefault()` on them;
- give your canvas `touch-action: pan-y pinch-zoom` (not `none`): a vertical swipe then becomes the browser's pan, your game gets `pointercancel`, and the feed scrolls;
- treat `pointercancel` as the finger leaving (end the hold or the drag), and count a tap when the finger lifts close to where it went down, so a swipe never taps.

**Drag mode** (`needsVerticalInput: true`; `handleMode: true` in the catalog, "handle mode" in the code and in older notes): for games played with drags or swipes that go up, down or anywhere (aim by pulling back, drag a piece, a character that follows the finger). While the game plays the feed holds still and every touch is the game's; the player moves on with the feed's **Skip** tab, small (52×60 px) on the right edge of the card, a little below the middle (62% of the height), where a thumb reaches it. Before Play, when paused and at game over a swipe moves the feed as usual. From SDK 1.1.0 `SAP.ready({needsVerticalInput: true})` also sets `touch-action: none` on the page, so the browser never takes a drag for a pan; a game on the raw protocol sets it itself. Keep everything a player must touch out of the top 64 px (`SAP.safeArea()`).

Drag mode is a normal choice since 2026-12-22 (the owner's report: games played with up and down drags made the feed swipe mid-game, because they were in swipe mode; before, drag mode was a tolerated exception with a slim edge handle that was easy to miss). The mistake to avoid is the reverse one: a game that follows the finger and stays in swipe mode loses every drag that starts up or down. The checker tags a game `handleMode: true` when it sees it keep vertical swipes, and warns when the game did not say so.

## Preview mode must play itself

Most players meet your game in preview. In `preview` your game must play by itself, like an attract mode: a demo player that is lively from the first second, never scores, never ends and loops forever, with no sound. The card shows a short clip recorded from exactly this mode (seven seconds from a twenty second take on a fixed clock, the liveliest window after your first frame), and falls back to your live preview when a clip cannot play. A preview that stands still fails the checker, and so does one that sends `sap:over`.

## Sound

No sound before the player taps Play: not on load, not in preview. Start audio in `onMode('play')`, stop it in `onPause`, respect `onSound`. The card itself plays a song under your silent preview until Play (since 2026-12-22): one of our six (Upbeat, Chill, Epic, Funky, Retro, Calm), picked by you when you submit, or by us when you leave it. It comes from the app, never from your build, and it stops when your game starts. The feed lets your frame play sound once the player has tapped (the frame has `allow="autoplay"`), so a sound started too early would really be heard over the feed.

## The sandbox and the game origin's rules

Your page runs in `<iframe sandbox="allow-scripts">`, never with `allow-same-origin`, on the game origin, under its Content-Security-Policy (`apps/games/src/csp.ts`):

- **An opaque origin.** `localStorage`, `sessionStorage`, IndexedDB and cookies throw or do nothing: keep state in memory (the platform keeps the player's history and bests).
- **Nothing from another origin.** Every script, style, image, sound, font and data file comes from your build folder. No CDNs, web fonts, analytics or ad SDKs: requests to other origins are refused and fail the checker.
- **Scripts and styles in files.** No inline `<script>` or `style` attribute, no `eval` or `new Function`.
- **Module scripts, fetch and XHR work (since step 41).** Because your page's origin is opaque, a module script (`type="module"`), `fetch` and `XMLHttpRequest` of your own files, and an image you draw into WebGL, are CORS requests: the game origin answers them on `/builds/*` (`Access-Control-Allow-Origin: *`; your files are public anyway, and no credentials are ever sent).
- **WebAssembly yes, workers no.** Since step 41 your build's pages (and only they: the platform's own player keeps the strict policy) have `script-src 'self' 'wasm-unsafe-eval'`, so Unity WebGL, Godot (single-threaded web export) and other WebAssembly builds can compile their `.wasm` from your folder. `'wasm-unsafe-eval'` allows WebAssembly compilation only: `eval` and `new Function` stay refused. Workers stay off (`worker-src 'none'`): Godot's multi-threaded export and Construct's worker mode (set Use worker to No) do not run.
- **Portrait.** The frame is a phone screen, 9:16 or taller (412×915 on the reference phone). Size your canvas to the window; never scroll sideways.
- **Any language.** The app and the game maker are in English and French (2026-12-22: the device's language, or the player's pick in Settings). A game keeps the language its maker chose: the app does not translate it, its title or its description, and the SDK does not tell a game the app's language. No SDK change.

Why only your build's pages: they run in `sandbox="allow-scripts"` without `allow-same-origin`, an opaque origin with no storage, cookies or access to the game origin's other pages or the feed, so code your page compiles can reach nothing your own scripts could not (the owner's decision, 2026-11-19, `docs/safety.md`). The checker uses the deployed rules (`apps/games/src/headers.ts`), so it still tells you exactly which rule stops your build; its `wasm` fixture loads like an engine export (a module script streaming a WebAssembly file) and passes.

## What the checker checks

```
npm run sap:check -- <build folder | build.zip | native file> [--id <id>] [--json report.json] [--shared <folder>] [--no-compare] [--quiet]
```

It serves your build on a local game origin at `/builds/<id>/` with the deployed game origin's headers (the same policy, `apps/games/src/headers.ts`), frames it from a local host page on another origin exactly like the feed does (`sandbox="allow-scripts"`, the same `allow`, no referrer), and runs it headless in Chromium on the Pixel 7 profile (412×915, touch, a phone's user agent). It prints one line per check (PASS, WARN or FAIL, details below each), the verdict, what it measured, and the catalog entry fields it decides. `--json` writes the same as JSON. `--shared <folder>` also serves that folder at the game origin's `/assets/`, for a first-party build that loads a file the game origin shares between builds (an mMiner build's engine runtime, `/assets/mminer-runtime-<hash>.js`, `docs/merge-mminer.md` step 4); a developer's build brings everything in its own folder. Exit code 0 when nothing failed, 1 when something did, 2 on a usage error.

| Check | Passes when | Fails (or warns) when |
|---|---|---|
| Sandbox | It says `sap:ready` within 10 s and runs with an opaque origin, without uncaught errors or anything the policy refused (inline code, eval, workers, files from elsewhere) | No ready, an error, a refusal. Missing files (404): a warning. |
| Portrait | The page fits 412×915 with nothing to scroll sideways | Sideways overflow fails; a landscape or small canvas, or a landscape lock, warns. |
| Touch | A tap in the middle during play reaches one of the game's own touch, pointer, mouse or click listeners (or an `on…` handler) | Nothing hears the tap. |
| Load time | Load to the preview's first frame (to `sap:ready` without a first-frame event) within 3,000 ms on the checking machine | Over 3 s warns; no ready fails. |
| Size | Everything downloaded in the first run is at most 15 MB | Over 15 MB fails. |
| Network | Every request stays on the game origin | Any request to another origin, blocked or not, the feed's origin included, and any WebSocket: fails. Paths outside your folder warn. |
| Audio | No sound starts before Play (media played unmuted, a Web Audio source started, a media element playing by itself) | Any sound before Play fails. |
| Vertical swipe | Swipe mode: a real finger swipes up over the game during play: the feed scrolls, nothing called `preventDefault` on a touch or pointer start or move, and in short runs on a fixed clock and seed the drag changed nothing against a still finger (taken away at the moment the browser took the swiping finger for the feed's pan, so a game where holding steers is not mistaken for one that reads the drag). Drag mode: the game said `needsVerticalInput: true` (a pass, with advice when its page still pans: `touch-action: none`) | Never a failure. A game that keeps vertical swipes without saying so gets a warning and is **tagged drag mode** (`handleMode: true`) with the reasons. When two identical runs differ (time or randomness outside the fixed clock and seed) the comparison is skipped and said so. |
| Preview | Preview mode moves on its own, never ends | A still preview or a `sap:over` in preview fails; a score in preview warns. |
| Messages | Every `sap:` message is valid; scores and seconds are finite numbers, 0 or more | Malformed messages fail. No game over within 12 s without input, an over below the last score or longer than the run: warnings. |
| Pause | The game holds still between `sap:pause` and `sap:resume` | It keeps moving: a warning. |

Measured and recorded in the report: time to `sap:ready`, time to the first frame, bytes transferred, how long a run lasts without input. Fixture builds that pass or break each rule are in `tools/sap-check/fixtures/` (`good`, `wasm` (step 41: a module script compiling WebAssembly), `external`, `autoplay`, `vertical`, `too-big.zip`, `native`).

## Packaging

```
npm run sap:package -- <build> --id <id> --title "<title>" --creator "<name>" --moods <mood,mood> --length short|medium --category timing|runner|physics [--source submitted|licensed] [--out <folder>] [--to-games] [--no-clip] [--force]
```

It runs the checker first and packages only a build that did not fail. Moods: chill, quick-reflex, aim, rhythm, brainy, silly (up to three). Length: short (a run up to a minute) or medium (up to five). The package (`sap-packages/<id>/` at the repository root by default, not committed) holds the build untouched under `builds/<id>/`, its catalog entry (`catalog/<id>.json`, a `submitted` entry validated by the catalog's own schema, with the checker's `handleMode`), a stand-in poster and the preview clip recorded from your preview mode (`catalog/assets/<id>/preview.mp4`, `.webm`, `.webp`, the catalog's recorder), `definition.json` for the catalog, `clip.json`, the checker's report and a `package.json` listing every file with its SHA-256 and the publishing steps. `--to-games` also copies the build into the game origin's folder (`apps/games/public/builds/<id>/`).

**Wrapping without source means the checker plus drag-mode tagging.** Nothing is injected into your files: the SDK is yours to add.

## Submitting your game (step 41)

In the app: sign in (16 and over), open your profile, Create, then **Submit a game**. The page lists the rules above in short, offers the SDK file to download (`/sdk/sap-sdk.js`), and takes your title, one to three moods, how long a run is, what kind of game it is, the song for your card (optional), an optional note, a zip of your build folder (`index.html` at the top or inside one folder, at most 15 MB) and two ticks: you made the game or have the rights to share it, and it follows the rules. The zip is checked as a zip on your phone and again on the server, then waits for review; the same page shows where it stands (In review, Checked, Published, or Not accepted with the reason). Three uploads a day per account. Every build is run through this checker before anyone plays it, and the reason you get names the rule that stopped it. The owner's side of the review: `docs/submissions.md`.

## Without the SDK

The SDK is a convenience over the platform's bridge (`packages/engine/src/bridge.ts`). Any game may speak it directly: post flat objects to `parent` with target origin `'*'` (`{type: 'sap:ready', needsVerticalInput: false}` (`true` for drag mode, with `touch-action: none` on the page), `{type: 'sap:score', score}`, `{type: 'sap:over', score, seconds}`, `{type: 'sap:event', name, data}`) and act on messages whose `event.source` is `parent`: `sap:mode {mode}`, `sap:pause`, `sap:resume`, `sap:restart`, `sap:sound {on}`, `sap:reward {reward}`. The checker's `too-big.zip` fixture is such a game.

## Versions

- **A note on 1.1.0's own comments**: the comments inside `sap-sdk.js` and `sap-sdk.d.ts` still say the Skip button sits "in the top band". It moved to the right edge the same day (this page and the guide are right); the file is left byte for byte as released, since the review compares every game's copy with it, and the comments are corrected with the next SDK version.
- **1.1.0** (2026-12-22): drag mode is a normal choice. `SAP.ready({needsVerticalInput: true})` also sets `touch-action: none` on the page; `SAP.safeArea()` keeps the top band only (the 48 px strip on the right, for the old edge handle, is gone: the feed's Skip tab is 52×60 px on that edge, centred at 62% of the height); the file's first line names the public guide. No message changed: a build on 1.0.0 keeps working.
- **1.0.0** (step 40): the first version.

The SDK follows semver (`SAP.version`): a new host message or call is a minor version, a change to an existing one a major version, and the checker reports the version a build ships (`sap-sdk.js` banner). `npm run sdk` rebuilds `packages/sdk/bundle/` from `packages/sdk/src/sdk.ts` and refreshes every build's copy in this repository; `npm run sdk:check` (and a unit test) fails while one is stale.
