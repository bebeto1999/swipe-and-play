# Ads between games

Step 34 (`wdgd3nc`, "Rewarded and interstitial ads between games"). Ads are the proven model of the HTML5 portals (Poki, CrazyGames); placed between swipes they fit the feed's rhythm if they stay light. The owner has not been approved by an ad network yet, so this build ships the ad slots with the app's own placeholder cards behind a provider seam, and no network code at all: no ad script, no request, no tracker. When a network approves the app, a provider for it replaces the placeholder and nothing else changes.

- Code: `apps/web/src/ads/` (`provider.ts` the seam, `placeholder.ts` the house cards, `policy.ts` the frequency rule, `ads.ts` the app's runtime and switch, `AdBreak.tsx` one break on screen, `AdCard.tsx` the interstitial card); the feed (`feed/Feed.tsx`), the grid (`grid/Grid.tsx`) and the card (`feed/GameCard.tsx`, the rewarded Continue).
- Events: `ad {kind, act, provider}` (`docs/events.md`, "Ads between games"). Safety: `docs/safety.md`. The look: `design.md`, "Ads between games".

## The two slots

- **Interstitial, between games.** Only at a natural break: a run reached its game over and the player moves on (Next on the result sticker, or a swipe on). Then, when the policy below says a break is due, the feed puts a full card of its own in its flow right after the card that ended (armed out of sight when the game over happens, so the swipe lands on it); Play again or a move elsewhere takes it away unseen. Never when a card is left without play, never mid-swipe or mid-run, never in the first games of an app open. While the card counts down ("Skip in 5") the scroller is locked; once the skip is up a swipe on moves on exactly as the skip does, and the card that was next (kept warm behind the break) takes its place. On the grid arm the same break shows in the player's place when the player goes back to the grid (Back, Escape, the browser's Back) from a game whose run ended.
- **Rewarded, on the result sticker.** A game that can grant something for a rewarded ad declares it over the bridge (`sap:ready.rewards: ['continue']`; `sap:over.rewards` may narrow it for one game over, none after a finished run). The engine's runner does: an extra life where the run ended. The result sticker then offers "Watch an ad to continue", once per run, while the provider can show an ad now. Nothing is shown until the player taps it; declined (Play again, Next, a swipe away with the offer up) nothing changes. Watched to its end, the host sends `sap:reward {reward: 'continue'}` and the run goes on (a new play session in the perf ring and the events, no new play in the history); closed early, the result stays without the offer.

## The frequency rule (`apps/web/src/ads/policy.ts`)

| Constant | Value | Meaning |
| --- | --- | --- |
| `INTERSTITIAL_FIRST_AFTER_GAMES` | 3 | No break before the 3rd completed game of an app open. |
| `INTERSTITIAL_EVERY_GAMES` | 3 | Then at least 3 completed games since the last break. |
| `INTERSTITIAL_EVERY_MS` | 120 000 | And at least 2 minutes since the last ad (a break shown, or a rewarded ad the player watched). |

A completed game is a run that reached its game over (`sap:over` in play mode) on any screen; a run continued through a rewarded ad counts once. The first break is not time-gated: three short games already make a minute or more. A rewarded ad the player chose resets the time gap, so no break follows right after it. One policy per app open (`appAds()`), shared by the feed and the grid. The numbers are a starting point for the owner to confirm and tune from the `ad` events (below).

The placeholder's timings (`placeholder.ts`): an interstitial can be skipped after `INTERSTITIAL_SKIP_SECONDS` 5 and runs `PLACEHOLDER_INTERSTITIAL_SECONDS` 15 in all (waited out, it says "Next game" and counts as completed); a rewarded ad earns its reward after `REWARDED_SECONDS` 5. The countdown holds while the page is hidden.

## The swipe-versus-grid test

Ads run in both arms with the same policy object, the same card and the same natural break (a finished run, then moving on: the next card in the feed, back to the grid in the grid), and the rewarded Continue is the same card in both. So the test stays fair: neither arm meets ads the other does not. A placeholder earns nothing, so if the owner prefers a test free of any ad, turning ads off for both arms is one line (`appAds()` built on `noAdsProvider`); this build keeps them on so the ad events (and their cost in play) can be measured from the first day.

