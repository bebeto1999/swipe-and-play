# Engine v2: one runtime, two editors

The architecture record of v2.0 "Engine: Lite + Studio" (board box `e2onert`, written in v2.0 step 3 on
2026-11-24). It fixes the data model (Game JSON v2, `@sap/deck`), what the runtime of step 4 must implement,
how Lite's templates and the converter map onto it, and the migration path. The design intent is the owner's
canvas (`design-canvas.md`); the boxes say what each feature does. When this file and a later step disagree,
the later step records the difference in HANDOFF.md "Decisions to keep" and here.

## The decision

The current engine (`@sap/engine` + `@sap/templates`) is right for remixing and wrong for originality: a
creator makes a skin, not a game. Replacing it would throw away the templates, the catalog and the beta
creators' games; bolting Studio onto the old runtime would mean two physics, two sets of bugs, two harnesses.
So the runtime is rebuilt ONCE with everything Studio needs (physics, lights, spawners, modes), templates
become starter decks on it, a converter carries every existing game across under the same id, and Lite and
Studio are two views of the same data: any Lite game opens in Studio. Players never notice the migration;
creators get one ladder from remix to original.

- ONE runtime: `packages/runtime` (step 4), a deterministic 2D engine behind the same bridge and sandbox as
  the v1 player: fixed ticks, a seeded random, bodies with a gravity vector, wheels, ropes and joints,
  spawners, built-in juice, a card stack, an event bus, lights (step 5), caps enforced.
- TWO editors writing the same JSON: Lite (`apps/web/src/create`, today's manifest-driven form restyled in
  step 2) for quick remixes of starter decks, and Studio (`apps/web/src/studio`, step 14, behind a "More"
  door) where the world is the editor: tap a thing (its stickers), pinch two things (a touch rule), teach by
  doing (paths, beats), turn a dial.
- ONE format: Game JSON v2, a DECK (`@sap/deck`, this step). The AI draft (a later build), bricks (step 15),
  remix (step 22) and the converter (step 13) all fill the same JSON; the harness fuzzes it (`randomDeck`).

## The data model in one page

A deck is a JSON object with `v: 2`. Everything is a closed word list (`packages/deck/src/vocabulary.ts`);
nothing is a number with a name except positions, times, counts' starts and a few small integers.

