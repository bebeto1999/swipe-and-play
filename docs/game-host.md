# The game host: sandboxed iframes

Every game in Swipe And Play runs inside an `<iframe>` on the **game origin** (`apps/games`, `http://localhost:5174` in dev, `VITE_GAMES_ORIGIN` in production), never on the feed origin. The feed talks to it only over the postMessage bridge (`@sap/engine` `bridge.ts`). This is how portals such as Poki and CrazyGames embed third-party content: a separate origin, a sandboxed frame and a Content-Security-Policy on the game pages.

## GameHost (`apps/web/src/game/GameHost.tsx`)

```tsx
<GameHost gameUrl={absoluteGameJsonUrl} mode="preview" paused={false} loading="eager"
  title={game.title} onStateChange={...} onScore={...} onOver={...} onError={...} ref={handle} />
```

- Renders `<games origin>/play/?game=<absolute game JSON URL>` in one iframe and owns one `HostBridge` bound to the game origin and to that iframe's window (`source` check: messages from any other window or origin are dropped unread).
- Handshake: waits for `sap:ready`, then sends `sap:mode` with the `mode` prop (`preview` on the card, `play` after the Play tap). A later change of `mode` sends it again (the player restarts in the new mode). `paused` sends `sap:pause` / `sap:resume`; the host also pauses while the tab is hidden and resumes what it paused. The `ref` handle has `restart()`, `pause()`, `resume()` and `state`.
- State (`data-state` on the wrapper, `onStateChange`): `loading | ready | playing | paused | over | error`. `error` comes from a `sap:event load-error` (the loader's issues are in `onError().data`) or from no `sap:ready` within `readyTimeoutMs` (10 s; a late ready still recovers). A lazy frame's clock starts at its first cross-origin load, not at mount.
- `onScore`, `onOver({score, seconds})`, `onEvent(name, data)`, `onReady({needsVerticalInput})`.
- Kill on exit: unmounting removes the element (the document unloads, the player destroys itself on `pagehide`); the cleanup drops the bridge, the timer and every listener. The e2e proves no frame is left behind.
- The feed card (`apps/web/src/feed/GameCard.tsx`, step 9) is the product screen around it: preview on entry, play on the Play pill, the loading, over and error states drawn by the card. The feed (`Feed.tsx`, step 10) stacks the cards in a vertical snap scroller on `/` and keeps exactly one active, so one host runs at a time: a card that scrolls away unmounts its host (the frame is gone), the card that settles mounts a fresh one in preview. The dev route `/?host=<catalog id>` (`HostDemo.tsx`; `&debug=1` for the input log, `/?host=custom&game=<url>` for any game JSON) shows the host alone. The iframe is `tabIndex=-1`: the engine takes pointer and tilt input only.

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
- No inline script anywhere; the pages' styles are files (`play/play.css`, `src/index.css`) so `style-src` stays `'self'`.
- `frame-ancestors` is header-only by spec, so the build emits `dist/_headers` (Cloudflare Pages format) with the full header plus `Cross-Origin-Resource-Policy: cross-origin` and `X-Content-Type-Options: nosniff`; the `<meta>` in each built page carries the resource rules as a second line of defence. Another host must send the same header for `/*`. `X-Frame-Options` is not needed: `frame-ancestors` supersedes it.
- Dev only: `style-src` adds `'unsafe-inline'` (Vite's HMR client injects `<style>` tags and its error overlay), `connect-src` adds `ws://localhost:5174` (HMR), `frame-src 'self'` and `frame-ancestors 'self'` so the dev fixture `public/dev/scroll.html` can frame the player. `vite preview` sends the production header.

The feed origin's own CSP (with `frame-src <games origin>`) is a later step; nothing in the feed's shell needs one yet.

## Proof

- Unit: `apps/web/src/game/GameHost.test.tsx` (handshake, mode, pause/resume, score/over/events, load-error, ready timeout, lazy clock, visibility, handle, cleanup), `HostDemo.test.tsx`, `App.test.tsx`.
- E2e: `tests/e2e/host.spec.ts` from the feed origin on a phone: the frame is cross-origin and sandboxed, preview then play through the bridge, score and over reach the host, a tap reaches the game through the sandbox, a vertical swipe over the game scrolls the feed page (the input rule), closing removes the frame, no CSP violation is logged, and the CSP header has the expected directives.
