# The game host: sandboxed iframes

Every game in Swipe And Play runs inside an `<iframe>` on the **game origin** (`apps/games`, `http://localhost:5174` in dev, `VITE_GAMES_ORIGIN` in production), never on the feed origin. The feed talks to it only over the postMessage bridge (`@sap/engine` `bridge.ts`). This is how portals such as Poki and CrazyGames embed third-party content: a separate origin, a sandboxed frame and a Content-Security-Policy on the game pages.

## GameHost (`apps/web/src/game/GameHost.tsx`)

```tsx
<GameHost gameUrl={absoluteGameJsonUrl} mode="preview" paused={false} loading="eager"
  title={game.title} onStateChange={...} onScore={...} onOver={...} onError={...} ref={handle} />
```

- Renders `<games origin>/play/?game=<absolute game JSON URL>` in one iframe and owns one `HostBridge` bound to the game origin and to that iframe's window (`source` check: messages from any other window or origin are dropped unread).
- Handshake: waits for `sap:ready`, then sends `sap:mode` with the `mode` prop (`preview` on the card, `play` after the Play tap). A later change of `mode` sends it again (the player restarts in the new mode). `paused` sends `sap:pause` / `sap:resume`; the host also pauses while the tab is hidden and resumes what it paused. The `ref` handle has `restart()`, `pause()`, `resume()` and `state`.
- Held (`mode="hold"`, step 11; `data-held="true"` on the wrapper): the frame loads and the handshake completes, but no `sap:mode` goes out, so the player sits at `ready` and never runs a frame (an off-screen cross-origin frame gets no `requestAnimationFrame` anyway). Turning the mode to `preview` or `play` later sends it at once on the same frame: no remount, no reload. A game running when the mode turns to `hold` is paused; the handle's `restart()`, the `paused` prop and visibility changes leave a held frame alone.
- State (`data-state` on the wrapper, `onStateChange`): `loading | ready | playing | paused | over | error`. `error` comes from a `sap:event load-error` (the loader's issues are in `onError().data`) or from no `sap:ready` within `readyTimeoutMs` (10 s; a late ready still recovers). A lazy frame's clock starts at its first cross-origin load, not at mount.
- `onScore`, `onOver({score, seconds})`, `onEvent(name, data)`, `onReady({needsVerticalInput})`. The engine player sends `sap:event first-frame {mode}` once per start, on the first frame it draws: the card's load-time samples (`apps/web/src/perf/perf.ts`) end on it.
- Kill on exit: unmounting removes the element (the document unloads, the player destroys itself on `pagehide`); the cleanup drops the bridge, the timer and every listener. The e2e proves no frame is left behind.
- The feed card (`apps/web/src/feed/GameCard.tsx`, step 9) is the product screen around it: preview on entry, play on the Play pill, the loading, over and error states drawn by the card. The feed (`Feed.tsx`, step 10) stacks the cards in a vertical snap scroller on `/` and keeps exactly one active, so one game runs at a time: a card that scrolls away unmounts its host (the frame is gone), the card that settles starts in preview. Since step 11 the card after the active one is `warm`: its host is mounted held, so the swipe lands on a loaded frame that starts with one message; the feed also prefetches the neighbouring cards' game JSON and assets into the HTTP cache (`prefetch.ts`). The dev route `/?host=<catalog id>` (`HostDemo.tsx`; `&debug=1` for the input log, `/?host=custom&game=<url>` for any game JSON) shows the host alone. The iframe is `tabIndex=-1`: the engine takes pointer and tilt input only.
- Leaving a game (step 13): the card's `paused` to GameHost sends `sap:pause` and `sap:resume` without touching the mode, so a run goes on where it stopped: the feed holds a playing game still while the scroller is off its card mid-drag (the peek), a card swiped away mid-run keeps its host mounted and paused for `GRACE_MS` (5 s; the card is `data-phase="paused"` `data-grace="true"`, the chrome hidden, a cue over the dimmed game) and a swipe back within it resumes the same frame (no `sap:mode`, no reload); after the grace the card resets as before. A paused game is not running: one game runs at a time, so a census of running frames must count `paused` (and `held`) frames as not running; for a few seconds the page can hold three frames (paused, active, warm). Escape, and in handle mode the edge handle, pause the game in place and bring the chrome back with Resume. Handle mode: `onReady({needsVerticalInput: true})` or the catalog's `handleMode` puts the card in it (`data-handle="true"`) for the whole run; while such a game plays the feed locks its scroller (`data-lock`, `overflow-y: hidden`) and the card shows the handle (`button.card__handle`, right edge, 44×52) and, once per session, the hint (`.card__hint`, `role=status`).
- The preview (step 12): the game JSON's optional `preview {clip?, poster?, seconds?}` (URLs relative to the JSON, resolved by `withAbsoluteAssets` like the assets). The card draws the poster under the host from its first paint and keeps the host transparent until the game's `first-frame` event (or a 1 s fallback), so a held or loading frame never shows its ink. A game with a clip plays it as a muted looping inline `<video>` over the poster while the card is active and keeps its host HELD until Play (`mode="hold"`; the Play tap sends `play` as the frame's first mode): no game loop runs for a clip game in preview. Reduced motion, the data-saver hint, a clip that fails to load or play: the poster and the Play pill. The preview's watch time goes to the perf ring as `preview-watch`.

## The sandbox decision

`sandbox="allow-scripts allow-same-origin"` for the engine player, `allow="accelerometer; gyroscope"`, `referrerpolicy="no-referrer"`, `loading="eager"` only for the current card.

Why `allow-same-origin`: without it the player's origin is opaque. `event.origin` is `'null'`, so the bridge's origin check cannot name the sender; the player's own fetches carry `Origin: null` (the catalog's `*` would still answer, but a dev game on the game origin itself becomes a refused cross-origin request); `localStorage` and IndexedDB throw. With it the player keeps its real origin, the game origin, which is still cross-origin to the feed. That is the isolation: a sandboxed document can only strip its own sandbox when it is same-origin with its embedder, and the player never is. The `allow-scripts allow-same-origin` warning in the spec is about embedding a same-origin document, which this host never does (the game origin is a separate deployment).

Third-party games (step 40) get the stricter set: `allow-scripts` alone. Nothing they are allowed to do needs an origin, and the bridge will accept `'null'` from the matching `source` for them.

`allow` lists only the two sensors because the engine's tilt input (`DeviceOrientationEvent`) is gated behind them in cross-origin frames. Camera, microphone, payment, geolocation, fullscreen and autoplay are not delegated.

## The CSP on the game origin (`apps/games/vite.config.ts`, plugin `sap:csp`)

Production (every page, header and `<meta>`):

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: <feed origins>;
media-src 'self' blob: <feed origins>; connect-src 'self' <feed origins>; font-src 'self';
worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none';
frame-ancestors <feed origins>
```

- Feed origins = `VITE_HOST_ORIGINS` (comma-separated, the same variable `play.ts` reads for the bridge), or the dev feed origin when unset. The catalog (game JSON and assets) lives on the feed origin, hence `img-src`, `media-src` and `connect-src`.
- Caching (step 11): the built runtime bundle (`/assets/*`, hashed names) is `Cache-Control: public, max-age=31536000, immutable` in `_headers` and from `vite preview`; the feed origin's `/catalog/*` answers `public, max-age=300, stale-while-revalidate=86400` with `Timing-Allow-Origin: *` and no `Vary: Origin` (the allow-origin is `*`), so the feed's prefetch and the player's request share one cache entry (`apps/web/vite.config.ts`, `apps/web/public/_headers`).
- No inline script anywhere; the pages' styles are files (`play/play.css`, `src/index.css`) so `style-src` stays `'self'`.
- `frame-ancestors` is header-only by spec, so the build emits `dist/_headers` (Cloudflare Pages format) with the full header plus `Cross-Origin-Resource-Policy: cross-origin` and `X-Content-Type-Options: nosniff`; the `<meta>` in each built page carries the resource rules as a second line of defence. Another host must send the same header for `/*`. `X-Frame-Options` is not needed: `frame-ancestors` supersedes it.
- Dev only: `style-src` adds `'unsafe-inline'` (Vite's HMR client injects `<style>` tags and its error overlay), `connect-src` adds `ws://localhost:5174` (HMR), `frame-src 'self'` and `frame-ancestors 'self'` so the dev fixture `public/dev/scroll.html` can frame the player. `vite preview` sends the production header.

The feed origin's own CSP (with `frame-src <games origin>`) is a later step; nothing in the feed's shell needs one yet.

## Proof

- Unit: `apps/web/src/game/GameHost.test.tsx` (handshake, mode, held mode, pause/resume, score/over/events, load-error, ready timeout, lazy clock, visibility, handle, cleanup), `HostDemo.test.tsx`, `App.test.tsx`; the warm card in `GameCard.test.tsx` and `Feed.test.tsx`, the prefetch in `prefetch.test.ts`, the ring in `perf.test.ts`.
- E2e: `tests/e2e/host.spec.ts` from the feed origin on a phone: the frame is cross-origin and sandboxed, preview then play through the bridge, score and over reach the host, a tap reaches the game through the sandbox, a vertical swipe over the game scrolls the feed page (the input rule), closing removes the frame, no CSP violation is logged, and the CSP header has the expected directives. `preload.spec.ts`: the next card's frame is held and never ticks while one game runs, a swipe starts it in place within the budget, the player's JSON comes from the cache, Play reaches its first frame within a second, a swipe back is a cold host on a hot cache. `exit.spec.ts` (step 13): a short swipe during play pauses for the peek, glides back and resumes; a long one leaves, the card that left keeps its paused frame with the cue and a swipe back within the grace resumes the same frame with no new mode; after the grace the frame is gone; Escape pauses in place and Resume goes on; in handle mode the scroller is locked, vertical swipes reach the game's document and leave the card in place, the handle leaves by tap and by drag, the hint shows once.