| Part | What it is | Where |
|---|---|---|
| Header | `id` (the same as the v1 game it replaces), `title`, `creator`, `tags` (moods, at most 3), `length`, `preview?`, `pack?` (the asset pack, step 7), `tier?` (free or studio), `seed?` and `daily?`, `remix?` + `noRemix?` (the chain of credit), `lite?` (the Lite template it came from), `bricks?` (credit), `source?: 'engine'` | `deck.*` |
| Dials | Gravity, Speed, Time of day, Bounce, Chaos, Darkness: feel words (`DIAL_WORDS`, `DIAL_DEFAULTS`); a card's dials override the deck's | `deck.dials`, `card.dials` |
| Counts | Declared ONCE per deck: `{id, label, start, role: score \| lives \| timer \| own, max?, show?}`. One store per run, so counts travel between cards by construction; a card's `reset` lists the ones it starts afresh | `deck.counts` |
| Things | The cast, defined once and PLACED on cards: `{id, name, look, body, moves?, control?, touch?, counts?, modes?}`: the six trays | `deck.things` |
| · Look | `art` (a pack slot `pack:<slot>`, a checked `photos/...` key for a photo or a drawing, a `photo:<id>` on the device, or a relative URL), `size` word, `flip` | |
| · Body | `is`: still, falls, floats, bounces, slides, spins, rolls (a wheel), ghost; `weight`, `shape`, `outline?` (a traced ground: a path) | |
| · Moves | `does`: none, patrols (a `path`, `play` repeat / once / near), follows, flees, wanders, with-you; `pace` | |
| · Control | `[{on: tap \| hold \| hdrag \| tilt, does: jump, float, dash, duck, flap, steer, aim, shoot, grab, flip}]`: one per gesture, each verb one its gesture can drive (`CONTROL_FITS`); the input rule from `@sap/shared` is the list, so a vertical swipe or drag cannot be written | |
| · Touch | `[{with: <thing>, then: <effect>, other?: vanishes \| stays \| returns \| follows}]` | |
| · Counts | the ids of the counts this thing carries (what its tray shows) | |
| · Modes | `[{id, look?, body?, moves?}]`: another state a `mode` effect switches to (Studio's Modes, step 14) | |
| Paths | `{id, points: [{t, dx, dy}]}`: offsets from the thing's start, in ms (teach by doing: drag a thing) | `deck.paths` |
| Beats | `{id, taps: [{t, lane?, hold?}]}`: a recorded rhythm (tap a beat) | `deck.beats` |
| Cards | 1 to 8 (50 in Studio), each of one kind: `run` (scroll, screens), `arena` (edges), `aim` (shots, power), `beat` (a beat, lanes, window, misses), `ask` (questions with answers and the right one, tap or jump style, a timer word, pass, asker), `tell` (pages with choices or an ending: a checked graph), `dress` (a thing and its look options) | `deck.cards` |
| · on every card | `put` (placements `{of, x, y, flip?}`, at most 60), `moments` (at most 12), `spawners`, `joints`, `lights` (at most 8 lit, counted per placed copy), `dials`, `reset`, `goal` (survive, collect, reach, clear), `limit` (seconds before it is lost), `next` | |
| Moments | `{when: <trigger>, then: <effect>, every?}`: rule cards on the timeline. Triggers: start, time, count reaches, touch (a pair), light (lit or dark), best. Effects: count ±n, ouch, bounce, carry, open, say, go (a card), win, lose, solid (while lit or dark: Glow Road), light on/off/toggle, speed, sky, music, slowmo, spawn, spawner on/off, mode | `card.moments` |
| Spawners | `{id, thing, from: right \| left \| top \| bottom \| anywhere \| here (+at), rhythm word OR beat, cap, on?}` | `card.spawners` |
| Joints | `{kind: rope \| pin \| spring, a, b, length?}` between two placed things | `card.joints` |
| Lights | `{thing, kind: glow \| beam \| light-up, colour, reach, aim?, lit?}` (step 5) | `card.lights` |

The world is `WORLD` 360 by 640 units per screen (a Run card is `screens` of them long); positions are world
units; the runtime ticks at `TICK_HZ` 60.

### A small deck (the Run fixture, cut down)

```json
{
  "v": 2, "id": "fixture-run-hop", "title": "Frog Hop", "creator": "harness",
  "tags": ["quick-reflex"], "length": "short", "pack": "meadow", "seed": 7,
  "dials": { "gravity": "normal", "speed": "normal" },
  "counts": [
    { "id": "coins", "label": "Coins", "start": 0, "role": "score" },
    { "id": "lives", "label": "Lives", "start": 3, "role": "lives", "max": 3 }
  ],
  "things": [
    { "id": "frog", "name": "Frog", "look": { "art": "pack:hero" }, "body": { "is": "falls" },
      "control": [{ "on": "tap", "does": "jump" }, { "on": "hold", "does": "float" }],
      "touch": [
        { "with": "coin", "then": { "do": "count", "count": "coins", "by": 1 }, "other": "vanishes" },
        { "with": "block", "then": { "do": "ouch" } }
      ],
      "counts": ["coins", "lives"] },
    { "id": "coin", "name": "Coin", "look": { "art": "pack:prop-1", "size": "small" }, "body": { "is": "ghost" } },
    { "id": "block", "name": "Block", "look": { "art": "pack:tile" }, "body": { "is": "still", "shape": "box" } },
    { "id": "ground", "name": "Ground", "look": { "art": "pack:tile", "size": "huge" }, "body": { "is": "still" } }
  ],
  "cards": [
    { "id": "run", "kind": "run", "scroll": "right", "screens": 6,
      "put": [ { "of": "frog", "x": 80, "y": 520 }, { "of": "ground", "x": 0, "y": 600 },
               { "of": "block", "x": 420, "y": 560 }, { "of": "coin", "x": 600, "y": 440 } ],
      "moments": [
        { "when": { "on": "time", "seconds": 20 }, "then": { "do": "speed", "to": "faster" } },
        { "when": { "on": "count", "count": "lives", "reaches": 0 }, "then": { "do": "lose" } }
      ],
      "goal": { "kind": "survive", "seconds": 40 } }
  ]
}
```

Reads as: a frog that falls, taps to jump and holds to float, on a six-screen meadow scrolling right; coins
count, a block hurts; at twenty seconds the run gets faster; no lives left loses; forty seconds survived wins.
The eight fixtures under `packages/deck/fixtures/` are one small valid deck per card kind (`run-hop`,
`arena-swarm`, `aim-knock`, `beat-tap`, `ask-jump`, `tell-fork`, `dress-frog`) and the mixed `mixed-frog`
(the canvas's screen D: Run into Ask into Arena into Tell, the frog and the counts travelling).

### The package

`@sap/deck` (`packages/deck`, deck → shared only): `vocabulary.ts` (every list, the feel words, the caps, `capMessage`,
`artKind`; plain TS the web bundle may import as `@sap/deck/vocabulary`), `schema.ts` (`DeckSchema` and its parts,
`BrickSchema`, the types), `validate.ts` (`validateDeck(json, {tier?, packSlots?})` → `{ok, deck} | {ok: false,
issues}`, `validateBrick`, `deckIssues`), `validation.ts` (`Issue`, `describeIssues`), `texts.ts` (`deckTexts`: every
word the publish filter must see), `deck.ts` (`isDeckJson`, `deckKinds`, `deckTemplateKey`, `dialsOf`, `heroesOf`,
`nextCardOf`), `random.ts` (`randomDeck(seed, {kinds?, tier?})`, `rng`), `fixtures/*.json` (importable as
`@sap/deck/fixtures/<name>.json`), `convert/` (step 13's, a README stub).

## Lite on decks: a template is a starter deck plus the stickers Lite exposes

Lite stays the manifest-driven form the ten-creator test runs on; it keeps writing v1 game JSON until step 13.
After the converter, every Lite template is a STARTER DECK (a deck with `lite: {template, version}`) plus a
list of which deck fields its knobs edit. The manifest's parts map one to one:

| Lite manifest | In the deck |
|---|---|
| `assetSlots` (image) | a thing's `look.art` (the hero slot is the thing with the Control sticker; a backdrop is a `ghost` thing; sounds are the pack's) |
| `params` with feel words (speed, gravity, bpm) | the dials (`speed`, `gravity`), a Beat card's beat, a card's words; the feel words become the dial's words |
| `params` choices (time of day, surface) | `dials.timeOfDay`; a thing's `look`/`body` swap |
| variants (`crvarnt`: jump, duck, double jump; lanes; wind) | the hero's Control list (`tap → jump`, a second `tap → duck`…); a Beat card's `lanes`; an Aim card's dial |
| `levels` and painted `pieces` | a Run card's placements along x (a piece `at` seconds × the pace = x); several levels = several cards, or one longer card with moments |
| `rules` (rule cards: time, score, coins, level → speed, sky, sounds, boss, power, wind) | moments (`time`/`count` → `speed`, `sky`, `music`, `spawn boss`, `mode`) |
| `content` (quiz, story) | an Ask card's questions, a Tell card's pages |
| `texts` (title, cheer line) | `title`, `say` lines |
| `parts` (the scene's tappable parts) | the things themselves: every thing is tappable in Studio; Lite's callouts keep coming from the engine's hit test |

Lite exposes a SUBSET of the stickers per starter deck (its "How it plays", Look, Sound, Rules, Levels doors);
Studio exposes all of them. Any Lite game opens in Studio because it is the same deck.

## What the converter does per template (step 13)

Every v1 game JSON becomes a deck under the SAME id (`DeckIdSchema` is v1's `IdSchema`, so every id fits),
with `lite: {template, version}` set, `tags`, `length`, `creator`, `preview` and `source` copied, `seed` from
the first level's seed:

| v1 template | Deck |
|---|---|
| runner | one Run card per level (or one card, the levels joined), the runner thing `falls` with `tap → jump` (+ `hold → float`; the duck variant adds `tap → duck`, double jump is a dial of the jump verb), ground `still`, obstacles `still` boxes, coins `ghost` with a count rule, power-ups as things with touch rules, rule cards as moments |
| tap-timing | a Beat card whose beat is built from the pattern and bpm (taps every 60000/bpm ms, lanes from the variant, holds from the long notes), `misses` from lives |
| flick | an Aim card: the puck `falls` with `hdrag → aim`, a rope joint to the launcher, targets as `falls` boxes, `shots` from the lives, wind as a moment |
| quiz | an Ask card (tap style) with the questions, the timer word from the seconds param, the host thing as `asker` |
| story | a Tell card with the pages (scene id → page id, `who` → `who`, places as `ghost` things), the same graph |

Recorded runs (the e2e's and the catalog's golden replays) are replayed on both runtimes and the outcomes
diffed; the v1 player retires only when all pass. Pop Parade (the SDK's third-party build) is not converted.

## What the runtime of step 4 must implement

- The tick: `TICK_HZ` 60 fixed steps, the display interpolating; input is sampled per tick; nothing reads a
  wall clock. The same deck, the same seed and the same input log give the same frames (the replay harness
  diffs them). The v1 input layer's rule stays: passive listeners, no `preventDefault`, `touch-action: pan-y
  pinch-zoom`, nothing emitted once a touch moves vertically.
- The random: one mulberry32 stream (`rng` in `random.ts`) seeded from `deck.seed` (0 when absent), or the day's
  seed when `daily` (the date in UTC, hashed), advanced only by the simulation (spawners, `wanders`, `chaos`).
- The card stack: the deck's cards in order; a card is won by its `goal` (or a `win`/`go` effect), lost by its
  `limit`, a `lose` effect or a `lives` count at 0; `next` (else the following card) is pushed; after the last
  card the game is over with the `score` count as the score (`sap:over`). Counts live in one store for the run;
  a card's `reset` sets the named ones back to `start`. A Dress card's pick replaces the thing's look for the rest
  of the run.
- The event bus: `touch (a, b)` from the physics, `verb (thing, does)` from the input, `count (id, value)`,
  `moment (card, index)`, `light (thing, lit)`; moments and touch rules subscribe; `every` decides whether a
  moment fires again.
- Caps at run time: at most `onScreen` (60) live things per card (a spawner that would exceed it waits), the
  dimmest lights beyond 8 are dropped, a `returns` thing comes back after `RETURN_SECONDS`.
- Juice is built in, not data: squash on landing, hit-stop on `ouch`, particles on `vanishes`, shake on `lose`,
  a sound per input and per effect (the pack's six sounds).
- The sticker behaviours, as the runtime reads them:

| Sticker | Behaviour |
|---|---|
| Body `still` | static body, collides |
| Body `falls` | dynamic, gravity (the dial's vector), collides |
| Body `floats` | dynamic, no gravity, collides |
| Body `bounces` | `falls` with high restitution (the Bounce dial lifts it further) |
| Body `slides` | `falls` with low friction |
| Body `spins` | static position, rotates |
| Body `rolls` | a round dynamic body that rolls (the hill driver's wheels) |
| Body `ghost` | no collision; touch rules still fire on overlap |
| Moves `patrols` | follows its path's offsets by time (`repeat` loops, `once` plays on card start, `near` when the hero is within a screen) |
| Moves `follows` / `flees` | steers toward / away from the hero at its pace |
| Moves `wanders` | a random walk from the deck's random stream |
| Moves `with-you` | pinned to the hero (a pet, a carried thing) |
| Control `tap → jump` etc. | the verb's impulse on the thing; a `hold` verb lasts while the finger is down; `hdrag → aim` is the Aim card's pull-and-release; `steer` reads the drag's dx or the tilt |
| Touch | on overlap of the pair (each ordered pair fires its own rules), the effect runs, then the other thing's fate |
| Counts | `score` is the score sent to the feed, `lives` at 0 loses, `timer` counts down a second a second and loses at 0, `own` is shown when `show` |
| Lights | step 5 (built: "What step 5 built"): `glow` around the thing, `beam` toward its aim, `light-up` a lit state the `light` trigger and `solid while lit` read (lit by its switch, or by a glow or beam that falls on it); the Darkness dial is the layer they draw onto |

Step 4 is done when the Run fixture (`run-hop`) and the Aim fixture (`aim-knock`) play from JSON v2 on the game
origin behind the same bridge and sandbox and replay to the frame; the mixed fixture and 500 `randomDeck`
seeds must load without a throw.

## The migration path

1. Today (steps 3 to 12): `@sap/engine` keeps serving every existing game; nothing live reads `@sap/deck`. The
   v2 player ships beside the v1 player on the game origin (step 4) and plays fixtures and the harness only.
2. The player page picks the runtime by the JSON itself: `v: 2` (`isDeckJson`) is a deck for the v2 runtime,
   anything else is v1's `{template, version}` for the v1 player. No new URL, no new bridge message.
3. The entry format keeps `source: 'engine'` for decks (they are our runtime, the same `allow-scripts
   allow-same-origin` sandbox and CSP); the catalog's JSON per game IS the deck, with `source` written by the
   form. The catalog index's `template` key (the feed's order and diversity key) is `deckTemplateKey(deck)`: the
   Lite template the deck came from, so a converted game keeps its grouping, else `deck-<first card's kind>`.
4. Step 13 converts every v1 game under the same id, replays the recorded runs on both, retires the v1 player
   when all pass; the v1 golden replay is then replaced by the v2 one. Creator games on dev and live convert the
   same way (the server's `validateCreatorGame` grows a deck branch then; `deckTexts` is its text source).
5. New decks (steps 10, 18, 19, 20) enter through the exploration slot; Studio sits behind a "More" door; the
   feed and v1.1 stay untouched (the gates in `e2scope`).

## The caps

| Cap | Free | Studio tier |
|---|---|---|
| Cards in a deck | 8 | 50 |
| Things a deck defines | 60 | 200 |
| Things on screen per card (placed, spawned copies count at run time) | 60 | 60 |
| Rule cards (moments) per card | 12 | 12 |
| Lights lit at once per card (counted per placed copy) | 8 | 8 |
| A drawing's side | 64 px | 64 px |
| A pack | 1.5 MB | 1.5 MB |
| A game (JSON, pack and own pictures) | 6 MB | 6 MB |
| Own uploaded art, soft shadows | no | yes |

`CAPS` in `vocabulary.ts`; `validateDeck` applies the deck's `tier` (or the caller's, which refuses a deck
that needs more). A breach reads in plain words: "at most 8 cards in a game, this one has 9 (the Studio tier
allows 50)". The byte caps on the files are the checker's (step 6: `checkDeckWeight` and `validateDeck({weights})` for the
game, `validateAtlasManifest` for the pack, `checkFrame` per frame; `art-spec.md`); `validateDeck` alone holds the JSON
itself under the game cap.

## Decisions recorded in this step

- The version field is `v: 2` (an integer, not a template version string); a deck has no `template`; the
  player branches on it. The id rule is v1's (`^[a-z][a-z0-9-]{0,39}$`); the converter keeps the id verbatim.
- Things are defined once per deck and PLACED per card (`put`), so one Coin is one thing however many are on
  screen, touch rules pair definitions, spawners copy one, and the on-screen cap counts placements.
- Counts are declared once per deck, kept in one store per run and travel by construction; a card's `reset`
  starts the named ones afresh; a thing's Counts tray lists the ids it shows.
- Paths and beats are deck-level lists of timestamps (a path's points are offsets from the thing's start), so
  any thing or spawner can reuse them and bricks can carry them.
- A drawing travels exactly as in v1: `photo:<id>` on the device, `photos/<user>/<sha256>.png` once screened
  (`drawingProblem` is the pixel test; the 64 by 64 cap is `@sap/shared`'s); pack art is `pack:<slot>`; a URL
  is relative and has no scheme.
- Lights live on the card and name a placed thing; the eight-light cap counts every placed copy.
- The effects and triggers are ONE list shared by touch rules and moments; `solid while lit`, `light`,
  `spawner`, `mode` and `best` are the seams for Glow Road (step 19), Modes (step 14) and progression (step 21).
- The tier is a field of the deck (`tier`, free by default); `validateDeck({tier})` refuses a deck above the
  account's; only cards and things lift in Studio.
- `@sap/deck` sits beside `@sap/templates` in the dependency graph (deck → shared only); zod stays out of the
  web app's main bundle (`@sap/deck/vocabulary` is the plain-TS door); nothing under `apps/*` imports it yet.

## What step 4 built: the runtime (`@sap/runtime`, `packages/runtime`)

Built on 2026-11-24 (box `e2runtm`; "Built despite a weak review, approved in the planning chat"). Runtime → deck
→ shared, never templates or engine. Browser code like `@sap/engine`; the simulation itself is plain TS and runs
under node (the harness). The game origin (`apps/games`) imports it beside the v1 engine.

| Module | What it is |
|---|---|
| `sim.ts` `Sim` | one run: `start()`, `input(e)` (queued for the next tick, stage units), `step()` (one tick of `1 / TICK_HZ`), `hash()` (the state after the tick), `snapshot()` (what the display draws), `inspect()` (a flat record: tick, card, hero, tallies), `drain()` (the tick's stickers: sound, score, over, card, say, music, verb, touch, moment, count, light: the event bus) |
| `physics.ts` | semi-implicit Euler, `CONTACT_PASSES` 4 and `JOINT_PASSES` 6 per tick (fixed), boxes and balls as axis-aligned boxes, balls against traced outlines (`body.outline`) as circles, ropes (a cap on the distance), pins (the distance), springs (`SPRING_K` 48, `SPRING_DAMP` 3) |
| `stickers.ts` | every word as numbers: `BODY_RULES`, `WEIGHT_MASS` / `WEIGHT_VERB`, `MOVE_RULES` / `PACE`, `VERB_RULES` (the impulse table), `FATE_RULES`, `ROLE_RULES`, the dials (`GRAVITY`, `SPEED_PACE`, `BOUNCE_LIFT`, `CHAOS_JITTER`), `RHYTHM_SECONDS`, `JOINT_LENGTH`, `POWER`, `TIMER_SECONDS`, `WINDOW_SECONDS`, `REACH_UNITS`, the juice constants, `SOUND_SLOTS`, `EFFECT_STATUS` / `TRIGGER_STATUS` (what runs now and what a later step finishes); `stickers.test.ts` asserts the tables cover the vocabulary |
| `random.ts` | `Random` (mulberry32 with readable state), `fnv`, `seedOf(deck, day?)`, `utcDay` |
| `load.ts` | `loadDeck(json, {tier?, url?})` → the deck, or a `DeckLoadError {issues, url}` (`validateDeck`: the caps at load) |
| `replay.ts` | `Replay {seed, ticks, log: [{tick, input}]}`, `replay(deck, run)` → the hash after every tick, `record(deck, seed, ticks, thumb)`, `Recorder` |
| `demo.ts` `Demo` | the preview's thumb: deterministic from its own stream, its inputs logged like a finger's |
| `input.ts` | the input layer, a COPY of `@sap/engine` `input.ts` (`PointerInput`; the rule and the numbers unchanged) |
| `render.ts` `Renderer` | the 2D display: `stageTransform` (the letterbox), interpolation by `alpha`, a stand-in per thing (the hero in lime), pictures for URL and screened art, the HUD, the card kinds' overlays, the hit record (`hitAt`, `all`) |
| `sounds.ts` `Sounds` | the sound slot per input and effect: a synth blip each until the packs (step 7) |
| `player.ts` `RuntimePlayer` | the canvas player behind the bridge: `sap:ready {needsVerticalInput: false}`, `sap:event first-frame`, `sap:score`, `sap:over {score, seconds}`, `sap:event card` and `music`; `start(mode)`, `pause`, `resume`, `restart`, `setMuted`, `setPace`, `hitTest`, `parts`, `inspect`, `replay`; the accumulator loop (`MAX_FRAME_MS` 100) |

### Decisions of step 4

- The tick: semi-implicit Euler at `TICK_HZ` 60 with a fixed count of contact and joint passes; a frame runs the
  ticks it covers (at most 100 ms of them) and the display interpolates by the accumulator's remainder; nothing
  in the simulation reads a clock (a `daily` deck's day is read once by the player at load).
- World units to pixels: `WORLD` 360 by 640 scaled by the smaller of `w / 360` and `h / 640`, centred (letterboxed
  in the sky's colour); the input layer's CSS pixels are converted to stage units before they reach the simulation
  or its log, so a replay is the same on every screen.
- A placement's `x, y` is the thing's top-left; a `still` box of size `huge` is a ground strip two screens wide
  and 40 high (the fixtures place one every 720); every other thing is its size word square (a `ball` a disc).
- A verb's impulse per Body, in world units a second: `jump` 560 up when grounded (0.1 s of coyote time; a
  `floats` body gets 45% of it, any time); `flap` 320 up, any time; `float` scales gravity by 0.25 while held and
  caps the fall at 80; `dash` 420 sideways for 0.2 s with gravity off; `duck` halves the height for 0.35 s (a tap)
  or while held; `steer` 240 times the drag's total over 80 units, or the tilt; `aim` holds the thing back along
  the pull (capped at 120 units, kept on screen) and launches it at the pull times the power (gentle 3, normal
  4.5, mighty 6) on release; `shoot` 520 forward (on an Aim card: fires the loaded shot); `grab` carries the
  touching thing (a tap toggles, a hold holds); `flip` turns the thing's gravity. A weight word scales a verb
  (feather 1.12, normal 1, heavy 0.88) and the push between two bodies (mass 0.5, 1, 2.5); a hero just hurt
  passes through what it hit (and everything but the ground) for 1 s.
- The Run card drives the hero along the scroll at the Speed pace (chill 120, normal 180, hectic 260; `speed`
  effects stack by 1.25 and 0.8); the world LAPS (the placements repeat every `screens` length, so a survive goal
  runs for ever and a collect goal stays reachable); a hero that falls off is hurt and dropped in again from the
  top; a scroll of `up` or `down` drives the hero's vertical speed and ignores gravity for it (jump does nothing
  there; steer and dash do).
- The Aim card: the hero (the `aim` thing) is the shot; two things a joint ties never collide (the ball passes its
  slingshot's fork) and the shot flies free of its joints; a shot ends at rest for 1.2 s, after 6 s, or off the
  world, then reloads at its placement with the joints tied again; the last shot without the goal met loses the
  card; a ball-shaped body that falls rolls (the wheel's friction) instead of stopping dead.
- The Ask card: tap style draws pills, jump style places platforms (pseudo-things `#answer`) the hero lands on; a
  right answer adds 1 to the count named `right` when the deck declares one, else to the score; a wrong one costs
  a life and crumbles its platform; the clock (calm 12 s, quick 6 s) answers wrong; `pass` right answers win, the
  questions running out loses. The Tell card turns pages by its choice pills; a `good` ending wins the card and
  `other` ends the game, 2.5 s after the page shows (a tap sooner). The Dress card's pick replaces the thing's look
  for the rest of the run and wins the card. The Beat card's notes approach a hit line over 2 s; the window is
  forgiving 0.18 s, normal 0.12, strict 0.07; a stray tap is a miss; misses at the card's number (3 by default)
  lose, every note resolved wins; a hold note takes a hold's start; lanes are equal slices of the width.
- Moments fire once per run unless `every` (a `start` or `time` moment with `every`: once per visit of the card);
  a `count` trigger fires when the value lands on or crosses `reaches`; `touch` fires when the pair starts
  touching (either order); `light` fires from the light model (a `light` effect); `best` never fires until step
  21 (`TRIGGER_STATUS`). Every effect kind runs in step 4 (`EFFECT_STATUS`): `solid while lit | dark` reads the
  light model, step 5 draws it and step 19 proves it; `light` keeps the lit flags and counts eight (the dimmest
  beyond are dropped: far before mid before near); `music` keeps the word and announces it (`sap:event music`),
  the loops come with step 7's packs; `mode` swaps a thing's trays on every live copy; `spawn` comes from the top,
  or at the touch when a touch fired it.
- Juice is built in: a landing squash of 0.16 s, a hit-stop of 0.12 s on `ouch` (the tick still counts), eight
  particles on a vanish (seeded from the spot and the tick, never the run's stream), a shake of 0.45 s on a loss,
  a sound slot per verb and per effect (`SOUND_SLOTS`, 14; a synth blip each until the pack sounds).
- Caps at run time: 60 live things per card (a spawner or a `spawn` that would exceed it waits; an Ask card's
  platforms do not count), a spawner's own `cap`, the eight brightest lights, `returns` after `RETURN_SECONDS` 5.
- A run is recorded as its seed and its input log (`Recorder`: stage units, one entry per input with its tick)
  and replayed by `replay()`; the player page exposes it with `debug=1` (`window.__sapReplay()`), no new bridge
  message: a challenge link or a ghost (later steps) carries the same object. The v2 golden replay is
  `packages/runtime/src/golden.json` (the eight fixtures, two seeds each, 900 ticks, a checkpoint every 30 ticks;
  `SAP_WRITE_GOLDEN_V2=1` rewrites it, never to make it pass).
- The v2 player is the SAME page, `/play/`, picking the runtime by `v: 2` (`isDeckJson`) on the URL route and on
  the inline route; the fixtures are served by the dev server alone at `/dev/decks/<name>.json`
  (`apps/games/vite.config.ts` `deckFixtures`, `apply: 'serve'`): no catalog entry, nothing deployed.
- The input layer is a copy of the v1 engine's (`packages/runtime/src/input.ts`), not a move to `@sap/shared`:
  the dependency direction forbids runtime → engine, and the v1 engine stays byte for byte until step 13; the
  two files are one rule and the same numbers (a hold after 350 ms, a drag after 12 px).
- A preview plays itself with `Demo` (its own stream from the seed), loops 1.5 s after its end and sends nothing;
  play mode is the thumb's and sends the score and the over. The seed is `deck.seed` (0 when absent) or, with
  `daily`, the UTC day hashed with the deck's id.

## What step 5 built: 2D lighting (`light.ts`, `lightpass.ts`)

Built on 2026-11-24 (box `e2light`; "Built despite a weak review, approved in the planning chat"). The light model
was step 4's (`card.lights`, lit flags, the eight counted, the `light` effect and trigger); step 5 draws it and
finishes it.

| Module | What it is |
|---|---|
| `light.ts` | the geometry, node-safe, shared by the simulation and the pass: `DARKNESS_AMBIENT`, `LIGHT_RGB`, `MAP_TINT`, `INTENSITY`, `HALO`, the beam (`BEAM_LENGTH`, `BEAM_SPREAD`, `BEAM_EDGE`, `BEAM_SOURCE`, `AHEAD_TILT`), `LIGHT_UP_REACH`, `SHONE_MIN`, `FLICKER`, the shadows (`SHADOW_DISCS`, `SHADOW_DEPTH`, `SHADOW_SOFT`); `aimPoint`, `shapeOf`, `falloff`, `shade`, `shinesOn`, `lightAt`, `discsOf` |
| `lightpass.ts` `LightPass` | the pass: `deckUsesLight`, `softwareRenderer`, the path chosen once at boot (`path`: webgl, 2d, none), `begin` / `halo` / `darkness` (and `draw`, all three), the GLSL strings `LIGHT_VERTEX` and `LIGHT_FRAGMENT`, the 2D painter, `ms` and `drawn` (the cost), `destroy` |
| `sim.ts` | the finger from the input log (`snapshot().finger`), copies made after the card began carry their lights, a rule's switch kept for them, Glow Road's shine (`shineTick`), the ranking, `snapshot().lights` and `darkness`, `inspect().litThings` and `darkness` |
| `render.ts` | the draw order: the sky, the halo, the things, the darkness, then the overlays and the HUD |
| `player.ts` | the `lightPath` option; `inspect()` adds `lightPath`, `lightMs`, `lightFrames`, `shadows` (the page's `__sapRuntime()` with `debug=1`); `destroy` releases the WebGL context |
| `apps/games/src/play.ts` | `light=2d` or `light=webgl` with `debug=1` forces a path for a proof |
| `@sap/deck` | a light may sit on a thing its card spawns; the lit fixture `glow-night` (Darkness dark at night: a warm glow on the hero, a lamp's cool beam on the finger, fireflies spawned with a lime light-up, a glow stone that wakes when the beam finds it; not in the v2 golden, proved by its own tests) |

### Decisions of step 5

- The Darkness word is the light map's floor: none 1 (no darkness layer: only the halos are drawn), dim 0.55, dark
  0.28, black 0.07; every light adds toward 1, and the map is laid over the world and the letterbox bars with
  `multiply`. The overlays, the say box, the pills and the HUD are drawn after it, fully lit.
- One falloff for every light, (1 - u²)² from the thing out to the reach (`REACH_UNITS` near 60, mid 120, far 220). A
  glow's radius is the reach plus half the thing; a light-up is half the thing's diagonal plus 0.4 of the reach, core
  1.35 (the thing shows fully); a beam is a cone of 40 degrees (half-angle 0.35 rad, its edge soft from 0.6 of it), 3
  times the reach long plus half the thing (a far beam crosses the screen: 680 units; 2.2 was tried and a stone 540
  units from its lamp stayed dark), its holder glowing at 0.3 of the reach.
- A beam's aim: `finger` is the input log's last spot (a tap, a hold, a drag; a tilt leaves it), in stage units plus the
  camera, kept when the finger lifts, `ahead` before the first touch; `hero` points at the hero (ahead when the beam is
  on the hero); `ahead` (also an absent aim) is the way the thing faces tilted 0.45 rad toward its gravity, a headlamp.
  The finger's reach is the beam's length. The finger lives in the simulation (deterministic, so a replay draws the
  same beam) and is not hashed.
- Colours white, warm, cool, lime, pink; the map mixes a colour halfway to white (`MAP_TINT` 0.5), so a pink lamp
  still shows the scene; the halo adds the full colour times 0.34 (glow), 0.2 (beam), 0.55 (light-up). A warm light
  flickers by 6% from the tick and the body id, in the drawing only.
- The halo is light in the air: added after the sky and BEFORE the things, so it shows around a thing and never on it
  (the hero stays lime under a warm glow), and the darkness, laid after the things, dims it with them. Tried and
  dropped: the halo over everything (it washed the lime hero and the fireflies yellow) and a halo with a hole in the
  middle (a dark rim around every lit thing).
- Glow Road's seam is in the simulation: a light-up is lit while a lit, counted glow or beam has a strength of at
  least 0.1 (`SHONE_MIN`) at its centre or near an edge (`shinesOn`, the same `falloff` the pass draws), whatever its
  switch; `solid while lit | dark` and the `light` trigger read it, and the `light` sticker fires when it changes.
  Light-ups do not light each other. No linger: "platforms fade when you look away" and the battery are step 19's.
- Copies made after a card began (spawned, returned, the next lap of a Run card, a reloaded shot) carry their thing's
  lights on that card, switched as the last `light` effect left the thing. `validateDeck` lets a light sit on a thing
  the card spawns (a spawner's, or a rule card's `spawn`) and counts only the placed copies against eight; at run time
  the eight counted are the glows and beams first (a light-up is lit by them), then far before mid before near, then
  the order they came; a light that goes frees its place.
- WebGL: ONE draw (a full-screen triangle) on an offscreen canvas of half the canvas's CSS pixels, the map's rows on
  top, a gap of two rows, the halo's rows under; GLSL ES 1.0, `highp` where the GPU has it, every position in map
  heights (safe in `mediump`), a 1/255 dither on the map; at most eight lights and eight shadow discs as uniform
  arrays; the halo (only inside the lights' box) and the map drawn up by two `drawImage`s with bilinear smoothing, in
  the same task as the draw (`preserveDrawingBuffer` false).
- The path is chosen once at boot: none for a deck without a light or a darkness (no context is made), WebGL on a GPU,
  the 2D path where WebGL is missing, fails to compile or is drawn by the CPU (SwiftShader, llvmpipe: measured about
  nine times dearer than the 2D path there); a lost context hands over to the 2D path for good. The canvas and its
  context belong to the renderer: kept across restarts, released with `WEBGL_lose_context` when the player goes.
- The 2D fallback looks close: the same map, halo, numbers and composites, radial gradients of eleven stops, the
  beam's soft edge in five nested cones (a faint step at its edge), the Studio shadows hard-edged (a canvas blur cost
  more than the whole pass where the 2D path runs: 45 against 20 ms a frame at 4x on the software shell).
- Soft shadows (the Studio tier, `CAPS.studio.softShadows`), cheap ones: at most eight blockers a frame, each a disc
  (every thing is square): solid, non-ghost things near a light, never the ground strip, a light-up or the light's own
  thing; a pixel is shaded where the ray from the light passes within the disc, with a penumbra of 0.3 of its radius
  plus 0.12 of the distance behind it, at most 0.82 deep. Glows and beams cast them, light-ups do not, the halo is not
  shadowed.
- The CSP: the shaders are GLSL strings that WebGL compiles (a CSP governs scripts, not shader compilation); nothing
  evaluates code, starts a worker or writes an inline style (`lightpass.test.ts` reads the files for them);
  `apps/games/src/csp.ts` is unchanged (`script-src 'self'`, `worker-src 'none'`, `style-src 'self'`).
- Determinism: the pass reads the snapshot and nothing else (a test draws every frame on both paths and the hashes stay
  the same); the v2 golden (`golden.json`) and the v1 golden are byte-identical: none of the eight fixtures has a
  light-up, a spawned light or a lap light.
- The budget: the light pass at most 2 ms of the main thread a frame on the path a phone takes, at 390 by 844,
  deviceScaleFactor 2, eight lights, Darkness black, 4x CPU throttling. Measured in the headless shell on this PC's GPU
  (`--enable-gpu --use-angle=d3d11`): WebGL 0.73 ms a frame (0.71 with the Studio shadows), the 2D fallback 2.2 ms
  (3.3 with shadows); at 1x 0.10 / 0.20 and 0.37 / 0.42 ms; 60 fps throughout. On the shell's default software GPU
  (SwiftShader, where every e2e runs) one full-screen composite alone costs about 7 ms at 1x: the 2D path 19.9 ms at 4x
  (3.8 at 1x), a forced WebGL 41 ms. `__sapRuntime().lightMs` is the pass's average over about thirty frames.

## What step 6 built: the art spec in the checker (`@sap/deck/art`, `@sap/deck/atlas`)

Built on 2026-11-24 (box `e2artsp`). The rules, the numbers, the measured margins, where each rule runs and the
prompt rules for step 8 are `art-spec.md`; this is the code's record.

| Module | What it is |
|---|---|
| `art/spec.ts` | the slot kinds and their fixed frame sizes (`ART_SLOTS`: hero and enemy 256, prop, tile and fx 128, ui 64, layer 512 by 1024), `slotKindOf`, the atlas sides and caps, the palette size, sounds, the license tags, `ART_CAPS`, `bytesWords`/`overWords` |
| `art/image.ts` | `measureArt` and `bakedLight`: the heuristic on raw RGBA (soft pairs, flat tones, fading and dark see-through pixels, the diagonal rims' dark shares, the light trend reported), `LIGHT_RULES`, `LIGHT_PROBLEM_WORDS` |
| `art/frame.ts` | `checkFrame(image, kind, {bytes?, palette?})`: every rule on one frame with a code and words; `offPaletteShare`, `cutFrame`, `isClear` |
| `art/png.ts` | `decodePng` (any 8-bit non-interlaced PNG through the platform's `DecompressionStream`, a bomb stopped at the header's size) and `encodePng` |
| `art/weight.ts` | `checkDeckWeight` (JSON + pack + own pictures, 6 MB; a part it cannot weigh is an issue), `deckArtRefs`, `deckPictureRefs`; `validateDeck({weights})` applies it |
| `art/prompt.ts` | `SHEET_STYLE`, `SHEET_NEGATIVE`, `keyColourFor`, `sheetPrompt`: what every step 8 sheet prompt carries |
| `atlas.ts` | the atlas manifest (`AtlasManifestSchema`, zod): palette, lossless WebP atlases with their bytes, slots with frames on their kind's grid, sounds, a license and source on every asset; `validateAtlasManifest`, `packWeight` (1.5 MB), `packSlotIds` (for `validateDeck({packSlots})`), `checkAtlasFiles` (the files' bytes and pixels, every frame through `checkFrame` with the palette, art no frame claims) |
| `apps/api` `photoCheck.ts` | `?slot=<kind>` (`UPLOAD_SLOT_KINDS`: every kind but `layer`): a v2 asset passes `checkFrame` after the caller and before the screening (422 `art`); without a slot nothing changed |

`@sap/deck/art` is a second zod-free door of the package (beside `/vocabulary`): the server function and node scripts
import it without zod; the full `@sap/deck` re-exports it (tree-shaken where unused). The atlas manifest is its own
entry, `@sap/deck/atlas` (zod), NOT re-exported by the index: its schemas are built when the module loads, so the
game origin's player (which imports the full `@sap/deck`) would otherwise carry them. Tests: `art/*.test.ts` (the heuristic on
synthetic flat, cel, gradient-lit, banded, glowing, soft-, hard- and contact-shadowed sprites at 64 to 256 px; the PNG
reader; every frame rule; the slot table; the weight; the prompt) and `art/library.test.ts` (the 136 library pictures
rasterized by the headless shell, and the drawings, all passing), `atlas.test.ts`, and the slot path in
`apps/api/src/photoCheck.test.ts`.
