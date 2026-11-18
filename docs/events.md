# Events

Step 16 (`6pamex3`, "Event analytics from day one"). Every signal the feed logs, from the first day, in one small schema: what the recommendation logic of steps 17, 25 and 26 ranks on, what the swipe-versus-grid test of step 18 measures, and what validates the core hypothesis (people keep playing when the next game is one swipe away).

- Schema: `packages/shared/src/events.ts` (`@sap/shared`: `EVENT_NAMES`, `EventDataMap`, `SapEvent`, `validateEvent`, `eventBytes`, `flag`, `EVENT_MAX_BYTES`).
- Client pipeline: `apps/web/src/events/` (`track.ts`, `store.ts`, `flusher.ts`, `sink.ts`, `visits.ts`, `score.ts`, `fromPerf.ts`, `app.ts`, the dev page `EventsPage.tsx`).

## Privacy

- `who` is the random guest id of `identity/guest.ts` (a v4 UUID made on the first visit; the account id after step 24's upgrade, which keeps the guest id as `formerGuestId` so the server can merge). Nothing else identifies the visitor: no name, no email, no device or browser fingerprint, no IP handling on the client, no user agent in the events, no third-party script or analytics service.
- The set of names is closed and every field is listed below; the validator refuses anything else (an unknown field, a wrong type, an email-shaped `who`).
- The device keeps three small records besides the queue: `sap:guest` (the id), `sap:visit` (the time of the last app open) and `sap:seen` (for the newest 300 games: when each was last seen and whether it was played). The tab keeps one more in `sessionStorage` (step 17): `sap:feed`, the feed order's seed, the seen games as the tab session began and a deep link's game, gone when the tab closes. Step 18 adds `sap:variant` (`{arm, how}`): the guest's home in the swipe-versus-grid test.
- Minors (the AI review's main risk: COPPA, the UK Children's Code, the EU DSA): the set is deliberately small and about games, not people. Step 24's age gate decides what may be sent for a young player; the queue holds everything locally until a sink exists, so a stricter rule can still drop or aggregate on the client before anything leaves.

## The envelope

`{ v, id, at, who, session, game?, template?, name, data }`, in that order.

| Field | What |
| --- | --- |
| `v` | Schema version, `1`. A breaking change bumps it. |
| `id` | 12 random base64url characters (72 bits). The receiver dedupes on it: a batch whose delivery failed is sent again with the same ids. |
| `at` | When it happened, epoch milliseconds (the device clock). |
| `who` | The guest id (the account id after step 24). |
| `session` | 8 random base64url characters, new for every app open (a page load). |
| `game`, `template` | The game the event is about, and its template (absent for app-level events). Tags and creator are not repeated: the server joins them from the games table by `game`. |
| `name`, `data` | One of the names below with its data. |

Size: no serialised event may exceed `EVENT_MAX_BYTES` (300 bytes of UTF-8 JSON); `validateEvent` refuses a larger one and `events.test.ts` proves the largest realistic event of every name fits (a 24-character game id, a 12-character template, big numbers). Flags in `data` are written only when true (absent means false; `flag(condition)` makes one): it keeps `play-exit` under the budget.

## The names

| Name | When | Data | For ranking |
| --- | --- | --- | --- |
| `app-open` | Every app open on the welcome, the feed or the grid (not the dev and tool routes), the first event of the session. | `visit`: `first` (no guest and no visit record on this device) or `return`; `daysSince` (whole days since the last open, absent when unknown); `arm` (step 18: `swipe` or `grid`, the guest's home in the test). | Return visits: D1/D7 retention (step 27), the session count per player, retention per arm. |
| `welcome-play` | Play as guest on the welcome. | none | The welcome's conversion; time to first play starts at `app-open`. |
| `feed-order` | Step 17. The feed's order for this app open, once, when the feed first shows (before its first `impression`; a feed shown again after About logs nothing). App-level: no game. | `algo` (`shuffle-v1`, or `hand` under the test switch), `mode` (`non-personalized`; step 25 adds `personalized`), `seed` (unsigned 32-bit), `catalog` (FNV-1a of the index's ids in order, 8 hex characters), `opening` (`variety` for a new player, `returning`), `seen` (how many catalog games moved later as seen in an earlier session; absent when none), `linked` (a deep link put its game first: the `impression` at position 0). | Which order each session's impressions came from: v0.1's baseline for step 25's scored feed, and position bias (a game's rates by `position` across random orders). |
| `variant` | Step 18. Once per app open, right after `app-open`: the guest's arm in the swipe-versus-grid test. App-level: no game. | `arm` (`swipe`: the feed after the welcome; `grid`: the grid), `how` (`assigned` by the seeded split of the guest id, or `override` by a `?variant=` link, which sticks for the guest; the e2e's dev hook counts as an override). | Which home every session's numbers belong to (`/?results=1`, `docs/swipe-vs-grid-test.md`). |
| `impression` | A card settled on screen (the scroller came to rest on it, a key move, Next); on the grid (step 18), a tile half in view, once per tile per app open. | `position` (the card's place in the session's order, 0 = the first card), `warm` (the card was preloaded). | The denominator of every rate: hold rate, skip rate, play rate per game and per position. |
| `preview-watch` | The card's preview ended: the card left, or Play started the game. | `kind` (`clip`, `live`, `poster`), `seconds` watched (tenths), `ratio` of the preview's length (0 to 1; a clip's own length, else 10 s), `ended` (`left`, `play`). | How much a preview holds attention before a decision; previews worth re-recording (step 22). |
| `skip` | A card was left without Play (a swipe, a key, the closing card, the feed going). Never on the grid: nothing is swiped past there. | `seconds` on screen (tenths), `under1s` (a flick past it). | `under1s` is the strong no; a skip after a long watch is a weak no. |
| `play-start` | A run started: Play, or Play again (after `replay`). | none | The yes to the preview; time to first play (step 18) is the first `play-start` after `app-open` in a session. |
| `hold-20s` | The run reached 20 s of play, pauses excluded (the peek, the grace, Escape, the handle, a hidden tab). Once per run, at the moment it happens. | none | The key signal: the hold rate is `hold-20s` over `play-start`. |
| `score` | The game's score, debounced: written once the score has been still for 2 s, and flushed before the run's exit; never the same value twice in a row. A score from a game in preview is not the player's and is not tracked. | `score` | Difficulty and skill bands per game; the last one of a run is also on its exit. |
| `play-exit` | The run is over for good, exactly once per run (step 14's rule): at game over, when a swipe's 5 s grace runs out, when a stopped run is dropped, when the card leaves the DOM. | `reason` (`swipe`, `handle`, `escape`, `next`, `over`; `back` (step 18): the grid's player closed over a run still open, by Back to the grid, Escape or the browser's Back), `secondsPlayed` (pauses excluded, tenths), `exitSecond` (the whole second the player left at), `score` (the run's last score, when it reported one), `swipeOutUnder5s` (left before the end, under 5 s of play, not replayed: the strong no), `heldPast20s`. | Swipe-outs under 5 s penalise (step 26: high play, low hold); `exitSecond` tells creators where players leave. |
| `replay` | Play again (on the result or the Paused sticker). A `play-start` follows. | none | The strongest yes after the hold. |
| `return` | A card whose game this device saw in an earlier session is on screen again (after its `impression`). Once per game per session. | `daysSince` (whole days since it was last seen), `played` (it was played before). | "Return later" (step 26): a game people come back to. |
| `like`, `save` | Placeholders, typed and validated, not emitted until step 29. | `undo` (taken back). | Explicit taste. |
| `share`, `challenge` | Placeholders until step 32. | `via` (`native` share sheet or a copied `link`). | Virality; friend challenges. |

## The feed order (step 17, v0.1)

No algorithm yet: the hand-made catalog in a seeded shuffle (`apps/web/src/feed/order.ts` `orderFeed`, mulberry32), the plan per tab session in `feed/session.ts`.

- The base is the catalog sorted by id, so the order depends on the set of games, the seed and the options only. A new player (fewer than 5 catalog games in `sap:seen`) gets the variety opening: five cards round-robin over the templates in the order the shuffle meets them (with three templates: all three in the first three cards, then two more, no two alike in a row); within a template an unseen game first, then one without handle mode, then the fewest tags already shown. The rest, and the whole feed of a returning player, is the shuffle with the games seen in earlier sessions moved after the unseen ones (never removed), each group arranged so no two neighbours share a template wherever the counts allow (`spreadTemplates`: the fewest repeats possible, keeping the shuffle as the preference).
- The seed is drawn when the tab session begins and kept in `sessionStorage` (`sap:feed`, with the seen games of that moment and a deep link's game), so a reload or Back deals the same order on the same card; a new tab reshuffles. A deep link (`/?g=<id>` reached by a new navigation, not a reload) puts its game first and keeps the rest in the session's order.
- To recompute an order on the server: `orderFeed(games of the catalog version, {seed, isNewPlayer: opening === 'variety', seen, first})`, where `seen` is the guest's games with an impression before the session (the device keeps the newest 300) and `first` the game of the `impression` at position 0 when `linked`.
- Non-personalized: nothing about the player's taste is inferred; the one use of history is the freshness rule (seen games later), computed on the device. This shuffle is the feed the EU DSA and the UK Children's Code want available without profiling; step 25's `personalized` mode must keep it (or a global top / newest order) one switch away.
- The switch for tests and the design lint: `?order=hand` (any build) or `window.__sapFeedOrder = 'hand'` (dev builds) keeps the hand order, logged as `algo: 'hand'`; `window.__sapFeedSeed` (dev builds) fixes the seed.

## The swipe-versus-grid test (step 18)

The test of the core promise (`docs/swipe-vs-grid-test.md` is the owner's how-to). Each guest's home after the welcome is the feed (`swipe`) or a portal-style grid (`grid`, `apps/web/src/grid/Grid.tsx`) over the same session order (the grid logs `feed-order` too, and its `impression.position` is the tile's place in that order). The arm (`apps/web/src/abtest/variant.ts`): a seeded split of the guest id (FNV-1a seeds mulberry32, half and half), stored in `sap:variant`; `?variant=swipe|grid` overrides it and sticks; `window.__sapVariant` (dev builds) stands in for the split in the e2e. Logged as `variant` and on `app-open`.

`/?results=1` (every build; `apps/web/src/abtest/ResultsPage.tsx`, the numbers in `results.ts`) reads this device's queue (plus the dev sink's delivered events in dev) and shows per arm: the sessions that reached the home (an arm, and a `feed-order`, `impression` or `play-start`), how many had a play, the time to first play (from the session's first `welcome-play` when the welcome was up, else `app-open`, to its first `play-start`; median and mean), games per session (distinct games with a `play-start`, mean over every session), plays, and the shares of plays held past 20 s (`hold-20s`) and left under 5 s (`play-exit` with `swipeOutUnder5s`). Export gives a small JSON (`{kind: 'swipe-and-play/swipe-vs-grid', v: 1, exportedAt, sessions: [{id, arm, how, firstPlayS, games, plays, held, quick}], arms}`: no guest id, no times of day, no game ids; the random session id dedupes a summary pasted twice); Combine merges several pasted summaries. The page reads the queue, so it works while no sink empties it: dev builds flush to the dev sink every 10 s (the page then sees only what is left, plus what the dev sink took on its own page), production builds keep everything queued until step 23. Step 23's sink must keep this page fed (a local copy of the test's events, or a server query).

Derived on the server (no client event needed): time to first play (`app-open.at` to the first `play-start.at` of the session), games per session (distinct `impression.game` per session, or `play-start` count), session length (last `at` minus `app-open.at`), D1/D7 (`app-open` by `who` per day).

## The pipeline

1. **Emitters.** `App.tsx` (`app-open` and `variant`, a layout effect, once per page load), `grid/Grid.tsx` (`feed-order`, `impression`, `return` on the grid arm), `welcome/Welcome.tsx` (`welcome-play`), `feed/Feed.tsx` (`feed-order` through `feed/session.ts`, once per tracker) and through `events/visits.ts` (`impression`, `skip`, `return`), `feed/GameCard.tsx` (`score`, debounced by `events/score.ts`). The card's other signals come from its perf ring (`perf/perf.ts`: the pause-aware play clock, the one-exit rule, the preview watch, the `hold-20s` timer), which `events/fromPerf.ts` (`liftPerf`) lifts into `track`. The ring's load-time metrics (`warm-ready`, `preview-ready`, `time-to-play`) stay in the ring as dev diagnostics. Effects are written so React's development double run (StrictMode) logs nothing twice and no zero-second watch.
2. **`track(name, data, context)`** (`events/track.ts`): stamps the envelope, fills the template from the games the feed registered (`knowGames`), drops absent flags, validates (a refused event is reported, never queued), keeps the newest 200 for the dev page, tells subscribers (the visits learn of `play-start` this way), and appends to the queue in order.
3. **The queue** (`events/store.ts`): IndexedDB (`sap-events`, store `queue`, auto-increment keys = order); memory where IndexedDB is missing, refuses or does not open within 3 s (private modes), and memory for the rest of the page if an IndexedDB write fails later. Capped at 2,000 events: the oldest are dropped.
4. **The flusher** (`events/flusher.ts`): one flush at a time; batches of 50; a full batch flushes at once, otherwise 10 s after an event was queued; `visibilitychange` to hidden and `pagehide` flush too. A batch leaves the queue only once the sink resolved it; a failure keeps it and retries with exponential backoff (2 s doubling, capped at 5 min) while the other triggers wait. Data saver (`navigator.connection.saveData`) flushes less often (at 200 events or every 60 s) and never drops anything. A page that starts with events left by an earlier page sends them on its own schedule.
5. **The sink** (`events/sink.ts`, `EventSink { send(batch): Promise<void> }`): dev builds use the dev sink (keeps the last 200 delivered events for the dev page, logs each batch to the console); `nullSink` for tests; production builds have none until step 23, so their events wait in the capped queue (nothing is thrown away for want of a sink).

### What step 23's Supabase sink must do

Implement `EventSink`: `send(batch)` inserts the batch in one request into the raw events table (one row per event, the envelope as columns or `data` as `jsonb`), with `id` (or `(who, id)`) as the conflict key so a retried batch never duplicates, and resolves only once the rows are stored; any failure (offline, 4xx, 5xx, auth) rejects, and the flusher retries. It sends nothing the envelope does not carry. Wire it in `events/app.ts` (`create()`: the sink for production builds, the dev sink stays in dev). Consider `fetch(..., { keepalive: true })` for the `pagehide` flush, since a normal request may be cancelled as the page goes (anything not sent stays queued for the next open either way). The server aggregates hourly and keeps raw events about 14 days.

## Dev tools

- `/?events=1` (dev builds only; `import.meta.env.DEV` keeps the page and its stylesheet out of the production bundle): the events newest first (name, game, time, compact data), from the queue, the dev sink and this page; the queue length, the store, the session and the last flush; Flush now.
- `window.__sapEvents` (dev, or `?debug=1`): the tracker (`recent()`, `queued()`, `status()`, `flush()`, `session`).
- `window.__sapEventsHold = true`, set before the app loads (an e2e init script): nothing flushes on its own, so the queue can be read across a reload or on the dev page.
- `window.__sapPerf` (the perf ring) stays for the load-time numbers and the step 11 to 15 specs.

## The perf ring's retirement

The ring now serves three roles: the play session's clock (it computes `play-exit` and `hold-20s`), the load-time diagnostics, and the e2e's reading of the ranking samples. The events carry every ranking signal; once the specs read `window.__sapEvents` instead of `__sapPerf` for `play-start`, `play-exit`, `replay` and `preview-watch` (step 25, when the ranked feed changes those specs anyway), the ring keeps only the clock and the load times.