## The switch

- `?ads=off` or `?ads=placeholder` in dev and design-lint builds (and the unit tests'); the dev hook `window.__sapAds` (the e2e helpers set `'off'` for every spec written before step 34; `tests/e2e/ads.spec.ts` asks for `?ads=placeholder`). The lint and unit-test builds default to off, so neither is interrupted; the lint's two ad pages ask for the placeholder.
- Production has no switch: a player cannot turn ads off by URL. There is no setting to buy an ad-free experience either: the ad-free premium subscription comes after launch.

## What a real provider must do

The seam (`provider.ts`) is the shape the HTML5 game ad SDKs share (a midgame or "commercial break" call and a rewarded call that resolve when the player is back):

```ts
interface AdProvider {
  readonly name: AdProviderName | 'none'; // logged on every `ad` event: add the network's name to AD_PROVIDERS in @sap/shared
  ready(): boolean;                         // can show an ad now; never awaited: an ad not ready is simply not shown
  showInterstitial(ctx: AdContext): Promise<AdResult>;
  showRewarded(ctx: AdContext): Promise<AdResult>;
}
// ctx: { slot (the card's box), signal (aborted when the player leaves), game? {id, title}, onShown(), onSkippable() }
// result: { outcome: 'completed' | 'skipped' | 'unavailable' | 'failed' } — never rejects
```

- Load the SDK in the background; `ready()` turns true when it can show an ad. Call `ctx.onShown()` when the ad is up and, for an interstitial, `ctx.onSkippable()` when the player may leave (the feed unlocks its swipe then; a provider that never calls it keeps the swipe locked until it resolves). Resolve `completed` only when a rewarded ad was watched to the end (the reward is then granted). On `ctx.signal`'s abort, tear down at once and resolve.
- **Where its script runs.** Never in the feed's own document (it would reach the guest id, the event queue, the history and the settings) and never in a game frame (games never show or load ads; the host owns every slot). It runs in a sandboxed iframe on an ads origin of its own (for example `ads.<domain>`, a subdomain like the game origin's), which the provider frames inside `ctx.slot` and talks to over postMessage, the GameHost pattern. The CSP changes that needs:
  - the feed origin (whose own CSP is still to be written, step 42): `frame-src <games origin> <ads origin>`; nothing of the network's in its `script-src` or `connect-src`;
  - the ads origin: `script-src 'self' <the network's script hosts>`, `connect-src`, `img-src`, `media-src` and `frame-src` for the network's hosts only, `frame-ancestors <feed origins>`, no `allow-same-origin` reach into the feed;
  - the game origin: unchanged (`frame-src 'none'` stays).
  The frame gets `sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"` (an ad's click-through opens a new tab; no top navigation) and no sensors.
- **Configured for a teen audience.** Every player gets contextual, non-personalized ads: a guest's age is unknown and the audience includes teens (EU DSA art. 28: no ads based on profiling for a recipient known to be a minor; the UK Children's Code; COPPA if the app is ever directed at children under 13). Use the network's non-personalized mode and its child-directed or under-age-of-consent treatment, and its limited-ads mode where it has one (Google's tags are named "request non-personalized ads" and "tag for under the age of consent"; check the network's current documentation), no third-party cookies, no device identifiers, no cross-site tracking, no remarketing. Pass nothing about the player: `ctx.game` (the game's id and title) is the most the provider may use, as context. Ask the network to block categories unsuitable for teens (gambling, dating, alcohol and the like). Whether an EU consent banner is still needed for the network's frequency capping (ePrivacy) is for the owner to settle with the network (`docs/safety.md`).

## The unit economics check (later)

The board's risk is that ad revenue per short session may be too low. The events already count the supply side per session: breaks shown (`ad {interstitial, shown}`), rewarded offers taken (`shown` over `shown` + `declined`), rewards granted, and what a break costs in play (sessions' games and holds before and after, `docs/events.md`). Once a real provider reports revenue, revenue per session = the network's revenue for a day over that day's sessions, and its split by format follows from these counts; tune the three constants above against games per session and the hold rate.
