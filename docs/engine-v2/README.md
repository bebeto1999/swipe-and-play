# Engine v2: one runtime, two editors

The architecture record of v2.0 "Engine: Lite + Studio" (board box `e2onert`, written in v2.0 step 3 on
2026-11-24). It fixes the data model (Game JSON v2, `@sap/deck`), what the runtime of step 4 must implement,
how Lite's templates and the converter map onto it, and the migration path. The design intent is the owner's
canvas (`design-canvas.md`); the boxes say what each feature does. When this file and a later step disagree,
the later step records the difference in HANDOFF.md "Decisions to keep" and here. The five proven loops of step 10 (the
runtime's acceptance test), Glow Road beside them (step 19, the original) and the owner's ten-second feel check of them:
[`loops.md`](loops.md).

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
| Moments | `{when: <trigger>, then: <effect>, every?}`: rule cards on the timeline. Triggers: start, time, count reaches, touch (a pair), light (lit or dark), best, break (step 10b), miss (step 12: "you miss 3" on a Beat or an Ask card). Effects: count ±n, ouch, bounce, carry, open, say, go (a card), win, lose, solid (while lit or dark: Glow Road), light on/off/toggle, speed, sky, music, slowmo, spawn, spawner on/off, mode | `card.moments` |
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
`@sap/deck/fixtures/<name>.json`), `convert/` (since step 13 the converter, its own entry `@sap/deck/convert`: "What step 13 built"). Since step 11, `trays.ts` (zod-free, also
`@sap/deck/trays`): the six trays' feel words, what fits what, the Control swap and a thing's reading ("What step 11 built"). Since step 12,
`cards.ts` (zod-free, also `@sap/deck/cards`): the cards' and moments' feel words, the rule cards' fixed list and fits, the reading of a
moment, a card and a deck, and the deck's edits under its caps ("What step 12 built").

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

Since v2.0 step 28 ("What step 28 built") this is how Lite is built: a Lite game is a Studio draft, and Lite's three questions
write the hero's picture, the card kind (a starter swap), the dials, the pack and the title; the form above (the v1 manifest's
parts) stays the v1 games' editor, which the converter still reads.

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
Built in step 13 ("What step 13 built": the table as built, every choice, the diff per game): the retirement is a switch, OFF.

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

## What step 7 built: the asset packs (`@sap/packs`, `packages/packs`; `@sap/deck/art` `packs.ts`)

Built on 2026-11-24 (box `e2asset`). A pack is one theme, one palette and a FIXED manifest: `pack:hero` with the poses
`idle`, `move`, `jump`, `hurt`; `enemy-1`, `enemy-2`, `enemy-3`; `tile`, `tile-2`; `prop-1`, `prop-2`, `prop-3`; `fx` (a puff
in four frames); `ui-heart`, `ui-star`; `layer-far`, `layer-mid`, `layer-near`; the sounds `jump`, `pickup`, `hurt`, `pop`,
`win`, `lose` and the music `loop` (`PACK_SLOTS`, `PACK_SOUNDS`, `PACK_LOOP`, `packIssues`). The eight library looks are
the first eight packs (`neon`, `desert`, `night-city`, `beach`, `ice`, `candy`, `ember`, `jungle`, 131 to 144 KB each),
served by the feed origin at `/packs/<id>/pack.json` with the atlases and sounds beside it and the browse index at
`/packs/packs.json` (CORS and caching as `/library/*`: `SHARED_DATA_PATHS`). Every first-party deck wears one pack; the
fixtures wear `jungle`, `neon` and `beach`.

| Module | What it is |
|---|---|
| `@sap/deck/atlas` | a frame gains an optional `top`, its first row with art (a layer: the rows above are see-through; `checkAtlasFiles` refuses art above it) |
| `@sap/deck/art` `packs.ts` | plain data, no zod: the fixed manifest (`PACK_SLOTS`, `HERO_POSES`, `PACK_SOUNDS`, `PACK_LOOP`, `packIssues`), the manifest as data (`PackManifestData`, `isPackManifestData`: the player's shape check), `packFrame` (a slot's frame by pose, falling back to its first), the browse model (`PackIndex`, `packIndex(manifests)`, `slotChoices(index, kind, {pack, matchPack, uploads})`, `uploadChoice`), the paths (`PACKS_PATH`, `packManifestUrl`, `PACK_INDEX_URL`) |
| `packs/frames.ts` | how a look becomes frames: each slot's library drawing nested at its slot's size filling 84 to 92 percent of the frame (the art spec's margin); the hero's poses as transforms of the one runner (a lean, a stretch up, a tilt back); the boss the quiz host mirrored; the tiles as windows of the ground strip and the wall; the extra `hero-2` (the look's other character, a Dress card's second look) |
| `packs/draw.ts` | what the library never drew: the puff (four frames), the heart and the star, the three layers per look (hills, skylines, mountains, pines, trees, palms, cacti, posts, bushes, lollipops, flames, waves, umbrellas, mounds, spires; periodic in 512, nothing crossing an edge; the ground line at layer y 960) |
| `packs/shell.ts` | the headless shell as a rasterizer (the same Chromium that draws the library) and the contact sheets' screenshotter |
| `packs/pixels.ts` | `hardenAlpha` (every see-through pixel off the one-pixel rim goes: the auras), `flatColours`, `paletteFor` (the look's eleven, then the biggest blends, 32 at most), `quantize` (every opaque pixel to the nearest palette colour) |
| `packs/atlas.ts` | the layout: one atlas per cell size (`things-256`, `props-128` for props, tiles and fx, `ui-64`, `layers-512`), a square-ish grid with power-of-two sides |
| `packs/webp.ts` | lossless WebP through ffmpeg-static's libwebp, encoded from and decoded to raw RGBA (the checks read the pixels that ship) |
| `packs/sounds.ts` | the six sounds from the library's gestures in the look's sound look (`SOUND_LOOK_OF`), the loop a seeded pentatonic phrase of exactly four seconds in the same style; 16 kHz 8-bit WAV |
| `packs/build.ts` | `buildPack(look, shell)`: render, harden, palette, quantize, lay, encode, manifest (`own` on every asset, the source named), then `validateAtlasManifest`, `packIssues`, `checkAtlasFiles` on the decoded WebP: an issue is a throw, never a file |
| `packs/disk.ts`, `cli.ts` | `npm run packs [-- --only <id> --sheets <dir>]` writes `apps/web/public/packs`; `npm run packs:check` checks what is on disk (manifests, files, every frame, the weight, the index), not a byte compare with a rebuild |
| `@sap/runtime` `render.ts` | `PackArt {manifest, base}`: the atlases loaded once (`packState`: none, loading, ready, failed), a `pack:` ref drawn from its frame's source rectangle, the hero's pose from its state (`poseOf`: hurt while safe, jump in the air, `move`/`idle` alternating every `WALK_TICKS` 8 at speed), a tile repeated across a ground strip (the tiles in view only), the layers at `LAYER_PARALLAX` 0.15 / 0.35 / 0.6 of the camera over the runtime's own sky (the stand-in hills go), each drawn from its `top` row, the puff for the particles by age, the heart for the lives |
| `@sap/runtime` `sounds.ts` | a `SoundBank`: the pack's files fetched and decoded after the first play start, played in place of the blips (`BANK_GAIN`), the loop under play (`music(on)`, `LOOP_GAIN`; off at the end and while muted) |
| `apps/games` `play.ts`, `vite.config.ts` | `loadPack` (the manifest beside the deck's origin, shape-checked; a failure is a warning and the stand-ins); `__sapRuntime()` adds `pack`, `packArt`, `packSounds`, `music`; the dev server answers `/packs/*` from the web app's folder for the fixtures |

### Decisions of step 7

- Packs live in `packages/packs` (node; packs → deck → shared, plus `@sap/assets` for the library's looks and
  drawings, never engine or templates directly) and are written into `apps/web/public/packs/<id>/`, served like the
  library with its CORS; R2 is a later step (the media manifest and `media:upload` would need the packs' keys).
- The fixed manifest is the required list; a pack may carry more slots (`hero-2`), never fewer. The slot ids are the
  contract every deck is written against.
- A library look becomes a pack by rendering its SVGs in the headless shell at the slot sizes with the art spec's
  margin; the translucent auras are DROPPED (hard alpha: a see-through pixel off the rim goes), not kept as FX; the
  palette is the look's eleven colours plus the blends its overlays make, and every opaque pixel is snapped to it.
- The hero's four poses are transforms of the one library drawing until step 8's sheets draw real poses; the
  library has three characters per look, so the boss (`enemy-3`) is the quiz host mirrored and `hero-2` the tap-timing
  hero: the same character twice in some looks, which step 8 replaces.
- The sky stays the runtime's (time of day keeps working); a pack's layers are see-through scenery over it, scrolling
  at 0.15, 0.35 and 0.6 of the camera.
- The runtime draws an atlas frame with one `drawImage` from a source rectangle; the pose is read from the body's
  state on the display side only, so the v2 golden is untouched (art never moves anything).
- The cost of the layers is paid once in the builder, not every frame: three full 512 by 1024 layers blitted twice
  each at the Pixel 7's 2.6 device pixels dropped the headless shell's CPU canvas from 60 to 27 frames a second (a
  40 ms finger tap then arrived as a hold: the Run fixture's tap test failed), so the builder writes each layer's first
  row with art into the manifest (`top`, checked against the pixels) and the runtime draws from there (about a quarter
  of the rows) and skips a ground strip's tiles outside the camera: 60 frames a second again with the pack.
- The six pack sounds fill the runtime's slots of the same name; the other eight slots keep their synth blips. The
  loop plays from the play start to the end of the run, pauses with the context, never in a preview; `music` effects
  still only announce (one loop per pack).
- "Match my pack" (on by default) keeps the choices of a slot kind to the deck's pack; off, every pack's follow,
  the deck's first; a creator's checked upload (`?slot=<kind>`) lands as a one-frame entry of its kind under the
  `creator` license (the spec's tag for a creator's own upload) and its key goes in `look.art` in place of
  `pack:<slot>`.
- `packs:check` checks the artifacts on disk, not a byte compare with a rebuild: the shell's rasterization may drift
  by a pixel across Chromium versions while every check stays exact. ffmpeg's libwebp has no `exact` flag, so the
  colour UNDER a fully clear pixel may change in the file; nothing reads it (the tests compare visible pixels).

## What step 8 built: the beta asset pipeline (`@sap/packs` sheets; `packages/packs/sheets/`)

Built on 2026-11-25 (box `e2pipe0`). A sheet in, frames out, through step 7's own path: ten generated packs (`reef`,
`moon-camp`, `sunny-farm`, `creaky-manor`, `fern-valley`, `sky-islands`, `hill-road`, `stone-keep`, `bug-garden`,
`snack-kitchen`; 158 to 183 KB each, 1.75 MB in all) beside the eight library packs, which did not change by a byte.
The Aim fixture wears `stone-keep`; the v2 golden is unchanged. The rules and what the sheets taught are
`art-spec.md` "The sheets (step 8)".

| Module | What it is |
|---|---|
| `@sap/deck/art` `prompt.ts` | `kind: 'mixed'` (`MIXED_VIEW`), `SHEET_GRID_WORDS`, `reference` (`SHEET_REFERENCE_WORDS`), `sheetPromptText` (the prompt then "Do not draw:" for a model without a negative field) |
| `@sap/deck/atlas` | `LICENSED_SOURCE_PATTERN`: a CC0 or CC BY source starts with its https page; the license line the page gives may follow |
| `packs/recipe.ts` | a generated pack's `recipe.json` (theme, the prompt's palette, every sheet's sixteen cells as slot and pose, scenery or skip, the layers, the sounds) and `sources.json` (per sheet: the prompt word for word, model, seed, reference, resolution, quality, credits, date, job, URL, the PNG's sha256, the provider's line); `recipePrompt`, `recipeIssues`, `recipeDirs`, `recipeTheme` |
| `packs/sheetcut.ts` | `measureKey` (the ring's median, or alpha when the ring is see-through), `keyMask`, `pieces`, `cutSheet` (pieces to the cell their centre is in; specks and drawn grid lines dropped), `cutCell` (+ `cleanSpill`), `scaleArea` (premultiplied area averaging, down only), `fitFrame`, `stretchFrame`, `mirror`, `over`, `extractPalette` (median cut, near colours folded), `despeckle` |
| `packs/fromSheets.ts` | `buildSheetPack(dir, shell)`: cut every sheet, one scale per slot, tiles stretched, the layers laid from the scenery (`layerFrom`, `LAYER_BASE`), the palette (`SHEET_PALETTE_MAX` 32, `SHEET_PALETTE_MERGE` 16), finish and `checkFrame` every frame, the fallbacks (hero poses: step 7's transforms of the idle frame; puff, heart, star: `draw.ts` in the pack's colours, `own`), sounds (synth by the recipe, CC0 where it names a file), then `assemblePack`; `CellReport` per cell |
| `packs/cc0.ts` | `packages/packs/cc0/<library>/` files as downloaded and `cc0/sources.json` (page, license line, archive, date); `cc0Sound` converts to the packs' WAV (16 kHz mono 8-bit, 3 s a sound, 25 s the loop) |
| `packs/build.ts` | `assemblePack` (shared by the looks and the sheets: atlases, manifest with each slot's license and source, `checkBuiltPack`); `BuiltPack.theme` |
| `packs/webp.ts` | `decodeImage` (a provider's PNG or WebP of any size), `encodePngFile`, `soundToWav`; `fixRiff` and `riffIssue`: ffmpeg's webp muxer, writing to a pipe, left the RIFF size 0 and four stray bytes in any file over its 32 KB buffer (two generated atlases; Chromium refused them, ffmpeg read them), so `encodeWebp` mends the framing and `checkBuiltPack` (so `packs:check`) names a broken one |
| `packs/cli.ts` | `npm run packs` builds the looks and every recipe folder; `--from-sheets <dir>` the sheets alone; `--prompt <dir> <file>` prints a sheet's prompt; `--sheets <dir>` contact sheets with every cell's fate |
| `packages/packs/sheets/` | ten recipe folders (`anchor.webp` 2048, `rest.webp` 1024: the provider's PNGs stored as lossless WebP, every visible pixel identical), `loops/` (two hero sheets for step 10 and Glow Road's key art for step 19, not wired in), `tests/` (the SVG sticker) |

Tests: `sheetcut.test.ts` (11: synthetic sheets on a key colour and on alpha, specks, a drawn grid line, a piece over a
cell's line, the spill, area averaging, never up, the palette, the despeckle, the layers), `fromSheets.test.ts` (4: a
synthetic pack end to end in the shell with a missing pose, the own fallbacks, a CC0 sound, the disk check, a
mismatched prompt refused), `sheets.test.ts` (3: every saved recipe, sheet and CC0 file on disk), `prompt.test.ts` +1,
`atlas.test.ts` (the source line), `fixtures-packs.test.ts` (the eighteen packs), `webp.test.ts` (2: the framing of a file
over 32 KB, a broken one mended), e2e `runtime.spec` +2 (the Aim fixture on `stone-keep`: atlases from the origin, its
CC0 sounds decoded; every atlas of every pack in the index decodes in the browser at its stated size).

### Decisions of step 8

- The model is Higgsfield's `gpt_image_2_6` at `medium` quality: an anchor sheet at 2k (2048: 512-pixel cells, enough
  for a 256 hero at the margin without scaling up) for 1.75 credits, the rest sheet at 1k (256 cells, for the 128 and
  64 slots) for 1, with the anchor's job as the reference image. It takes no seed: consistency comes from the
  reference and the fixed style string (`sources.json` says "none"). No other model was tried: the first sheet passed.
- A pack is two sheets: the anchor holds its identity (the hero's four poses as four cells, three enemies, `hero-2`,
  three props, two tiles, three scenery pieces), judged on a contact sheet before its rest sheet (the puff's four
  frames, heart, star, and extras: `ui-coin`, `ui-key`, `prop-4..6`, `tile-3`, `fx-hit` in four frames). 2.75 credits
  a pack; a pack whose anchor failed twice would have been dropped (none was).
- The palette is measured from the art (median cut, at most 32, near colours folded), not imposed: the prompt's
  palette steers the model, the measured one keeps its colours exact enough that every flat patch snaps true.
- Refused cells: an extra slot's refused frame is left out (marked `skip` in the recipe with the reason once looked
  at); a required slot falls back (hero poses to step 7's transforms of the idle frame, the puff, heart and star to
  `draw.ts` in the pack's colours under `own`); anything else stops the pack. No fallback was needed in the ten.
- The layers are composed by the builder from scenery cells, not generated whole: a generated wide scene does not
  repeat sideways; copies standing on base lines do, by construction.
- CC0: OpenGameArt's "512 Sound Effects (8-bit style)" by Juhani Junkala (CC0, the page and the pack's own INFO.txt say
  so), 22 files kept as downloaded in `packages/packs/cc0/junkala-512/`, give four packs (`moon-camp`, `hill-road`,
  `stone-keep`, `snack-kitchen`) their six sounds; the other six keep the synth in a sound look each. Kenney's site
  refused a plain download (403), so none of its packs. No CC0 images: the libraries' particles are soft glows the art
  spec refuses and their tiles and icons carry another style; the 1-credit rest sheet draws them in the pack's style.
  The loop stays the four-second synth: CC0 tracks are minutes long with unknown loop points.
- A pack's atlases are proved in the browser too (e2e: every atlas of `packs.json` loads as an image of its size):
  the node checks decode with ffmpeg, which read the two atlases with a broken RIFF size that Chromium refused.
- The sheets are stored as lossless WebP (every visible pixel the PNG's; the PNG's sha256 in `sources.json`): 19 MB for
  the twenty, against 47 MB as PNG. The packs rebuild byte for byte from them.

## What step 10a built: the one-tap flyer and the neon rhythm runner (`fixtures/loops/`, the loops' seams)

Built on 2026-11-25 (box `e2five0`, part 1 of 3; parts 10b and 10c follow). Two of the five proven loops as decks written by
hand in JSON v2 (Studio, step 14, will open them as they are), beside the fixtures in `packages/deck/fixtures/loops/`,
served in dev only at `/dev/decks/loops/<name>.json` (`apps/games/vite.config.ts` `deckFixtures`), never in the catalog
until step 20. The v2 golden is unchanged: every seam is new data, and the eight fixtures replay as before.

| Deck | Loop | Pack | Twist |
|---|---|---|---|
| `puff-flyer.json` "Puff Flyer" (`loop-puff-flyer`) | one-tap flyer: a songbird flaps between plank towers for golden feathers | `puff-sky` (Sky Islands with the songbird of `sheets/loops/heroes-a.webp` cells 1 to 4 as its hero) | the Darkness dial rises with the score (5 feathers: dusk, dim, the songbird's warm far glow on; 12: night, dark; 25: black); the feathers light up in its glow |
| `neon-rhythm-run.json` "Neon Rhythm Run" (`loop-neon-rhythm-run`) | rhythm runner: a cube at one speed jumps spikes and lands on block rows, 32 s to the end | `neon-pulse` (Neon with the rhythm cube, cells 13 to 16, and a drawn spike) | the level is a recorded beat (`neon-rhythm-run.recording.json` through `beatFromTaps`); the music starts again with every attempt, in step with it |

| Seam | Where | What |
|---|---|---|
| `begin: now \| tap` | card (`BEGIN_WORDS`) | `tap`: the card holds still until the first input, which starts its clock and is played (the flyer's get-ready hover; the display bobs the hero and says "Tap to start") |
| `retry: true` | card | a loss crashes for `RETRY_SECONDS` 0.5 (the world holds, the hero bursts, `lose`, `sap:event retry`) and starts the card again: the counts as the card began, its once-per-run moments ready again, `attempt` + 1 ("Attempt N" in the card's paper) |
| `darkness` effect | `EFFECT_KINDS` | the card's Darkness dial for the rest of the visit; `deckUsesLight` counts a deck with one |
| `progress` count role | `COUNT_ROLES` | the card's clock as the percent of its survive goal (else its limit) done, the bar across the top; without a `score` count it is the score (`sap:score`, `sap:over`) |
| `face: top \| side \| bottom` | touch rule (`FACE_WORDS`) | the rule counts only on that face of the other thing, read from where the two were at the tick's start (within `FACE_SLOP` 2: a thing resting on a row of blocks meets the next one's top, never a corner of its side) |
| hold → `jump` | `CONTROL_FITS.hold` | a held jump jumps at the hold's start and again on every landing until it ends |
| `look.spin: air` | look (`SPIN_WORDS`) | the picture makes one full turn over `AIR_TURN_SECONDS` 0.55 in the air, upright when it lands; the body stays a box (display only) |
| spawner `gap`, `gate` | spawner (`GAP_WORDS`) | a PAIR spawner: its thing as two columns (from a screen above the top, and to the world's foot) with one gap `GAP_HEROES` (tight 2.5, normal 3, wide 3.75) hero heights high, its centre from the run's stream inside `GAP_BAND` (0.23 to 0.70 of the height); the gate stands in it as tall as it; a column is drawn as its tile repeated from the gap edge, the top one flipped, under the ground |
| spawner `lane` | spawner | the beat's lane it takes (one recording lays two things) |
| a beat spawner LAYS on a Run card | `sim.ts` `layTick` | from the side ahead of a sideways Run card, each tap's copy is laid on the hero's track out of view (`LAY_MARGIN` 40) where the hero's centre will be a jump's top after the tap (`jumpApex`; without a jump verb: on the tap), moved by `at.x`, at the height `at.y`; a held tap lays a row as long as the hold; the beat starts again after `beatCycle` (its last tap and one mean step) |
| a side spawner's `at` | spawner | from right or left, `at.y` is the height in place of a random one |
| `beatFromTaps(id, taps, {grid})` | `@sap/deck` `beats.ts` | the reaction recorder's shape (step 17): sorted whole milliseconds, a bounce under `TAP_GAP_MIN_MS` 60 dropped, a press under `HOLD_MIN_MS` 120 a tap, snapped to the loop's grid KEEPING the recording's median lag (`gridLag`) |
| play again on a tap | `RuntimePlayer` `retryOnTap` | a page opened on its own (no host: the dev URL) plays a lost game again on a tap after `RETRY_GUARD_MS` 300, "Tap to play again" on the result; in the feed the host's end card does it |
| the loop on the card's clock | `Sounds` `musicClock`, `restartMusic` | a loop that starts late (decoding) starts at the card clock's point of itself; a new card or attempt starts it again |
| the flier's pose | `poseOf(b, tick, flier, waiting)` | a hero with `flap` wears `jump` going up, `move` coming down, and flaps while it waits; a crashed or lost hero wears `hurt` |
| derived packs | `@sap/packs` `derive.ts`, `sheets/<id>/derive.json` | slots beside a base pack on disk: cells of saved sheets anywhere under `sheets/` and shapes drawn here (`DRAWN_SHAPES`: `spike`); the base's frames and sounds kept pixel for pixel and byte for byte; the palette the base's widened by the new art's colours, 32 at most |

### Decisions of step 10a

- The feel numbers. Flyer: Speed normal (180 a second), Gravity normal (1400), the songbird `small` (40) and `feather` (a
  flap SETS the fall to 358 up: a kick, never a force; it rises 46 and the cycle is half a second; 0.8 s after a kick without
  another it is three heroes lower), the gap normal (3 heroes, 120), the towers `medium` (64) wide, pairs on a spawn rhythm
  of 1.4 to 1.8 s (a beat of 73 taps, mean 1.6), a feather a point, death on a tower and on the ground. Runner: Speed hectic
  (260), Gravity heavy (2200), the cube `small` and `feather` (a jump of 627: 89 high, 0.57 s in the air, 148 along), spikes
  `tiny` (24, ghosts: a jump on the beat clears one from 80 ms early to 120 ms late, the late side taking the tap's release
  lag; a `small` spike's window is about ±58 ms), blocks `small` (40) on the ground in rows (a press of 500 ms lays four),
  laid 24 units on (`at.x`), the level 32 s on the 120-a-minute loop.
- The beat is the jump: a laid copy waits where a jump made on its tap is at its top, so the player taps ON the music; the
  recording's taps carry the thumb's lag (a tap counts on release) and `beatFromTaps` keeps it when it snaps them to the grid.
- A held press keeps jumping (the hold starts after the input rule's 350 ms, so a quick tap stays the main gesture).
- Taps fire on release (the input rule: a tap counts when the finger lifts, so a swipe is never a flap or a jump); the
  owner's feel check judges the lag a press-to-flap would remove, which would need the rule changed.
- Death: the flyer's ends the game (the feed's end card; on its own page a tap plays again); the runner's card is `retry`
  (the level again in half a second, the progress its score, `sap:over` only when the level is done).
- Art without a credit: the songbird and the cube come from step 8's saved `heroes-a.webp` through derived packs (new ids;
  the base packs untouched, as the owner keeps the generated ones); the towers are Sky Islands' plank tile, the feather its
  golden feather, the floor its island block; the runner's blocks are Neon's grid tile, its floor Neon's wall, the spike drawn
  here (a flat pink triangle, one darker shade, the ink outline). The sounds are the base packs'.
- Measured (the proof script: the headless shell at 390 by 844, deviceScaleFactor 2, the in-page thumbs): 60 frames a second
  for both on the shell's software GPU (the light pass on its 2D path 0.94 ms a frame for the flyer in black darkness, 0.25
  for the runner); with the GPU flags the WebGL pass 0.08 ms, 0.45 at 4x CPU throttling, still 60 frames a second.

## What step 10b built: the hill driver and the slingshot wrecker (`fixtures/loops/`, the car, ropes, breaks)

Built on 2026-11-25 (box `e2five0`, part 2 of 3; 10c, the snake arena and the acceptance write-up, ticks step 10). Two
more of the five proven loops as decks in `packages/deck/fixtures/loops/`, served in dev at `/dev/decks/loops/<name>.json`,
never in the catalog until step 20. The v2 golden is unchanged (every seam is new data or a branch only the new data takes;
the three runtime fixes below touch nothing the eight fixtures use).

| Deck | Loop | Pack | Twist |
|---|---|---|---|
| `hilltop-buggy.json` "Hilltop Buggy" (`loop-hilltop-buggy`) | hill driver: a buggy on two sprung wheels over 48 screens of traced hills, the camera following; coins, fuel cans, a 12-second tank; a flip (the driver's head on the hills) or an empty tank ends the run; the metres are the score | `buggy-hills` (Hill Road with the buggy of `sheets/loops/heroes-a.webp` cells 5 and 8 as its hero, two repaints of cell 5, two drawn wheels, three drawn driver heads with hats) | the Garage: a Dress card with rows (Paint: Teal, Berry, Sunset; Wheels: Chunky, Star, Spokes; Hat: Cap, Crown, Helmet) and a "Drive!" pill; the style is the buggy's on the hill |
| `owlet-sling.json` "Owlet Sling" (`loop-owlet-sling`) | slingshot wrecker: three keeps (3, 4 and 5 shots) of stacked plank, ice and stone blocks with goblins on them; a pull from the sling with a dotted path; blocks and goblins break above an impact speed; clear every goblin | `owlet-keep` (Stone Keep with the owlet of cells 9, 10 and 12 as its hero and a drawn fork) | ropes in the level: a barrel hangs from a hook over a goblin on keeps two and three; a shot through the rope cuts it and the barrel drops; the owlet rolls on after it lands |

| Seam | Where | What |
|---|---|---|
| `drive` | `CONTROL_VERBS`, `CONTROL_FITS` tap and hold | the side of the screen is the pedal: the right half the gas, the left half the brake then reverse; a hold lasts while the finger is down, a tap is a 0.3 s burst; on a thing without wheels it pushes the thing |
| the car | `sim.ts` `buildCar`, `carDrive`, `carTick` | a hero that drives and each `rolls` thing a spring of the card joins it to (the next copy per spring): the body turns (`angle`, `omega`, a turning weight), each wheel on its line through the body, sprung along it with stops; the gas is a pull along the ground under a wheel that is down; in the air the pedals turn the whole car (the gas nose down, the brake back) and the wheels fly with it; the body meets the ground by a small circle (`hitR`) and takes no box contacts (`boxless`) |
| `camera: follow` | Run card (`CAMERA_WORDS`) | no pace: the hero moves by its controls; the camera follows it sideways at once and up and down eased; things fall off two screens under the camera; the display keeps the far layer alone, on the followed ground's line, and paints the letterbox under the world in soil |
| `distance` | `COUNT_ROLES` | the hero's furthest point from its start in metres (`UNITS_PER_METRE` 20); without a score or a progress count it is the score (the sticker reads "123 m") |
| traced grounds | `physics.ts` `lineSolid`, `sim.ts` `meets`, `outlineMeets`, `outlineReach` | a `body.outline` collides by its line (its box never does), a touch rule with it counts on the line, a Run card keeps it while any of it is ahead and lays the hero's parts (joined or riding) once; drawn as soil, a grass band and an ink edge |
| `breaks` | Body; `break` trigger (`TRIGGER_KINDS`) | a thing that breaks bursts when a contact closes faster than `BREAK_SPEED` for its weight (feather 170, normal 320, heavy 560 a second); the card's `break` moments fire per copy |
| ropes that cut | `sim.ts` `cutTick` | a rope of the level (neither end a controlled thing) is cut by a solid thing crossing it faster than `CUT_SPEED` 200; it stays cut for the visit; ropes and pins are drawn |
| the sling | Aim card | a shot a SPRING ties to a thing sits in it as in a sling until the pull (a rope still tethers, as `aim-knock`'s), held back `SLING_HOLD` 0.55 of the pull and never into the ground strip; the launch takes the whole pull; the band is drawn from the fork's prongs to a pouch; the dotted path steps as the simulation does |
| Dress rows | Dress card `label`, `more`, `confirm` | more things dressed on one card, a row each, every row starting on its first look; a chip picks; every input is the card's; the confirm pill ends it; the picks are the snapshot's `looks`, which the renderer now draws |
| riders | `with-you` | the offset is taken on the first move (it never was: a rider sat on the hero's centre); a car's rider turns with the car |
| recolour, drawn shapes | `@sap/packs` `derive.ts` (`recolour`), `draw.ts` (`DRAWN_SHAPES` with the palette's nearest colours) | a cell in another paint by hue; drawn wheels, driver heads and a fork |

### Decisions of step 10b

- Two pedals, not one hold: the right half of the screen is the gas and the left half the brake (then reverse), two hold
  zones of one `drive` verb, because the air needs both ways (the gas tips the car forward, the brake back) and the downhills
  need a brake; a tap is a 0.3 s burst of its side. A hold starts after the input rule's 350 ms (taps fire on release: the
  owner closed the question on 2026-11-25), so a press is the pedal a third of a second late; the burst covers short touches.
- The gas tips the car forward (nose down) in the air and the brake back, as the brief says (the original turns the other
  way). The car is one piece in the air; on the ground it is a body on two sprung wheels.
- The feel numbers. Top speed 340 a second (17 m/s, a screen a second); the gas 1000 a second squared (a 46-degree hill from
  a stop), the brake 1500, reverse to 130, a free roll losing 0.2% a tick and, past the top speed downhill, 2.5% of the
  excess; in the air 20 radians a second squared up to 6; the springs 520 and 26 per unit of the body's mass, 10 units of
  travel either way; the camera 110 from the left and 52% down; the tank 12 seconds, a can fills it; the lap 864 m with six
  cans at growing gaps (95 to 145 m) and none for 239 m round the lap's end. A thumb holding the gas with no hand in the air
  flips at 189 m (the first tall kicker); a steady hand drives the lap and runs dry at about 920 m.
- A flip is the driver's head on the hills: a touch rule of the rider (`with: hills, then: lose`) on the traced ground's
  line, no new word; the run ends (no `retry`), its metres the score.
- The hills are traced: two outlines of 24 screens and 241 points each, from two sines that grow, a slow climb and valley,
  nine kickers (smaller before 200 m) and three big jumps with a dip after them, generated once and kept as the deck's
  numbers (Studio edits points).
- The garage is a Dress card with rows and a confirm pill, so a play again is one tap ("Drive!"); the card shows the car
  itself on a floor, every row on its first look.
- Aim with a horizontal pull: a pull starts as a horizontal drag (the input rule's claim: the first 12 px more sideways than
  up or down, else the touch is the feed's), then the finger's whole offset from where the claim started is the pull, as step
  4 built the aim; a vertical swipe never reaches the game (`runtime.spec`). The sling stands on a two-block plinth so a pull
  back and down still leaves from above the ground; `mighty` power (720 a second at a full pull) reaches the far keep.
- The stacks are plain `falls` boxes: under the four contact passes they stand still until hit (asserted: 300 ticks, no block
  moves), so no sleep state was added.
- Breaking is by the contact's closing speed and the thing's weight (no hit points); the score is the `break` moments' (a
  goblin 10, a stone 2, a plank or an ice block 1). A rope is cut by speed and a crossing, never by a touch on its ends.
- Three runtime fixes the new decks needed, none in a fixture's path: a traced ground's line never collided (its owner's
  `collides` is false); a `with-you` thing never took its offset; the renderer never drew a Dress pick. Also: a card's outlines
  go with its bodies.
- Sounds: the throttle and the launch play the pack's jump, a break and a cut its pop, a crash its hurt and lose, a cleared keep
  its win (the aim verb's slot moved from the blip `launch` to `jump`: sounds are not in the replay's hash).
- Art without a credit: the buggy and the owlet from step 8's `heroes-a.webp`; the Berry and Sunset paints are cell 5
  recoloured by hue (the 32-colour cap gives a raspberry and an orange); the Chunky wheel is Hill Road's tyre; the Star and
  Spokes wheels, the three driver heads and the fork are drawn by `@sap/packs` in the base palette's nearest colours.
- Measured (the proof script, the headless shell at 390 by 844, 2x): 60 frames a second for the buggy, 59.8 for the sling
  (the flyer 60 and the runner 60.1 in the same run); neither new deck has lights or darkness, so its light pass is `none`.

## What step 10c built: the snake arena, two fixes to 10b's games, the acceptance write-up (`fixtures/loops/`, snakes, frames)

Built on 2026-11-25 (box `e2five0`, part 3 of 3; it ticks step 10). The fifth proven loop as a deck in
`packages/deck/fixtures/loops/`, served in dev at `/dev/decks/loops/glow-snake-arena.json`, never in the catalog until
step 20; two fixes the driving chat asked for after 10b's screenshots; and the acceptance write-up over all five games,
**[`loops.md`](loops.md)** (each game's loop, twist, feel numbers, controls, what the owner's ten-second feel check looks
for, the open feel questions, and how to run the check). The v2 golden is unchanged (every seam is new data or a branch
only the new data takes; the eight fixtures replay as before).

| Deck | Loop | Pack | Twist |
|---|---|---|---|
| `glow-snake-arena.json` "Glow Snake Arena" (`loop-glow-snake-arena`) | snake arena against bots: a snake on a dark followed arena two screens each way, 44 glow berries laid by hand (each back 5 s after it is eaten), eight bot snakes (four Blue Coils, four Ember Coils) from two `anywhere` spawners; a head on another snake's body ends that snake and leaves its length as berries; the score is the length; it waits for the first touch | `glow-coils` (Moon Camp with the hero snake's head, open-mouthed head and segment, the blue and orange rivals' heads and segments from `sheets/loops/heroes-b.webp` cells 1, 2, 3, 5 to 8, and a drawn berry) | light trails: each snake's glow is three glows (its head, its body's middle, its trail) within the eight, the hero's first and then the nearest; a fading streak of its light's colour behind its tail, drawn over the darkness |

| Seam | Where | What |
|---|---|---|
| `slithers` | Body (`BODY_KINDS`) | a snake: its own tick moves it (no forces, no box contacts) at `SLITHER_SPEED_SHARE` 0.75 of the Speed dial's pace along its heading (`angle`), turning at `SLITHER_TURN` 4.2 rad/s at a full steer; its body is laid along its head's path (a point every `SEGMENT_SPACING` 0.3 of its size), as many segments as the first count it carries (the hero's: the count; any other copy keeps its own, started at the count's start), then `TRAIL_POINTS` 12 more for the light trail; a snake that does not break turns back from the arena's edge |
| a snake's steer and boost | `steer` (hdrag), `dash` (hold) on a snake | the drag's sideways distance over `STEER_PX` 80 is the share of a full turn, kept while the finger stays (lifted: straight); a held dash is a boost, `BOOST` 1.8 times as fast, shedding a length every `SHED_SECONDS` 0.25 (a copy of its `drops` at the tail) while it is longer than its count's start |
| a snake's own length | `count` effect | a count effect whose `self` is a snake that is not the hero, on the count it carries, changes its own copy (never the store: the bots grow, the score is the hero's) |
| snakes meet | `sim.ts` `snakeHits`, `snakeBreak` | a snake that `breaks` breaks when its head (a circle of `HEAD_HIT` 0.36 of its size) meets another snake's body (never its own; two heads meet each other's first segments a tick later, so both go) or the arena's wall; it bursts, its `break` moments fire, its `drops` are left one every `DROP_EVERY` 2 segments along it |
| `drops` | Body | what a broken thing leaves: a copy of that thing where it broke (a snake: along its body); a snake's drops first move the copy farthest from the spot and out of view (the arena keeps its berries, gathered where a snake broke; the cap keeps room for the bots), anything else's make a new copy, moving one only on a full card |
| `forages` | Moves (`MOVE_KINDS`) | roams toward the nearest thing its touch rules count up from (within `FORAGE_SIGHT` 240; of the three nearest, the first clear of other snakes), away from danger a look ahead (`FORAGE_LOOK` 64 plus half its size: another snake's head or body within `FORAGE_ROOM` 40, the wall within `WALL_ROOM` 70), a dodge kept `DODGE_SECONDS` 0.3; with nothing to eat it heads where it picked every 2 s (the run's stream); a snake turns at most `FORAGE_TURN` 3.2 rad/s at `FORAGE_PACE` of the speed (slow 0.8, normal 0.92, fast 1.05); anything else walks |
| `camera: follow` and `screens` on an Arena card | Arena card (`ARENA_SCREENS_MAX` 4) | the arena is `screens` screens across and down; the camera keeps the hero in the middle (and stays when it is gone); the walls are the arena's; `anywhere` is anywhere in it, out of view and, for a snake, `SPAWN_CLEAR` 140 from every head (eight draws), a snake coming in heading for the middle; the display draws a floor with a faint grid, the void beyond and a pink wall line over the darkness |
| light trails | `Sim.litLights` (`trailLights`), `LightSource.seg`, `lightpass.ts` `segSpot`, `render.ts` `drawTrails` | a glow on a snake is ranked apart: in the room the other lights leave, `TRAIL_GLOWS` 3 glows at its head, the middle of its body and the middle of its trail, each `TRAIL_FADE` 0.75 of the one before; the hero's first, then the snakes nearest the screen's middle (one further than a screen's height lights nothing); the streak behind the tail is display only |
| `look.segment` | Look | a snake's segment picture (the tail's last three drawn smaller); the head turned to its heading, mirrored when it heads left, its mouth open (`jump` pose) on food just ahead |
| `camera: frame` on an Aim card | Aim card (`CAMERA_WORDS` + `frame`, `FRAME_ZOOM_MAX` 1.4) | display only: the world's view fits the card's placed things (a ground strip wider than the world left out) and the room a pull holds the shot back into (`SLING_HOLD` × `AIM_PULL_MAX`), `FRAME_MARGIN` 10 round them, the world's foot at the screen's foot; a finger goes to the simulation through the same view (`Renderer.input`), so a pull follows it |
| `backdrop: hazy` | every card (`BACKDROP_WORDS`) | display only: the pack's parallax layers drawn see-through over the sky (`HAZE`: far 0.3, mid 0.38, near 0.46), pale and low in contrast |
| a pedal's own hold start | `HOLD_START_MS` (`drive` 130), `holdMsOf`, `RuntimePlayer.holdMsNow`, `attachInput({ holdMs: () => ms })` | the input layer asks each press for its hold time: the deck's shortest held verb's start on a Run, Arena or Aim card, the rule's 350 on a card whose overlay reads taps (Dress, Ask, Tell, Beat) and on the result; nothing fires on the press, a quick press is a tap on release, a vertical move inside the window is the feed's |
| a hold that slides | `input.ts` | a hold that then moves sideways past `DRAG_PX` is also a horizontal drag (the hold goes on; both end on the lift): one finger boosts and steers; a vertical slide claims nothing |

### Decisions of step 10c

- Steering by a horizontal drag: the drag's sideways distance from where the finger touched sets the turn rate (a full
  turn, 4.2 rad/s, at 80 units, about 87 px on a phone), kept while the finger stays; lifting goes straight. The input rule
  allows tap, hold, a horizontal drag and tilt only, so a direction cannot be pointed (the original's joystick); a turn
  rate needs no vertical movement, and a finger held to one side circles. The e2e proves a vertical swipe still reaches
  the feed (nothing arrives, the snake keeps waiting).
- The boost is a hold (the `dash` verb on a snake): a still finger for 350 ms, then 1.8 times as fast, a length every
  quarter second; a hold that slides sideways also steers (the input layer's change), so boost and turn take one finger.
- The body is laid along the head's PATH (the head's history, sampled every 12 units), not dragged as a rope: it retraces
  the curve exactly, so a coil encircles; growth appears at the tail as the head moves on.
- Collision: only a head on another snake's body breaks; a snake never breaks on itself; head on head is nothing until
  each meets the other's first segment a tick later (both break). The wall breaks a snake that breaks (the deck's snakes
  all do); the hero's break is a `break` moment that says `lose` (data, not a rule of the runtime).
- Bots are spawned, not placed: two `anywhere` spawners of four (`often`), so a broken bot comes back out of view about a
  second later and the validator's light count (placed copies) stays at the hero's one. Measured over eight seeds with a
  forager steering the hero: a bot breaks about every five seconds of play; the hero, steered the same way, lives 8 to 50 s.
- Berries are placed (44, an even jittered layout kept as the deck's numbers, our own) and `return` 5 s after they are
  eaten; a broken snake's berries move the farthest berries out of view rather than add new ones, so the card's sixty
  always has room for the nine snakes and a drop is never lost to the cap.
- Light trails within the eight: a glow on a snake is drawn as three glows on its path (head, mid-body, trail), the hero's
  first, the nearest snakes next; the streak behind each tail is drawn over the darkness as light (display only), so every
  snake's trail shows even beyond the eight. Darkness `dark` (0.28). Measured: the light pass 1.4 ms a frame on the
  shell's software 2D path, 0.08 ms on WebGL and 0.37 at 4x CPU throttling (the 2 ms budget); 60 frames a second.
- The arena is two screens each way (720 by 1280) so berries and bots are dense on a phone (the cap is sixty things on a
  card); the card waits for the first touch ("Drag sideways to steer"), and a moment at 1.5 s says "Hold still to speed
  up.".
- Art without a credit: `glow-coils` derives from Moon Camp with cells 1, 2, 3 and 5 to 8 of the saved `heroes-b.webp`
  (cell 4, the tail tip, is not used: the tail tapers); the berry is drawn (`DRAWN_SHAPES` `pellet`, the palette's yellow,
  orange and green). Names: "Glow Snake Arena", "Glow Snake", "Blue Coil", "Ember Coil", "Glow Berry", "The Glow Pit" pass
  the names check; no word of the originals.
- Owlet Sling's readability (a fix the driving chat asked for): the backdrop is pushed back PER CARD (`backdrop: hazy` on
  its three Aim cards), and the play is framed by SCALE (`camera: frame`: the view zoomed to fit the sling, the pull's room
  and the keep: 1.32, 1.32 and 1.17), with the keeps laid closer to the sling (the gate's and the swing's columns at 154
  and 219, the keep's at 154, 204 and 254) so the zoom has room; the 10b tests' pulls were re-tuned to the new layout
  (−100, 10 clears the gate; −50, 120 cuts the rope; −30, 0 misses). The ground height and the camera were left as they
  were.
- Hilltop Buggy's pedal (a fix the driving chat asked for): a held `drive` starts at 130 ms (`HOLD_START_MS`), asked per
  press, so the garage's chips and the result's tap keep the rule's 350; still nothing fires on the press, and a vertical
  move inside the 130 ms is the feed's (unit and e2e proofs).
- Two display fixes found on the way: a `say` line sits under the card's title while the title shows (it was hidden behind
  it); the waiting line of a snake hero reads "Drag sideways to steer".

## What step 19 built: Glow Road, the lighting showcase (`fixtures/loops/glow-road.json`, the light's seams)

Built on 2026-11-25 (box `e2orig1`, PLAN.md step 19, moved up to run after step 10+ as the roadmap box says: "Glow Road is
built during group 2 as the lighting showcase"; "Built despite a weak review, approved in the planning chat"). The original
beside the five proven loops, built from engine primitives only (a Run card, light stickers, a `solid while lit` touch rule,
a firefly spawner, counts), so step 20 can make it a Lite template. Served in dev at `/dev/decks/loops/glow-road.json`, never
in the catalog until step 20. The v2 golden is unchanged (every seam is new data or a branch only the new data takes; the
standing `solid while` rule and the hero-first ranking touch none of the eight fixtures). The feel check's section:
[`loops.md`](loops.md) "Glow Road".

| Deck | Loop | Pack | Twist |
|---|---|---|---|
| `glow-road.json` "Glow Road" (`loop-glow-road`) | a moth hops on its own along a road of stone blocks over the dark; only the stones its beam lights are solid, and a lit stone fades 0.7 s after the beam leaves it; the light is a battery fireflies refill; falling below the screen ends the run; the metres are the score | `night-road` (Moon Camp with the moth of `sheets/loops/heroes-b.webp` cells 9 to 12, the firefly 13, the slate and the gold stone 14 and 15, the battery 16) | the daily seed: the road and the fireflies are the UTC day's, the same for everyone (the start says "The road of 25 Nov 2026"); the Darkness rises with the metres; the beam's trail |

| Seam | Where | What |
|---|---|---|
| `shine` | `CONTROL_VERBS`, `CONTROL_FITS` tap, hold, hdrag | the thing's beams are lit while a hold or a sideways drag lasts (the finger is tracked from every input, so a slide re-aims them) and for `VERB_RULES.shine.seconds` 0.3 after a tap; a held shine starts at 130 ms (`HOLD_START_MS`, as the pedal) |
| `battery` | `COUNT_ROLES` | drains `BATTERY_DRAIN` 12.5 a second while anything shines (whole units); at 0 the beams go out (a finger still down lights them again after a refill), never a loss; a count effect refills it up to its `max`; drawn as a gauge at the top right with the pack's `ui-battery` (a drawn battery without one) |
| `fade: quick \| slow` | a light-up (`FADE_WORDS`) | it stays lit, and a `solid while lit` thing solid, `FADE_SECONDS` 0.7 / 1.5 after its light leaves, its share of light falling (`LightSource.strength`, which the pass draws; `Body.litShare`) |
| `look.lit` | Look | the picture while the light-up is lit, cross-faded by `litShare` (display only): the slate stone turns gold and back |
| a standing `solid while` rule | `sim.ts` `solidBy` | a touch rule's `solid while lit \| dark` holds for the thing it names from the moment it exists (step 5 set it on the first touch, so a dark platform caught a falling hero for a tick before letting it through) |
| `hops` | `MOVE_KINDS` | jumps again every time it lands: the jump verb's speed times its weight's share times `HOP_SHARE` by pace (slow 0.85, normal 1, fast 1.12) |
| `drift: gentle \| steep` | spawner (`DRIFT_WORDS`) | a spawner from a side with an `at`: the first copy at that height, each next at the last one's plus a step from the run's stream (`DRIFT_STEP` 22 / 40), within `DRIFT_BAND` 80 / 130 of `at`: a road that rises and falls |
| `backdrop: none` | every card (`BACKDROP_WORDS`) | the sky alone: one colour with stars all the way down, no parallax layers, no stand-in hills |
| the hero's lights first | `rankLights` | the hero's own lights rank before the rest in the eight |
| the beam's trail | `Sim` `beamTrail`, `snapshot().beamTrail`, `render.ts` `drawBeamTrail` | where a lit beam aims (the finger, at most the beam's length from its thing), a point every `BEAM_TRAIL_EVERY` 2 ticks kept `BEAM_TRAIL_TICKS` 150 (2.5 s); drawn over the darkness in six bands of age: a thin stroke of the beam's colour in a soft glow, its head brightest, sparks drifting down; display only, never hashed |
| the day on the start | `RuntimePlayer.day`, `Renderer` `day`, `dayWords`; the play page's `day=` | a `daily` deck's start says "The road of 25 Nov 2026"; `inspect().day`; with `debug=1`, `day=YYYY-MM-DD` plays that day's road (a proof's fixed level) |
| poses and words | `render.ts` | a thing that hops wears a flier's poses (wings up rising, swept back falling); a hero that shines waits with "Hold to light the way" |
| `inspect()` | `sim.ts` | `shining`, `battery`, `hops`, `landedOn` (what the hero last hopped off), `litSolid`, `refills`, `trail` |

### Decisions of step 19

- The control under the input rule: the beam points from the moth at the finger. A press anywhere aims it and, held 130 ms,
  shines (a hold); sliding sideways re-aims it (a hold that slides is also a horizontal drag, 10c's change; a drag from the
  start shines too); lifting puts it out and rests the battery; a tap is a 0.3 s flash toward the tapped spot. A touch that
  moves vertically inside the 130 ms is the feed's (the e2e: a vertical swipe from the middle and from the road reaches
  nothing). Why not "a horizontal drag sweeps the beam's angle": a sideways distance cannot point at a stone, a press can;
  "the light goes where I touch" reads in one frame, and the vertical aim comes from where the finger went down.
- One verb: the moth hops on its own (Moves `hops`) and the player only lights. So the level must be fair to a moth it
  cannot steer: ONE road of `medium` stones (64) every 0.4 s (`nonstop`: 72 units apart at the normal pace, 8-unit gaps no
  moth falls through), drifting gently from 450 (370 to 530); wherever the moth lands there is a stone, and a fall is always a
  stone left dark or faded. Tried in the feel runs: `big` stones (chunky, the road a thick band). Weighed and left: three
  rows at three heights (by estimate a landing between stones on every row about once in seventy hops: an unfair death
  about a minute in).
- The feel numbers: the normal pace (180 a second, 9 m a second), normal gravity (1400), the moth `small` and `feather` (a
  hop of 627 a second up: 135 units high on the fixed tick, 0.9 s in the air, 161 along); the beam `mid` (380 long, 40
  degrees), warm; a lit stone fades in 0.7 s; the battery 100, 12.5 a second (8 s of beam), a firefly 15; fireflies one every
  2 s drifting gently around 300 (230 to 390), bobbing 14 up and down, about half of them in the hops' path. Measured with
  scripted thumbs (`glowThumb` and the feel runs, five seeds): no light, over at 3 s (26 m, the porch); a finger held all the
  time, 15 to 26 s (136 to 233 m: the battery is the run's clock); light only as the moth comes down, 35 to 85 s (313 to 937 m).
- Darkness is the difficulty, rising over the run: dim at the start (the slate road shows), dark at 50 m (about 6 s), black at
  200 m (about 22 s: the road shows only where the light is), with a line ("Darker now: light the way ahead."); the pace
  faster at 350 m and 600 m. Not by the day's seed: the day sets the road; every day starts as dim as the last.
- The daily seed: `daily: true` and no `seed`: the run's stream is the UTC day hashed with the id (step 4's `seedOf`), read
  once by the player. The road and the fireflies come from timed spawners whose caps are never reached, and nothing else
  draws from the stream (the fireflies bob on a path, never `wanders`), so the level is the same for every player that day
  whatever they light (asserted on two thumbs). The proofs pin the day (`day=` with `debug=1`).
- Death: a hidden `lives` count of 1, so falling below the screen (the Run card's fall, an ouch) ends the run, the flyer's
  model: the feed's end card, or on its own page a tap plays again after 300 ms; in the feed the end takes a tap after 600 ms
  and the 280 ms double-tap wait: a retry in under a second. The moth starts on a porch of six always-solid stones (the gold
  picture, no light) that comes back once a lap (64 screens, about two minutes).
- Lights within the eight: the beam, the moth's own small glow (a light-up switched on: a glow would light the stones under
  it and the battery would mean nothing), fireflies (`mid`, so they rank before the stones and stay seen), lit stones
  (`near`); the hero's lights rank first; beyond eight the dimmest stones are dropped from the drawing (still solid, and their
  gold picture shows where the beam's own light falls).
- The fade is opt-in per light (`fade`), so step 5's default (dark at once) stands; `look.lit` cross-fades the lit picture
  over the fade, so a stone visibly goes from gold to slate as it opens.
- `backdrop: none`: Moon Camp's scenery (domes and rocks on a ground band) read as ground under the road; the night sky alone
  reads as the void the moth falls into.
- The trail: the beam's aim over 2.5 s, over the darkness, a thin stroke in a soft glow with a bright head and sparks. Tried
  and dropped: a wide ribbon (read as a plank) and round-capped segments (beads where they met).
- Art without a credit: the moth, the firefly, the stones and the battery are step 8's `heroes-b.webp` cells 9 to 16, through
  a derived pack on Moon Camp (19 colours plus 12, its CC0 sounds); the firefly is a `hero-firefly` slot (256, in the
  characters' atlas): as a 128 prop beside the stretched stone tiles it took a hairline of a tile's outline when scaled
  (bilinear sampling across the atlas). The key art `glow-road-key-art.webp` waits for step 20's poster. Names: "Glow Road",
  "Night Moth", "Road Stone", "Porch Stone", "Firefly", "The Glow Road", "Night Road" pass the names check.
- Measured (`node scripts/loops-proof.mjs --only glow`, the headless shell at 390 by 844, 2x, with another program loading
  the PC: the flyer measured 46 frames a second in the black where 10a measured 60): on the GPU flags the WebGL pass 0.22 ms a
  frame and 59.4 frames a second, at 4x CPU throttling 0.95 ms and 59.5 (the 2 ms budget); on the shell's software GPU the 2D
  path 1.0 to 2.5 ms and 50 to 60 frames a second.

## What step 11 built: things and stickers, the creator's closed vocabulary (`@sap/deck/trays`)

Built on 2026-11-25 (box `crvarnt`, milestone M16 "Things, cards, moments", group 3). Data, rules, the harness and a reading;
no editor screen (Studio's trays are step 14). The v1 and v2 goldens are unchanged (the runtime's new tables replace string
compares with the same answers); the six loop decks and the nine fixtures needed no change.

| Part | Where | What |
|---|---|---|
| The six trays as closed lists | `trays.ts` `TRAY_WORDS` (zod-free, the door `@sap/deck/trays` and the index) | Look: art (from the pack, made by you, from the library: 4 kinds), size (5), spin (1); Body: is (9), weight (3), shape (2); Moves: does (8), play (3), pace (3); Control: on (the input rule's 4 gestures), does (12 verbs); Touch: then (18 effects: every effect but `spawner`, a card's), other (4 fates), face (3); Counts: role (7). 86 words, plus the stickers that are a switch or a reference (`TRAY_STICKERS`: flip, segment, lit; breaks, drops, outline; path; with) |
| Feel words | `Feel {label, reads}` per word (`BODY_FEEL`, `VERB_FEEL`, `GESTURE_FEEL`, `MOVE_FEEL`, `EFFECT_FEEL`, `FATE_FEEL`, `FACE_FEEL`, `COUNT_ROLE_FEEL`, `SIZE_FEEL`, `WEIGHT_FEEL`, `SHAPE_FEEL`, `PACE_FEEL`, `PLAY_FEEL`, `SPIN_FEEL`, `ART_FEEL`) | the pill ("Bounces", "Stays with you", "Drag sideways", "Flip gravity", "Comes back") and how it reads after the thing's name ("bounces", "stays with you"); a default reads '' (Medium, Normal); a value is a feel word (Small, Light, Slow, On repeat, When near), never a number but a count's `+n`; `controlLabel` is the canvas's "Tap → Jump" |
| Beside the trays | `BESIDE_WORDS` | the card, spawner and light words the loops and Glow Road added: light kinds (Glows, Beam, Lights up), fade (Fades fast, Fades slowly), drift (Drifts gently, Drifts steeply), gap (Tight gap...), begin (Starts at once, Tap to start), camera (Scrolls past, Follows you, Framed), backdrop (Clear, Hazy, Sky only); the rest of the card words and the triggers are step 12's reading |
| What fits what | `VERB_BODIES`, `MOVE_BODIES`, `SPIN_BODIES`, `SEGMENT_BODIES`, `OUTLINE_BODIES`, `BREAK_BODIES`, `CARD_VERBS`, `VERB_HOME`, `HERO_CARDS`, `verbFits`, `moveFits`, `cardPlays` | Control ↔ Body (a verb moves a body that falls, floats, bounces, slides or rolls; float and flip need gravity; a snake steers, boosts and shines; any thing shines), Moves ↔ Body (a path and riding place any body but a snake; follow, flee, wander push a body that moves; a hop needs gravity; a snake or a mover forages), Look ↔ Body (a flip in the air needs gravity; segments are a snake's), Body ↔ Body (a traced ground stays put; a ghost never breaks), Control ↔ Card (a Run card's hero plays jump, float, dash, duck, flap, steer, grab, flip, drive, shine; an Arena's those and shoot; an Aim card's aim and shoot; Beat, Ask, Tell and Dress read the finger themselves), beside `CONTROL_FITS` (gesture → verb, step 3) |
| Validation of the fits | `validate.ts` `fitIssues`, the card's hero rule in `cardIssues`, `deck.ts` `cardHeroOf` | refused in the feel words: `"Tap → Jump" needs a body that falls, floats, bounces, slides or rolls (this one stays put)`; a mode is checked on what it swaps; `Frog is the hero of a Run card, but nothing it does plays there (that hero can jump, ...); "Drag sideways → Aim" plays on an Aim card` |
| The Control swap | `swapControl(deck, thing, from, to)`, `cardAs(card, kind)`, `AIM_SHOTS_DEFAULT` 3 | swaps the control worn on one gesture (one per gesture); on every card where the thing is the hero, when the swapped verb played there and the new one does not, the card becomes the new verb's home kind, keeping what every card shares (things, moments, spawners, joints, lights, dials, goal, clock, retry, backdrop) and dropping the old kind's own words |
| The pair | `fixtures/swap/frog-runner.json` (`swap-frog-runner`: the Run fixture under its own id), `frog-sling.json` (`swap-frog-sling`: `swapControl` of it, Tap → Jump for Drag sideways → Aim: the card an Aim card of 3 shots) | dev URLs `/dev/decks/swap/<name>.json` (`apps/games/vite.config.ts` `deckFixtures`) |
| The reading | `thingSentence(thing, deck?)`, `thingStickers(thing, deck?)`, `effectReads`, `pluralName`, `lowerName`, `andList`, `orList` | "Night Moth is small, light, from the pack, falls, hops on its own. Hold, drag sideways or tap to shine. Road stones hold you up while lit, fireflies give +15 light and vanish. Carries metres and light."; the pills by tray (screen A) |
| The harness | `random.ts` `randomThing(r, cast)`, `randomThingDeck(seed)`, `VERB_BODY_PAIRS` (64), `MOVE_BODY_PAIRS` (50); `randomDeck` fitted | a thing drawn from every tray's lists, each sticker fitting the others; a deck around a drawn hero on a card its verbs play, the pairwise schedule fixing the hero's body and first verb, the first other thing's body and move, and the hero's first touch effect by the seed |
| The runtime's rows | `stickers.ts` `TRAY_RULES`, `STICKER_RULES`, `ART_RULES`, `SHAPE_RULES`, `SPIN_RULES`, `PLAY_RULES`, `FACE_RULES`, `GESTURE_RULES` | every tray list has its table; `SHAPE_RULES` and `PLAY_RULES` now answer the sim's shape and patrol questions, `SPIN_RULES.air.seconds` is `AIR_TURN_SECONDS` |

### Decisions of step 11

- The trays' words stay where they were (`vocabulary.ts`, append-only, the runtime and the converter read them); the feel words,
  the fits, the swap and the reading are a new zod-free module, `trays.ts`, behind its own door `@sap/deck/trays` (and the
  index), so the main bundle and Studio's chunk can carry it without zod; the schema's types come in as types only.
- A feel word is a pill of one to four plain words with a capital and a reading in lower case; a default reads '' (so "Frog is
  from the pack, falls" never says "medium, normal"); no number ever shows but a count's `+n` (the canvas's "Coin → +1").
- A drawing and a photo share the key `photos/...` (and `photo:` on the device), so both read "made by you" (the canvas says
  "Drawn by you"; a photo is drawn by no one). Library and catalog files read "from the library".
- The fits are refused, not only offered: a combination outside them is something a 13-year-old would pick and see nothing happen
  (a wall that jumps, a floating thing that flips gravity, a block that follows you), so `validateDeck` says it in the feel words.
  Moves that need another thing as the hero (follows, flees, with-you) are allowed on a thing with controls (a second thumb-driven
  thing may follow the hero), but the harness never gives them to its hero.
- The card follows the verb by rule (`swapControl`): when the swapped-out verb played on a card where the thing is the hero and
  the new one does not, the card becomes the new verb's home (aim → Aim, shoot → Arena, the rest → Run). So the Run fixture's
  Tap → Jump swapped for Drag sideways → Aim is a slingshot (its Hold → Float stays, idle on an Aim card), and the swap back makes
  it a runner again (a one-screen run: a Run card's scroll and screens went with the kind). The alternative, a card that changes
  only when its hero has nothing left to do there, would have kept the runner a runner (the frog still floats on a hold).
- A card's hero must have a verb that plays on its kind (Run, Arena, Aim; the other four read the finger themselves), refused at
  `cards[i].kind` with the card the verb plays on. `randomDeck` fits its hero to its cards with no draw of its own (Tap → Jump for
  a Run or Arena card, Drag sideways → Aim for an Aim card, twice; a floating hero that wears a verb only a falling body takes
  falls; a mode that follows on a body that cannot gives the mode a floating body): the other parts of every seed's deck are as
  before.
- The harness is PAIRWISE, not exhaustive: body × moves × controls alone are 24,188 combinations before looks, touch rules
  (18 effects, 4 fates and 3 faces for each partner) and counts. `randomThingDeck(seed)` fixes the hero's (verb, body) pair, the first
  other thing's (move, body) pair and the hero's first touch effect from the seed, so 64 seeds draw every allowed pair; the
  runtime's property test plays 320 seeds (five times over) for three seconds under a thumb that taps, holds, drags sideways and
  tilts, every fourth replayed to the tick; every run lasted the full three seconds and 304 of 320 heroes did something they were
  given. Its decks are two copies of one card, each the other's `next`, both `retry`, so no drawn `win`, `lose` or `go` ends the
  run; the others start above the hero and the ground (nothing touches at the first tick).
- Every word has a runtime row: the table test walks `TRAY_WORDS` through `TRAY_RULES` (the existing `BODY_RULES`, `VERB_RULES`,
  `MOVE_RULES`, `FATE_RULES`, `ROLE_RULES`, `EFFECT_STATUS`, `WEIGHT_MASS`, `PACE`, `SIZE_UNITS` and the new small tables).
- Four runtime tests' still or ghost heroes wore Tap → Jump only to be the hero; they wear Tap → Shine now (nothing taps them, so
  nothing changed in what they prove).
- The reading (`thingSentence`) is one sentence a tray group: the look and body words after "is", then the moves; the gestures
  that do the same verb read together ("Tap or hold to jump"); the things that do the same read together ("plank towers and
  island floors end the run"), named in the plural by a small English rule (`pluralName`); a count's label unless it is the
  score; "Carries" and the counts' labels.

## What step 12 built: cards and moments, the deck as the creator's vocabulary (`@sap/deck/cards`)

Built on 2026-11-26 (box `crlevel`, milestone M16 "Things, cards, moments", group 3). Data, rules, the harness and the reading, as
step 11 did for the trays; no editor screen (Studio's deck row and rule cards are step 14). The v1 and v2 goldens are unchanged (the
one runtime change, the `miss` trigger, runs only on a card that has a `miss` rule card, and no fixture has one); the nine fixtures,
the swap pair and the six loop decks needed no change and all validate.

| Part | Where | What |
|---|---|---|
| The card words' feel words | `cards.ts` `CARD_KIND_FEEL`, `CARD_WORDS` (the lists: `scroll`, `camera`, `edges`, `power`, `window`, ask `style`, `timer`, `begin`, `backdrop`, `goal`), `CARD_STICKERS` (the numbers, switches and references: `screens`, `shots`, `lanes`, `misses`, `pass`, `asker`, `limit`, `retry`, `reset`, `next`), `SCROLL_FEEL`, `EDGE_FEEL`, `POWER_FEEL`, `WINDOW_FEEL`, `TIMER_FEEL`, `ASK_STYLE_FEEL`, `GOAL_FEEL` | step 11's `Feel {label, reads}`: a pill ("Runs left", "Wraps round", "Mighty pull", "Strict", "Jump on it", "Quick clock", "Survive", "Try again") and its reading ("a mighty pull", "answers you jump onto"); a default reads ''; a number's reading takes the creator's value (`{n} shots`, `lost at {n} misses`), the pill never a number; `begin`, `camera` and `backdrop` reuse step 11's `BESIDE_WORDS` feels |
| The dials and spawners | `DIAL_FEEL`, `DIAL_PARTS`, `dialsReads`; `SPAWN_FROM_FEEL`, `RHYTHM_FEEL`, `SPAWNER_WORDS` (from, rhythm, gap, drift), `SPAWNER_STICKERS` (beat, lane, gate, cap, on) | Lite's Chill · Normal · Hectic for the Speed dial, Floaty and Heavy for gravity, the rest in the same voice ("At night", "A bit wild", "Pitch black"); every dial's default reads '' |
| The triggers | `TRIGGER_FEEL` | the WHEN pill before its value ("Time reaches", "Count reaches", "You miss", "Beats your best", "Touches", "The card starts", "Lit or dark", "Breaks") and the clause ("at {seconds} s", "when {count} {reach} {n}") |
| The `miss` trigger | `vocabulary.ts` `TRIGGER_KINDS` + `miss`, `MISS_TIMES`, `MISS_CARDS`, `BEAT_MISSES_DEFAULT`; `schema.ts` `{on: 'miss', times}`; runtime `sim.ts` `missed()`, `stickers.ts` `TRIGGER_STATUS.miss` | the canvas's "you miss 3": a Beat card's note that passes the line or a stray tap, an Ask card's wrong answer or clock; fires when the card's misses reach the number (with `every`, each multiple), before the Beat card's own loss at its `misses`, so a "you miss 3 → go to card 3" moves the run on; the misses count per visit (not hashed: the beat's misses already are) |
| The fixed list and its fits | `RULE_WHENS`, `RULE_THENS` (the canvas's order first), `RULE_CANVAS` (its five WHENs and six THENs as data), `TRIGGER_CARDS`, `TOUCHED_EFFECTS`, `triggerFits`, `effectFitsTrigger`, `momentFits`, `MOMENT_PAIRS` (138), `whenStarter`, `thenStarter` | every trigger and every effect, in screen 6's order (time, count, miss, best, touch; sky, speed, slowmo, spawn, music, win), then the box's light and switch card, then the rest; a card offers each filled from its deck (30 s, a count at 10, three misses, the score's best, the hero touching the next thing placed; night, faster, 3 s, a boss: the biggest thing not on the card; party music) or null when it cannot take it |
| Validation of the fits | `validate.ts` `momentIssues(…, card)` | refused in the feel words: `"You miss" plays on a Beat or an Ask card (this rule card is on a Run card)`, `"you miss 3" never comes: this Ask card asks 1 question` (a Beat card: "is lost at 3 misses"), `"Solid" acts on what a touch meets, so it needs a "Touches" rule card (this one comes at 20 s)` (Carry it the same) |
| Reading a moment | `triggerLabel`, `triggerReads`, `thenReads`, `momentSentence`, `momentPills`, `momentTimeline`, `rulesHeading` | the chips as the canvas writes them ("time reaches 30 s", "coins reach 10", "you miss 3", "score beats your best", "hero touches a spring"; "night falls", "everything gets faster", "slow motion for 3 s", "a boss appears", "you win"), the sentence ("When coins reach 10, go to the quiz.", "At 20 s, everything gets faster.", "When the frog touches the headmaster, lives go down by 1, every time."), the timeline (the start, then by time, then the ones that wait), "Rules · 3 of 12 cards" |
| Reading a card and a deck | `cardHeading`, `goalReads`, `cardExits`, `spawnerSentence`, `cardSentence`, `travelOf`, `travelSentence`, `deckReading` | screen D: "Card 1 of 4 · Run", the row "Run → Ask → Arena → Tell", the arrow words per card (a rule card that switches or wins first, then the goal, then the kind's own end: "homework eaten reaches 10", "3 right", "survive 30 s", "a good ending", "all goblins down", "“Drive!” tapped"), the card's sentence (its kind, its words, what is on it, spawners, dials, start, resets, how it is won and lost, its rule cards in timeline order, where it goes next), "Your frog, your homework eaten, your lives and your rules travel with you from card to card." |
| The edits under the caps | `cardRoom`, `addCard`, `removeCard`, `moveCard`, `addMoment`, `removeMoment` (`DeckEdit`) | up to 8 cards (50 in the Studio tier: "the game is full: at most 8 cards in a game (the Studio tier allows 50)"), any order, a card taken out takes the rule cards that switched to it and the `next` that named it (the deck still validates), 12 rule cards a card, a rule card that does not fit refused |
| The harness | `random.ts` `randomCardDeck(seed)`, `cardKindsOf`, `CARD_KIND_PAIRS` (49), `OTHER_PAIRS` (114), `MISS_PAIRS` (16), `LOSE_PAIRS` (8), `CARD_EXIT_SECONDS` 1.5, `BEAT_EXIT_SECONDS` 3 | a deck of one to eight cards; seeds 0 to 48 are eight cards stepping through the kinds by a stride (start `seed % 7`, stride `1 + ⌊seed / 7⌋ % 7`), so every (kind, next kind) pair is laid; one cast placed on every card; two scheduled rule cards a card from three gap-free schedules, then a timed exit to the next card (the last wins) |
| `randomDeck` fitted | `random.ts` | a Beat or an Ask card's moments may draw a `miss`; with no draw of its own, a Solid or Carry rule card comes on the hero's touch of the next thing, a miss asks no more than the card has |

### Decisions of step 12

- The card words, triggers, goals, dials and spawner words stay in `vocabulary.ts` (append-only); their feel words, the rule cards'
  list and fits, the readings and the edits are a new zod-free module, `cards.ts`, behind its own door `@sap/deck/cards` (and the
  index), beside `@sap/deck/trays`; `trays.ts` exports its small reading helpers (`readerOf`, `capital`, `fillReads`) for it.
- "You miss 3" needed a trigger the vocabulary did not have: `miss` (appended to `TRIGGER_KINDS`), counted per visit of the card,
  on a Beat card (a note past the line, a stray tap) and an Ask card (a wrong answer, the clock). A Beat card's `misses` stays its
  loss; a `miss` rule card at the same number fires first. Provisional (HANDOFF "Decisions to keep"): the owner may want misses on
  an Aim card too (a shot that hits nothing).
- The fixed list is the one list of triggers and effects already shared by touch rules and moments (step 3), every word of it, in
  the canvas's order first; no rule card is a new word. The canvas's chips with values are `RULE_CANVAS`; a card offers each WHEN
  and THEN filled from its deck (`whenStarter`, `thenStarter`), and every one a fixture or loop card offers sticks on and validates
  (the test sticks over a thousand).
- The heading reads "Rules · 3 of 12 cards": the canvas draws "3 of 8"; the box and PLAN cap rule cards at 12 (the box wins on
  what, the canvas on how).
- Refused (like step 11's fits): only the rule cards that can never work on any card (a miss off a Beat or an Ask card or past the
  card's misses or questions, a Solid or a Carry fired by anything but a touch: with no touch there is nothing for it to act on).
  The ones that depend on what the card holds now (a touch of two things not on it, a light trigger on a thing without a light, a
  `best` before step 21) are read and offered but not refused: the card's things change while a creator edits, and the rule card
  keeps until they come back.
- Numbers the creator typed read as they are (seconds, a count's number, misses, shots, a spawner's cap): the canvas writes "30 s",
  "10", "3"; a pill never carries one. A thing reads "the frog" when it is the card's hero or the one copy on the card that nothing
  spawns, else "a coin"; the canvas's chip "hero touches a spring" names the first thing bare. A count's label is plural when its
  last word ends in a single s ("Coins reach", "Score reaches", "Progress reaches").
- A moment's THEN reads on its own ("night falls", "everything gets faster", "the frog bounces", "the music stops", "party music
  plays"); step 11's `effectReads` stays the touch rule's ("give +1"). It tells the truth about the card: a win on a card with a
  card after it reads "you win this card", a loss on a `retry` card "you start again", a switch to the card itself "this card
  starts again".
- What travels (`travelOf`) is data: every thing placed on two cards or more, every count (one store, by construction), each card's
  resets, the things a Dress card dresses that another card places. The canvas's line names the player's own: the travelling things
  with a Control or a Counts tray (never the ground), the counts they carry plus the score and lives, and "your rules" when they carry
  touch rules. Proved on the runtime: the store carries the score and the coins on, a reset starts lives afresh, a thing placed on
  several cards keeps its trays and its touch rules, a Dress pick (a big hat: 96 wide) and a mode (the boss angry: huge) are worn on
  the later cards (`moments.test.ts`).
- The edits are pure (a copy of the deck) and refuse in plain words; a card taken out leaves nothing pointing at it (its `go` rule
  cards go, a `next` that named it falls back to the deck's order), so the deck still validates. Studio (step 14) calls them.
- The harness is pairwise twice over: the row by (kind, next kind) (49 pairs by seed 48), the rule cards by (trigger, effect) over
  three schedules without a gap (a cursor of the slots every earlier seed took): a miss only on a Beat or an Ask card, a loss only on
  the deck's last card (a loss mid-deck would end the run before the next cards), every other pair anywhere. Each scheduled rule card
  has the values that make it come in a second: the frog lands on its coin (the count) and its spring (the touch) at the first tick,
  the crate (feather, `breaks`) falls 600 units onto the ground, the lamp is switched at the start (a helper rule card), the Beat
  card's four notes pass the line. The runtime's property test plays 64 decks for forty seconds under a thumb (a tap high up every
  40 ticks, a sideways pull now and then), every fourth replayed to the tick: every kind is visited, every (kind, next kind) pair
  played in order, every trigger but `best` fires and every effect runs, and more than 80% of the runs reach their last card.

## What step 13 built: the converter (`@sap/deck/convert`, `tools/convert`, the v2 switch)

Built on 2026-11-26 (box `e2conv0`, group 4). Every v1 game becomes a deck under the SAME id, converted as it loads:
nothing stored changes, the catalog JSON stays v1 and the v1 golden keeps passing. The v1 player is retired by a SWITCH
in the game origin (`apps/games/src/runtimeSwitch.ts`), OFF in every production build; turning it on live is the
owner's decision (HANDOFF "Next"). Pop Parade (the SDK's third-party build) is not a v1 game JSON and is never converted.

| Part | What it is |
|---|---|
| `packages/deck/convert/` (`@sap/deck/convert`, its own tsconfig) | `convertGame(json, {play?})`, `isConvertible`, one module per template (`runner.ts`, `tapTiming.ts`, `flick.ts`, `quiz.ts`, `story.ts`) and `common.ts`; the one part of the deck package that reads `@sap/templates` (the deck's `src/` never does: a test reads the imports) |
| `tools/convert/` (`@sap/convert`, jsdom with the engine's canvas stub) | `diff.ts` (each runtime's player for one intent: `playV1` on the engine's harness, `playV2` on the `Sim`), `diff.test.ts` (the diff over the 25 catalog games and the converted golden `converted-golden.json`, `SAP_WRITE_GOLDEN_CONVERTED=1` writes it), `mirror.test.ts` (the converter's `RUNTIME` numbers against `@sap/runtime`'s), `cli.ts` (`npm run convert:check [-- <files> \| --dev] [--verbose]`) |
| The runtime's two seams (`sim.ts`) | an Ask card's `pass: 0` plays every question and is won at its end (the schema's `pass` takes 0; it reads "every question played", its exit "every question answered"); a `distance` count ADDS the metres (on from what it had when the card began, on top of what a touch rule adds; was: set to the furthest metres), so a runner's score is its metres plus its coins across its cards. The v2 golden and the six loop decks are unchanged |
| The switch (`runtimeSwitch.ts`, `play.ts`) | `convertedOn({flag, dev, query})`: on when the build has `VITE_SAP_V2_CONVERTED=1`, or on a dev page with `?v2=1`; then a v1 engine game from a URL is converted (`convertGame(json, {play: true})`) and played by `RuntimePlayer`; a game the converter refuses plays on v1 (a warning). The inline route (Lite's preview and Play it) stays on v1. `body[data-runtime]` v1 \| v2, `data-converted`, and with `debug=1` `window.__sapConverted()` (the notes) |
| E2e `converted.spec.ts` (3) | with the switch on, one catalog game a template plays on v2 under its URL and title; a finger's tap is the converted runner's jump and the run keeps its input log; with it off the same URL plays v1 |
| Packages | `@sap/deck` depends on `@sap/templates` (for the convert entry alone); `@sap/engine` exports `./testing` (its harness, for the diff) |

### What the converter does per template, as built

| v1 template | Deck | Choices |
|---|---|---|
| runner | ONE Run card on one clock for the whole game (levels joined; a new card only past 115 s, a beat's room), `scroll: right`, `screens: 2` (the ground strip laps), Speed hectic, Gravity normal; the hero `falls` (feather-weight when v1's gravity is under 0.85) with Tap → Jump and Hold → Jump (`move: duck`: Hold → Duck); the v1 track rebuilt from each level's pattern and seed exactly as the engine builds it ahead of the runner (`v1Track`: the same draws in the same order, at 360 by 640), a painted level's pieces at their seconds, and LAID by beats (the rhythm runner's seam): a beat's tap is the moment to jump, the runtime lays the copy where the jump's apex is, so each crate, gap, coin and power-up comes at v1's second | crates `small` ghost things (a row of two moved back half a crate so the apex is over its middle), tall crates and towers `medium`, bars `big` hanging 28 over the ground, a gap ONE ghost pit (medium, or big past 80 units) that loses, coins `tiny` at two heights (a standing runner's, a jump's), shield (one more life), magnet (10 points), slow (slow-mo 4 s and 10 points); a crash costs a hidden life of 1 (a shield makes 2); the score is a `distance` count: the metres plus 5 a coin; a hazard too close for one v2 jump moves to the nearer place one jump clears (`fitJumps`); a card's lanes fold past 8 spawners (coins to one height first); each beat ends on a mark a second past its card, so its cycle never comes back on the card |
| tap-timing | a Beat card per level, its beat the level's notes as the engine schedules them in play (`v1Notes`: the bpm, the syncopated rests, the accelerating beat, lanes and long notes from the level's stream, painted notes, the time and level rule cards' tempo changes and boss notes as they fire) | the window the nearest word (v1's half window: up to 0.095 s strict, 0.15 normal, else forgiving); the lives travel: a `lives` count and "when you miss once, lives go down by 1, every time" on each card, its own misses 10; a note scores 1; lanes side by side |
| flick | an Aim card per level: the table as the engine lays it (`v1Table`), the puck the shot (`falls`, a ball, Drag sideways → Aim), goals ghost things a touch scores (10) and clears (the card's goal: clear them), walls rows and columns of `small` blocks, the floor a ground strip, shots v1's (goals + 2), the level's seconds the limit | gravity floaty and a mighty pull (what reaches v1's goals), every rise from the launch scaled by the v2 shot's highest over v1's at the game's power; moving goals swing on one path; the bounce from the table (felt some, ice bouncy, sand none); more than 8 levels keep the Studio tier's room |
| quiz | one Ask card, tap style, the questions and answers in the order a v1 play deals them (`dealQuiz`: the level's stream shuffles as the engine does), the host the asker, `pass: 0` | the clock quick (6 s) for v1's 8 s or less, else calm (12 s); lives a `lives` count; a right answer scores 1 |
| story | one Tell card, a page per scene (the same ids, words, choices and graph), the character `who`, `good` endings good and the rest `other` (it ends the game, as v1's) | the first scene's place stands behind every page; no clock on the choices; no score |

### The open questions of step 12, settled

- A repeating time rule card ("every 20 s"): UNROLLED, one moment per time it fires within the run, at most 12 a card
  (the latest repeats dropped first, noted); a repeating score or coins card fires once (a count reached stays reached).
- `wind`: LEFT OUT and noted (no wind effect in the runtime; a later append-only effect word with its runtime row is the
  seam, for Studio).
- "A level starts": a `start` moment on the level's own card (tap-timing, flick: a card per level), else a `time`
  moment at the level's second on the joined card (the runner).
- 32 levels into 8 cards: the manifests cap the levels (runner 8, tap-timing 6, flick 10, quiz and story 1) and a game's
  length at 300 s, so the runner joins its levels on one clock (115 s a card: at most 3 cards), tap-timing keeps a card a
  level, and a flick game of 9 or 10 levels keeps its tables at the Studio tier (`tier: 'studio'`, noted;
  PROVISIONAL).
- Tap-timing's lives: a `lives` count with a `miss` rule card on each Beat card (`every`), so they travel across the
  levels as in v1; the card's own misses at the most (10).
- Where it lives: `@sap/deck/convert` (a separate entry, never the index), the checks in `tools/convert`.
- The creator games: NO migration and no backfill. The stored v1 JSON stays the source and converts as it loads, so a
  creator's game converts the same way the catalog's does (the code path is the same; 40 random games per template and
  the dev project's 5 published creator games, read-only with `npm run convert:check -- --dev`, all convert). The
  publish function's deck branch (`validateCreatorGame`, `deckTexts`) waits for the first client that sends a deck
  (Studio, step 14).

### The dual-runtime diff, per game (2026-11-26)

Both runtimes are driven by the same intent, each by a thumb that reads its own state ("idle" never touches; "player"
plays it right: v1's from the template's state at the demo player's leads, the better of a tapping and a holding thumb
for the runner; v2's from the deck's beats and the ask and tell boxes). The tolerance, in plain words: the SAME ending
(over, won or lost) for every intent; the runner's run as long within half a second, its whole-run score 0.8 to 1.8
times v1's (a new scale); tap-timing the same notes, every one hit by the player and none by the idle thumb (v1 counts a
long note twice), the v2 run longer by the 2 s lead a card at most; the quiz the same right answers; the story the same
ending by the same choices; flick: the idle thumb loses on the clock at the same second, a player's goals NOT compared
(the gesture and the table's walls differ).

| Game | Intent | v1 | v2 | Progress v1 / v2 |
|---|---|---|---|---|
| dune-dash | idle / player | lost 3.1 s / won 45 s, 696 | lost 3.0 s / won 45 s, 895 | 45 / 45 s |
| midnight-rooftops | idle / player | lost 2.9 s / won 53.1 s, 907 | lost 2.6 s / won 53.0 s, 1129 | 53 / 53 s |
| dusk-dino | idle / player | lost 3.0 s / won 85 s, 697 | lost 2.9 s / won 85 s, 1105 | 85 / 85 s |
| moon-hop | idle / player | lost 3.7 s / won 73.1 s, 871 | lost 3.7 s / won 73.0 s, 1389 | 73 / 73 s |
| candy-limbo | idle / player | lost 3.1 s / won 47.3 s, 667 | lost 3.0 s / won 47.0 s, 756 | 47 / 47 s |
| lava-leap | idle / player | lost 3.2 s / won 48.2 s, 761 | lost 3.1 s / won 48.0 s, 874 | 48 / 48 s |
| midnight-boardwalk | idle / player | lost 3.0 s / won 80 s, 1374 | lost 2.9 s / won 80 s, 1476 | 80 / 80 s |
| pixel-pup | idle / player | lost 3.2 s / won 50 s, 602 | lost 3.1 s / won 50 s, 940 | 50 / 50 s |
| neon-metronome | idle / player | lost 2.5 s / won 75.0 s | lost 4.5 s / won 80.1 s | 129 / 129 notes |
| ring-of-fire | idle / player | lost 2.3 s / won 45.0 s | lost 4.3 s / won 48.5 s | 111 / 111 |
| bouncy-bongo | idle / player | lost 5.0 s / won 69.5 s | lost 7.0 s / won 74.6 s | 84 / 84 |
| disco-drops | idle / player | lost 1.6 s / won 27.3 s | lost 3.7 s / won 29.3 s | 84 / 84 |
| tide-lanes | idle / player | lost 4.4 s / won 61.7 s | lost 6.4 s / won 66.8 s | 71 (52 + 19 long) / 52 |
| backyard-hoops | idle / player | lost 15 s / lost, 4 goals | lost 15 s / lost, 2 goals | not compared |
| ice-puck-panic | idle / player | lost 20 s / lost, 2 goals | lost 20 s / lost, 2 goals | not compared |
| sandcastle-siege | idle / player | lost 18.75 s / lost, 0 | lost 19 s / lost, 0 | not compared |
| pinball-alley | idle / player | lost 30 s / lost, 0 | lost 30 s / lost, 0 | not compared |
| mesa-gusts | idle / player | lost 15 s / lost, 0 (the wind) | lost 15 s / WON, 4 (no wind) | not compared |
| rope-drop | idle / player | lost 20 s / lost, 0 | lost 20 s / lost, 0 | not compared |
| planet-pop-quiz | right / wrong / alternate | won 6 / won 0 / won 3 | the same | 6, 0, 3 right |
| snack-smarts | right / wrong / alternate | won 5 / LOST (lives) / won 3 | the same | 5, 0, 3 |
| animal-know-it-all | right / wrong / alternate | won 8 / won 0 / won 4 | the same | 8, 0, 4 |
| lighthouse-key | first / last | won s5 / lost s7 | the same | the same endings |
| snow-day-detour | first / last | won s4 / lost s5 | the same | the same endings |
| robot-on-the-roof | first / last | won s4 / lost s6 | the same | the same endings |

What differs and why (no game is faked to match): **every flick game**: the player's goals differ (v1 aims sideways
and times a power meter, banks off the side walls and the ceiling; v2 pulls back a slingshot on an open screen, the
heights fitted; the wind is left out, so mesa-gusts is easier), the outcome with no input is the same; **every score
but the quiz's right answers and the runner's coins is on a new scale** (the runner's metres at the v2 pace, 1.1 to 1.6
times v1's points; a note or a right answer 1 point against v1's 10 to 150; a story scores nothing, v1 10 a scene and 50
a good ending): old best scores and challenges of a converted game are not comparable (an owner decision, HANDOFF);
**tap-timing** waits the runtime's 2 s lead before each card's first note; the **runner's** hills are flat, its widest
gaps and longest crate rows are narrowed to one v2 jump, a double jump is one jump, a duck is a hold, a hazard too
close for one v2 jump moves (`fitJumps`: in the catalog a few a game, a crate before a gap); the runner's rewarded
continue (step 34) is not offered on v2 (a deck declares no reward).

### Decisions of step 13

- Converted as it loads, nothing stored changes: the converter is pure, so the game origin converts a v1 game when the
  switch is on; the catalog JSON, the creator games on Supabase and the v1 golden stay as they are (no migration, no
  backfill); `catalog:check` and `games:sql` unchanged.
- The retirement is a switch, OFF: on in a build only with `VITE_SAP_V2_CONVERTED=1`, `?v2=1` on a dev page (the e2e);
  a refused conversion plays v1; the inline route (Lite) stays v1 until Lite writes decks (PROVISIONAL: Lite's Play it
  then differs from the feed while the switch is on).
- The diff crosses by INTENT, not by input log: v1's flick aims sideways on a meter where v2 pulls back, and the two
  tracks are laid by different physics, so each runtime's thumb plays the same intent from its own state and what a
  player would notice is compared (the ending, when, how far, the score on each one's scale). The converted catalog's
  own v2 runs are a new golden (`tools/convert/src/converted-golden.json`): the deck's hash and each intent's input log
  replayed to the tick; `packages/runtime/src/golden.json` (the fixtures) and the v1 golden are untouched.
- The runner is time-preserving: v1's track rebuilt with the engine's own draws and read on the clock, laid by beats so
  a hazard comes at v1's second at any pace (the v2 pace is hectic for every runner: v1's are all faster than v2's
  fastest); Gravity normal (a jump about v1's 105 px high), feather-weight for a light game.
- A converted game's pack is its hero's library look (the eight looks are packs), its pictures v1's own URLs (the same
  SVGs), its sounds the pack's (v1's per-game sound looks are not carried; noted).
- PROVISIONAL (the owner may change them): scores on the v2 scale (no rescaling seam); a flick game of 9 or 10 levels at
  the Studio tier; the story's place is the first scene's for every page; v1 sound styles as music (chip and bubble
  party, soft calm, buzz driving).

## What step 14a built: Studio's shell, the world, the tray, the dials, undo as patches (`apps/web/src/studio`)

Built on 2026-11-26 (box `e2studi`, group 5; built despite a weak review, approved in the planning chat). Step 14 is split
in parts, each working, tested and committed: 14a (this) the shell, the paused world, tap a thing, the dials, undo as
JSON patches, drafts on the device, Play it; 14b pinch two things (a touch rule from the fixed grid) and teach by doing
(a drawn path, a traced ground); 14c the deck row and the rule cards' timeline (step 12's readings) and Modes; 14d
Publish (the publish function's deck branch). The runtime, the deck package, the converter, the goldens and the six
loop decks are unchanged; Lite and the feed are untouched but for the More door on Your games.

| Part | Where | What |
|---|---|---|
| The door and the route | `create/Create.tsx` (`MORE_COPY`, the lazy `Studio`), `create/route.ts` | Your games' "More" section and its ghost "Open Studio"; `&studio=1` (home), `&deck=<id>` (the world), `&test=1` (Play it), `&start=<starter>` and `&open=<Lite id>` (a home row's link, made once in place), the dev and lint seeds `&deck=seed-<starter>`, `&tray=seed`, `&dials=seed`; every one in `CREATE_PARAMS` |
| The chunk | `apps/web/src/studio/` (its own lazy chunk, `@sap/deck` and `@sap/deck/convert` its imports; the web app now depends on `@sap/deck`) | `Studio.tsx` (`Studio`, `StudioHome`, `StudioWorld`, `TraySheet`, `DialsSheet`, `StudioTest`, `STUDIO_COPY`, `STUDIO_PACE` 0.4, `TRY_MS` 5000) |
| Drafts | `drafts.ts` | `sap:studio:<owner>` `{v: 1, decks: [{id, deck, createdAt, updatedAt, from?, notes?}]}`, at most 30 an owner, newest edited first, memory where storage refuses; Clear everything forgets it with every `sap:` key; `newStudioId` (`s-` and ten) |
| Where a game starts | `starters.ts` | `STARTERS` (step 3's eight fixtures: one per card kind and the mixed one), `deckFromStarter` (a copy under the new id and the creator's name), `deckFromLite` (`convertGame` under the new id, the `lite` field kept, the notes as plain lines; a refusal is one line) |
| Undo as JSON patches | `patch.ts` | RFC 6902 `add`/`remove`/`replace` with JSON Pointers: `diff` (objects key by key, arrays by index then the tail), `applyPatch` (a copy), `stepOf` (forward and back), `record` (a run of one key, a dial tried word after word, is one step), `undo`, `redo`, `HISTORY_MAX` 100 |
| The tray and the dials as data | `tray.ts` | `thingTray(deck, id)`: the six rows of pills (`thingStickers`' labels), each pill's choices from step 11's closed lists filtered by the fits (`bodySuits`, `verbFits`, `moveFits`, `CONTROL_FITS`; Walks a path only with a path), a Control change through `swapControl` (the card follows the verb), Touch's fates and Take it off, Counts carried; `tryEdit` (an edit held to `validateDeckForPlay`, refused in its own words); `dialRows`, `dialWord`, `setDial` |
| The world | `StudioWorld` | the deck on the inline route (`sap:game` with `v: 2`, step 4) in a GameHost; it draws its first frame and is paused there (`first-frame` → `sap:pause`), so a finger lands on what it sees; a tap asks the runtime (`sap:hit`, a thing is `{kind: 'part', id}`) and opens that thing's tray; every edit restarts the frame on the new deck, is one patch step and is saved at once |
| Tests | `studio/*.test.ts(x)` (patch 6, drafts 7, tray 7, Studio 5), e2e `studio.spec.ts` (2) | the patches over random decks both ways; every starter's every offered choice plays (or is refused in words); the runner-to-slingshot pair through the tray; the More door to Play it in jsdom and on the phone (a finger on the frog aimed by the frame's `__sapParts`) |

### Decisions of step 14a

- Studio's world is PAUSED for real, not slowed: Lite's preview idles at 0.4 and its demo plays (a Run card's frog dies and
  the preview loops "Game over"), which in Studio left nothing to tap; the world draws its first frame (every thing where
  the card puts it) and holds there; "Try it for 5 s" runs it at full pace, then it holds still where it got to.
- A dial is set for the whole game (PROVISIONAL): the deck's word, every card's own value for that dial taken off. Per-card
  dials come with the deck row (14c).
- A Lite game opened in Studio is a COPY under a new `s-` id (PROVISIONAL): Lite cannot read a deck back, so the Lite game
  stays as it is and editable in Create; the converter's notes show under the world.
- Edits are held to the PLAYER's check (`validateDeckForPlay`); names are checked at Publish (14d), as Lite's are, so a
  creator is never stopped mid-edit by a word they have not finished.
- Done on the tray is a ghost pill (the canvas draws it pink): Play it is the screen's one pink (design.md).
- What a tray cannot swap yet is shown as a state, not a control: the picture's source (the Hero tray, step 16), a traced
  ground (teach by doing, 14b); a new touch rule is a pinch (14b).

## What step 14b built: pinch two things, teach by doing, and two fixes to the paused world (`apps/web/src/studio`, `render.ts`)

Built on 2026-11-26 (box `e2studi`, group 5; built despite a weak review, approved in the planning chat). The deck
package, the converter, the goldens and the loop decks are unchanged; the runtime changed in its renderer only (display,
no tick: the v2 golden and every replay are the same); Lite and the feed are untouched.

| Part | Where | What |
|---|---|---|
| Pinch two things (screen B) | `rule.ts`, `Studio.tsx` `RuleSheet`, the world's pointer handlers | the second finger down on the world's layer asks the runtime what is under each finger (two `sap:hit`); two different things open "When Frog touches Coin…" (`pairOf`: the card's hero, else a thing with a Control or Counts tray, wears the rule); the one fixed list as tiles, the canvas's eight first (`RULE_GRID`), the rest behind More (`RULE_MORE`), each with the deck's first value (`thenStarter`; Open a door opens the pinched thing) and its values as chips (`ruleValues`: the counts +1 each and −1 for lives, things, other cards, the sky, speed, music and darkness words; a typed line for Say a line); "And the coin" with the four fates; "Reads as" (`ruleReads`); Try it (the rule on a copy, the world at full pace for 5 s); Stick it on (`withRule`: the pair's first rule replaced, its face kept, else added; one patch step, held to `tryEdit`). The tray's Touch row has its "+" (the other things: the same sheet, the keyboard's way) and a worn rule's "Change what happens" |
| Teach by doing (screen C) | `teach.ts`, `Studio.tsx` `TeachSheet`, the world's teaching state | "Teach it by doing" on every tray opens "Teach Frog by doing" with the lessons the thing can take (`lessonsFor`): Draw a path (a body that can walk one) with "What the block will do" (Repeat it, Do it once, Do it when you get close), Trace the ground, Tap a beat (a deck with a Beat card), Say a line. Draw it, Trace it and Tap it restart the world at its card's start and hand it to the finger: the pill says what to do, the layer takes every drag (`touch-action: none`) or tap, the drag is drawn over the world (`teach-trace`), the bar becomes Stop · Record again · Keep it (pink). Keep it writes `withPath` (a deck `path` of offsets in ms from `pathFromDrag`: stage units by the letterbox's scale, a sample every 40 ms and where the finger lifted, at most 256 points and 60 s; Moves → Walks a path), `withGround` (`traceFromDrag` through `worldMapOf`: a thing the frame drew on the first frame takes the camera and the letterbox off; the deck's ground, else a new still "Ground" in the pack's tile, wears the outline and its placements move so the first starts where the line does), `withBeat` (the first Beat card's beat by `beatFromTaps`, snapped to an eighth at 120 a minute keeping the thumb's lag, a second in, lanes by where the finger landed) or `withLine` (the hero says it as its card starts: a start → say rule card; any other thing when the hero touches it: a touch rule on the hero) |
| The paused world's HUD | `styles/studio.css` | the way back and the pill stand in a paper band ABOVE the game frame (`--world-chrome`), so the runtime's own counters (the lime score sticker, the hearts, a battery) and a card's opening sticker show whole |
| The backdrop over the side bars | `packages/runtime/src/render.ts` (`canvasSpan`, `drawSky`, `drawLayers`) | the sky's bands, the stand-in hills and the pack's three layers span the canvas, the letterbox's side bars included |
| Tests | `rule.test.ts` 5, `teach.test.ts` 5, `Studio.test.tsx` +2, `render.test.ts` +1, e2e `studio.spec.ts` +3 (`helpers/gestures.ts` `pinch`, `fingerPath`'s `restMs`) | every pair of every starter under every offered effect and fate plays or is refused in words; a dragged path, a traced ground, a tapped beat and a line keep the deck playable; two CDP touch points on the frog and the ground make a rule on the phone and a vertical swipe on the world stays the page's scroll; the path, the ground, the line and the beat are kept on the device |

### Decisions of step 14b

- Why the first frame's far scenery stopped short: not the camera nor the first tick. Studio's world is wider than 9:16
  (412 by 655 on a Pixel 7), so the runtime letterboxes the 360-unit stage with side bars of about 21 px; the sky's
  horizon band and every pack layer were drawn from stage x 0 to 360 only, so at the camera's start (the layers' first
  tile at 0) the bars showed the bare sky beside the pale band with a hard edge. The feed's card is taller than 9:16 (no
  side bars), and in play a moving camera pushes the layers' first tile left of 0, which hid it. The backdrop now spans the
  canvas; things, the ground strip and the HUD stay on the stage (the world is 360 units wide).
- The pill was not moved down onto the game nor the score hidden: the score, the hearts and the card's opening sticker are
  the game as a player sees it ("every dial changes the game you can see"), and the top 140 units of the stage are the
  runtime's (the HUD, then the sticker). The chrome row went into a paper band above the frame instead; the frame is that
  much shorter and letterboxes a little narrower.
- A pinch is read at the second finger's touch-down (two `sap:hit`s), never from the fingers' motion: it needs no
  `preventDefault`, survives the browser taking the gesture after (`pointercancel`), and a click within 0.8 s of it is not
  a tap. The layer's `touch-action: pan-y` keeps a one-finger vertical drag the page's scroll and lets no pinch zoom the
  page from the world (Lite's stage allows `pinch-zoom`; here two fingers are the editor's).
- The keyboard's way to a rule is the tray's Touch "+" (the other things as choices), not a pairing mode on the
  "Everything you can tap" chips (PROVISIONAL): one path, through the tray the keyboard already reaches.
- The rule's subject is the player's thing (the card's hero, else a thing with Control or Counts), whichever finger came
  first; the sheet sets the pair's first rule (a said line is its own rule).
- Teaching restarts the world at its card's start (a try may have run it on) and freezes its size: a frame resized while
  paused loses its picture (the runtime's canvas is cleared by a resize and nothing is drawn while paused). The world's
  measure skips while a lesson is shown, and the teaching bar is as tall as Play it's.
- A traced ground goes on the deck's ground (a still `huge` strip or a traced line; the thing itself when it is one), else
  on a new still "Ground" wearing the pack's tile; all its placements on the card move together. The finger maps to world
  units through a thing the frame drew on the first frame whose start the deck knows (a still thing placed once, else the
  hero), so a scrolled camera comes out right (an Aim card's frame zoom is not taken off).
- A tapped beat starts a second in and snaps to an eighth of the packs' 120-a-minute loops keeping the thumb's lag
  (`beatFromTaps`'s rule); the world holds still while it is tapped (no loop plays in a preview).
- Say a line: the hero says it as its card starts, any other thing when the hero touches it (PROVISIONAL: the canvas draws
  the line on the thing; a `say` effect names no speaker). Lines are read by the text filter at Publish (14d).
- After Keep it a path or a beat runs for five seconds (the world shows what it learned); a floor shows at the card's
  start, where it was drawn.

## What step 14c built: the deck row, the rule cards' timeline and Modes (`apps/web/src/studio`)

Built on 2026-11-26 (box `e2studi`, group 5; built despite a weak review, approved in the planning chat). The deck
package, the runtime, the converter, the goldens and the loop decks are unchanged (the runtime gained one test: a switch to
a mode that swaps nothing wears the thing's own trays again; no seam was needed); Lite and the feed are untouched.

| Part | Where | What |
|---|---|---|
| The deck row (screen D) | `deckrow.ts`, `DeckSheets.tsx` `DeckRow`, `AddCardSheet`, `CardSheet` | under the world: "A game is a deck of cards", the picked card's heading ("Card 1 of 4 · Run", `cardHeading`), the row of small cards (number and kind, the picked one lime) with the words of the rule that moves the game on between them (`deckRow` from `cardExits`: "homework eaten reaches 10"), the dashed "+" (Add a card: the seven kinds with their lines and "4 of 8 cards", `cardRoom`), what travels (`travelSentence`) and the picked card's "Rules · 3 of 12 cards"; a tap picks a card, a second tap opens its sheet ("Reads as" `cardSentence`, Move earlier, Move later, its rule cards, Take it out) |
| The world on the picked card | `deckrow.ts` `worldDeck`, `pickedCardOf` | the inline route plays a deck from its first card, so the world plays a COPY of the row rotated to the picked card (its next card stays its next); the creator's deck keeps its order; hit tests, pinches, Try it and teach by doing all act on the card shown (`worldMapOf`, `withGround`, `withBeat`, `withLine`, `lineOf` take the picked card) |
| A new card | `deckrow.ts` `newCard`, `addCardOf`, `moveCardBy`, `takeOutCard` | the starter card of its kind (step 3's fixture, one that plays), with the deck's own things in it where they fit: the starter's hero becomes the deck's player when the player has a verb that plays there (else it comes with the card under a free id: an Aim card brings its ball to a frog's game), a thing of the same id is the deck's own (the ground), a count of the same role is the deck's own (the score, the lives), whatever else the card needs comes with it (a lily, a drum and its beat); its switches to the starter's other cards and its `next` stay behind; `addCard` at the cap refuses in its words; a card taken out (`removeCard`) takes the things, counts, paths and beats only it used (the score and lives stay), so a card added and taken out leaves the deck as it was |
| Per-card dials | `tray.ts` `setCardDial`, `dialWord(deck, dial, card)`, `dialRows(deck, card)`; `DeckSheets.tsx` `DialScope` | in a deck of more than one card the dials sheet sets the picked card's own word ("This card", the default; a word the card would feel anyway is dropped), or the whole game's ("Every card": 14a's `setDial`, the cards' own value taken off); a one-card deck keeps 14a's sheet |
| The rule cards' timeline (screen 6) | `moments.ts`, `DeckSheets.tsx` `RulesSheet`, `MomentSheet` | "Rules · 3 of 12 cards" (`rulesHeading`): the card's rule cards as rows on its timeline (`timelineRows` from `momentTimeline`: "0:15", "Start", "Any time", each its `momentSentence`), the touch rules of the things on the card beside them (read only: a pinch changes them); a rule card's sheet "When this, then that": the eight WHENs as tiles (`RULE_WHENS`, each filled by `whenStarter`, faded where the card cannot take it: "You miss" off a Beat or Ask card), their values as chips (`whenRows`: 5 to 60 s, which count and 0 to 50, the misses, who touches what, a light, a breaking thing), the THENs (`RULE_THENS`: the canvas's six and the box's two as tiles, the rest behind More, `thenStarter` and `effectFitsTrigger`), their values (`thenRows`: 14b's `ruleValues`, the other cards, 1 to 5 s of slow motion, a spawner on or off, a mode) or the typed line, Once or Every time (only for a WHEN that can come again), "Reads as", Try it, Stick it on (`withMoment`: `addMoment`, or replaced in place), Take it off (`removeMoment`) |
| Try it from the moment | `moments.ts` `tryMoment` | the card played for five seconds with the rule card brought to its first second (a WHEN that waits for a time, a count, a miss, a best, a light or a break comes at 1 s, a repeating one once; a touch and the start as they are), on a copy |
| Modes | `modes.ts`, `DeckSheets.tsx` `ModesSection`, `ModeSheet`; `rule.ts` `ruleValues` (mode), `withRule` | under the tray's six rows: "Modes", Normal (the thing as it is) as a state tag, its modes as pills, the dashed "+" with the free names of a closed list (`MODE_WORDS`: angry, happy, sleepy, fast, giant, tiny, ghost, hat); a new mode starts a size up (`addMode`), its sheet ("Frog's Angry mode") swaps the Look's size, the Body and the Moves (`modeRows`: only words that fit the thing's controls and the mode's body; a word the same as the thing's own takes that swap off), reads it (`modeSentence`), lists what switches it on (`modeSwitches`: rule cards and touch rules, the state machine's arrows), Add a switch (a rule card on the picked card whose THEN is this mode) and Take it off (`removeMode`: its switches with it, and Normal once alone); a THEN "Mode" names every moded thing's modes and its Normal (`modeEffects`), a switch to Normal writes the swap-less `normal` mode first (`withNormal`) |
| The traced ground on a framed Aim card | `teach.ts` `worldMapOf` (`frameScale`) | 14b mapped the finger by the letterbox's scale alone, so an Aim card's `camera: frame` zoom put a traced floor in the wrong place: the frame's own scale now comes from the two still things placed once that stand farthest apart (their boxes' distance over their starts'), the letterbox's when there are none |
| Tests | `deckrow.test.ts` 6, `moments.test.ts` 5, `modes.test.ts` 5, `DeckSheets.test.tsx` 5, `tray.test.ts` +1, `teach.test.ts` +1, runtime `moments.test.ts` +1; e2e `studio.spec.ts` +2 | a card of every kind added to every starter plays; every WHEN and THEN offered on every card of every starter sticks on and plays or is refused in words (over 600); every choice of a new mode's sheet on every starter's things plays; on the phone: the mixed starter's row, card 3 picked and played by the world's runtime (`__sapRuntime().card`), a Beat card added, moved and taken out, the quiz's own Night; a rule card from the fixed list tried and stuck on, an Angry mode with its own body and a rule card that switches to it |

### Decisions of step 14c

- The world shows the picked card by playing a copy of the deck with the row rotated to it (`worldDeck`), not a runtime
  seam: the inline route, the player, the replays and the goldens stay as they are, and a copy rotated (rather than cut)
  keeps every `go` and `next` pointing at a card that is there. The counts start at their start on the card shown (in play
  they arrive carried); the card after the last one shown is the deck's first (in play the game is won there).
- A new card is the starter card of its kind with the deck's own things where they fit (PROVISIONAL): a blank card of a
  kind would not play (an Aim card with no shot, an Ask card with no question), and the canvas's line "your frog, your
  coins and your rules travel with you" asks that the player's own thing, counts and rules carry into it. The player plays
  there when it has a verb that does (`CARD_VERBS`); an Aim card added to a jumping frog's game brings its own ball rather
  than giving the frog a second control.
- Per-card dials (14a's PROVISIONAL whole-game dials give way, PROVISIONAL in turn): a deck of several cards sets the picked
  card's own word by default, with "Every card" for the whole game; a one-card deck writes the deck's word as 14a did.
- Try it brings the moment to the card's first second (PROVISIONAL): the canvas draws "Try it from 0:25", and the runtime
  cannot start a card part-way (its run is its seed and its input log, from the card's start); five seconds of the world
  with the rule card come at 1 s show what it does.
- Modes (PROVISIONAL): a mode swaps the Look's size, the Body and the Moves (`ModeSchema` takes a whole look, so a picture
  of its own waits for the Hero tray, step 16); its name is one of eight fixed words (nothing is typed); a new mode starts a
  size up so it shows the moment it is switched on; "Normal" is a mode that swaps nothing, written only when a rule card
  switches back to it, and counts toward the four (`MODES_MAX`). Modes sit under the tray's six rows, not as a seventh tray
  (the canvas has six).
- The WHEN and THEN tiles wear the feel words of the one list (Time reaches, Count reaches; Sky, Speed, Slow motion), as
  14b's rule sheet does; the canvas's chips with their values ("time reaches 30 s", "night falls") are each rule card's
  row and its "Reads as". Values are chips from short fixed lists plus the value worn now (5 to 60 s, 0 to 50, one to five
  misses, 1 to 5 s of slow motion); only Say a line is typed.
- Once or Every time shows only for a WHEN that can come again (`validateDeck` refuses "every" at the start or a time).
- A card taken out takes what only it used (things, counts but the score and lives, paths, beats), so the add-and-remove
  round trip is clean; a card's rule cards that switched to it go too (`removeCard`).
- The deck row's small cards are controls, 52 px tall like every control (gate 39b); the row scrolls sideways inside itself
  (the page never does). Two ghosts that share a sheet's foot stand one over the other under 23rem (14b's "Teach it by
  doing" overran its half at 320 px).


## What step 14d built: Publish's deck branch, Copy to another game, and the readings in plain English (`apps/web/src/studio`, `apps/api`, `@sap/deck`)

Built on 2026-11-26 (box `e2studi`, group 5; built despite a weak review, approved in the planning chat); it ticks step 14.
Built and tested LOCALLY: nothing deployed, no database write, the migration written and left for the owner. The runtime,
the converter, the goldens, the loop decks, Lite, the feed and v1.1 are unchanged (Studio's starters and the publish
function's v1 path untouched in behaviour).

| Part | Where | What |
|---|---|---|
| Publish on the phone | `studio/publish.ts`, `Studio.tsx` (the bar, `StudioHome`), `drafts.ts` | the bar's cream Publish beside the pink Play it (Lite's build); first, on the phone, other games' names (`deckNameProblems`: the title is `title`, every other name `words`; refused naming it, nothing sent) and the deck's whole check (`validateDeck`); then the poster of the first card, `checking`, and the answer on the Studio draft (`StudioDraft.submission` checking, live, refused with its reason and the name, waiting, local; `published`, `poster`, `media`; `drafts.mark`): Lite's lines ("Checking the title, the words and the pictures…", "<title> is live. Everyone can play it now.", the calm reasons of `PUBLISH_REASON_LINES`, Fix it to Name it or to the thing's tray); Studio's home rows wear Lite's lime tag (Live, Checking, Not published, Waiting, On this device) and send a waiting game again when Studio opens (`flushStudio`). The seam is Lite's (`appPublishSync`, `CreationsSync`, `supabase/publishApi.ts`), unchanged |
| Name it | `Studio.tsx` | the game's title under the world's chips in the editor's field build (`studio-name`; a run of letters is one undo step); Publish's Fix it for a title lands here |
| The poster of the first card | `studio/deckPoster.ts` | `deckPosterPlan` (the card's time of day as the runtime's sky, the pack's three layers unless the card shows the sky only, every placed thing at its size where the card puts it, a ground strip as its tile across) and `renderDeckPoster` (the pack's `pack.json` and atlases from this origin, Lite's encoder and budget); the creator's own pictures are not drawn |
| The deck branch of the creator check | `packages/deck/src/creator.ts` (`validateCreatorDeck`, `CREATOR_DECK_MAX_BYTES` 64 KB, `LIBRARY_ART_PATTERN`, `creatorPacksOf`, `libraryBytesOf`, `creatorPictureRefs`, `isPictureIssue`), `names.ts` `deckNameProblems` | the size, the player's check at the Studio tier, then the creator rules (an id of the games table's rule, an engine game, no `preview`, `remix` or `bricks` yet, every picture the pack's slot, a checked key the bucket weighed or a library picture the library knows; a picture on the device is a picture issue), then the pack's slots and the game's weight (`checkDeckWeight` from the sizes given) |
| The publish function's deck branch | `apps/api/src/publish.ts` (`checkDeck`, `LIBRARY_INDEX_URL`), `gameText.ts`, `env.ts` (`ASSETS`, `MediaObject.size`), `testing.ts` (`fakeAssets`, `studioDeck`, `deckLookArts`, the fake SQL's deck pictures) | a body whose `game` says `v: 2`: the account and profile as before; the deck's own pictures (one on the device `picture`; an adult's checked keys weighed by R2's `head`, a teen's read back and checked as drawings, no band no own picture); `/packs/packs.json` and `/library/library.json` read through the Pages project's `ASSETS` binding (unreachable: 503 `unavailable`, no binding: `not-configured`); `validateCreatorDeck`; then `open_publish`, `deckNameProblems`, the text filter on the title and `deckTexts` (things, counts, cards, Ask and Tell words, Dress labels, every said line of a touch or a rule card), the poster and `close_publish` exactly as v1's |
| The SQL | `supabase/migrations/20261126010000_studio_decks.sql` (NOT applied), `supabase/tests/studio_decks.sql` (not run) | `private.deck_pictures`, `private.creator_deck_issue`, `private.deck_template_key`, `private.deck_category`; `private.publish_issue` and `public.close_publish` re-made with a deck branch (its shape, every look's picture under the same rules, the row's template key and category) |
| Copy to another game | `studio/copy.ts` (`copyThingInto`, `COPY_COPY`), `Studio.tsx` (`CopySheet`, the tray's ghost), `deckrow.ts` (its renaming helpers exported) | the canvas's screen A button: the device's other Studio games as rows; a pick copies the thing (its six trays, touch rules, modes, carried counts, path) into that game as one edit kept on the device, its id renamed when it clashes (`frog-2`), what its rules name taken from that game by id or brought in unplaced, a count of the same role that game's own, a rule that goes to a card left behind and said; placed on that game's first card where it stood; "Bee is in Frog Hop now, on its first card." and Open it |
| Starters as the creator's own | `studio/starters.ts` `deckFromStarter`, `deckrow.ts` `starterOf` | a starter's copy leaves behind what is not the creator's: the mixed starter's remix credit, the Dress starter's sample "Drawn by you" (another account's checked key), a preview; a new card is taken from such a copy, so every Studio game can be published |
| Every look is a picture | `packages/deck/src/art/weight.ts` `deckArtRefs` | a Dress card's extra rows (step 10b's garage) and every look's `segment` and `lit` were missed: publish weighs and checks every one |
| The readings in plain English | `packages/deck/src/trays.ts` (`MODE_WORDS`, `NORMAL_MODE` moved here from Studio, `modeThenReads`, `modeTouchReads`), `cards.ts` | a mode switch read "the frog turns hat": now "the frog gets angry", "gets happy", "gets sleepy", "speeds up", "grows giant", "shrinks to tiny", "turns into a ghost", "puts on a hat", "goes back to normal" (a touch: "make the frog angry", "put a hat on the frog", "turn the frog back to normal"; any other mode id "switches to its boost mode"); "Score start afresh" now "Score starts afresh" |
| Tests | deck `creator.test.ts` 6, `readings.test.ts` 4; api `publishDeck.test.ts` 12; web `studio/publish.test.tsx` 8, `copy.test.ts` 4; e2e `studio-publish.spec.ts` 3; `lint:design` +2 pages | the deck branch on the api's local fakes (every starter Studio offers goes live; refusals before anything opens; pictures for an adult, a teen and no band; library art; the 6 MB weight; names as title and words; a said line through the filter); every mode word and Normal as a THEN and a touch; a sweep of every reading the harness makes (fixtures, loops, 192 random decks: over 5,000 lines) for broken patterns; every thing of every starter copied into every other starter plays; on the phone: a name refused before the request, Checking with the deck (`v: 2`, no template, no preview) and its poster sent, live, Live on Studio's home, a server refusal, the bee copied into another game and opened there |

### Decisions of step 14d

- The deck branch of the creator check is `@sap/deck` `validateCreatorDeck`, not `@sap/templates` `validateCreatorGame`: the
  deck package already reads the templates for its converter, so the templates cannot read the deck (a cycle). The publish
  function branches on `isDeckJson`; the v1 path is unchanged.
- PROVISIONAL: a deck publishes at the Studio tier (50 cards, 200 things) during the beta (PLAN step 21: "free during the
  beta"); a deck's JSON is held to 64 KB as a v1 game's (the request's cap), SQL allowing jsonb's spaced-out text 96 KB.
- PROVISIONAL: `preview`, `remix` and `bricks` are refused at publish until the steps that check them (15 bricks, 22 remix);
  Studio's starters leave the mixed starter's credit to a made-up original and the Dress starter's sample picture behind.
- The game's weight is read where it lives: the pack's bytes and slots from the Pages project's own `packs.json`, a library
  picture's from `library.json` (both through `env.ASSETS`, the static files every Pages Function has), an own picture's
  from R2's `head` (a teen's drawing from its bytes); an index out of reach answers 503 `unavailable` (fail closed, nothing
  opened).
- PROVISIONAL: a deck's row in the games table is `deckTemplateKey` (its Lite template, else `deck-<first card's kind>`) and
  the category of its first card that is not a Dress card (run and arena runner, aim physics, beat timing, ask quiz, tell
  story; Dress alone story): the five categories stay.
- A live Studio game is NOT added to this device's feed (Lite's are), and other apps' feeds drop it today: the feed's
  `checkCreatorGame` reads v1 games only and the feed stays untouched (`e2scope`) until the catalog step (PLAN step 20, "new
  decks enter through the exploration slot") teaches it decks. Until then a live deck is in the server's games table and
  on Studio's home as Live.
- PROVISIONAL: the poster is drawn from the first card (the pack's frames where the card puts its things), not the world's
  frame (a cross-origin frame the editor cannot read); the creator's own pictures are not drawn on it.
- "Name it" stands under the world (the canvas's screen 7 has "Name it"): a refused title needs somewhere to be fixed.
- PROVISIONAL: Copy to another game places the copy on that game's first card where it stood on its own; what its rules name
  is that game's thing of the same id, else brought in unplaced; a count of the same role is that game's own; a rule that
  goes to a card stays behind and says so. One save of that game (its undo history lives in its own world).
- PROVISIONAL: the mode switches' words (above); a THEN reads after its thing, a touch after its plural subject.

## Studio as built (v2.0 step 14, parts 14a to 14d)

Studio is the world as the editor: a lazy chunk behind Your games' More door (`apps/web/src/studio`). Its home lists the
creator's Studio games (with where Publish stands), eight starter decks (one per card kind and a mixed one) and the creator's
Lite games, which open as converted copies with the converter's notes. The world is the deck itself on the v2 runtime,
paused on its first frame: a finger tap on a thing opens its sticker tray (six rows of feel words, only words that fit, the
card following the verb, Modes underneath, "Reads as", Teach it by doing, Copy to another game); two fingers on two things
open their touch rule from the one fixed list; teach by doing draws a path, traces the ground, taps a beat or says a line;
the rail's Undo and Redo walk JSON patches and Feel opens the dials (per card or for every card); the deck row picks,
adds, moves and takes out cards under the caps, and each card's rule cards sit on its timeline (WHEN and THEN from the fixed
list, Try it, Stick it on). Every edit is one patch step held to the player's check and kept on the device at once. The bar
holds the pink Play it (the game full-screen on the v2 runtime) beside the cream Publish (names on the phone, the poster of
the first card, the publish function's deck branch, Checking, Live or a calm refusal with Fix it). Not yet: remix (step 22) and
the feed playing published decks (step 20); drawing a thing's own picture came in step 16 and recording a reaction in step 17.
Since step 15 (below): Brick Maker and the brick shelf (a "Bricks" group under the world). Since step 16 (below): the Hero tray (a thing's or a mode's picture, drawn with v1.2's pixel tool or picked from the pack; "Draw a thing") and a Report button on the brick shelf. Since step 17 (below): Record a reaction, the teach sheet's fifth lesson (the game plays while the finger taps, holds and drags; the recording becomes the thing's moves, the game's beat or when copies of the thing come), with every finger lesson read from one recorder of strokes. Since step 27 ("What step 27 built"): no More door; Studio is one ⋯ away from a game on the Create tab's root, and its world goes back there.

## What step 15 built: Brick Maker and the brick shelf (`apps/web/src/studio`, `apps/api`, `@sap/deck`)

Built on 2026-11-26 (box `e2brick`, group 5). Built and tested LOCALLY: nothing deployed, no database write, the migration
written and left for the owner. The runtime, the converter, the goldens, the loop decks, Lite, the feed and v1.1 are
unchanged. A brick is step 3's `BrickSchema`, a JSON fragment of the same closed vocabulary as a deck: things (with their
six trays, touch rules and modes), the counts, paths and beats they name, rule cards (moments), and since this step `put`
(where its things stood). It drops into any deck; on the shelf it is credited.

| Part | Where | What |
|---|---|---|
| The brick in `@sap/deck` | `schema.ts` (`BrickSchema.put`), `validate.ts` (`validateBrickForPlay`: every rule of `validateBrick` but the names; `put` places only the brick's things), `creator.ts` (`validateCreatorBrick`, `CREATOR_BRICK_MAX_BYTES` 32 KB; `validateCreatorDeck` no longer refuses `bricks`) | the shelf's check: the size, the brick's own check, an id of the decks' rule, every picture a pack slot of the fixed kinds or a library picture the library knows; an own picture (a checked key, a picture on the device) refused (PROVISIONAL); names left to the publish, as a deck's |
| Brick Maker as data | `studio/brick.ts` (`brickChoices`, `makeBrick`, `brickTitleOf`, `brickSentence`, `BRICK_WORDS`) | on the card the world shows: the game's things to pick, the card's rule cards (one that goes to a card or starts a spawner stays in the game: `fits: false`); a brick of the picks with everything they wear, what their rules and the rule cards picked name brought along (another thing, a count, a path, a beat), a touch rule that needs a card left behind and counted (`left`), where they stood on the card (`put`, else a thing's first placement elsewhere), held to `validateBrickForPlay` |
| The drop into any deck | `studio/brick.ts` (`dropBrick`, `creditLine`, `BrickCredit`) | one edit on the card the world shows: every thing of the brick a NEW thing (`coin` → `coin-2` where the deck has one), a count of the same role the deck's own (score, lives; an `own` count by id and role, else renamed), paths and beats renamed, its rule cards on that card, its things where they stood (on a card that does not scroll, the group moved sideways as a whole, or pressed together when wider than a screen, and kept inside the world); a brick from the shelf credited once (`bricks: {id, title, creator}`, at most `BRICKS_MAX` 16); held to `validateDeckForPlay` (refused in its words, nothing changed); undo takes it out (one patch step) |
| The shelf on the device and the server's seam | `studio/shelf.ts` (`createBrickShelf`, `appBrickShelf`, `SHELF_KEY_PREFIX` `sap:bricks:`, `parseShelf`, `newBrickId`, `BrickSync`, `createBrickSync`, `appBrickSync`, `readShelfRows`, `brickProblem`, `publishBrick`, `flushShelf`, `shelfLine`, `SHELF_COPY`) | `sap:bricks:<owner>` `{v: 1, bricks: [{id, brick, createdAt, submission?}]}` (at most 50; Clear everything forgets it); a brick made lands there at once; for an account it goes to the publish function's brick branch (`{brick}`) with Studio's states (checking, live "on the shelf", refused with the brick's calm words or the name, waiting and sent again when Studio's home opens, a guest's local); the names and the brick's check on the phone first (nothing kept or sent on a refusal); the shelf for everyone read through `shelf_bricks` (each row held to `validateBrickForPlay`); dev stand-ins `window.__sapPublishToken`, `window.__sapBrickShelf` |
| The sheets | `studio/BrickSheets.tsx` (`BricksSection`, `BrickSheet`, `ShelfSheet`, `BRICK_COPY`), `Studio.tsx` (props `shelf`, `brickSync`; sheets `brick`, `shelf`; seeds `&brick=seed`, `&shelf=seed`), `create/route.ts` (`BRICK_SEED_PARAM`, `SHELF_SEED_PARAM`), `styles/studio.css` | under the world's chips the "Bricks" group (Make a brick · Drop in a brick, the game's credits "Made with Buzzing bee by kofi."); Make a brick (things as chips, the card's rule cards as timeline rows, what comes along, Name it, Reads as, Put it on the shelf, then See the shelf · Done); The brick shelf (Your bricks with where each stands, On the shelf with whose each is; a pick drops it on the card shown) |
| The publish function's brick branch | `apps/api/src/publish.ts` (`publishBrickBranch`), `testing.ts` (`ShelfFake`, the fake SQL's `open_brick_publish`, `close_brick_publish`) | `{brick}` in place of `{game}`: an account and its profile, `validateCreatorBrick` (the library's sizes through `ASSETS` only when it names a library picture), `open_brick_publish`, `deckNameProblems` over the brick (title `title`, the rest `words`, the names named), the text filter on its title then its words (`deckTexts` reads a brick), `close_brick_publish`; answers `{verdict: 'live', id, creator, publishedAt}` or a refusal as a game's |
| The SQL | `supabase/migrations/20261126020000_brick_shelf.sql` (NOT applied), `supabase/tests/brick_shelf.sql` (not run) | `public.bricks`, `private.brick_publishes`, `private.creator_brick_issue`, `private.brick_publish_issue`, `public.open_brick_publish`, `public.close_brick_publish`, `public.shelf_bricks`; `private.creator_deck_issue` re-made (credits only to bricks on the shelf, title and creator matching), `public.delete_my_data` re-made (bricks and attempts) |
| The live line in true words | `studio/publish.ts` `STUDIO_PUBLISH_COPY` | 14d's "<title> is live. Everyone can play it now." promised what no feed did (decks reach the feed with the catalog step): now "<title> passed the checks. It’s saved for when Studio games open to players.", "Passed the checks. Saved for when Studio games open to players.", "Passed the checks. Publish again to send your changes.", and Studio's home tag Ready (was Live); "Name it"'s hint "Give your game a name: its card shows it." (was "the card and the feed show it") |
| Tests | deck `creator.test.ts` +4; api `publishBrick.test.ts` 6; web `studio/brick.test.ts` 8, `studio/shelf.test.tsx` 7, `supabase/schema.test.ts` +1; e2e `studio-brick.spec.ts` 2 (and `studio-publish.spec.ts`'s live words); `lint:design` +2 pages | every thing of every starter, alone and with every rule card that fits, makes a brick the shelf takes; every starter's brick of each thing drops into every card of every starter and plays (or is refused in words); the id clashes, counts by role, renamed rules and rule cards, credits once, the 16-credit cap, the one-screen layout; the device shelf, the seam's body and lines, the trip's states; in jsdom the maker, the drop and undo, a shelf brick's credit, a name refused on the phone; on the phone make → shelf → drop into another game (the coin drawn by the world's runtime), and an account's brick for everyone, a shelf brick's credit and the game published with it |

### Decisions of step 15

- A brick carries `put` (new, optional): where its things stood on the card it was made from. Step 3's `BrickSchema` had no
  placements, so a dropped brick would have defined things the card never shows; `validateBrickForPlay` holds `put` to the
  brick's own things. On a one-screen card the group keeps its shape and is moved (or pressed) inside the world.
- Bricks live in Studio's world as a "Bricks" group under the chips, not on the tray (the tray's foot already holds three
  ghosts) nor in the deck row: a brick is several things and rule cards, not one thing or one card.
- PROVISIONAL: a brick on the shelf carries pack and library pictures only (an own picture or a drawing is refused on the
  phone and by the function and SQL): a checked picture belongs to its account, and a brick drops into anyone's game. The
  Hero tray (step 16) and remix (step 22) may revisit it.
- PROVISIONAL: a brick of the creator's own (made on this device) drops in without a credit; a brick from the shelf for
  everyone is credited on the deck once (`bricks`), and a deck's publish checks each credit in SQL against a published
  brick of that title and creator. So a guest's or an unsent brick never blocks a game's publish.
- PROVISIONAL: putting a brick on the shelf is the publish function's brick branch (`{brick}` to `/api/games/publish`), not a
  new function: the same account, names and text filter, open-then-close SQL and its own daily limit of 10 (the setting
  `publishes_per_day`, counted apart from games). No poster, no clip, no review queue: a brick has no report button yet
  (the owner hides one by hand). Anyone (guests too) may read the shelf; making and dropping bricks needs no account.
- PROVISIONAL: a rule card that goes to a card or starts a spawner, and a touch rule that goes to a card, stay in the game
  (a brick has no cards); the maker shows them faded and says so.
- The bar's live words say what is true (the driving chat's note on 14d): a published deck passed the checks and waits for
  Studio games to open to players (PLAN step 20); Studio's home tags it Ready.

## What step 16 built: the Hero tray in Studio, and a report path for the brick shelf (`apps/web/src/studio`, `supabase/`)

Built on 2026-11-26 (box `crdraw0`, group 5). Built and tested LOCALLY: nothing deployed, no database write, the migration
written and left for the owner. The runtime's simulation, the converter, the goldens, the loop decks, Lite, the feed and
v1.1 are unchanged (the runtime only DRAWS a small picture crisp and counts the pictures it loaded; the game origin's player
draws a checked drawing that came with an inline deck from that copy; GameHost hands an inline deck its own pictures as it
hands a v1 game its assets').

| Part | Where | What |
|---|---|---|
| The Hero tray as data | `studio/pictures.ts` (`PICTURE_COPY`, `PictureTarget`, `lookOf`, `pictureOf`, `withPicture`, `ownPictureRefs`, `localPictureRefs`, `withPictureKeys`, `withDrawnThing`, `THING_SLOT_KINDS`, `PackTile`, `slotLabel`, `packTiles`, `tileCrop`, `refsKeptBy`) | a thing's Look, or the look one of its modes swaps in (a mode back on the thing's own look takes its own off), wears a drawing (`photo:<id>` on the device, its `photos/...` key once checked) or a slot of the deck's pack (hero, enemies, props, tiles, UI bits); the deck's own pictures, those still on the device, and their keys written everywhere a look wears them (things, modes, Dress rows); "Draw a thing" as a new still thing (`drawing`, "Drawing", then `drawing-2`, "Drawing 2") placed mid-screen on the card the world shows; the pack's tiles cropped from the atlases by CSS (no canvas) |
| The Hero tray on screen | `studio/PictureSheet.tsx` (`PictureSheet`, `fetchPackManifest`, `Drawn`), `tray.ts` (`TrayPill.door`: the Look's picture is a door), `modes.ts` (a mode's Look row gains the door after its size), `DeckSheets.tsx` (`ModeRows`' door, `ModeSheet.onPicture`), `Studio.tsx` (the `picture` sheet, the pixel tool over the world, "Draw a thing", the game's drawings read from and kept in this device's photo store under the game's id, `photos` handed to the world's frame, Publish's check, Delete's prune; props `drawCheck`, `photoStore`; seed `&picture=seed`), `create/Create.tsx` (passes `drawCheck` by v1.2's `drawAccess`, and its `photoStore`) | the design canvas's screen 4: "Frog’s picture", Your drawings (the game's drawings as tiles, the dashed "+ Draw it", Edit this drawing), From the pack (the pack's pictures as tiles), the note on where drawings go, Done; Draw it and Edit open v1.2's pixel tool (`create/DrawSheet.tsx`, unchanged) for the thing, the mode or a new thing; a drawing is checked at "Use this drawing" for an account of 13 and over (v1.2's `POST /api/photos/check`), kept on the device for a guest; the world plays it at once |
| Publish with drawings | `Studio.tsx` (`checkDrawings`), `deckPoster.ts` (`deckPosterPlan(deck, pictures)`, `makeDeckPoster(deck, pictures)`, a sprite's `crisp`) | a drawing still on the device only is checked at Publish (an account of 13 and over), then the deck names its key (one undo step) and goes; a refused one stops with v1.2's calm line and Fix it to its thing, nothing sent; out of reach, the calm line "…stays on this device. Publish again when you’re online."; the poster draws a CHECKED drawing from this device's copy (crisp), never one still on the device |
| The world's frame gets the drawings | `game/GameHost.tsx` (`deckPicturePaths`: a `v: 2` inline game's own pictures, a walk over its JSON), `apps/games/src/play.ts` (`startRuntime`'s `resolveArt`), `packages/runtime/src/render.ts` (`picturesLoaded`; a picture of at most `DRAWING_MAX_PX` drawn without smoothing), `player.ts` (`inspect().pictures`) | the deck's `photo:` paths and checked keys go with it in `sap:game.photos` (this device's copies, read from the photo store), each checked again on the game origin (`readPhotoData`: a PNG or WebP data URL within the cap) and drawn from that copy; a checked key without a copy loads from the media bucket as before; a drawing is scaled up crisp |
| The brick shelf's report path | `supabase/migrations/20261126030000_brick_reports.sql` (NOT applied), `supabase/tests/brick_reports.sql` (not run) | `public.bricks.status` gains `review`; `public.brick_reports`; `public.report_brick(brick, reason)` (any session, a guest's too; never one's own; `reports_per_day` brick reports a day, 23514 `brick_reports_daily_limit`; the FIRST open report pulls the brick into review, off `shelf_bricks` for everyone, logged as `brick:<id>`); the review `private.brick_review_queue`, `private.restore_brick`, `private.remove_brick`; `private.brick_publish_issue` (a brick in review is paused), `private.creator_deck_issue` (a credit to a brick in review still counts) and `public.delete_my_data` (brick reports keep no reporter) re-made |
| Report on the phone | `studio/shelf.ts` (`ShelfReport`, `REPORTS_MAX`, `BrickShelf.reports`/`noteReport`, `parseShelfReports`, `BrickSync.report`, `REPORT_REFUSED_CODES`, `BrickSyncOptions.reportRow`, `reportedIds`, `reportBrick`; `flushShelf` sends the waiting reports; dev stand-in `window.__sapBrickReports`), `BrickSheets.tsx` (`ShelfSheet`'s Report, `BRICK_REPORT_LABELS`, `BRICK_COPY.report*`; seed `&shelfreport=seed`) | a brick on the shelf for everyone that is not the creator's own (not in Your bricks, not under the creator's own name) wears Report: the reasons, Send report; the brick is hidden on this device at once and the report kept beside the bricks in `sap:bricks:<owner>` (`reported`), sent through `report_brick` (one refused for good is never retried), else waiting and sent again when Studio's home opens |
| Tests | web `studio/hero.test.tsx` 13, `studio/shelfReport.test.tsx` 6, `supabase/schema.test.ts` +1; runtime `render.test.ts` +1; e2e `studio-draw.spec.ts` 2; `lint:design` +2 pages | the Hero tray's data (a thing's and a mode's picture, keys everywhere, a drawn thing that plays and takes stickers, the pack's tiles, the poster's checked drawing); on screen in jsdom: a pack pick, a guest's drawing kept on the device and handed to the frame, an account's drawing checked (a refused one not placed), Draw a thing, a mode's own picture, Publish checking a drawing and sending its key, a refused drawing stopping Publish with Fix it, Delete's prune; the shelf's reports as data and on screen; on the phone: a teen draws the frog with finger strokes, checked, worn under its key, loaded by the world's runtime; a drawn thing that floats; Publish sends the keys and a poster; a guest reports kofi's brick, gone from the shelf, the report named, still gone after a reload |

### Decisions of step 16

- A drawing in Studio travels exactly as v1.2's (the pixel tool unchanged, `POST /api/photos/check` WITHOUT `?slot`: the server
  tells a drawing from a photo by its bytes, palette only, at most 64 px; 13 and over publish it after the check, a guest's
  stays on the device). PROVISIONAL: step 6's slot frames (`?slot=hero`, a 256 px PNG) are for uploads of pack-sized art and a
  32 or 64 px drawing cannot fill them; the runtime scales a drawing up crisp instead (`DRAWING_MAX_PX`, no smoothing).
- PROVISIONAL: a game's drawings are one shelf ("Your drawings", the photo store under the game's id): any of them drops into
  any thing or mode of that game; Copy to another game carries the picture's path (the copy plays it from the same store);
  deleting a Studio game deletes its drawings but for those another Studio game on this device wears.
- PROVISIONAL: "Draw a thing" adds a still, medium thing named "Drawing" mid-screen (the middle across, 0.38 down) on the card
  the world shows, and opens its tray: a drawn thing takes stickers like any other.
- PROVISIONAL: a mode's own picture (14c left it here) is the same Hero tray for the mode alone; a Dress card's options keep
  their pictures (no door to them yet); photos of one's own are not offered in Studio (Create keeps them for 16 and over).
- The sticker maker from library parts is still not built: no pack has parts (whole pictures per slot); recorded, not faked.
- PROVISIONAL: the poster draws a CHECKED drawing from this device's copy (the publish function screens a poster with an own
  picture like a photo, step 14d), never one still on the device; a drawing still on the device is checked at Publish (an
  account of 13 and over), and one the check refuses, or cannot reach, stops Publish with a calm line (nothing sent).
- A drawn thing stays out of a brick on the shelf (step 15's PROVISIONAL rule kept: pack and library pictures only).
- PROVISIONAL: the brick shelf's report path is games' house rule: the FIRST report pulls a brick off the shelf for everyone
  pending the owner's review (`report_brick`, its own table, any session including a guest's anonymous one, never one's own
  brick, the report sheet's six reasons in a brick's words, 10 brick reports a day counted apart from games' with the same
  `reports_per_day` number); a brick in review cannot be sent again; a deck already crediting it still publishes; the device
  hides a reported brick at once and keeps the report until the server took it.
- GameHost hands an inline deck (`v: 2`) every own picture it names, found by a walk over its JSON (a deck holds them only in
  its looks): v1 games keep `ownPicturePathsOf(assets)`, the feed is untouched (it plays no deck before step 20); the game
  origin checks each copy again (`readPhotoData`) and draws a checked drawing from it.

## What step 17 built: Record a reaction, on one recorder under teach by doing (`apps/web/src/studio`)

Built on 2026-11-26 (box `e2react`, group 5; built despite a weak review, approved in the planning chat). Built and tested
LOCALLY: nothing deployed, no database write, no migration. The deck package, the runtime, the converter, the goldens, the
loop decks, Lite, the feed and v1.1 are unchanged: a recording becomes data the deck already had (a `path`, a `beats` entry,
a spawner's `beat`), so the runtime needed no seam and every replay is the same.

| Part | Where | What |
|---|---|---|
| The one recorder | `studio/record.ts` (`Stroke`, `Recording`, `press`, `slide`, `lift`, `liftAll`, `RecordOptions` `single`/`maxMs`, `gestureOf`, `recordingSummary`, `summaryWords`, `strokeEnd`, `lastDrag`; moved here from `teach.ts` and re-exported there: `Sample`, `SAMPLE_MS`, `MIN_TRAVEL`, `thin`, `pathFromDrag`, `laneAt`) | a finger on the world is recorded as strokes (where it went down, a sample every 16 ms at most, where it lifted; CSS pixels of the frame, ms on the recording's clock); a stroke is a drag when it travelled 12 stage units, else a hold when down 250 ms (`HOLD_GESTURE_MS`: a finger's tap runs to a tenth of a second and more), else a tap; a finger's time is its event's own stamp (a busy page handles a lift late); caps: `REACTION_MS_MAX` 30 s, `STROKES_MAX` 64, `STROKE_SAMPLES_MAX` 2048 (Draw a path and Trace the ground keep step 14b's 60 s, one stroke at a time, a new one replacing the last) |
| A Moves pattern | `record.ts` `movesFromRecording` | the strokes in time order as one walk (a drag followed, a tap a spot reached by the tap's time in a straight line, a hold a spot kept while the finger was down), offsets from the first touch, through `pathFromDrag` (thinned to 256 points, 60 s): a single drag gives exactly Draw a path's path; worn as Moves → Walks a path (`withPath`, the thing's own way of playing a path kept, else Repeat it); null when nothing moved |
| A beat track | `record.ts` `tapsOf` into `teach.ts` `withBeat` | every press a note at its down time, its hold the time it stayed down, its lane where it landed; then Tap a beat's own rule (`beatFromTaps`: a second in, on the eighth's grid keeping the thumb's lag) on the Beat card the world shows, else the first |
| A spawn rhythm | `record.ts` `rhythmFromRecording`, `withSpawnRhythm`, `reactionResults`, `spawnSideOf`, `SPAWN_CARDS`, `SPAWN_GRID_MS` 125, `SPAWN_TAPS_MAX` 64, `SPAWN_HOLD_MAX_MS` 1000, `SPAWN_CAP_DEFAULT` 4 | every press a copy coming in at that moment of the card (the clock starts on the world's first frame), snapped to a sixteenth keeping the lag (presses in one step are one), a held press a row of at most a second on a Run card's track; the card's spawner of the thing plays it as its `beat` (its rhythm word and lane taken off), else a new spawner from the card's side (a Run card ahead, at the height the thing first stands there; an Arena anywhere; else from above; 4 at once); the beat under the spawner's own id when nothing else plays it, else a free `rhythm-<thing>`, and a beat nothing plays any more goes; a card full of spawners (8) refuses in words |
| On screen | `Studio.tsx` (`Teaching.rec`/`becomes`/`clock`, `recordOptions`, the pointer handlers on the recorder, `reacting`: the world unpaused at full pace while recorded, the 30 s timer, the pill, the marks over the world, Keep it per result, `TeachSheet`'s "What it becomes", `data-recording` waiting/on/full on `studio-world`, seed `&teach=react`), `styles/studio.css` (`.studio__trace-dot`, the layer's `touch-action: none` while reacting), `teach.ts` (`Lesson` + `react`, `lessonsFor(deck, thing, card)`), `create/route.ts` (the seed's words) | the teach sheet's fifth lesson, Record a reaction, with "What it becomes" (How the coin moves · The beat · When coins come, only what fits); Record it restarts the world at its card's start and lets it play while the finger taps, holds and drags; the pill says what it heard; Keep it writes it as one undo step held to `tryEdit`, then the world shows it for five seconds |
| The Hero tray's line | `pictures.ts` `PICTURE_COPY.line` | "Draw it, or pick one from the pack. Under 13, drawings stay on this device; from 13, they’re checked before they’re shared." (step 16's "Drawings work at any age." overstated v1.2's rule: drawing is for everyone, publishing one is 13 and over after the picture check) |
| Tests | web `studio/record.test.ts` 13, `Studio.test.tsx` +1 (and the lesson lists), `teach.test.ts` (the lesson lists), `hero.test.tsx` (the line pinned); e2e `studio.spec.ts` +1 (and 14b's lesson list); `lint:design` +1 page | the recorder (strokes, single, every cap), the gestures and their words, the Moves pattern (a single drag equals Draw a path's; taps, a hold and a drag; caps; a deck that plays), the beat track (lanes, holds, through `withBeat`), the spawn rhythm (the grid and the lag, holds capped, the cap of copies, a spawner's word replaced, a new spawner on a Run card at its height, a shared beat never overwritten, an orphan dropped, a full card refused in words), what a recording can become per thing and card; in jsdom nothing recorded before the world's first frame, three presses become when honey comes, one undo takes it back; on the phone the world's card time runs while recording, three taps become when coins come on the Run card, a tap, a hold and a drag become the block's path with the hold's spot kept, the Hero tray's line |

### Decisions of step 17

- How it relates to teach by doing (the brief asked: extend, unify or add): UNIFIED under one recorder and ADDED as one lesson.
  Every finger lesson of screen C now records strokes through `record.ts` (Draw a path and Trace the ground keep one drag,
  Tap a beat every press; their results and e2e are unchanged), and Record a reaction is the sheet's fifth lesson whose
  recording can become any of the three. Not a second recorder beside the lessons (two ways to read a finger would drift),
  and not a replacement of Draw a path or Tap a beat (they are the canvas's screen C, held still so the finger draws over
  what it sees; a reaction is made while the game moves).
- PROVISIONAL: the world PLAYS while a reaction is recorded (full pace, from its card's start, the demo thumb playing as in
  a preview, the clock started on its first frame); the other lessons keep the world held still. A preview that loses
  starts again as previews do; the recording's clock runs on.
- PROVISIONAL: what the recording becomes is picked on the sheet BEFORE recording (as Draw a path's "What the block will
  do"), only what fits: the moves where the body can walk a path, the beat with a Beat card, a spawn rhythm on a Run,
  Arena, Aim or Beat card for a thing that is not the player's (the card's hero or a thing with a Control tray) nor a ground.
- PROVISIONAL: a press held 250 ms is a hold (Tap a beat keeps the deck's 120 ms for its hold notes); the caps: 30 s and 64 strokes a recording (the pill says when it is full and the world holds still), at most
  64 copies in a spawn rhythm before it starts again (the runtime's existing loop: a second after the last), a held press
  at most a second's row, a new spawner 4 copies at once; the path, beat and spawner caps are the deck's own.
- PROVISIONAL: a spawn rhythm is in the card's own time (the moment the creator saw), snapped to a sixteenth (125 ms) keeping
  the thumb's lag, not the beat track's "a second in on an eighth" (that one is a rhythm to play to, this one a moment to
  meet); on a sideways Run card a spawner from the side ahead LAYS its copies so the hero meets each at its moment (step
  10's rhythm runner), so a tap there means "a coin here, now".
- PROVISIONAL: a Moves pattern from taps glides in a straight line from spot to spot, arriving at each tap's time (the deck's
  path is linear between points; a jump to the spot would need a runtime seam); a hold keeps its spot; the thing's own way
  of playing a path (repeat, once, near) is kept, else Repeat it.
- The Hero tray's line was step 16's wording bug: drawing is for everyone (on the device), sharing one is 13 and over after
  the picture check (v1.2's rule, `docs/safety.md` "Drawings"); the line says so in a sentence.

## What step 18 built: the card kinds' decks (`fixtures/cards/`, parts 18a Aim and Beat, 18b Ask and Tell, 18c Dress)

Built on 2026-11-26 (box `crtmpl2`, part 1 of 3; 18b Ask and Tell, 18c Dress and the rest of the write-up follow). Three
hand-made decks a card kind beyond Run and Arena, written as step 10 wrote its loops, in `packages/deck/fixtures/cards/`,
served in dev only at `/dev/decks/cards/<name>.json` (`apps/games/vite.config.ts` `deckFixtures`), never in the catalog until
step 20 (the owner's decision: the new-engine games go public after the five-teen Studio test). The short form for the
owner's feel check is [`cards.md`](cards.md). The v1, v2 and converted goldens are unchanged (every seam is new data, a
branch only new data takes, or the display).

| Deck | Kind | Pack | Twist |
|---|---|---|---|
| `pearl-ricochet.json` "Pearl Ricochet" | Aim, 3 rooms | `reef` | no gravity: straight bank shots off coral walls to the pearls behind rocks |
| `ghost-knock.json` "Ghost Knock" | Aim, 3 rooms | `creaky-manor` | the dark manor lit by the kid's lantern (it flies with the shot), candles and the drifting ghosts' glow |
| `moon-putt.json` "Moon Putt" | Aim, 3 holes | `moon-camp` | play it where it lies on a traced crater course, low gravity |
| `dumpling-drums.json` "Dumpling Drums" | Beat, 3 lanes | `snack-kitchen` | snacks as notes; every 8 hits cupcakes drop and pile on the counter |
| `keep-the-fire.json` "Keep the Fire" | Beat, 2 lanes | `ember` | every second miss puts a flame out (the fire goes dark); hits light them again |
| `rooftop-records.json` "Rooftop Records" | Beat, verse then chorus | `night-city` | a song in two parts: the chorus adds a lane and turns strict |

| Seam | Where | What |
|---|---|---|
| `reload: start \| rest` | Aim card (`RELOAD_WORDS`, `RELOAD_FEEL` "Where it lies") | `rest`: when a shot ends in the world the next waits where it came to rest (off the world: where the last waited); the waiting shot is held still (never rolls off a slope) and is NOT pulled back by the finger (it would sink into the ground it lies on): the snapshot's `aim.pull` is then a club's line from the shot and the dotted path starts at the shot (`from`) |
| the dotted path ends on a traced ground | `render.ts` `drawAim` | the preview stops where it meets an outline (it stopped only at the world's foot) |
| `notes: [thing…]` | Beat card (`CARD_STICKERS.notes` "the notes are …") | the notes wear things of the deck, one a lane (the last for the lanes after it; at most the lanes): their picture in place of the disc, a ring lime on a hit and pink on a miss (`render.ts` `thingArt`, `NOTE_ART_UNITS` 40); validated (a thing of the game, no more than the lanes); Studio's `refsOf` and `renamed` walk the list (a card taken out takes its note things) |
| the dancer | `render.ts` `beatHop` | a Beat card's first placed thing hops `BEAT_HOP_UNITS` 14 for 0.22 s on every hit (display only: the simulation never moves it) |
| beats on the music | the decks' `beats` | every note lands on a note of the pack's synth loop (`loopNotes(pack)`, 120 a minute, 4 s): a tap at `t` reaches the line at `t + 2 s` and the loop starts with the card, so `(t + 2000) mod 4000` is a loop note's onset (`packages/packs/src/cardBeats.test.ts`) |
| the harness | `random.ts` `randomCardDeck` | an Aim card's `reload` from the shots drawn and a Beat card's `notes` from the lanes drawn, no draw of their own (every seed's deck otherwise as before) |

### Decisions of step 18 (part 18a)

- The decks are fixtures, not catalog games: dev URLs only, ids `cards-<file>`, `source: 'engine'`, the creator "Swipe And
  Play"; no pack twice among a kind and never a loop's or a starter's pack (the test holds it), so the three of a kind look
  apart before a line is read.
- Aim decks are designed by playing: a search over a pull's angle (every 5 to 8 degrees) and length (every 10 units) plays each
  card from its start and keeps the pull that wins or scores most (or, on a putting course, ends nearest the flag); the pulls
  it found are the good player of the tests (`GOOD_PULLS`), played by a thumb on the card's own clock (`aimThumb`) so a card
  plays the same alone or in its deck. Every card has a clock (60 or 90 s) so an idle player loses.
- Gravity is the Aim decks' big difference: none (Pearl Ricochet: the fish flies straight and banks), floaty (Ghost Knock's
  haunted lob, Moon Putt's moon); normal gravity with a mighty pull only lifts a shot 185 units, too low for a portrait room
  without a frame (Owlet Sling frames and zooms its keeps).
- A shot that waits where it lies is held still and not pulled back: pulled, a ball on a slope sank under the traced ground and
  launched from below it. The club's line and the dotted path say where it goes.
- Beat decks play on their pack's own loop: the tracks were written on the loop's note onsets (a quarter-note pulse, eighths,
  hold notes for the stirs), not recorded; no new music. Misses are generous for a made song (6 to 8), the chorus strict.
- The Beat card's dancer and the note pictures are display only, so the beat fixture's golden is untouched.
- PROVISIONAL: Ghost Knock's score is the ghosts knocked (its counts' label "Ghosts"), each card's goal the running total
  (3, 7, 11), since a goal clears one thing and the ghosts are two (hovering and swaying).

### Part 18b: Ask and Tell (2026-11-27)

| Deck | Cards | Pack | Twist |
|---|---|---|---|
| `dino-hop-quiz.json` "Dino Hop Quiz" | Ask (jump) | `fern-valley` | picture answers on platforms the dino jumps up through and lands on |
| `ice-quiz-slide.json` "Ice Quiz Slide" | Ask, Run, Ask | `ice` | a quick quiz and a slide in turn: the lives a wrong answer costs are missing on the slide |
| `sun-riddles.json` "Sun Riddles" | Ask (tap) | `desert` | picture riddles; every right answer moves the sun (dawn, day, dusk, night) |
| `lost-kite.json` "The Lost Kite" | Tell, Run, Aim, Tell | `sky-islands` | the story goes into play: one choice into a chase, one into a throw |
| `candy-clock.json` "Candy Clock" | Tell | `candy` | a story against a melting 40-second clock, characters speaking in turn |
| `lantern-path.json` "Lantern Path" | Tell | `creaky-manor` | night falls while you choose; dawdling darkens the path, at 38 s it is lost |

| Seam | Where | What |
|---|---|---|
| `shows: [thing…]` | Ask question | one thing an answer (validated: as many as the answers, things of the game): its picture on a pill's left end or above a platform's label (`render.ts`, `ANSWER_ART_UNITS` 44); read "answers with pictures"; Studio's `refsOf`/`renamed` walk the list (`THING_LISTS`) |
| `platforms: solid \| through` | Ask card (`PLATFORM_WORDS`, `PLATFORM_FEEL` "Jump up through") | `through`: a body going up, or one whose foot was under a platform's top a tick ago, passes through the answer platforms (`sim.ts` `passesUp` in the joint skip), so a jump from below lands on one; absent (`solid`) is step 4's, the `ask-jump` starter's golden unchanged |
| `go: <card>` | Tell page | the story goes into play: a page with `go` (no choices, no ending) shows "Tap to go!" and after `ENDING_SECONDS` or a tap wins the Tell card and goes to that card (`finishCard(true, card)`); validated (a card of the game, not its own, no choices or ending); counts as an ending for the story's graph; the card's exits name the choice that leads there; `removeCard` refuses a card a story goes into ("a story goes into this card: change that page first") |
| the speaker's portrait | `render.ts` (`PORTRAIT_UNITS` 48) | a Tell page's `who` drawn in a disc on the paper's top corner with its name (display only) |
| the harness | `random.ts` | a jump-style Ask card's `platforms` from its timer drawn, no draw of its own |

### Decisions of step 18 (part 18b)

- Ask and Tell decks are proved like 18a's: a good player (`cardsThumb`: the right answers, a platform reached from beside,
  the story's choices by their words; a Run card's hops) wins, an idle one loses (every Ask card has a clock; a Tell card a
  `limit`, a `timer` count or a `lose` moment), each twist fires; the Lost Kite's throw by the pull the search found.
- The jump-style Ask card could not be played as step 4 built it: the platforms (a row at 440, 24 apart) are solid from below
  and closer than a hero is wide, and a normal jump from the floor tops out under them. `through` fixes it for new data only;
  making it the default would change the `ask-jump` golden (the owner's call, recorded below). Dino Hop Quiz also uses floaty
  gravity so a jump from the floor clears the platforms' line.
- A Tell page that goes into play is the smallest seam that lets a story branch into games (a page's own `go`, the Tell card
  won); returning into the middle of a story is a second Tell card (The Lost Kite's "home"), not a resume.
- Names in readings take "the" (the reading's rule), so characters with a name and no common noun read oddly ("the pip"):
  the decks name them by what they are (Bluebird, Gingerbread, Old Cat) or a short name the reading carries (Wren, Donut).
- PROVISIONAL: `platforms: through` is not the default (the starter's golden); whether every jump-style card should jump
  through is the owner's.

### Part 18c: Dress (2026-11-27)

| Deck | Cards | Pack | Twist |
|---|---|---|---|
| `pollen-bug.json` "Pollen Bug" | Dress, Arena, Tell | `bug-garden` | the bug picked plays the catch at its size (the big beetle 96, the ladybug 40) and is the story's portrait |
| `show-day.json` "Show Day" | Dress (rows), Run, Ask | `sunny-farm` | the rosette picked rides on the animal round the show ring and to the judging |
| `beach-ball.json` "Beach Ball" | Dress, Aim, Aim | `beach` | the ball's size is how it throws: only a small one fits between the piers |

| Seam | Where | What |
|---|---|---|
| a one-row Dress card's pictures | `render.ts` `drawOverlays` | each look's pack picture on its pill's left end, the card's `label` as the heading (else "Pick a look"); display only |

### Decisions of step 18 (part 18c)

- Dress decks are a Dress card then the cards the pick is worn on (an Arena and a Tell, a Run and an Ask, two Aims): the pick's
  SIZE changes the play (a look carries its size word and later cards place the thing with it), which is what makes a style
  more than a skin; the good players pick (`cardsThumb` `pick`) and the twist tests compare picks.
- Every Dress card has a 45 s clock so an idle player loses (a Dress card otherwise waits for ever).
- Pollen Bug's bug walks (`falls`, steered sideways) rather than floats: a floating catcher was knocked down by a falling pollen
  and bounced off the grass across the screen; a spider costs a life by a count, not `ouch` (no knock-back).
- No new pack: the three wear existing packs (`bug-garden`, `sunny-farm`, the library's `beach`); a derived pack of recoloured
  cells was not needed, since the picks differ by character and size.
- Step 18 in all: fifteen decks, three a kind, no pack twice among a kind; seams `reload: rest`, `notes`, the dancer, the dotted
  path on a traced ground, `shows`, `platforms: through`, a page's `go`, the portrait, the one-row Dress pictures; the v1, v2
  and converted goldens unchanged; nothing public until step 20.

## What step 20 built: the catalog rebuild, behind the gate (`apps/web/catalog-v2/`, `@sap/shared/catalog-v2`, `catalog/gate.ts`)

Built on 2026-11-27 (box `e2catlg`, group 6), in parts. The owner decided that the new-engine games go public only after the
owner's five-teen Studio test (`e2scope`), so THE WHOLE CATALOG IS BUILT BEHIND ONE GATE, OFF in every production build: the
live feed, a production build and every page without the gate show the published catalog of v1.2 exactly (no deck, no
Classic shelf, no retirement, no conversion change). The converter's own switch (`VITE_SAP_V2_CONVERTED`, `convertedOn`) is
untouched.

### The gate

| | |
|---|---|
| On | a build with `VITE_SAP_V2_CATALOG=1` (the owner's switch); a page of the DEV server or of the design lint's build opened with `?catalog=v2` |
| Off | everything else: a production build without the flag, even with `?catalog=v2` |
| Where | `apps/web/src/catalog/gateRules.ts` (`catalogV2On`, `catalogV2Build`, node-safe) and `gate.ts` (`CATALOG_V2_ALLOWED`, folded by Vite: `false` in a production build, so every gated branch and the lazy `catalog/v2.ts` chunk drop out; `catalogV2Page()`, read once a page) |
| Held by | `gate.test.ts` (off on a production page whatever the query; no committed env file, build or deploy script sets the flag; the v2 switch's code unchanged; each gated branch asks the folded constant first), the build itself (`vite.config.ts` `catalogV2`: without the flag a build REFUSES to finish when a chunk names `/catalog/v2/` or `catalog/v2/` reaches its output; with it the files are emitted), and `catalog-v2.spec.ts` (the dev feed without the query deals the published catalog and never asks for `/catalog/v2/`) |
| What it changes | `loadCatalogIndex` lays `/catalog/v2/index.json` over the published index (`v2.ts` `mergeCatalogV2`); `applyPlan` deals the trial decks into the exploration slots and drops a retired game (`feed/session.ts`); the player page of an engine game gets `?v2=1` (`GameHost` `playPageUrl`: on a dev page the game origin converts it; LIVE the game origin's own `VITE_SAP_V2_CONVERTED` decides) |

How the owner turns it on, after the five-teen Studio test: build the web app with `VITE_SAP_V2_CATALOG=1` (and, for the old
games to play converted, the game origin with `VITE_SAP_V2_CONVERTED=1`, HANDOFF's v2 switch item), deploy. To look first:
`npm run dev`, then http://localhost:5173/?catalog=v2.

### Part 20a: the decks, the gated index, the exploration slot, the Beat label (2026-11-27)

`npm run catalog` now also writes `apps/web/catalog-v2/` (outside `public/`, so no build copies it by itself) from
`tools/catalog-form/src/decks.ts` (`deckCatalog.ts`): one deck JSON a definition (the fixture under its catalog id, credited to
the house account `Swipe And Play` / `swipeandplay`, without a harness's preview, remix chain or bricks, valid with its pack's
slots and the names check, which `validateDeck` runs last) and `index.json` (`CatalogV2Index`: the decks' lines with their
kinds, shelf, pack, the day they entered and their Lite knobs; the v1 engine games that convert; the Classic shelf; the
retirement list). `npm run catalog:check` fails while the folder differs (`checkDeckCatalog`). A deck's category mirrors the
SQL's `private.deck_category` (`@sap/deck` `deckCategory`).

| Deck (catalog id) | Shelf | Cards | Pack | From |
|---|---|---|---|---|
| Puff Flyer (`puff-flyer`) | Run | run | `puff-sky` | loop 10a |
| Neon Rhythm Run (`neon-rhythm-run`) | Run | run | `neon-pulse` | loop 10a |
| Glow Road (`glow-road`) | Run | run | `night-road` | step 19 |
| Glow Snake Arena (`glow-snake-arena`) | Arena | arena | `glow-coils` | loop 10c |
| Bee Swarm (`bee-swarm`) | Arena | arena | `jungle` | starter `arena-swarm` |
| Night Lantern (`night-lantern`) | Arena | arena | `neon` | step 5's fixture `glow-night` |
| Pearl Ricochet (`pearl-ricochet`) | Aim | aim x3 | `reef` | 18a |
| Ghost Knock (`ghost-knock`) | Aim | aim x3 | `creaky-manor` | 18a |
| Moon Putt (`moon-putt`) | Aim | aim x3 | `moon-camp` | 18a |
| Owlet Sling (`owlet-sling`) | Aim | aim x3 | `owlet-keep` | loop 10b |
| Dumpling Drums (`dumpling-drums`) | Beat | beat | `snack-kitchen` | 18a |
| Keep the Fire (`keep-the-fire`) | Beat | beat | `ember` | 18a |
| Rooftop Records (`rooftop-records`) | Beat | beat x2 | `night-city` | 18a |
| Dino Hop Quiz (`dino-hop-quiz`) | Ask | ask | `fern-valley` | 18b |
| Sun Riddles (`sun-riddles`) | Ask | ask | `desert` | 18b |
| Ice Quiz Slide (`ice-quiz-slide`) | Ask | ask, run, ask | `ice` | 18b |
| Candy Clock (`candy-clock`) | Tell | tell | `candy` | 18b |
| Lantern Path (`lantern-path`) | Tell | tell | `creaky-manor` | 18b |
| The Lost Kite (`lost-kite`) | Tell | tell, run, aim, tell | `sky-islands` | 18b |
| Pollen Bug (`pollen-bug`) | Dress | dress, arena, tell | `bug-garden` | 18c |
| Show Day (`show-day`) | Dress | dress, run, ask | `sunny-farm` | 18c |
| Beach Ball (`beach-ball`) | Dress | dress, aim, aim | `beach` | 18c |
| Hilltop Buggy (`hilltop-buggy`) | Mixed | dress, run | `buggy-hills` | loop 10b |
| Frog Goes to School (`frog-goes-to-school`) | Mixed | run, ask, arena, tell | `jungle` | the mixed starter |

The exploration slot on the device (`@sap/shared/catalog-v2`, its own door, never the index): with the gate on, the decks are
TRIAL games; the feed's order (step 17's shuffle, or the hand order) is made without them, then `dealExplore` puts one into
each exploration slot, the first 5 to 8 cards after the opening's start (never inside the opening of five) and then every
5th to 8th card, as the server's `feed_next` deals trial games (`explore_gap_min`/`max`); the slots come from the session's
seed (a hash of its own: the server's `hashtextextended` is not mirrored), and once the published games run out the decks
left follow. A deep link (`?g=<deck>`) puts its deck first. On a ranked feed (Supabase configured) the server deals: a deck
there must be a games row with no score yet, which the exploration slot already deals first.

The Beat label: a Beat card's "misses N of 8" was drawn at the world's foot over the hero and the checkered floor; it is now a
paper chip under the score sticker (`render.ts` `BEAT_MISSES_Y` 78, above where the notes come in), its words pink when one
more miss loses the card. Display only: every golden is unchanged.

Retirement by hold rate with a sunset date (the mechanism; no live data feeds it yet): `@sap/shared/catalog-v2` `nextSunsets` (200 plays before a verdict, a hold rate under 25 % sets a sunset 14 days ahead, a deck has 28 days of grace after it enters, a game back over the bar before its day loses its sunset, a retired game stays retired), `sunsetState`, `retiredIds`; the owner's run is `npm run catalog:retire -- <stats.json> [--today YYYY-MM-DD] [--dry-run]` (`tools/catalog-form/src/retire-cli.ts`; the stats from `public.game_scores` by the query in its comment) which writes the sunsets into the gated index, where `npm run catalog` keeps them; on a gated page a game past its sunset leaves the feed's deal (a link, Saved and the Classic shelf still open it).

The games mirror: `npm run catalog` also writes `supabase/seed/games-v2.sql` (`gamesV2Sql`, the same upsert as `games.sql`, checked by `catalog:check`), the decks' rows, NOT applied: the owner applies it only with the gated deploy, after which the server's exploration slot deals each deck (a published row with no score yet).

Decisions of part 20a:

- The gated files live OUTSIDE `public/` (`apps/web/catalog-v2/`), so no build or upload can carry them by accident; the dev
  server serves them, a build only with the flag (or the lint build), and a build without the flag refuses an output naming
  them. The R2 media upload and the games mirror never see them.
- Existing games convert AS THEY LOAD, as step 13 decided (nothing stored changes): the gated index lists which ones
  (`converted`: all 25 engine games) and a gated page asks the game origin for `?v2=1`; no converted JSON is written.
- Ids: a deck's catalog id is its fixture's name without the harness's prefix (`cards-`, `loop-`, `fixture-`); a starter takes a
  game's name (`bee-swarm`, `night-lantern`, `frog-goes-to-school`); no deck id is a v1 game's (the build refuses it).
- The decks' posters and clips (built after the v2.0 deploy, "The deck media step" at the end of this file): every deck has a
  drawn `poster.svg` and a real-play clip and still under `catalog-v2/assets/<id>/`, named by its index line, listed in the gated
  `clips.json` and, once uploaded, the gated `media.json`; until 2026-11-27 its tile was blank and its card showed the live preview.
- PROVISIONAL: a deck is a trial game for the device's exploration slot for as long as the gate is on (no trial end on the
  device: there is no data there); the server ends a trial at 300 impressions as for any game.

### Part 20b: the Classic shelf, the decks as Lite templates and Studio starters (2026-11-27)

Behind the same gate (each new branch asks `CATALOG_V2_ALLOWED` and the page's gate first; the production build carries none):

| | What | Where |
|---|---|---|
| The Classic shelf | Discover's grid gets a "Classic" row above its tiles: the first three templates' games (runner, tap-timing, flick: 19 of them, the gated index's `classic` in hand order), each tile opening its game over the grid as any tile does; the row scrolls sideways inside itself with snap, the page never does. A game retired by hold rate leaves the feed's deal but stays on the shelf. No impressions are logged for the shelf's tiles (the grid's tiles log theirs). | `grid/Grid.tsx` (`CLASSIC_TITLE`, `CLASSIC_LINE`, `GridList` `classic`), `styles/grid.css` (`.grid__shelf*`) |
| A deck as a Lite template | Pick a template lists "New templates" under the five: every catalog deck with its live preview (the v2 player's demo from the deck's URL), its title, its cards' kinds ("Dress → Run") and its Lite knobs ("Lite: Time of day, Speed and Gravity", `CatalogV2Deck.lite`); "Use this one" makes the creator's own copy and opens it in Studio's world (the copy under a new `s-` id, `from: {kind: 'starter', id: 'catalog-<id>'}`). | `create/Create.tsx` (`DeckTemplates`, `DECK_TEMPLATES_TITLE`, `pickDeck`), `styles/create.css` (`.create__deck-templates`) |
| A deck as a Studio starter | Studio's home lists "From the catalog" after the eight starters: each deck a row (title, kinds, knobs), a link `&start=catalog-<id>` made in place like a starter's. | `studio/Studio.tsx` (`CatalogStarters`, `start` fetches a catalog deck then copies it as any starter), `studio/catalogStarters.ts` (`catalogDecks`, `catalogStarter`, `kindsLine`, `knobsLine`, `requestCatalogStart`/`takeCatalogStart`: Lite's hand-over) |

Proof: unit `studio/catalogStarters.test.ts` (3: the lines, nothing fetched with the gate off, a deck as a starter of its kind),
`catalog/gate.test.ts` (each new branch asks the folded constant); e2e `catalog-v2.spec.ts` (5 in all: the shelf with the gate
on and none off, a shelf tile opens its game; a deck's Use opens the creator's copy in Studio's world, Studio's home lists every
deck, and with the gate off neither list shows); `lint:design` with two gated pages added (`CLASSIC_URL`, `DECK_PICK_URL`).

Decisions of part 20b:

- PROVISIONAL: "a Classic shelf for the first three templates" is read as a shelf in DISCOVER of the catalog's games of the
  first three templates (runner, tap-timing, flick), where those games stay reachable while retirement thins the feed; the
  other reading (Lite's Pick a template filing the three v1 templates under "Classic") is the owner's call. Lite's five
  templates are unchanged.
- PROVISIONAL: a deck's Lite template opens the creator's copy in STUDIO's world: Lite's own form edits v1 games until Lite
  writes decks (step 13's decision), so the template's knobs are named on its sticker and are the dials Studio's Feel sheet
  holds; a Lite form over a deck's knobs is later work (step 22's remix or a Lite step of its own).
- "Use this one" (with the deck's name as its accessible name) in place of "Use <title>": a long deck title made the button
  wider than the sticker's text column on a 375-pixel phone.

### Part 20c: the hand-made mixed decks, to ten mixed (2026-11-27)

Eight decks made for the catalog, each two card kinds or more that make ONE game: what one card does is carried into the next
(a count, a mode, a beat, a choice), never a row of unrelated cards. They live in `packages/deck/fixtures/catalog/` (ids
`catalog-<name>`, dev URLs `/dev/decks/catalog/<name>.json`: `apps/games/vite.config.ts` `deckFixtures` serves the folder) and
are written into the gated catalog by `npm run catalog` like the others (`tools/catalog-form/src/decks.ts`, shelf `mixed`,
catalog id = the fixture's name), so each is also a Lite template ("New templates") and a Studio starter ("From the
catalog") with no new code: 20b made both lists from the gated index. Existing packs only, a pack no other mixed deck wears;
credited to the house account; nothing public (the gate).

| Deck (catalog id) | Cards | Pack | The twist that makes it one game |
|---|---|---|---|
| Driving Test (`driving-test`) | Ask → Run | `hill-road` | the engine runs through the theory test: a `timer` count "Fuel" drains on both cards, each right answer adds 5, a cone bump spills 3, a fuel can adds 4; all wrong reaches the road with a few seconds of fuel and runs dry |
| Pearl Dive (`pearl-dive`) | Run → Ask | `reef` | the pearls swum for ARE the lives (a `lives` count "Pearls", start 1) the pufferfish's riddles take on a wrong answer; the reef darkens as you dive (dim at 5 s, dark at 10 s), the fish and the pearls glow |
| Snack Shack (`snack-shack`) | Ask → Arena | `snack-kitchen` | four right orders switch the chef to its `giant` mode (small 40 → big 96), worn into the lunch rush, where only a giant chef catches 25 snacks in 25 s |
| Candy Parade (`candy-parade`) | Beat → Run | `candy` | the drum teaches the march (a Beat card on the beat `march`, its notes on the pack's loop), then the parade's cupcakes are LAID on the same beat (a Run card's beat spawner, step 10a's seam): hops on the beat clear them, late hops do not; every missed note costs a life the parade needs |
| Moon Base Lights (`moon-base`) | Arena → Tell | `moon-camp` | a pitch-black base: every three batteries caught light a beacon and lift the dark (black, dark, dim), and the lit base calls the saucer the story is about |
| The Ogre's Gate (`ogre-gate`) | Tell → Arena, Ask or Run → Tell | `stone-keep` | the story picks the game: dodge his barrels (an Arena catch, barrels that smash on the cobbles), answer his riddles (Ask) or sneak along the wall (a Run over goblins), each into the throne room |
| Hatchling Hike (`hatchling-hike`) | Run → Arena | `fern-valley` | out of the rumbling volcano (a hectic Run at dusk) into the valley, where every egg found FOLLOWS the baby dino (a touch rule's `other: follows`) while a raptor paces the floor; the lives carry |
| Two Pots Trail (`two-pots`) | Aim → Run or Ask → Tell | `desert` | the throw picks the path: the sun stone into the near pot goes into the long dunes (Run), into the far pot on its pillar the cactus shortcut (Ask, three of four riddles), both to the oasis |

With Hilltop Buggy and Frog Goes to School the catalog has TEN mixed decks and 32 in all (the 22 others three or more a card
kind); `deckCatalog.test.ts` holds ten mixed with no pack twice among them.

Proof (as step 18 proved its decks): `packages/deck/src/catalogDecks.test.ts` (each valid with the names and its pack's slots,
its kinds in order, its reading carrying its twist, no pack and no row of kinds twice, never a loop's pack);
`packages/runtime/src/catalogDecks.test.ts` (each loads as the player loads it and a run replays to the tick, a scripted good
player wins playing more than one kind of card, an idle one loses, and each twist above fires: the fuel at the road after
right and after wrong answers, the same answers winning with pearls and losing without, the chef's width after four right and
after three, late hops losing the parade, the beacons lit, the three ways past the ogre, the eggs keeping their place behind
the dino, both pots' paths and three throws into neither losing); the thumbs in `src/test/cards.ts` (`catchThumb` takes the
things to catch and dodge and `floor`, `onBeatThumb`, `chaseThumb`, `huntThumb`, `cardsThumb`'s `beat`);
`packages/packs/src/cardBeats.test.ts` (Candy Parade's notes on its pack's loop); `apps/web/src/studio/cardDecks.test.ts`
(Studio opens each); e2e `catalog-decks.spec.ts` (each boots on its pack on the phone and plays its first card to a real finger;
the ogre's first choice goes into the yard; `CATALOG_SHOTS=<dir>` saves a screen of each).

Three display fixes the screens of these decks showed (the renderer only: the simulation, every replay and every golden
unchanged): a card's name paper is no longer drawn over an Ask card's question paper (it hid "Question 1 of 5"; for the first
seconds the question's paper carries the card's name in that line) nor over a Tell card's page (it hid the speaker's
portrait); a `say` line on an Ask card stands under the question's paper (it was drawn beneath it, unseen); a card's clock is
drawn in paper's colour on a dark card (ink was lost on the darkness).

Decisions of part 20c:

- "Mixed" means kinds that make one game: every deck carries something from one card into the next (a count's value, a
  mode, a beat, a choice of path), and its test proves that the carried thing changes the outcome, not only that the cards
  follow one another.
- Each mixed deck wears a pack no other mixed deck wears and, where the pack already has a kind deck, shows it in other kinds
  (the reef's Aim deck is Pearl Ricochet, its mixed deck a dive and a quiz); the loops' derived packs are left to the loops.
- No runtime seam was needed: every twist is data the runtime already plays (a `timer` count, a `lives` count by another
  name, a mode, a beat shared by a Beat card and a Run card's spawner, a `light` effect on a count, a Tell page's `go`, a touch
  moment's `go` on an Aim card, a touch rule's `follows`).
- PROVISIONAL: Driving Test's fuel drains during the quiz too (a `timer` count ticks on every card): the quiz is answered
  against the running engine, which is the twist; Snack Shack's lives start afresh at the rush (`reset`); Two Pots Trail's
  fork has no goal (a pot's touch goes on; three throws into neither lose it); The Ogre's Gate's barrels break on landing
  (`breaks`, so they never pile up) and its ogre is a ghost body (scenery the gems fall through); Hatchling Hike's eggs follow
  at the spot they were touched (the runtime's `with-you`), not in a line.

## Step 20 as built (parts 20a to 20c)

Step 20 (`e2catlg`, box "Catalog rebuild") rebuilt the catalog for the new engine BEHIND ONE GATE, off in every production
build (`VITE_SAP_V2_CATALOG=1`, the owner's switch after the five-teen Studio test; `?catalog=v2` on a dev or lint page).
Behind it: 32 first-party decks credited to the house account (three or more a card kind: Run 3, Arena 3, Aim 4, Beat 3, Ask
3, Tell 3, Dress 3; and ten mixed), each at once a game (dealt into the feed's exploration slots on the device and, once the
owner applies `supabase/seed/games-v2.sql` with the gated deploy, by the server), a Lite template (Pick a template's "New
templates", opening the creator's copy in Studio) and a Studio starter ("From the catalog"); the 25 old engine games played
converted under their own ids (the game origin's own switch decides live); retirement by hold rate with a sunset date
(`@sap/shared/catalog-v2`, `npm run catalog:retire`); a Classic shelf in Discover for the first three templates' games. The
live feed, a production build, the v2 switch (`VITE_SAP_V2_CONVERTED`, `convertedOn`) and v1.1 are unchanged; the v1, v2 and
converted goldens unchanged; no deploy, no migration, no database write, no credit, no new pack. What the owner does to turn
it on is in HANDOFF.md's owner items (the gate, the games rows, the clips).

## What step 21 built: progression stickers, the Studio tier and HTML5 export (`@sap/deck` `progress.ts`, `@sap/runtime` `progress.ts` and `export/`, `apps/web/src/studio`)

Built on 2026-11-27 (box `e2progr`, group 7; built despite a weak review, approved in the planning chat), in parts.

### Part 21a: the progression stickers (2026-11-27)

Four stickers a deck may wear, the last three new: a new game every day (step 19's `daily`), Best run, Levels and Unlocks
(`deck.progress`, `ProgressSchema`: `best` names a count, `levels: true`, `unlocks: [{thing, best | level}]`, at most
`UNLOCKS_MAX` 8). A deck without them plays exactly as before; every golden is unchanged.

| | What | Where |
|---|---|---|
| The stickers | `PROGRESS_STICKERS`, `PROGRESS_FEEL`, the schema and its check (`progressProblems` in `validateDeck`: a kept count of the deck and of a role that grows, an unlock only on a thing that may wait, by a best only with Best run on, by a level only with Levels on and within the deck), the reading ("Keeps your best score.", "Every card is a level (4 in all), and you go on from the one you reached.", "The hat comes when your best score reaches 20.", "A new game every day, the same for everyone."), the pure edits (`withBest`, `withLevels`, `withDaily`, `withUnlock`, `withoutUnlock`) | `packages/deck/src/progress.ts`, `schema.ts`, `vocabulary.ts`, `validate.ts` |
| The player's progress | a run of play starts from a `RunProgress` (the bests before it, the all-time top of the kept count, the furthest card ever entered, the level it starts on) and ends as a `RunEnd` (each kept count's highest value, the furthest card, the card it ended on, won); the device keeps a `StoredProgress` per game (`progressAfter`); a daily game's bests and level are that day's (`day`), its unlocks are not | `packages/runtime/src/progress.ts` |
| The simulation | `SimOptions.progress`: with Levels the run starts on the level reached; a thing whose unlock is not met is never made (not placed, spawned or dropped); the `best` trigger RUNS (step 3's seam): it fires when a count passes the best kept before the run (never on a first run: there is none to beat); `runEnd()`; the snapshot's `progress` (the chip's and the game over's words); `inspect()` `best`, `level`, `locked` | `sim.ts`, `types.ts`, `stickers.ts` (`TRIGGER_STATUS.best: 'runs'`) |
| The replay | `Replay.progress`: a run is its seed, its input log and the progress it started from (`Recorder(seed, progress)`) | `replay.ts` |
| The player | `RuntimePlayerOptions.progress` (a `ProgressStore`): a run of PLAY of a deck that wears a sticker reads it at its start and writes it at its game over, before `sap:over`; a preview never touches it; `inspect()` `progress`, `progressRuns` | `player.ts` |
| The page | the game origin keeps it in its own storage under `sap:progress:<deck id>` (`storageProgress`: read and written in a try; a page whose storage throws keeps it in memory for its life) | `apps/games/src/play.ts` |
| The look | under the score sticker a chip, "Level 2 of 4 · Best 42" ("Today's best 30 m" on a daily game; the card's clock steps under it, a Beat card's misses chip a step lower); the game over's second paper: "New best!" or "Your best: 42", "You unlocked the star and the gem!", "Next time: level 2" or "All 3 levels done!" | `render.ts` (`progressLine`, `overNews`, `PROGRESS_CHIP_Y`) |
| Studio's Progress sheet | a "This game" group under the Bricks with the door Progress: Best run (Off or a count that grows), Levels (Off · Every card a level; a one-card game says to add a card), Daily game (Off · A new one every day), Unlocks (a thing's chip, then When it comes: From the start, Best 5 to 250, Level 2 to the deck's last), each pick one edit held to `tryEdit` (Undo walks it back), "Reads as" the deck's progression | `apps/web/src/studio/progress.ts`, `GameSheets.tsx` (`GameSection`, `ProgressSheet`), `Studio.tsx`; seed `&progress=seed`; lint page `STUDIO_PROGRESS_URL` |
| The catalog | behind the catalog gate only (the progression is laid over the fixtures by `tools/catalog-form/src/decks.ts` `kept`, so the fixtures, their tests and the goldens are unchanged): a best run on Puff Flyer, Neon Rhythm Run, Glow Road (the day's), Glow Snake Arena and Hilltop Buggy; Levels and a best run on the four Aim decks (Pearl Ricochet, Ghost Knock, Moon Putt, Owlet Sling); Pearl Ricochet's starfish (a bonus) comes once a best reaches 10 | `apps/web/catalog-v2/*.json`, `supabase/seed/games-v2.sql` (rewritten, NOT applied) |

Proof: unit `packages/deck/src/progress.test.ts` (6), `packages/runtime/src/progress.test.ts` (9: the first run and what it keeps, the
next run on its level with its unlocks, a won game back to level 1, the daily day, unlocks by top and furthest, a hand-edited
store, the replay with its progress, the page store, the player writing at play's end and never a preview),
`rules.test.ts` (the `best` trigger fires against a kept best, not without one), `apps/web/src/studio/progress.test.tsx` (3);
the test deck `packages/deck/fixtures/progress/coin-levels.json` (dev URL `/dev/decks/progress/coin-levels.json`); e2e
`progress.spec.ts` (3: levels, unlocks and a best kept on the game origin's storage across a play again; a daily game's day and
the day's best; a deck without a sticker keeps nothing) and `studio-game.spec.ts` (the Progress sheet). `STEP21_SHOTS=<dir>`
saves the screens.

Decisions of part 21a:

- The progress is the PLAYER'S DEVICE'S, kept by the page that plays (the game origin's storage, an exported game's own page),
  not the account's: nothing is sent, no migration, and the profile's bests (the host's, from `sap:over`) are untouched. Its
  key is the deck's id, so a game keeps its progress across versions; a level past an edited deck is clamped.
- A preview and Studio's paused world hold EVERY thing (unlocks wait only in a run of play), so a creator always sees and taps
  what an unlock holds back, and the feed's preview shows the whole game.
- The `best` trigger fires when the count passes the best kept BEFORE this run, once a run (rule cards fire once unless
  `every`), never on a first run (as the profile's history never calls a first score a new best).
- PROVISIONAL: Levels means every card is a level; a run lost on a card starts there next time, a game won begins again at level
  1; the cards before the level are not played (a Dress card there is skipped: the thing wears its own look).
- PROVISIONAL: an unlock by best waits for the kept count's ALL-TIME best (a daily game's day best starts again each day; what
  it unlocked stays unlocked); an unlock by level waits for the furthest card ever entered.
- PROVISIONAL: a daily game's best and level are that day's ("Today's best").
- PROVISIONAL: which catalog decks wear which stickers (above); the Pearl Ricochet starfish at a best of 10.
- The things that can never wait: a card's player, a goal's thing (the card could not be won), a Dress card's thing or a row's,
  a thing a joint ties.

### Part 21b: the Studio tier (2026-11-27)

Every Studio game is made at the Studio tier, FREE for everyone during the beta: the tier is a field of the deck
(`tier: 'studio'`, step 3), no payment code, no price, no store. What it lifts over a free (Lite) game is step 3's `CAPS`: 50
cards (8), 200 things (60), the creator's own art, soft shadows under the lights (step 5); what every game keeps: 60 things on
screen at once, 12 rule cards a card, 8 lights, a 6 MB game.

| | What | Where |
|---|---|---|
| A Studio game is at the tier | a new Studio game (a starter, a catalog starter, a Lite game opened, a copy) is made at `tier: 'studio'`, and every draft already on the device is read at it (`atStudioTier`): Studio's edits are held to its caps (`tryEdit` reads the deck's tier: Add a card says "4 of 50 cards"), and its world and Play it cast soft shadows on a dark card with a light (the light pass reads the tier) | `apps/web/src/studio/tier.ts`, `drafts.ts` (`create`, `parseDrafts`) |
| The Studio tier sheet | "This game" gains the door Studio tier: "Free for everyone during the beta.", a row a lift with what this game uses (Cards "4 of 50" with a bar and "A Lite game has room for 8.", Things "9 of 200" and 60, Your own art "Drawn by you" with this game's drawings or how to draw one, Soft shadows "On" with whether this game shows them or how to), and what every game keeps | `tier.ts` (`TIER_COPY`, `tierRows`, `shadowCards`), `GameSheets.tsx` (`TierSheet`), seed `&tier=seed`, lint page `STUDIO_TIER_URL` |
| Studio's home | a line under the title: "Studio tier: free during the beta." | `Studio.tsx` (`StudioHome`) |
| Publishing a game with progression | the SQL's check of a creator's deck takes `progress` (below) | `supabase/migrations/20261127010000_deck_progress.sql` |

Proof: unit `apps/web/src/studio/tier.test.tsx` (3: a Studio game made at the tier and an old draft read at it; a ninth card a
free game refuses is one edit at the tier; the sheet's rows and words, nothing to buy), the tier in `DeckSheets.test.tsx`
("4 of 50 cards"), `shelf.test.tsx` and `shelfReport.test.tsx` (drafts at the tier), `packages/deck/src/creator.test.ts` (a
deck with progression stickers publishes); e2e `studio-game.spec.ts` (the home's line, the sheet, Add a card's room; the
catalog's Night Lantern as a Studio game casting soft shadows in its world).

Decisions of part 21b:

- The tier is FREE during the beta and has no switch: every Studio game is at it, Lite games stay free (v1 games, unchanged);
  nothing to buy, so no payment code, price or store anywhere. Publish already checks a deck at the Studio tier (step 14d).
- PROVISIONAL: "custom art" at the Studio tier is the creator's own pictures on any thing, mode and drawn thing (the Hero tray's
  drawings, step 16, checked before they are shared from 13). Uploading pack-sized art of one's own (`?slot=<kind>`, step 6:
  `CAPS.studio.uploads`) is not opened: the upload check is not deployed and the Pages Functions plan must allow its CPU first
  (HANDOFF's owner items); the tier carries the flag for it.
- The migration `20261127010000_deck_progress.sql` (with `supabase/tests/deck_progress.sql`, written and NOT applied: the
  owner's apply list in HANDOFF, after `brick_reports` and the games-v2 seed) lets the SQL take a Studio game that wears 21a's
  progression stickers (`progress` was not one of the fields `private.creator_deck_issue` allowed; the publish function's own
  check, `validateCreatorDeck`, already took it). The tier needs no SQL change: `tier` was allowed since step 14d.
- Soft shadows are not a switch: a Studio game casts them wherever a card is dark and has a light (step 5's numbers); the sheet
  says when this game shows none and how to make it.

### Part 21c: HTML5 export of a Studio game (2026-11-27)

"This game" gains a third door, Export as HTML5: a zipped, self-contained copy of the game that plays in any browser, offline,
and follows the submission rules (`docs/sdk.md`, checked by `tools/sap-check`). It is made on the phone; nothing is sent and
nothing is published.

| | What | Where |
|---|---|---|
| The zip | ONE folder named after the game (`<id>/`, the rules' "index.html inside one folder"): `index.html` (no inline script or style, nothing from another site), `style.css` (the canvas full-window with `touch-action: pan-y pinch-zoom`; the start sticker), `game.js` (`window.SAP_GAME`: the deck, the pack's manifest, its sounds as base64, the pictures' files), `player.js` (the runtime, one classic script), `CREDITS.txt` (the maker, a remix chain and bricks, the pack's licences and sources, the pictures), `pack/<atlas>.webp`, `pictures/<n>.png`; stored (no compression), the same game giving the same zip | `packages/runtime/src/export/files.ts` (`exportFiles`, `exportIndexHtml`, `EXPORT_CSS`, `exportGameScript`, `exportCredits`, `exportPictureRefs`, `exportZipName`), `@sap/shared` `storedZip` |
| The player | `standalone.ts`: the same `RuntimePlayer` as the game origin; no request at all (the sounds decoded from `game.js`, the atlases and pictures loaded as images from the files beside it, so it plays from a folder opened on the device, `file://` included); framed, it speaks the bridge directly (`sap:ready` without vertical input, `sap:score`, `sap:over`, `sap:event first-frame` and `finger`; `sap:mode`, `pause`, `resume`, `restart`, `sound` from the parent only); on its own, the preview plays under a "Tap to play" sticker with the title, the maker and the credit line, a tap (on release) plays, a tap on the result plays again; its progress in the page's storage in a try (an opaque origin's throws: memory) | `packages/runtime/src/export/standalone.ts` |
| Building the player | esbuild (the copy Vite already brings, now named in the root dev dependencies at the same 0.25.12: nothing new downloaded) bundles `standalone.ts` into an IIFE; the web app serves it at `/export/sap-player.js` (built on request in dev, emitted into every build; kept out of the service worker's precache) | `packages/runtime/src/export/build.ts` (`buildExportPlayer`), `apps/web/vite.config.ts` (`exportPlayer`) |
| Studio's Export sheet | what goes in the zip (the page and the player, the cards, the pack's art and sounds, the drawings, the credits), the rules line, Make the zip ("Making the zip…"), then the zip's name and size, Save the zip (a download on this device) and "Unzip it and open index.html to play."; a picture not on this device is left out and said | `apps/web/src/studio/export.ts` (`EXPORT_COPY`, `makeExport`, `appExportSources`, `sizeWords`), `GameSheets.tsx` (`ExportSheet`), seed `&export=seed`, lint page `STUDIO_EXPORT_URL` |

Proof: unit `packages/runtime/src/export/files.test.ts` (the folder, the rules on the page, the game as a plain script, the
credits, the player one classic script), `apps/web/src/studio/export.test.ts` (the gathering with fakes: a drawing from the
device, a picture left out, the zip through `inspectZip`); e2e `studio-export.spec.ts`: Studio's Export makes and saves the zip,
`npm run sap:check` on it passes every rule (sandbox, portrait, touch, load time, size, network, audio, vertical swipe,
preview, messages, pause), and the folder unzipped and opened from the disk plays.

The zip of the Run starter, as Studio made it in the e2e: `s-<id>/index.html`, `style.css`, `game.js`, `player.js`, `CREDITS.txt`,
`pack/` (four WebP atlases), 1.3 MB with the dev server's unminified player (a production build serves it minified, about
630 KB).

The submission rules, as the repo writes them (`docs/sdk.md` "The sandbox and the game origin's rules" and "What the checker
checks", `docs/submissions.md`, `@sap/shared` `inspectZip`): a zip of at most 15 MB with `index.html` at the top or inside one
folder, no path that climbs out; the platform's bridge (the SDK or spoken directly: "Without the SDK"); a preview that plays
itself, never scores or ends; no sound before Play; the input rule (a vertical swipe is the feed's: the canvas
`touch-action: pan-y pinch-zoom`, nothing prevented, a tap on release); nothing from another origin (no CDN, font, analytics or
ad: `docs/safety.md`); no inline script or style, no `eval`; an opaque origin (storage throws: kept in memory); portrait.
The export follows every one; the checker (`npm run sap:check`, the deployed game origin's headers, sandboxed, Pixel 7) passed
all eleven of its checks on a Studio game's zip in the e2e (sandbox, portrait, touch, load time 154 ms, size 1.3 MB in 8 files,
network: every request the build's own, audio: silent until Play, vertical swipe: the feed scrolled and nothing claimed it,
preview, messages, pause).

Decisions of part 21c:

- The zip is made ON THE PHONE from what the web app already serves (the player at `/export/sap-player.js`, `/packs/<id>/`,
  `/library/`) and this device's photo store: nothing is uploaded, nothing is published, no server function. A picture this
  device does not have (a checked picture made on another device) is left out and said ("shows as a shape").
- One folder named after the game's id, so the zip unpacks tidily and passes the rules' "index.html inside one folder".
- No request at all from the exported page: the sounds ride in `game.js` as base64 (a few hundred KB at most), the atlases and
  pictures load as images; so the same zip plays sandboxed on the game origin and from a folder opened on the device
  (`file://`), where fetch is refused.
- The player speaks the bridge directly (`docs/sdk.md` "Without the SDK") rather than carrying `sap-sdk.js`: the runtime
  already sends exactly the SDK's messages; the checker reports no SDK version for it.
- Stored, not deflated (`storedZip`, already in `@sap/shared`; no zip library): the atlases are WebP already; a deflate
  through `CompressionStream` is a later saving.
- esbuild (0.25.12, the copy Vite brings) is now named in the root `devDependencies` (the lockfile gains one line; nothing
  is downloaded). No other new dependency.
- PROVISIONAL: anyone may export (a guest, a child): the file stays on their device and nothing is shared; the credit lines
  and the "Made in Swipe And Play Studio" line on the start sticker go with it. A game published elsewhere from the zip is the
  creator's own act (the owner's call whether the page should say more).
- PROVISIONAL: the player is the whole runtime (about 630 KB minified, 1.3 MB unminified from the dev server): zod comes along
  with `@sap/deck`'s index; a lighter player (the deck's zod-free doors only) is later work.
- PROVISIONAL: an exported game keeps its progress in its own page's storage (opened from a folder: that browser's; framed
  sandboxed: memory only).

## Step 21 as built (parts 21a to 21c)

Step 21 (`e2progr`, box "Progression, Studio tier, export"; built despite a weak review, approved in the planning chat) gave
decks the progression stickers (a best run, levels, unlocks, a new game every day: `deck.progress` and `daily`, the player's
progress kept on the device that plays, the `best` trigger running, Studio's Progress sheet, nine catalog decks behind the
catalog gate), made every Studio game a Studio-tier game, FREE during the beta (50 cards, 200 things, the creator's own art,
soft shadows; the tier sheet; no payment code anywhere), and HTML5 export of a Studio game (a zipped, self-contained copy
that passes the submission rules' own checker and plays from its unzipped folder). The live feed, v1 games, a production
build's gate, `convertedOn` and the `VITE_SAP_V2_CONVERTED` default are unchanged; the v1, v2 and converted goldens
unchanged; no deploy, no database write; one migration written and NOT applied (`20261127010000_deck_progress.sql`).

## What step 22 built: remix across games (`@sap/deck` `remix.ts`, `apps/web/src/studio/remix.ts`, the card's Remix door, `20261127020000_remix.sql`)

Built on 2026-11-27 (box `e2remix`, group 8, the last v2.0 plan line), in one commit (the games part and the bricks part built
and proved together). Built and tested LOCALLY: nothing deployed, no database write, the migration written and left for the
owner. The runtime, the converter, the goldens (v1, v2, converted), the loop and catalog decks, Lite, the catalog gate's
mechanism and the `VITE_SAP_V2_CONVERTED` default are unchanged. Everything a player sees of it is BEHIND THE CATALOG GATE (the
owner turns the gate on at the deploy): a production build without the flag shows the v1.2 feed exactly (no Remix door, no
published Studio game in the feed).

| Part | Where | What |
|---|---|---|
| The remix as data | `packages/deck/src/remix.ts` (`remixDeck`, `remixBrick`, `remixOf`, `remixChainOf`, `canRemix`, `remixProblems`, `REMIX_FALLBACK_PACK`), `remixWords.ts` (`remixLine`, `remixChainWords`, `remixEarlier`, `earlierWords`: no imports, the main bundle's door `@sap/deck/remixWords`), `schema.ts` (`RemixCreditSchema` with an optional `title`; `BrickSchema.remix`, `.noRemix`) | the remixer's OWN copy under a new id and their name: `remix.of` the game it opened, `remix.chain` the chain of credit (step 3's shape: oldest first, ending with that game), each credit `{id, creator, title}` as the parent's card shows it (the server's name and title, not the JSON's); past 16 the original stays and the oldest after it go; the parent's `preview` and `noRemix` stay behind, everything else comes along (cards, things, rules, counts, bricks' credits, progression stickers, the Lite template); a picture of someone's OWN (a checked `photos/` key, a `photo:` on a device) stays with its account: the pack's picture of the same part stands in (`pack:hero` for a thing the player controls, `pack:prop-1` otherwise; a segment or lit picture dropped; a Dress option left out while two stay; a deck with no pack takes `jungle` for them) |
| The publish check | `packages/deck/src/creator.ts` | `validateCreatorDeck` takes `remix` now (only `preview` is refused): its shape by `remixProblems` (it ends with the game it remixed, never names the remix itself); `validateCreatorBrick` the same for a brick |
| The card's Remix door | `apps/web/src/create/remixStart.ts` (`RemixContext`, `remixableOf`, `remixRequestOf`, `requestRemix`/`takeRemix`, `REMIX_DOOR_COPY`; plain TS in the main bundle), `social/ActionRail.tsx` (Remix after Share, `rail-remix`), `feed/icons.tsx` (`RemixIcon`), `App.tsx` (the context, given only with the gate on; `openRemix` opens `/?create=1&studio=1&remix=<id>` at the tab level), `create/route.ts` (`STUDIO_REMIX_PARAM`, `REMIX_SEED_PARAM`) | on every engine game's card (a catalog deck, a v1 game, a creator's published game; never a submitted build): a tap hands the game to Studio and opens it; a game whose maker said no remix keeps the door, dimmed (`aria-disabled`), and a tap says "Its maker keeps this game as it is: it can’t be remixed. You can still play it." in the card's note |
| Studio's side | `apps/web/src/studio/remix.ts` (`makeRemix`, `remixRequestFor`, `withNoRemix`, `REMIX_COPY`, `asBrickRemix`), `Studio.tsx` (Studio's home makes the remix from the hand-over or, opened at that address in a new tab, from the catalog the app loads; "Making your remix…" or a calm reason; the world's credit box over the deck row; the home's Remix tag; a live game's Stats pill; seed `&remixseed=game` on `seed-remix`), `drafts.ts` (`from.kind` `remix` and `brick`, `brickRemix`) | a deck as it is, a v1 game through step 13's converter (its notes kept), `noRemix` refused; the copy is a Studio game like any other (the Studio tier, undo, Publish) |
| The "no remix" flag | `GameSheets.tsx` (`GameSection`'s Remixes row: Others may remix it · No remix, and its line), `BrickSheets.tsx` (Make a brick's same row) | open by default (a remix's too: the remixer decides for their own); one edit (Undo walks it back); the deck's `noRemix` (allowed in SQL since step 14d), a brick's new `noRemix` |
| Published Studio games in the feed | `apps/web/src/catalog/checkCreatorGame.ts` (`checkCreatorDeck`) | behind the gate a published deck from `creator_games` is a card: checked by the player's own check at the Studio tier, played inline on the v2 runtime, with its kinds, its remix credit and its `noRemix`; with the gate off a deck is dropped as before. Studio's live words follow (`publish.ts` `studioGamesOpen`, `liveWords`: "is live. Players find it in their feed." with the gate on; step 15's "saved for when Studio games open to players" with it off) |
| The credit on the card | `apps/web/src/social/RemixCredit.tsx`, `feed/GameCard.tsx`, `styles/creators.css` (`.remix-credit`) | one quiet line under the creator line: the arrows, "Remix of Moth Road by kofi", "and 1 before" in the muted ink, ellipsized; the whole chain for a screen reader ("A remix: Glow Road by Swipe And Play, then Moth Road by kofi."). Names only: no link, no avatar, no count |
| Remixes in the creator's stats | `create/gameStats.ts` (`MY_GAME_REMIXES_RPC`, `RemixCounts`, `parseRemixCounts`, `remixesLine`, `StatsSource.remixes`), `Stats.tsx` (the Remixes section), `styles/stats.css` | "5 games remix it, 3 of them straight from it." (remixes of remixes counted too), for the game's own creator only; Studio's home gives a live Studio game a Stats pill to the same screen |
| A brick remixed | `BrickSheets.tsx` (`ShelfSheet`'s Remix beside Report, dimmed with a line for one that says no; a remixed brick's credit under its row; `BrickSheet`'s credit box and Remixes row; `BricksSection`'s "Remixing … by …" line), `Studio.tsx` (`remixBrickIn`: the shelf brick dropped into the game on the card shown, credited as any drop; its things picked when Make a brick opens; the credit kept on the draft until the remix is made; seed `&remixseed=brick` with `&shelf=seed`) | Remix on someone's brick opens it in the game the creator is in; they change it in the world, then Make a brick puts their version on the shelf with `remix` (the chain of bricks) and their own `noRemix` |
| The publish function | `apps/api/src/publish.ts` (`refusalReason` reads `remix:`), `@sap/shared` `PUBLISH_REASONS` (`remix`), `supabase/publishApi.ts` and `studio/shelf.ts` (their calm lines), `testing.ts` (`fakeRemixIssue`, `PublishedFake.creator/title/definition`) | a remix goes through the same deck (or brick) branch: the account, `validateCreatorDeck` (a parent's own picture carried over by hand is refused as `picture`, as any picture of another account), the SQL, other games' names, the text filter, the poster, `close_publish`; a refusal of the credit reads `remix` |
| The SQL | `supabase/migrations/20261127020000_remix.sql` (NOT applied), `supabase/tests/remix.sql` (not run) | `private.remix_chain_now` (a chain as it reads today: each credit's name and title from its own row while it is up, "a player" with no title once it is not), `private.remix_issue` (the shape; the parent up; not saying no remix; the chain the parent's chain as it reads today, then the parent as its card shows it); `private.publish_issue` re-made (a deck without its `remix` to `creator_deck_issue`, unchanged, then `remix_issue`), `private.brick_publish_issue` re-made (`remix` and `noRemix` on a brick); `public.creator_games` and `public.shelf_bricks` re-made (chains as they read today); `private.game_remix_counts`, `public.my_game_remixes` (the caller's own game only) |
| Tests | deck `remix.test.ts` 6, `creator.test.ts` (a remix's shape); api `publishDeck.test.ts` +3, `publishBrick.test.ts` +2; web `studio/remix.test.ts` 7, `studio/remixSheets.test.tsx` 2, `social/remix.test.tsx` 5, `create/Stats.test.tsx` +2, `supabase/schema.test.ts` +1; e2e `remix.spec.ts` 4, `remix-brick.spec.ts` 1; `lint:design` +2 pages | the chain and its cap; a catalog deck's, a v1 game's (the converter) and a remix's remix; someone's own pictures swapped; a brick's; the words; on the api's fakes a remix goes live, a parent that says no, is down or whose chain differs is refused as `remix`, and the names, the text filter and the picture rule run again; on the phone: a catalog deck's door, Studio's credited copy, Publish with its chain, the flag, the Stats' remixes; a published remix's card with its chain, remixed again; a game that says no; the gate off; a shelf brick remixed and put back on the shelf with its chain and its own "no remix" |

`STEP22_SHOTS=<dir>` saves the e2e's screens.

### Decisions of step 22

- ONE path for every check: a remix is published through Studio's Publish and the publish function's deck branch like any
  Studio game, so the deck validation, the names check, the text filter and the drawing and picture checks all run again on
  it. The SQL is the one place that knows the parent's row, so it holds the credit (the parent up, not saying no, the chain
  exactly the parent's as it reads today). The client builds the chain and the server only checks it (the pattern of the
  bricks' credits, step 15).
- Kids' safety: a remix never shows a creator more than their own card does. The chain carries names only, as each card shows
  them (no link, no avatar, no counts); every player reads a chain AS IT READS TODAY (`remix_chain_now` in `creator_games` and
  `shelf_bricks`): a credit whose game is taken down, held with its creator, or deleted with the account's data reads "a
  player" with no title. Remix counts are the creator's own (Stats), never on a card (a teen's counts are never shown to anyone
  else). A picture of someone's own (a teen's checked drawing, an adult's photo) stays with its account: the remix wears the
  pack's picture there, and the server refuses another account's key as before.
- The first-party catalog (the house account) is remixable: its decks and v1 games carry no "no remix" and are credited to
  "Swipe And Play".
- PROVISIONAL: everything a player sees of remix (the door, published Studio games in the feed, their cards' credit) is behind
  the catalog gate, which the owner turns on at the deploy; the live v1.2 feed is unchanged until then.
- PROVISIONAL: the chain keeps the original and the last 15 past 16 credits; the title is kept (the remixer renames it in Name
  it); a remix's own "no remix" starts open whatever the parent's was (a parent that said no cannot be remixed at all).
- PROVISIONAL: a game published before step 22 (a Lite game, a Studio game) is remixable unless its maker turns "no remix" on
  (Studio's flag; Lite has none: a Lite game opened in Studio becomes a deck). Whether older games should start closed is the
  owner's call.
- PROVISIONAL: a brick is remixed IN the game the creator has open (dropped on the card shown, credited there as any shelf
  brick), its things picked when Make a brick opens; the credit waits on the draft until the remix is made. A remixed brick
  keeps no own picture (step 15's shelf rule, unchanged).
- PROVISIONAL: a refused credit reads one calm reason, `remix` ("The game you remixed changed or isn’t up any more, so this
  remix can’t be published. Open it again from its card."), never which of the three it was.
- PROVISIONAL: Studio's home tag for a live game stays "Ready" (step 15); only the bar's line says "is live" with the gate on.

## Step 22 as built

Step 22 (`e2remix`, box "Remix across games") lets anyone open any public game (a catalog deck, a converted v1 game, a
creator's published Studio game) or a brick on the shelf in Studio as their own credited copy, change it and publish it, with
the chain of credit on the feed card ("Remix of … by …, and N before") and counted in the creator's stats; a "no remix" flag on
games and bricks; and every check run again on every remix (the deck's validation, other games' names, the text filter, the
picture and drawing rules, and in SQL the credit against the parent's own row). The player-facing parts are behind the catalog
gate; one migration written and NOT applied (`20261127020000_remix.sql`); the goldens unchanged. With it, the v2.0 plan is
built.

## What step 23 built: the best score per game, a replay-verified record (`@sap/runtime/verify`, `POST /api/records`, `20261127030000_records.sql`, `apps/web/src/records`)

Built on 2026-11-27 (box `srp0dt9`, M21 "Board additions", added by the owner and built without a score, pre-approved). Built
and tested LOCALLY: nothing deployed, no database write, the migration written and left for the owner (after
`20261127020000_remix.sql`). The runtime's simulation, the converter, the goldens (v1, v2, converted), Lite, Studio, the catalog
gate's mechanism and the `VITE_SAP_V2_CONVERTED` default are unchanged. Steps 24 (Feed card v2) and 25 (Result sticker v2)
restyle the card and the result over the same seam (`useCardRecord`, `RecordTag`, `RecordResult`, `@sap/shared` `records.ts`).

| Part | Where | What |
|---|---|---|
| The words and the codecs | `packages/shared/src/records.ts` (in the index: the main bundle, the player and the function share it) | `GameRecord` `{game, score, holder: {handle, house}, mine}` (a null score: past the gate, nobody holds it yet), `recordTagText` ("Best · @sam · 1,300", "Best · you · 1,340", "Best · a player · …"), `takesRecord` (above the record, above 0 on an open one), `nextRung` (top 10, then top 3, then the record; never a rung above the record), `rungLine`, `standsLine`, `beatLine`, `RECORD_FELL_TITLE` "You did it!", `NEW_RECORD`, `RECORD_SIGN_IN_LINE`, `recordTargetLabel`; the limits (`RECORD_MAX_TICKS` 36,000 = 10 minutes, `RECORD_MAX_INPUTS` 40,000, `RECORD_RUN_MAX_BYTES` 512 KB, `RECORD_CLAIMS_PER_DAY` 20), `RECORD_REASONS`, the parsers of the server's rows and answers |
| The run, from the frame | `packages/runtime/src/player.ts` | a finished run of play of a deck that can keep a record goes to the host as `sap:event run` (the `Replay`: seed, ticks, input log, the progress it started from) just BEFORE `sap:over`, at most 512 KB of JSON; a preview, a deck with no score and a new game every day send none. No new bridge message type (`sap:event` carries it) |
| The replay check | `packages/runtime/src/verify.ts` (its own door `@sap/runtime/verify`: the simulation only, DOM-free) | `keepsScore`, `recordable` (keeps score, not `daily`), `parseRun` (strict: every field its type, no other field, the log in tick order within the run, the caps), `verifyRun(deck, run, claimed)`: the deck's own seed, a Levels run from the first card, a deck with unlocks wants the run's progress, then `replay`: over on exactly its last tick with the claimed score, else `run`, `replay` or `game` |
| The function | `apps/api/src/records.ts` (`handleRecordClaim`, `recordDeck`, `claimRefusal`), `apps/api/functions/api/records/index.ts` | `POST /api/records` `{game, score, run}` with the session: an account (a guest's best stays its own), `open_record_claim` (the gate, above the record, 20 a day; the game's OWN definition comes back from the games table), the deck (a JSON v2 deck through `validateDeckForPlay`; a v1 engine game converted exactly as the game origin converts it), `verifyRun`, `close_record_claim` (kept with its run, or `beaten` when a higher one came in meanwhile); one log line a claim (the game, the verdict, the ticks, the replay's milliseconds; never the player) |
| The SQL | `supabase/migrations/20261127030000_records.sql` (NOT applied), `supabase/tests/records.sql` (not run) | `public.game_records` (one row a game: holder, score, seconds, run, claim; no client reads it), `private.record_claims` (every claim and its verdict; never the run), `private.record_gate` (published, an engine game, not held, from `counts_min` plays, never a game by a creator under 16: the counts' gate), `private.record_handle` (the holder's handle only with a public creator page), `public.records_for(games)` (anyone, the public fields), `public.open_record_claim` / `close_record_claim` (the service secret, an account), `public.score_rank` re-made (plus `record`, `top3`, `top10`: the bests of the other players AT OR UNDER the verified record), `private.remove_record` (the owner's), `public.delete_my_data` re-made (the caller's records and claims) |
| The seam in the app | `apps/web/src/records/source.ts` (`RecordSource`, `createCloudRecords`, `postRecordClaim`, `appRecords`, `readRecord`: one read a game a minute shared by every card, `rememberRecord`, `seededRecords`), `useCardRecord.ts` (the card's record, the armed challenge, the run's recording, the outcome: `fell` with its claim `sending`, `kept` or `refused`; `guest`; `stands`) | dev stand-ins `window.__sapRecords` (reads) and `window.__sapRecordToken` (a claim to the routed function); the lint's `?record=seed` (and `mine`) in dev and lint builds |
| The card and the result | `apps/web/src/records/RecordTag.tsx` (`RecordTag`, `RecordResult`), `feed/GameCard.tsx` (the `records` prop, the shoulder, the result's head and lines), `styles/records.css`, `social/creators.ts` (`ScoreRank.ladder`) | the lime tag on the panel's shoulder (under a friend's target when there is one), a 44px button: a tap opens two ghost pills, "@sam’s page" (the creator page, only with a handle) and "Beat 1,300" (the challenge armed and the run started; "Beat the best · 1,300" under the live score); the player's own record "Best · you" offers "Challenge a friend to beat it" (Share's route with the record's score). The result: "You did it!" with a lime "New record" ONLY when an account's run took the record (the claim on its way; "Game over" again and a calm line when the server would not keep it), "You beat @sam’s 1,300." and the tag "Best · you · 1,340"; otherwise "Game over", "Next rung: top 10 at 980." (`score_rank`'s rungs) and "@sam’s 1,300 still stands." with the holder's tag; a guest's run over the record: "Sign in on your profile to hold the record."; the "N of M players beat this score" line is left out when the record fell (an unverified best above the record would contradict it) |
| Tests | runtime `verify.test.ts` 5, `player.test.ts` +1; api `records.test.ts` 6 (real runs; a v1 catalog game converted); shared `records.test.ts` 4; web `GameCard.records.test.tsx` 8, `records/source.test.ts` 5, `supabase/schema.test.ts` +1; e2e `records.spec.ts` 3 (the route replays the run the real frame sent, with the server's code); `lint:design` +2 pages | the replay refuses another score, a moved or dropped input, a tick past the over, another seed, a malformed run, a daily or scoreless deck, a Levels run past the first card; on the card: the tag, the holder's page, Beat, stands, falls, refused, guest, no recording, one's own record, no tag under the gate |

`STEP23_SHOTS=<dir>` saves the e2e's screens (`step23-tag-card`, `step23-tag-menu`, `step23-holder-page`, `step23-challenge-armed`,
`step23-result-stands`, `step23-result-falls`, `step23-no-tag`).

### Decisions of step 23

- ONE check, the replay: the record is kept only for a run the server played again on the same deterministic runtime against the
  game's OWN definition (the games table's row, the same JSON the catalog and the publish loop wrote; a v1 game converted by the
  converter the game origin uses) and saw end in a game over on its last tick with the claimed score. The device sends only its
  inputs; nothing it says about the outcome is trusted. The SQL keeps the bookkeeping (the gate, above the record, the limit, the
  race between two claims), never the run's word.
- The run travels as `sap:event run` (no new bridge message type), just before `sap:over`, from the v2 runtime only: a game played
  on the v1 engine (the v2 switch off) sends no run, so it neither takes nor is refused a record (its result says nothing of the
  record). With the deploy (the switch on) every engine game plays on the v2 runtime.
- A record is an ACCOUNT's: a guest's run over the record says so and offers sign-in; nothing is sent (anonymous sessions cost
  nothing to make, and each claim costs a replay).
- Kids' safety: a record never shows a holder more than their own card does. The holder is named by handle only when they have a
  public creator page (a visible account with a published game: the page the tag opens); any other holder (a player with no game, a
  held creator, a deleted account) reads "a player" and the tag offers no page. A game by a creator under 16 shows no record (the
  counts' rule: no popularity figure on a kid's game), and no game shows one under 20 plays. Delete my data takes the player's
  records (the game's record is open again) and claims. No record carries a clip, an avatar or a count.
- The rungs come from the same leaderboard as "3 of 25 players beat this score" (`score_rank`), but only the bests AT OR UNDER the
  verified record: a best above it is a device's word no replay backed, never a rung.
- PROVISIONAL: a new game every day (`daily`) keeps no record (each day is a different world); a Levels run that started past the
  first card is not a record run (the player's progress, not the game); a run's unlocks are taken as the device kept them (an
  unlock adds a thing, never a point); a record needs a score above 0; a run is replayed for at most ten minutes of ticks.
- PROVISIONAL: the tag is not behind the catalog gate: it shows only what the server keeps, which needs the migration, the
  function's deploy and runs from the v2 runtime (the switch), all of which come with the owner's deploy.
- PROVISIONAL: a claim the server would not keep (its replay differs, the day's 20 claims spent, offline) is not tried again; the
  result says the record stays as it was.
- The replay costs CPU on the function: about 2 to 300 µs a tick on this PC by deck (a one-minute run 0.1 to 1 s at the worst),
  beyond a Workers free plan's 10 ms a request; the Pages Functions plan is the owner's item (as for the upload check).

## Step 23 as built

Step 23 (`srp0dt9`, box "Best score per game") keeps one record per game that keeps score, held by an account and kept only after
the server replayed the run's recording on the deterministic runtime and saw the same score: the lime "Best · @holder · score" tag
on the feed card (tappable: the holder's creator page, or a challenge against the record), "You did it!" on the result only when
the record falls, otherwise the next rung (top 10, top 3, the record) and the record that still stands; gated like the other counts
(20 plays, never a teen's game). One migration written and NOT applied (`20261127030000_records.sql`); one new Pages Function
(`POST /api/records`); the goldens unchanged.

## What step 24 built: Feed card v2 (`feed/GameCard.tsx`, `social/ActionRail.tsx`, `styles/feed.css`)

Built on 2026-11-27 (box `0o76bzy`, M21 "Board additions", added by the owner and built without a score, pre-approved), in one
commit. A restyle and reordering of the feed card over the seams that exist (step 22's `RemixCredit` and Remix door, step 23's
`useCardRecord` and `RecordTag`, the comments, likes, saves and challenge flows); no new data, no migration, no server change.
Nothing deployed. The catalog gate's mechanism and tests, the `VITE_SAP_V2_CONVERTED` default, the goldens, the runtime and the
converter are unchanged. The box names the Engine UI/UX canvas's A4 board; that canvas is not digested in this repository (the
digested canvas, `design-canvas.md`, is the earlier 13-artboard one), so the box's words are the spec, with `design.md`'s tokens.
It also answers the owner's older board note: the game's name and tags at the TOP of the card, so it is plain that a player
made the game, not the app.

| Part | Where | What |
|---|---|---|
| The game's sticker on top | `feed/GameCard.tsx` (`.card__top`, `.card__panel`, `.card__title-row`), `styles/feed.css` | the paper sticker at the card's top left, holding only the game: the title on one line with the length tag at the row's end, a remix's credit line under it (`RemixCredit`, unchanged words), the first mood as the lime tag on its top edge; across the card in preview, the left column with a result or the Paused sticker up (so the rail can rise beside it on a short phone) |
| The record's tag under it | `GameCard.tsx` (`.card__shoulder` inside `.card__top`), `styles/records.css` | step 23's `RecordTag` (and a friend's "Beat 1,240") under the sticker, side by side, wrapping on a narrow phone; hidden on the result as before |
| The creator pill at the foot left | `GameCard.tsx` (`.card__creator[data-testid=card-creator]` holding `CreatorLine`), `styles/feed.css` | avatar, handle, Follow in one 40px row on a paper pill, like Instagram; `CreatorLine` no longer carries the length |
| The TikTok rail | `social/ActionRail.tsx` (`SIDE_ACTIONS`, `RAIL_COPY`, `onChallenge`, `quiet`), `feed/icons.tsx` (`ChallengeIcon`, `MoreIcon`), `styles/feed.css` | icon-only, in TikTok's order: Like, Comment (16 and over, comments on), Save, Challenge a friend (in Share's place, `data-action=challenge`); each word the button's accessible name; a real count under the icon from 20 plays (the share count now under Challenge); then More (⋯, `data-action=more`, a disclosure) with Remix (`rail-remix`, step 22's door unchanged in what it does) and Report (`rail-report`, the app's report sheet) on a small paper sticker; a scrim closes it (a tap outside plays nothing), Escape closes it, the card going into play closes it |
| Challenge a friend from the rail | `GameCard.tsx` (`challengeFromRail`) | on the result, this run's score; else the player's best on this game (the history); as a challenge link through Share's route (`sendChallenge`, tracked `challenge {act: 'sent'}`); with no score to beat yet (or a build that never sent a live score) the game's link as Share did (tracked `share`) |
| The notes and the tip | `GameCard.tsx` (the tip moved into the chrome), `styles/feed.css`, `styles/account.css`, `styles/shell.css` | the share note and the sign-in prompt at the top of the chrome's free row (under the game's sticker); the first-games tip centred in the free row's left column; an opened game's chrome starts under its Back round |
| Tests | web `ActionRail.test.tsx` (rewritten to the new rail, +2), `GameCard.test.tsx`, `GameCard.challenge.test.tsx` (+3: the rail's challenge), `GameCard.records.test.tsx` (+1: the rank line on a fallen record), `comments.test.tsx`, `remix.test.tsx`, `App.test.tsx`, `App.comments.test.tsx`, `Grid.test.tsx`, `MoodCard.test.tsx`; e2e `card-v2.spec.ts` (11, new: the layout and nothing cut or overlapping at 375px, a creator game, a catalog deck, a remix, a record, under 20 plays, Challenge a friend, More's Remix and Report, the tip, an opened game, the right edge, desktop), `records.spec.ts` (the seed and the rank line), selectors moved in `card`, `chrome`, `comments`, `safety`, `remix`, `social`, `feed` specs | |

`STEP24_SHOTS=<dir>` saves the e2e's screens (`step24-*`, and `step24-fix1-result-falls` from `records.spec.ts`).

### The two things the lead saw in step 23's screens

1. "You did it! New record" with "21 of 25 players beat this score" (`step23-result-falls.png`). The card already left that line
   out once the record falls (`!recordFell` on `score-rank`, step 23); the screen was older than that condition or caught it
   before the outcome landed. Now proved: `GameCard.records.test.tsx` (a stand-in leaderboard answering 21 of 25: no line under
   "New record", the line kept when the record stands) and `records.spec.ts` (the fallen record's result has no `score-rank`;
   the standing one shows "21 of 25 players beat this score."). The e2e seed was inconsistent (the same 21 of 25 and a top 10 of
   980 for a run of 38 over a record of 30): the spec now answers per case, `UNDER_SAM` (21 of 25, under sam's 1,300) and
   `OVER_30` (none of 25, the rungs 12, 24 and the record 30).
2. The small pink round cut at the right edge beside the rail (`step23-tag-card.png`) is NOT the app's: it is Candy Limbo's magnet
   power-up (a pink disc with a white magnet, the runner's `magnet` variant) drawn in the game's canvas, flying in from the right
   edge (`step24-tip.png` shows the same disc whole, mid-screen). `card-v2.spec.ts` proves no element of the app's chrome or tab
   bar lies past an edge and that the spot beside the rail at the edge is the game's own (its tap layer over its frame).

### Decisions of step 24

- Remix and Report live under the rail's More (⋯), the fifth and smaller sticker: the box's rail is the four icons, Remix and
  Report are not lost, and Report stays two taps from every card (More, then Report; the safety rule allows one or two). TikTok
  keeps both behind its share sheet the same way. Step 25 adds "Remix this" on the result sticker.
- PROVISIONAL: the creator pill is at the foot, as the box says, though the owner's older note asked for the creator name and
  Follow at the top; the game's own sticker at the top answers that note's point (a player made it, not the app).
- PROVISIONAL: Challenge a friend with no score to beat yet hands the game's link on as Share did (the rail has no Share any
  more); with a score it is this run's, else the player's best on the game.
- PROVISIONAL: the share count (16 and over, from 20 plays) shows under Challenge a friend, Share's place.
- PROVISIONAL: the length tag ends the title row (the box lists title, length, remix line and mood in the sticker).
- PROVISIONAL: the result sticker keeps its own "Challenge a friend" beside the rail's (step 25 restyles the result).
- The first-games tip sits in the free space between the top and the foot (no longer a quarter of the way down), so it never
  covers the sticker, its tags, the creator pill or the rail.

## Step 24 as built

Step 24 (`0o76bzy`, box "Feed card v2") reorders the feed card: the game's sticker (title, length, remix line, mood) at the top
with the record's lime tag under it, the creator as a paper pill at the foot left, an icon-only rail at the foot right in TikTok's
order (Like, Comment, Save, Challenge a friend in Share's place) with More (⋯) holding Remix and Report. The same card on every
surface; tap to play, the double tap, the tips and the swipe unchanged. No data, server or migration change; nothing deployed.

## What step 25 built: Result sticker v2 (`records/RecordTag.tsx`, `feed/GameCard.tsx`, `styles/records.css`)

Built on 2026-11-27 (box `myfrh3b`, M21 "Board additions", added by the owner and built without a score, pre-approved), in one
commit. A restyle of the result sticker over the seams that exist (step 23's `RecordResult` and `useCardRecord`, step 22's
`RemixContext`, step 30's "New best"); no new data, no migration, no server change. Nothing deployed. The catalog gate's
mechanism and tests, the `VITE_SAP_V2_CONVERTED` default, the goldens, the simulation and the converter are unchanged. The box
names the Engine UI/UX canvas's A2 board, which is not in this repository: the box's words are the spec, with `design.md`'s
tokens ("Result sticker v2").

| Part | Where | What |
|---|---|---|
| The record stands | `records/RecordTag.tsx` (`RecordResult`, `RECORD_REFUSED_LINE`), `@sap/shared` `records.ts` (`rungLine`, `RECORD_RUNG_LINE`) | "Game over", the score as the one figure, "New best" only for the player's own best, then "Next rung: top 10 at 980." (top 10, then top 3, then "Next rung: the record.": the record's rung is now shown, so there is always a target, its figure named once in the next line) and "@sam’s 1,300 still stands.", then the holder's tappable tag; one's own record standing: only "Your 1,340 is still the record."; each line carries `data-line` (`rung`, `stands`, `beat`, `refused`, `sign-in`) |
| The record is beaten | `feed/GameCard.tsx` (`card__result-title--win`, `data-win`), `styles/records.css`, `styles/tokens.css` (`--color-win`) | "You did it!" in the engine's win green (the runtime's own over paper's `#2a6a1a`, as the token `oklch(46.5% 0.13 140)`) with the lime "New record" in New best's place, "You beat @sam’s 1,300.", the tag "Best · you · 1,340" |
| The leaderboard's line | `feed/GameCard.tsx` | "N of M players beat this score." only on a result without the record's lines (step 24 left it out when the record fell; now also where it stands: the rung from the same leaderboard is the line there) |
| Remix this | `feed/GameCard.tsx` (`offerRemix`, `remixThis`, `remix-this`), `create/remixStart.ts` (`REMIX_DOOR_COPY.result`, `.resultNoLabel`, `REMIX_NOTE_MS` moved here from the rail), `social/ActionRail.tsx` (imports it) | a ghost across the result's row UNDER Challenge a friend: step 22's door (`RemixContext`, given only behind the catalog gate) opening Studio on the player's own credited copy; on a game whose maker said no remix it stays, dimmed (`aria-disabled`), and a tap says why in the card's note; no door (a submitted build, the gate off), no pill |
| The game's HUD on the result | `packages/runtime/src/render.ts` | once a run is over the runtime draws no HUD (its over paper carries the score and the progress news): its score sticker stood at the top centre, where the card's sticker comes back on the result (on a Pixel 7 the two overlapped). Display only: the simulation, the replays and every golden unchanged |
| The note and the prompt | `styles/records.css` | with the result (or Paused) up the rail rises beside the free row, so the card's note and the sign-in prompt keep to the left column (the taller result put the prompt's corner on the Like sticker) |
| Tests | web `GameCard.result.test.tsx` (8, new), `GameCard.records.test.tsx` (the leaderboard line: left out where the record stands, kept with no record); shared `records.test.ts` (the rungs' lines); runtime `render.test.ts` (+1: no HUD at game over); e2e `result-v2.spec.ts` (8, new: stands as a guest and as an account, the tag's pills on the result, falls in the win green with the replayed claim, New best with the record standing, no record, Remix this into Studio, dimmed with its reason, the double-tap like; nothing cut or overlapping at 375px, no Play again or Next on screen, tap to play again), `records.spec.ts` (the leaderboard line where the record stands); `lint:design` +1 page (the result with Remix this behind the gate) | |

`STEP25_SHOTS=<dir>` saves the e2e's screens (`step25-*`).

### Decisions of step 25

- The two states are the box's: the record stands (Game over, the figure, New best only for one's own best, the next rung, the
  record that stands, the holder's tag) or it is beaten (You did it! in the win green, New record, You beat …, Best · you). The
  deck still decides whether a card is finished (the game's own over paper says "Game over" or "You did it!" by the deck); the
  sticker decides whether you are the best.
- The win green is the runtime's own (`#2a6a1a`, its over paper's "You did it!"), added to `tokens.css` as `--color-win`; it
  colours only the result's head, never a fill (the one-pink rule and lime's meaning untouched).
- "Remix this" is step 22's door, not a new path: the same `RemixContext` (behind the catalog gate), the same hand-over to
  Studio, the same refusal words for a game that says no. Step 24's rail keeps its Remix under More.
- The HUD steps aside at game over in the runtime itself (every host, the exported page too): the over paper already carries
  the score, and a host cannot know where a game draws its HUD.
- PROVISIONAL: the leaderboard's "N of M players beat this score." gives way to the next rung where the record stands (the box
  lists Game over, the figure, New best, the rung and the record, the tag; the rung comes "from the same leaderboard"); it stays
  on a result with no record to show.
- PROVISIONAL: the record's own rung reads "Next rung: the record." (the figure is in "@sam’s 1,300 still stands." right after);
  one's own record standing shows no rung.
- PROVISIONAL: the box says Remix this "opens the game in Lite with the chain of credit (step 22's entry point)"; step 22's entry
  point opens Studio (Lite edits v1 games until step 28 makes it write decks), so it opens Studio.
- PROVISIONAL: "Remix this" shows on every engine game's result behind the gate, whether or not the game keeps score (with
  Challenge a friend above it when it does).
- Not changed (the game's own drawing): the runtime's over paper mid-screen ("Game over" and the score, step 21's progress news)
  lies partly under the creator pill and the result sticker on a phone, as the v1 engine's game over toast always did. A mode
  where the host shows the result and the game draws only its dim is an owner question.

## Step 25 as built

Step 25 (`myfrh3b`, box "Result sticker v2") gives the result sticker the box's two states: the record stands ("Game over", the
score, "New best" only for one's own best, the next rung from the same leaderboard and the record that stands, the holder's
tappable tag) or the record is beaten ("You did it!" in the engine's win green with "New record", "You beat @sam’s 1,300.",
"Best · you · 1,340"); a ghost "Remix this" under Challenge a friend opens step 22's door (behind the catalog gate, dimmed with
its reason on a no-remix game); the game's HUD steps aside at game over so the card's sticker never lies on it. Tap to play
again, the double-tap like and the swipe unchanged; no Play again or Next on screen. No data, server or migration change;
nothing deployed.

## Fix after step 25: the feed card's game draws no over paper (`?host=card`, `@sap/shared` `overWords.ts`)

Built on 2026-11-27, in one commit before step 26 (the owner's question 3 of step 25, answered by the driving chat). Step 25 made
the card's result sticker the place that says how a run ended, but the game's canvas still drew its own over paper mid-screen
("Game over" or "You did it!", the score, step 21's progress news): on a phone the paper lay partly under the creator pill and the
sticker, and a piece of pink "Game over" peeked out between them while the sticker said "You did it!" (`step25-falls.png`). A
child saw two verdicts. Now the card is the one verdict: its game draws only the dim at game over, and the sticker carries what
the paper said. Drawing only: the simulation, the replays and every golden (v1, v2, converted) unchanged; the catalog gate, its
tests and the `VITE_SAP_V2_CONVERTED` default unchanged. Nothing deployed, no migration.

| Part | Where | What |
|---|---|---|
| The host mode | `@sap/shared` `overWords.ts` (`HOST_PARAM`, `CARD_HOST`, `isCardHost`), `game/GameHost.tsx` (`hostResult`; `playPageUrl`/`inlinePlayPageUrl`/`hostPage` add `host=card`), `feed/GameCard.tsx` (passes it), `apps/games/src/play.ts` (`isCardHost(query)`, `body[data-host=card]`, both players' option) | the feed card (the same card on every surface: the feed, Discover's player, Saved, the profile, Activity) frames the player page with `host=card`, on the URL and the inline route alike; nothing else does, so Studio's world and Try it, Lite's preview, the clip recorder (`RecordPage`), HostDemo, the dev play page and an HTML5 export keep the paper (they have no sticker). A page query, not a bridge message: it is known before the first frame and needs no new message type |
| The runtime | `packages/runtime/src/render.ts` (`Renderer.overPaper`, `overPapers`; `overNews` lines carry their `kind`), `player.ts` (`RuntimePlayerOptions.hostResult`; `inspect()` `hostResult`, `overPapers`) | at a card host `drawOver` lays the dim (`rgba(20,20,19,0.35)`) and stops: no paper, no head, no score, no news (a preview's loop too); in a run of play the paper's words go to the host as `sap:event over-words` `{won, lines}` just before the record's `run` and `sap:over` |
| The v1 engine | `packages/engine/src/template.ts` (`TemplateContext.hostResult`, `emit.over(score, {won})`), `player.ts` (`PlayerOptions.hostResult`, the same `over-words` with no lines), `templates/runner.ts`, `flick.ts`, `tap-timing.ts` | at a card host the end toasts are not drawn ("Game over"/the game's own words, "Finish!", "Out of lives", "Cleared!", "Out of shots", "Time!", "All cleared!"); the runner keeps its crash dim; each template says whether the run was won. The quiz's tally card and the story's ending banner are the game's own last screen (its questions' tally, the story's page), not a toast: unchanged |
| The sticker | `feed/GameCard.tsx` (`overWords`, `overResultLines`, `progressBest`), `styles/records.css` (`.card__news`) | under the score, one line each in the paper's order: the game's own win "You finished the game!" (`@sap/shared` `GAME_WON_LINE`: "You did it!" stays the record's, step 23's box), then "Your best: 42" / "Today's best: 30", "You unlocked the star and the gem!", "Next time: level 2" / "All 4 levels done!"; the loud ones in ink 800 (never pink); the game's "New best!" becomes the head's lime "New best" (`data-from=game`), said once and never beside "New record"; a game that sends no words (a build, the v1 engine before this fix) shows the sticker as before; each new run forgets the last run's words |
| Tests | shared `overWords.test.ts` 4; runtime `hostResult.test.ts` 5, `progress.test.ts` (the kinds); engine `templates/hostResult.test.ts` 4 (and `test/harness.ts` `hostResult`, `wins`); web `GameCard.overWords.test.tsx` 7, `GameHost.test.tsx` (the URL); e2e `fix25.spec.ts` 5 | the dim without the paper and the papers counted; the words before the run and the over; the progress news; every other host keeps its paper and hears nothing; the v1 toasts only off a card host; on the phone: the record falls and stands with `overPapers` 0 in the card's frame, the progress news on the sticker (an unlock and the level, then the best that stands), a v1 game in the feed framed as the card's, the dev play page still drawing its paper |

`FIX25_SHOTS=<dir>` saves the e2e's screens (`fix25-record-falls`, `fix25-record-stands`, `fix25-progress-news`, `fix25-progress-best`).

### Decisions of the fix

- The host mode is the player page's query (`host=card`), read once by the page and handed to whichever player plays (the v2
  runtime's `hostResult`, the v1 engine's `hostResult`): every route the card frames (a URL, the inline route of a published
  Studio game) carries it, and the page knows before it draws anything. Every other host is unchanged by construction.
- The canvas keeps its dim: the run is visibly over under the sticker, and a game's last frame stays its own picture.
- A preview at a card host loops with the dim only (the card shows no result in preview; a "Game over" paper over a demo said
  nothing a player needed).
- PROVISIONAL: the game's own win (the deck's last card won, a v1 finish or clear) reads as a line under the score, "You finished
  the game!", and the head stays "Game over" unless the record fell: step 23's box keeps "You did it!" for the record. The owner
  may prefer the head to say the game's win too.
- PROVISIONAL: the game's "New best!" (a progression best, the deck's own kept count) and the card's step 30 "New best" (the
  history's best score) are one tag; "Your best: 42" is the deck's kept count (its own words, which may be coins or metres, not
  the score).

## What step 26 built: Discover as shelves (`grid/shelves.ts`, `grid/DiscoverShelves.tsx`, `grid/Grid.tsx`, `styles/grid.css`)

Built on 2026-11-27 (box `jcj28me`, M21 "Board additions", added by the owner and built without a score, pre-approved), in one
commit, after the fix after step 25. The box names the Engine UI/UX canvas's A3 board, which is not in this repository: the box's
words are the spec, with `design.md`'s tokens ("Discover as shelves"). Built from what the client already reads: no query, no
RPC, no migration, no server change. Nothing deployed. The catalog gate's mechanism and tests, the `VITE_SAP_V2_CONVERTED`
default, the goldens, the runtime and the converter are unchanged. The shelves are NOT behind the catalog gate: with it off
Discover shows whatever shelves have games (By mood over the published catalog; New this week once a creator publishes); with
it on, all five.

| Part | Where | What |
|---|---|---|
| The shelves as data | `apps/web/src/grid/shelves.ts` (`discoverShelves`, `isNewThisWeek`, `remixesLiked`, `moodsWithGames`, `startMood`, `SHELF_TITLES`, `moodShelfTitle`, `NEW_DAYS` 7, `SHELF_MAX` 12, `STUDIO_TAG`, `MOOD_CHANGE`, `MOOD_CHANGE_LABEL`, `DISCOVER_MOOD_KEY` `sap:discover-mood`, `readDiscoverMood`/`saveDiscoverMood` in a try, `utcToday`) | in the box's order, each only with games: New this week (a game whose `added` day is one of the last seven UTC days, newest first), By mood (the mood's games in the order loaded; it opens on the mood picked here before, else the mood card's first mood with games, else the mood with the most games), Made in Studio (`studio`, newest first), Remixes of games you liked (a remix whose `remix.of` or any credit in its chain was liked on this device, never a liked game itself), then Classic; a retired game is put forward on no shelf but Classic; twelve tiles a shelf, Classic all of its own |
| What a game says about itself | `catalog/catalog.ts` (`CatalogEntry.added`, `.studio`), `catalog/v2.ts` (a gated deck's `entered`), `social/creators.ts` (`CreatorGameRow.published_at`: `public.creator_games` has returned it since v1.1 step 3; the client now reads it), `catalog/checkCreatorGame.ts` (`addedOf`; a published deck is `studio: true`), `create/creations.ts` (a creation's `publishedAt` on this device) | the day it came in and whether a player made it in Studio; the published v1 catalog has no day (never "new") |
| The shelves drawn | `grid/DiscoverShelves.tsx` (`DiscoverShelves`, `ShelfRow`), `grid/GameTile.tsx` (`studio`, `testId`; the lime `.tile__tag`), `grid/Grid.tsx` (`shelfGames`: every game loaded plus this device's creations, the reported ones out; `ALL_GAMES_TITLE`), `styles/grid.css` (`.shelf*`, `.tile__tag`, `.grid__all`) | each shelf a head (`<id>-shelf`, `data-shelf`) over a row of the grid's tiles (`shelf-tile`, `data-shelf-game`, `data-moods`); By mood's "Change" (`aria-label` "Change the mood", `aria-expanded`) opens the moods with games as the mood card's chips (`shelf-moods`, "Pick a mood"); likes followed live (`useSyncExternalStore` on the reactions store); a tile opens the grid's own player (`useOpenGame`); the row snaps to a tile and runs to the screen's edges so the next tile peeks in; no scrollbar on a coarse pointer; then "All games" and the grid as before |
| Classic folded in | `grid/Grid.tsx` (`CLASSIC_TITLE` and `CLASSIC_LINE` went; `SHELF_TITLES.classic`), `styles/grid.css` (`.grid__shelf*` went) | step 20b's Classic row is the last shelf, drawn like the others (one head; its line dropped), still only behind the gate, still keeping a retired game, all of its games, no impressions; `classic-shelf` kept as its test id |
| Tests | web `grid/shelves.test.ts` 9, `grid/DiscoverShelves.test.tsx` 7, `catalog/v2.test.ts` (a deck's day), `social/creators.test.ts` (`published_at`), `studio/remix.test.ts` (a published deck is Studio with its day); e2e `discover-shelves.spec.ts` 6 (new), `catalog-v2.spec.ts` (Classic's attribute) | each shelf's rule, the mood it opens on and its keeping; the drawn shelves, the tag, a like followed live, Change, a tile opening, nothing to show; on the phone (today fixed by Playwright's clock): every shelf in order with the gate on, the lime tag, no pink, no sideways page; the swipe, the snap, no scrollbar, the edge peek; Change; a shelf tile in the same player and back; the gate off (By mood alone); an empty shelf hidden |

`STEP26_SHOTS=<dir>` saves the e2e's screens (`step26-*`).

### Decisions of step 26

- The shelves sit ABOVE the grid, which stays under them as "All games": the box turns the grid into shelves, but with the gate
  off (the live app until the deploy) only By mood has games, so the grid is how every game stays one tap away; it is also the
  swipe-versus-grid test's arm (its impressions are the grid's tiles'; the shelves' tiles log none, as 20b's Classic did).
- Built from what the client reads (the catalog, the gated index, `creator_games`, this device's creations and likes): no new
  query or migration. "New this week" uses each game's own day; "Remixes of games you liked" reads the remix chains the app
  already has for published Studio games (the newest 50 that `creator_games` returns).
- Classic is folded in as the fifth and last shelf, drawn like the others ("one head, one line, nothing else new": the shelf's
  own line went), behind the gate as before.
- PROVISIONAL: "Made in Studio" is the games PLAYERS published from Studio (a published deck); the first-party catalog's decks are
  hand-written JSON (step 20c's open question) and are not on it. With the gate off no Studio game reaches the app: no shelf.
- PROVISIONAL: the Studio tag shows on a Studio game's tile anywhere in Discover (a shelf or the grid), not only on its shelf.
- PROVISIONAL: "this week" is the last seven UTC days; By mood opens on the device's last pick, else the mood card's first mood
  with games, else the mood with the most games; the pick is a device convenience (`sap:discover-mood`); twelve tiles a shelf.
- PROVISIONAL: "liked" is a like (the heart), not a save; the shelf follows a like made in the player at once.
- PROVISIONAL: a deck with no poster shows the tile's ink block (the decks' posters come with their clips, the owner's step at
  the gated deploy: `npm run catalog:clips`).

## What step 27 built: the Create tab's root (`create/CreateRoot.tsx`, `create/rootGames.ts`, `create/Create.tsx`, `styles/create.css`)

Built on 2026-11-27 (box `nurvkrq`, M21 "Board additions", added by the owner and built without a score, pre-approved), in one
commit. The box names the Engine UI/UX canvas's A1 board, which is not in this repository: the box's words are the spec, with
`design.md`'s tokens ("Create tab root"). No query, RPC or migration (the figures are step 39's `my_games_stats`, the remix door
step 22's, the liked set step 26's); nothing deployed. The catalog gate's mechanism and tests, the `VITE_SAP_V2_CONVERTED`
default, the goldens, the runtime, the converter and Lite's editor are unchanged.

| Part | Where | What |
|---|---|---|
| The model | `apps/web/src/create/rootGames.ts` (`ROOT_COPY`, `readStudioGames`, `STUDIO_RECORD_PREFIX`/`_VERSION`, `STUDIO_STATE_WORDS`, `kindsOf`, `yourGames`, `figuresLine`, `RUN_STARTER`, `LOOP_STARTERS`, `rootStarters`, `REMIX_PICKS`, `remixPicks`, `requestStudioOpen`/`takeStudioOpen`) | Studio's games READ from the device's record (`sap:studio:<owner>`, `studio/drafts.ts`'s) with no `@sap/deck` (only Studio's chunk carries its zod; the test holds the key, version and state words equal to Studio's); Lite and Studio games in one list, the newest edited first; a row's figures from creator stats (28 days); the starters (the Run fixture, then the five loops the gated catalog holds); two liked, then saved, games that may be remixed (`remixableOf`), never one's own, a retired one or a submitted build; the hand-over of a Lite game to Studio (named `rootGames.ts`, not `createRoot.ts`: Windows folds `./CreateRoot` onto it) |
| The page | `apps/web/src/create/CreateRoot.tsx` (`CreateRoot`, `GameRow`; testids `create[data-games]`, `create-yours`, `li[data-creation][data-kind][data-state]`, `creation-row[data-kind]`, `creation-state`, `creation-figures`, `creation-fix`, `creation-more[aria-expanded]`, `creation-menu[data-kind]`, `creation-studio`, `creation-stats`, `create-starters`, `root-starter[data-starter]`, `create-new`, `create-remix[data-picks]`, `remix-pick[data-game]`, `create-submit`) | the head; Your games (only with games); Start from a game with New game (Lite's template pick) under it; Remix one you liked (only where the app gives `RemixContext`: the catalog gate); Submit a game. The ⋯ opens a paper-2 band under its row: what Studio does with this game, "Open in Studio", and for a published game "See its stats" (step 39's pill moved here). Figures are asked once (`StatsSource.all()`) for an account only (the server refuses a guest's ask); a guest with a published game reads where the numbers come from. The liked games are the app's loaded games, else the catalog index read once (only behind the gate and with a like or a save) |
| Wiring | `create/Create.tsx` (`CreateHome`, `MORE_COPY` and the copy constants went; props `games`, `reactions`, `studioGames`, `decks`), `App.tsx` (Create gets the app's reactions and, when loaded, its catalog), `studio/Studio.tsx` (Studio's home takes a handed-over Lite game as its `&open` would; the world's and a missing game's way back is Your games, "Back to your games") | a Lite row opens Lite's editor, a Studio row Studio's world (`studio-edit`, pushed: its Back pops to the root); a Lite game's ⋯ hands it to Studio's home, which makes the copy and replaces itself with the world (step 14a's "a Lite game opened as a copy", unchanged); a starter hands its name over as step 20b's deck templates do (`requestCatalogStart`); New game is Pick a template, unchanged |
| The look | `styles/create.css` (`.create__root .create__item`, `.create__row-figures`, `.create__more-btn`, `.create__menu*`, `.create__starters*`, `.create__remix-word`; `.create__new` a ghost; `.create__more`/`.create__studio` went) | the Your games rows' build, compact (the later `.create__item` content-card rule is overridden on the root), the ⋯ the way back's round ghost, no pink |
| Tests | web `create/rootGames.test.ts` 6, `create/CreateRoot.test.tsx` 4, `studio/Studio.test.tsx` (the root's starter and ⋯ into Studio, Back to the root), `create/Stats.test.tsx`, `create/Create.publish.test.tsx` (Stats under the ⋯); e2e `create-root.spec.ts` 5 (new; `STEP27_SHOTS=<dir>`), `create.spec.ts`, `publish.spec.ts`, `stats.spec.ts`, `studio.spec.ts` (no More door: Studio's home by its address); `lint:design` +1 page (`CREATE_GATED_URL`) | the record read without `@sap/deck`; the order, words and figures; the ⋯'s words and doors; a child's first screen; a guest's line; the gate's starters and the liked games (live, two, never one's own or a no-remix one) |

### Decisions of step 27

- Studio is never a door of its own: the More door went. Studio's home stays at its address (`&studio=1`: the remix door, the
  `&start`/`&open` links and old bookmarks land there) and makes what it is handed; the world's way back is Your games.
- The ⋯ opens a band under the row (a disclosure), not a floating menu: no layer over the list, the keyboard order is the
  page's, and the band can say in one line what Studio will do with the game.
- A Lite game's ⋯ opens a COPY in Studio (step 14a's decision kept, the box's "the same game" read through it): the line under
  the ⋯ says so before the tap. A game the converter refuses still says why on Studio's home (step 14a's line).
- The figures are creator stats' own (step 39: `plays` and `hold_rate`, the last 28 days, the small numbers rule), asked once
  for every game, only for an account; no new server work.
- PROVISIONAL: a Studio game's row opens Studio's world (the box says each row opens in Lite; Lite cannot edit a deck until
  step 28), and its ⋯ opens the same world.
- PROVISIONAL: a starter deck (the Run fixture, the loops) opens the creator's copy in Studio's world, as step 20b's deck
  templates do, until step 28's Lite takes decks; New game (Lite's template pick) stays as it was. The two are the seams step 28
  swaps (`CreateRoot`'s `onStarter` and `onNew`, set in `Create.tsx`).
- PROVISIONAL: the loops are starters only behind the catalog gate (they are public only there, step 20a); with the gate off the
  Run fixture is the one starter.
- PROVISIONAL: "remix one you liked" lists liked games first, then saved ones (the box says "two saved games", the step's title
  "one you liked"), at most two, behind the catalog gate like every remix door (step 22).
- PROVISIONAL: a guest's rows show no figures (none exist: a guest's games are not public) and one line says why; a published
  Lite game's "See its stats" moved from the row into the ⋯.
- PROVISIONAL: a remix not yet published reads "Remix" (muted) where a draft reads "Draft", as Studio's home does.

## Fix after step 27: the result's head says the game's own win (`@sap/shared` `overWords.ts`, `feed/GameCard.tsx`, `styles/create.css`)

Built on 2026-11-27, in one commit before step 28 (the owner's answer to the fix after 25's question). The fix after 25 had put
the game's own win under the score as a line ("You finished the game!") and kept the head "Game over" unless the record fell:
a child who finished a game read "Game over" first. Now the head says the win. Drawing and words only: the runtime, the engine,
the replays and every golden unchanged; the catalog gate, its tests and the `VITE_SAP_V2_CONVERTED` default unchanged. Nothing
deployed, no migration.

| Part | Where | What |
|---|---|---|
| The head | `@sap/shared` `overWords.ts` (`GAME_WON_TITLE` "You finished it!", in place of `GAME_WON_LINE`), `feed/GameCard.tsx` (`resultTitle`, `overResultLines` without the win line; `data-won` on the title) | "You did it!" in the win green with "New record" only when the record fell (step 23's box); else "You finished it!" in plain ink (no pink, not the record's green, no tag) when the game said the run was won (the deck's last card won, a v1 finish or clear); else "Game over" for a lost run. The progress news stays under the score; the win is no longer a line there |
| Studio's home rows | `styles/create.css` (the root's `.create__item` row rule now covers `.studio` too) | step 27's question 5: the text templates' later `.create__item` content-card rule (a grid with padding) had left Studio's home rows tall; they are the compact rows again |
| Tests | web `GameCard.overWords.test.tsx` (the won head, no tag, no green, no line; the next run's head is Game over again; `resultTitle`); e2e `fix25.spec.ts` +1 (a one-card deck won at once: the head, its colour is the ink, no New record, no news, no paper drawn) | `FIX25_SHOTS=<dir>` saves `fix27-you-finished-it` beside the fix after 25's screens |

### Decisions of the fix

- The win head is plain ink: pink is the one loud action's fill and never type on paper (`design.md` "Material"); the win green
  (`--color-win`) stays the record's, so the two heads stay distinct at a glance ("You did it!" + New record means the record
  fell; "You finished it!" means the game was won).
- The head says the game's win only when the game said so (`over-words` `won`): a game that sends no words (a build, an older
  page) keeps "Game over".

## What step 28 built: Lite as three questions (`apps/web/src/lite/`, `create/route.ts`, `create/CreateRoot.tsx`, `studio/drawings.ts`)

Built on 2026-11-27 (box `o875u25`, M21 "Board additions", added by the owner and built without a score, pre-approved), in one
commit after the fix after step 27. The box names the Engine UI/UX canvas's L1 to L5, which are not in this repository: the box's
words are the spec, with `design.md`'s tokens ("Lite as three questions"). Lite edits DECKS from this step: a Lite game is a Studio
draft. No query, RPC or migration; nothing deployed. The catalog gate's mechanism and tests, the `VITE_SAP_V2_CONVERTED` default,
the goldens, the runtime, the converter, Studio's own screens and the v1 editor are unchanged.

| Part | Where | What |
|---|---|---|
| A Lite game is a Studio draft | `studio/drafts.ts` (`StudioDraft.lite`), `lite/liteDeck.ts` (`liteMark`, `isLiteDraft`, `LITE_MARK_VERSION`), `create/rootGames.ts` (`StudioGameRow.lite`, `requestLiteStart`/`takeLiteStart`), `create/route.ts` (`LITE_PARAM` `lite`, `LITE_STEP_PARAM` `q`, `LITE_NEW_ID`, `LITE_QUESTIONS`, `LiteStep`, the `lite` view) | New game (the Run starter) and a starter row on Create's root make a draft in Studio's record (`sap:studio:<owner>`, `from: starter`, marked `lite: {starter, version: 1}`) and open it at `/?create=1&lite=<id>&q=hero` (Lite makes it as it opens on `&lite=new`, the address replaced). Studio and Lite edit the SAME deck under the same id: nothing is copied or converted between them. The mark is the device record's, never the published deck's (the deck publishes exactly as Studio's would, its feed order key `deck-<kind>`) |
| The three questions | `lite/Lite.tsx` (`Lite`, `LiteQuestions`, `HeroQuestion`, `PlayQuestion`, `LookQuestion`; testids `lite[data-step]`, `lite-step`, `lite-more`, `lite-more-band`, `lite-studio`, `lite-preview`, `lite-sheet`, `lite-next`, `lite-refused`, `lite-drawing`, `lite-draw`, `lite-draw-edit`, `lite-pack-row`, `lite-pack-picture[data-slot]`, `lite-kinds[data-locked]`, `lite-kinds-line`, `lite-kind[data-kind]`, `lite-knob[data-dial]`, `lite-knob-word`, `lite-sky`, `lite-sky-word`, `lite-looks`, `lite-look[data-pack]`, `lite-shuffle`, `lite-name`, `lite-name-problem`, `lite-name-hint`), `styles/lite.css` | the game playing behind a sheet (the v2 runtime's preview on the inline route, the deck handed over with the game's drawings), the band above (Back, "Step 1 of 3" with dots, ⋯), one pink per screen. (1) Who's your hero: the hero thing's picture (the first card's player), the game's drawings and Draw it (v1.2's pixel tool; step 16's rules: an account of 13 and over has it checked at Use this drawing, a guest's stays on the device) and the pack's pictures as the Hero tray's tiles. (2) How does it play: the seven kinds as tiles; on a fresh Lite game a pick makes the game that kind's starter under the same id with the hero's picture, the pack, the deck's dials, the remix flag and the name carried over (`swapKind`); then the kind's one or two biggest dials (`LITE_KNOBS`: the deck's own dials, Studio's Feel sheet writes the same). (3) Make it look yours: the sky (the Time of day dial), the look (every pack of `/packs/packs.json` as a palette swatch, Shuffle the look) and the name (another game's name refused as it is typed: `nameProblem`, the names list on the title only). Every pick is Studio's `tryEdit` (the player's own check) saved on the device at once; a refused pick says why in the calm line |
| A game Studio changed | `lite/liteDeck.ts` (`liteShape`, `sameShape`, `kindLock`) | Lite still opens it (the row, the ⋯ band in Studio goes back to the root): its hero, knobs, sky, look and name work as before; only "how it plays" is LOCKED when the deck no longer has its kind starter's shape (its cards, things, rules, counts, paths or beats: Lite's own fields left out), the other kinds faded and the line naming its kinds ("…keeps playing as Aim → Ask. Change how it plays in Studio."). A loop or a catalog deck started from the root is locked the same way (it is built past the three questions). Nothing of Studio's is ever thrown away |
| Play it once and the publish screen | `lite/Lite.tsx` (`LiteTry`, `LitePublish`; testids `lite-try`, `lite-player`, `lite-publish[data-signed-in]`, `lite-card`, `lite-card-title`, `lite-remix-flag`, `lite-remix[data-key]`, `lite-publish-btn`, `lite-publish-state[data-state]`, `lite-publish-fix`, `lite-guest`, `lite-play-again`, `lite-studio`), `studio/drawings.ts` (`checkDrawings`, step 16's check moved out of `Studio.tsx` and shared) | Play it once is the feed's own card full-screen on the v2 runtime (StudioTest's build, throwaway stores); its Back lands on the publish screen: the card as it will show (the template pick's sticker: the live preview, the title, the kinds, "by …"), what gets checked, the remix switch (step 22's `noRemix`, open by default), then for an account the pink Publish to the feed through Studio's deck branch (`publishDraft`: the names and the deck's check on the phone first, a drawing still on the device checked for 13 and over, the poster of the first card, Checking, live, the calm refusal with Fix it to the question that holds the field) and for a guest no Publish and one line to sign in (the owner's rule: only an account publishes; a guest makes and plays); Play it again and Keep going in Studio (the same deck) |
| Create's root | `create/CreateRoot.tsx` (`onOpenLiteDeck`, `onClassic`, `li[data-lite]`, `create-classic`), `create/Create.tsx` (the lazy `Lite` chunk, `onNew`/`onStarter` swapped as step 27 left them), `create/rootGames.ts` (`ROOT_COPY.lite`, `.classic`, `.liteLine`) | a Lite game's row reads "Lite: Run, edited today" and opens Lite; a Studio game's row still opens Studio's world; a Lite game's ⋯ says Studio opens the same game. New game is the three questions from the Run starter; a starter row (Frog Hop, the loops behind the gate) the same from its deck; the classic v1 templates keep a plain door under New game ("Use a classic template" → Pick a template), and a v1 game keeps its form (`Editor.tsx`): the converter is lossy (its notes), so a v1 game is not converted in place |
| Tests | web `lite/liteDeck.test.ts` 8, `lite/Lite.test.tsx` 6, `create/rootGames.test.ts` (+ the Lite row), `create/CreateRoot.test.tsx` (the Lite row opens Lite, the classic door), `create/Create.test.tsx` (the classic door), `studio/hero.test.tsx` (the shared drawings check, unchanged); e2e `lite.spec.ts` 3 (new; `STEP28_SHOTS=<dir>`), the specs that made a v1 game from New game now use the classic door; `lint:design` +4 pages (`LITE_HERO_URL`, `LITE_PLAY_URL`, `LITE_LOOK_URL`, `LITE_PUBLISH_URL`) | the mark, the knobs, the shape lock (a card added, a sticker changed, the mixed starter), every kind swap plays with the hero carried, the names check, the looks index; on screen in jsdom: New game makes a marked draft and the frame gets the deck, a pack picture worn, the kind swap and its knobs, the lock after Studio's card, the sky, the look, Shuffle, the name's check, Play it once and its Back, a guest's publish screen, the ⋯ and Keep going in Studio with the same id, an account's refused name with Fix it to question 3 then Checking and live with the deck and its poster; on the phone: the whole path as a guest, Studio's card kept and the kind locked back in Lite, an account's publish through the routed function, a v1 game in the old form |

### Decisions of step 28

- A Lite game is a Studio draft, marked on the DEVICE record (`StudioDraft.lite`), not on the deck: the published deck is exactly
  what Studio would publish (the schema's `lite: {template, version}` stays the converter's, for a v1 game's template, and
  would have made the feed's order key the starter's name). PROVISIONAL: the mark names the starter and a version.
- Lite and Studio share the game by identity: the same id in the same record, no copy, no conversion. Studio's world goes back to
  the root as since step 27; Lite's ⋯ and Keep going in Studio open `&studio=1&deck=<id>`.
- PROVISIONAL: "how it plays" is a kind swap for that kind's STARTER (the hero's picture, the pack, the dials, the remix flag, the
  name and the tags carried), offered only while the deck still has its kind starter's shape; a game built past the three
  questions (a loop, a catalog deck, a Studio change) keeps its kind, said in one line, and the other questions keep working:
  nothing Studio made is destroyed by Lite.
- PROVISIONAL: the kinds' knobs are deck dials (Run Speed and Gravity, Arena Speed and Chaos, Aim Gravity and Bounce, Beat Speed,
  Ask Speed and Gravity, Tell Speed, Dress Speed and Bounce); a card's own fields (an Aim card's power, a Beat card's window)
  stay Studio's. The sky is the Time of day dial; Darkness stays Studio's.
- PROVISIONAL: the looks are the packs as palette swatches (three colours over the name) from `packs.json`, not an atlas crop
  per pack (24 manifests to fetch); the world behind shows the pack itself as it is picked. Every pack shares one set of slots,
  so a pack swap never breaks a deck (`liteDeck.test.ts` proves every starter in five packs).
- PROVISIONAL: the hero's picture is a pack picture or a drawing (step 16's Hero tray rules); the box's "Photo 16+" is not
  offered, as step 16 decided for Studio (Create's photo tool stays for v1 games); "the shelf" (a brick's thing) is not a hero
  source here.
- PROVISIONAL: Play it once is a real run of the feed's own card (the preview clip the box names is still the recorder's job,
  as for every creator game); its Back lands on the publish screen, which also offers Play it again. Publish is not held back
  until a run was played.
- Only an account publishes (the owner's standing rule): a guest's publish screen has no Publish at all and says how; a guest
  makes, plays and keeps the game on the device (Studio's `local` path is not used by Lite's screen).
- PROVISIONAL: Lite has no Undo (every pick restarts the world on the new deck; Studio's Undo walks its own session's patches).
- PROVISIONAL: New game is Lite from the Run starter; the classic v1 templates stay one plain link under it ("Use a classic
  template"), so a v1 game can still be made and the v1 path stays proven; a v1 game opens in its form, never converted in place
  (the converter's notes say what would not carry).
- PROVISIONAL: a Lite game's row reads "Lite: <kinds>"; a Studio game's row still opens Studio's world (step 27's question 1
  answered this way: a game opens in the editor that made it, and either editor is one tap away).
- PROVISIONAL: the deck's `tags` and `length` are the starter's (a Lite game has no mood chips yet; Studio has none either).

## What step 29 built: Studio dials with a custom value (`@sap/deck` `vocabulary.ts`, `deck.ts`, `validate.ts`; `@sap/runtime` `stickers.ts`, `sim.ts`, `render.ts`, `lightpass.ts`; `apps/web/src/studio/tray.ts`, `Studio.tsx`)

Built on 2026-11-27 (box `xovyv8y`, M21 "Board additions", added by the owner and built without a score, pre-approved), in one
commit after step 28. The box names the Engine UI/UX canvas's screen 7, which is not in this repository: the box's words are
the spec, with `design.md`'s tokens ("The dials"). Feel words first: a dashed "+" after the last word of a dial row opens a
slider between the row's two ends with a cap (Gravity 0 to 3x, Speed 0.5 to 2x, Time of day an hour, Bounce 0 to 1.5x, Chaos
and Darkness 0 to 100%), shown in the row as the lime pill "Your own · 1.6x". The deck gains one optional number per dial
beside its word; the runtime clamps it, the validator refuses one past the cap at publish, so a custom number can never break
a game or the feed. Studio only: Lite keeps words. No query, RPC or migration; nothing deployed. The catalog gate's mechanism
and tests, the `VITE_SAP_V2_CONVERTED` default, the goldens (v1, v2, the converted catalog), the converter and the publish
function's SQL are unchanged.

| Part | Where | What |
|---|---|---|
| The seam in the deck | `packages/deck/src/vocabulary.ts` (`DIAL_CUSTOM_KEYS` `gravityX`, `speedX`, `hour`, `bounceX`, `chaosPct`, `darknessPct`; `DIAL_RANGES` {min, max, step, unit}; `DIAL_WORD_LEVELS`; `clampDial`, `dialInRange`, `dialCustomOf`, `dialWordFor`, `dialNumberLabel`, `dialOwnLabel`, `DIAL_OWN_LABEL`), `schema.ts` (`DialsSchema`: the six numbers, any finite number), `deck.ts` (`dialReadingsOf` {word, custom}; `dialsOf` built on it), `cards.ts` (`dialsReads`: "gravity 1.6x", "at 7:00", "darkness 40%") | one optional number per dial under its own key, in the same `dials` object as the word, on the deck and on a card. Per dial, a card's layer that says anything (its word or its number) hides the deck's; on a layer the number wins over the word; the number is read clamped to its cap and its word is then the number's nearest (so "at dusk", the stars and a `darkness` effect's comparison follow it). The words' levels are the runtime's tables as multiples (1x gravity and speed are `normal`; 1.5x bounce is `rubber`, the cap meets the last word; 100% chaos is `wild`; 100% darkness is no light at all; the hours are the sky's four anchors, 0 night, 6 dawn, 12 day, 18 dusk): a deck of words reads exactly as before |
| The validator | `validate.ts` (`dialRangeIssues`; `validateDeck` runs it before the names; `validateDeckForPlay` never does), `creator.ts` (`validateCreatorDeck` runs it after the shape: the publish function refuses), `studio/publish.ts` (`publishProblem`: the dial's own line) | a number past its cap is a PUBLISHING issue in plain words ("Gravity goes from 0x to 3x: 4x plays at 3x"; "Speed wants a number from 0.5x to 2x" for a value that is not a number), on the deck's dials and on each card's; the player's check lets the deck play at the clamp (the box: a custom number can never break a game or the feed). Studio's Publish shows the line under the bar in the error colour, nothing sent |
| The runtime's clamp | `packages/runtime/src/stickers.ts` (`gravityOf`, `paceOf`, `bounceLiftOf`, `chaosOf`, `hourOf`, `darknessPctOf`, `ambientOfPct`, `BOUNCE_UNIT`), `sim.ts` (every dial read through them; `hour` and `darkPct` state, the `darkness` effect ends a custom share; the hash carries `darkpct:<n>` only while one is in play), `types.ts` (`Snapshot.hour`, `Snapshot.darkPct`), `render.ts` (`skyAtHour`: the sky blended between its four anchors, cached per hour; the stars are the hour's nearest word's), `lightpass.ts` (the floor from `darkPct` when set) | a custom gravity is `GRAVITY.normal` times it, a speed `SPEED_PACE.normal` times it (the Run card's drive, the snakes, the laid beats, the spawners' clock), a bounce `BOUNCE_UNIT` times it, a chaos `CHAOS_JITTER.wild` times its share, a darkness the light map's floor `1 - pct/100`, an hour the sky's blend; a word alone reads its row exactly (the goldens never move: `dials.test.ts` proves every fixture's reading is the old spread and the deck's levels agree with the runtime's tables) |
| Studio's rows | `studio/tray.ts` (`DialRow.custom`: `DialCustom` {key, range, value, from, label, ends, reads, set}; `dialCustom`; `setDialCustom` (the whole game), `setCardDialCustom` (one card); `setDial`/`setCardDial` end a custom number when a word is picked; `dialWord` through `dialReadingsOf`), `Studio.tsx` (`DialsSheet`: the "+" `dial-custom`, the slider `dial-slider`/`dial-range`/`dial-value`, Done `dial-custom-done`, `data-custom` on the row; `onCustom` through `edit` under the dial's undo key; `STUDIO_COPY.own`, `ownFor`, `ownLine`, `ownDone`; `&dials=custom` the lint's seed: Gravity at 1.6x with its slider open), `styles/studio.css` (`.dial__plus`, `.dial__own`, `.dial__slider`, `.dial__ends`, `.dial__value`, `.dial__range`, `.dial__foot`, `.dial__line`, `.dial__done`) | the dashed "+" (the tray's dashed ring, 44px) after the last word of every row opens a dashed paper band under the row: the two ends and the value over an ink range (`create__range`), one line ("Anything from 0x to 3x. The game can never go past the ends."), a ghost Done. The thumb shows the value as it moves; the edit lands on release (taps fire on release) through `tryEdit`, one undo step per dial as a run of words is, saved on the device at once, the world restarted on the new deck. While a number is in play the row shows the lime "Your own · 1.6x" (the form's `.quick__custom`, here a control that reopens the slider) and no word is pressed; a word picked ends it. "Every card" writes the deck's number and its nearest word (the cards' own taken off); "This card" the card's number and its word when that differs from the deck's |
| Lite | `lite/Lite.tsx` (`lite-knob-own`, `lite-sky-own`) | keeps words (the box): a number Studio set shows on Lite's row as the lime "Your own · 1.6x" state (not a control); a word picked ends it |
| Tests | deck `dials.test.ts` 9 (new), `creator.test.ts` (+ the publish refusal); runtime `dials.test.ts` 7 (new: the tables agree, the clamp, no gravity, 99x plays as 3x, a 2x drive, a 40% floor and a 7:00 sky, the blend, 1.5x bounce is rubber); web `studio/tray.test.ts` +2, `studio/Studio.test.tsx` +2 (the "+", the slider, the pill, Done, a word, Undo/Redo, the lint seed), `studio/publish.test.tsx` (+ the line); e2e `studio.spec.ts` (the "+" on Gravity, 1.6x, the cap at 3x, a word; `STEP29_SHOTS=<dir>`), `studio-publish.spec.ts` +1 (a deck with 4x by hand: "Your own · 3x" on the row, refused at Publish in the dial's words, nothing sent); `lint:design` +1 page (`STUDIO_DIALS_OWN_URL`) | |

### Decisions of step 29

- The number lives BESIDE the word (`gravity: 'heavy', gravityX: 1.6`), never instead of it: Studio writes the nearest word
  with the number, so every reader of words (Lite's rows, "Reads as", the hash's darkness comparison, an older reader) says
  what the game feels like, and the number wins where the runtime reads. PROVISIONAL: the keys' names (`gravityX`, `speedX`,
  `hour`, `bounceX`, `chaosPct`, `darknessPct`).
- The cap is a PUBLISHING rule, not a playing one (the box asks for both: "the validator refuses anything outside the range
  and the runtime clamps it"): `validateDeck` and the publish function refuse in the dial's words; `validateDeckForPlay`, the
  player and Studio's world play the deck at the clamp. Studio's slider stops at the ends, so only a hand-edited deck meets
  the refusal.
- PROVISIONAL: the custom scales. 1x is the runtime's `normal` for Gravity and Speed (so Heavy is 1.57x and the cap 3x lies above
  it; Hectic is 1.44x under the 2x cap); for Bounce the cap IS the last word (1.5x = Rubber), for Chaos 100% = Wild, for
  Darkness 100% = no light at all (Pitch black is 93%); the hour is a whole hour of the day, the sky blended between dawn 6, day 12,
  dusk 18 and night 0/24, the stars at the night hours. A word's own number never changes.
- PROVISIONAL: a card's layer hides the deck's PER DIAL, word or number (a card saying "Heavy" is not overridden by the deck's
  2.5x; a card's 0x hides the deck's "Heavy"). `setCardDial` keeps a card's word when the deck has a number beside the same
  word (else the card would feel the number).
- PROVISIONAL: the slider's edit lands on release (`change`), the value shown live under the thumb; a slider run and a word on
  the same dial are ONE undo step (14a's rule for a dial tried word after word); the slider starts at the chosen word's level.
- PROVISIONAL: Lite shows a custom number as a state (the lime pill), not a control: the box says Lite keeps words. Lite's
  knobs got no "+".
- PROVISIONAL: a `darkness` effect (the flyer's night falling) ENDS a custom darkness share for the rest of the visit, as it
  replaced the word before; the hash carries the share only while one is in play, so every recorded run replays as before.
- The converter, the catalog decks and the fixtures write no numbers; the publish function's SQL (`v_allowed` keys) is untouched
  (the numbers live inside `dials`).

## What step 30 built: the creator page, Activity and Settings for v2.0 (`creator/CreatorPage.tsx`, `activity/yourGames.ts`, `settings/Settings.tsx`, `20261127040000_creator_activity.sql`)

Built on 2026-11-27 (box `kq0kpj0`, M21 "Board additions", added by the owner and built without a score, pre-approved), in one
commit after step 29. The box names the Engine UI/UX canvas's A5 to A7, which are not in this repository: the box's words are
the spec, with `design.md`'s tokens ("Creators", the tab bar's Activity, "Settings"). One addition per screen, everything else
as built, no pink on any of them. ONE migration written and NOT applied (`20261127040000_creator_activity.sql`, after
`20261127030000_records.sql`; its dry run `supabase/tests/creator_activity.sql`); the client copes without it (no third figure,
no server rows, no error). Nothing deployed; the catalog gate's mechanism and tests, the `VITE_SAP_V2_CONVERTED` default and
the goldens are unchanged.

| Part | Where | What |
|---|---|---|
| The creator page | `creator/CreatorPage.tsx` (`remixesLabel`, `RemixDetail`, `creator-tile-remix`, `creator-stats[data-stats]`, `CREATOR_SEED_PARAM`), `social/creators.ts` (`CreatorPageData.remixes`), `styles/creators.css` | the scorecard's THIRD figure, "remixes" (the published games that remix one of the creator's anywhere in their chain of credit), under the same gates as plays and followers (the server shows it once the creator's plays pass `counts_min`, never for a teen; an older server sends none and the page shows two figures as before); three figures a row, a size down; the lime "Studio" tag on a published Studio game's tile (step 26's tag, step 22's `studio` flag from `checkCreatorDeck`); under a remixed game's tile its credit line in the card's own words ("Remix of Puff Flyer by Swipe And Play", `remixLine`) |
| Activity's "Your games" | `activity/yourGames.ts` (`liveRows`, `serverRows`, `yourGameRows`, `deviceEntries`, `studioEntry`, `liveLine`, `remixedLine`, `recordLine`, `ACTIVITY_YOUR_GAMES`, `YOUR_GAMES_NOTE`), `activity/Activity.tsx` (`activity-mine`, `activity-mine-row[data-kind]`, `activity-mine-note`, `ACTIVITY_MINE_SEED_PARAM`), `create/rootGames.ts` (`StudioGameRow.liveAt`, `.deck`) | a group ABOVE Challenges, the same plain rows: "<title> is live." from the device (a v1 creation's `publishedAt`, a Studio deck whose submission the publish function marked live); for an account, from the server, "@sam remixed <title>." (the remixer as the remix's own card names them: the handle, else the name) and "@sam took the record on <title> with 1,240." (the holder named only with a public creator page, else "A player"); newest first, each happening once; a row opens the game in the usual player (a live Studio deck from the device's copy). Kids' rules: a row names only what the card shows; a game by a creator under 16 keeps no record (the server's `record_gate`), and the device drops a record row for any account whose band is not adult besides. A guest's Activity asks the server nothing |
| The server | `supabase/migrations/20261127040000_creator_activity.sql` (`public.creator_page` re-made with `remixes`; `public.my_creator_activity(limit)`), `supabase/tests/creator_activity.sql`, `supabase/socialSource.ts` (`creatorActivity` → `my_creator_activity`), `social/creators.ts` (`CreatorActivityRow`, `parseCreatorActivity`, `SocialSource.creatorActivity?`) | `creator_page` adds the count of published engine games (not the creator's own) whose `remix.chain` holds one of the creator's published games, gated as plays; `my_creator_activity` returns, for the caller's published games, each published remix straight from one (`remix.of`, not the caller's own) with its creator's handle and name and its publish time, and each `game_records` row on one of them held by someone else past `record_gate`, with `record_handle` (null without a public creator page); newest first, at most 100; 42501 without a session. The SQL test: Ana's page reads plays 25, followers none, remixes 1; a teen's and an under-the-gate creator's read none; Ana's activity Ben's remix then Ben's record, Ben by handle; Tia's (a teen) the remix and no record; Ben's and Cal's empty; the limit; 42501; Ben's games hidden: the holder unnamed, the remix not counted |
| Settings' Creator group | `settings/prefs.ts` (`remixOpen` on, `openInStudio` off; `SETTING_EVENT_KEYS`), `settings/Settings.tsx` (`CREATOR_GROUP`, `STUDIO_TIER_LINE`, `STUDIO_TIER_NOTE`, `settings-creator`, `setting-remixOpen`, `setting-openInStudio`, `settings-tier`), `@sap/shared` `moderation.ts` (`SETTING_KEYS` + `remix-open`, `open-in-studio`), `studio/starters.ts` (`withNewGameDefaults`), `lite/Lite.tsx` and `studio/Studio.tsx` (a new game from a starter), `create/CreateRoot.tsx` (`openInStudio`), `create/Create.tsx` | the FIRST group: "Let others remix my new games" (on by default: off, a game made from a starter in Lite or Studio starts with `noRemix` on its deck; Studio's This game and Lite's publish screen still change it per game), "Open my games in Studio" (off by default: on, a Lite game's row on Create's root opens Studio's world on the same game, its link the Studio address), and the Studio tier line ("Studio tier: free for everyone during the beta.", one line on what that means). Each flip tracked as `settings {key, value}` like the others; kept on this device |
| Tests | shared `moderation.test.ts`; web `settings/prefs.test.ts`, `settings/Settings.test.tsx` (+1), `social/creators.test.ts` (+ the parse), `creator/CreatorPage.test.tsx` (+1), `create/rootGames.test.ts` (+ liveAt, deck), `create/CreateRoot.test.tsx` (+1), `activity/Activity.test.tsx` (+3: the lines and the order, a guest's live row and its player, an account's server rows, a teen's, an older server); e2e `creator-v2.spec.ts` 4 (new; `STEP30_SHOTS=<dir>`); `lint:design` +2 pages (`ACTIVITY_MINE_URL`, `CREATOR_V2_URL`); SQL `supabase/tests/creator_activity.sql` (written, not run) | |

### Decisions of step 30

- The remix count is the SERVER's (a migration), not a count over the newest 50 creator games the app loads (step 26's way for
  "Remixes of games you liked"): a page's figure must be whole. PROVISIONAL: it counts remixes anywhere in the chain (a remix of a
  remix counts for the first creator too, as step 22's stats do), never the creator's own remixes of their own games.
- PROVISIONAL: "the same 20-play gate" reads as the creator's PLAYS gate (the figure shows once their games have `counts_min`
  plays), not a gate on the number of remixes itself (followers hide under 20 followers; remixes would almost never show).
  The figure may read 0. A teen's page shows no figure at all, as before.
- Activity's rows come from TWO places on purpose: "is live" from the device (it knows the moment the function answered, with no
  server round trip, for a guest too), remixes and records from the server for an account (`my_creator_activity`). A server
  without the migration, or offline, gives no row and no error; the group shows only when it has rows.
- PROVISIONAL: a "remixed your game" row is about DIRECT remixes (`remix.of`), while the page's count takes the whole chain: a
  row names who did something to your game; a count says how far it went.
- The record row (step 23's open item, "feeds Activity") is built here; the creator stats' record line is not (the stats screen
  is v1.1's, out of the box's three screens).
- PROVISIONAL: the device drops a record row for an account whose band is not adult besides the server's gate (one rule in two
  places, cheap); a remix row names the remixer as the remix's own card does (its handle, else its name), never more.
- PROVISIONAL: the remix default lands on a game MADE FROM A STARTER (Lite's New game and starters, Studio's starters), not on a
  remix's copy (a remix's "no remix" stays open by default, step 22) nor a bench for a brick; `withNewGameDefaults` is the one
  place.
- PROVISIONAL: "Open my games in Studio" changes the ROW and its link; the ⋯ keeps offering Studio (harmless) and Lite is one
  switch away. Nothing else reads the setting (Studio's ⋯ in Lite still opens Studio either way).
- The Studio tier line is a STATE line, not a switch (step 21b: free with no switch; a paid tier would be a new step); its note
  says what the tier gives in plain words.
- No notification switches: nothing in the app sends notifications today (the box's Creator group names three things; built as
  three).

## The deck media step: posters and real-play clips for the catalog's decks (`tools/catalog-form` `deckPoster.ts`, `deckCatalog.ts`, `clips-cli.ts`, `media/`; `@sap/deck/poster`; web `catalog/v2.ts`, `media/media.ts`, `record/RecordPage.tsx`)

Built on 2026-11-27, after the v2.0 deploy (found on the live site: the 32 decks' Discover tiles were blank, while the 26 v1
games showed posters from R2 and played clips on their cards). Every deck of the gated catalog now has the media a v1 catalog
game has, made the same honest way, and the tiles and the card use them:

| | What | Where |
|---|---|---|
| Poster | Studio's deck poster (`@sap/deck/poster` `deckPosterPlan`, moved from `studio/deckPoster.ts`, which re-exports it) drawn as an SVG in Node (`deckPoster.ts` `posterSvg`): the sky, the pack's layers and the first card's things, each pack picture its atlas frame through a nested `viewBox`, the atlas WebP embedded once. `npm run catalog` writes it; `catalog:check` holds it byte for byte | `apps/web/catalog-v2/assets/<id>/poster.svg` |
| Clip and still | `npm run catalog:clips [-- --decks]`: the same recorder and rules (fake clock, frame stepping, 20 s take, 7 s liveliest window, 600 KB budget, `from: 'real-play'`), the deck played by the v2 player from `/?record=<id>&catalog=v2` in the feed card's own frame (`hostResult`) | `assets/<id>/preview.mp4|webm|webp`, the gated `clips.json` |
| Index | each deck's line names `preview: {poster, clips, still, seconds: 7}`; `mergeCatalogV2` carries it to the entry, so the card, the shelves, the grid and the profile and creator tiles read it through `previewUrl` / `mediaUrl` | `catalog-v2/index.json` (`CatalogV2Deck.preview`) |
| R2 | `npm run media:upload` puts them in the bucket (`posters|clips|stills/<id>.<hash8>.<ext>`) and writes the GATED `media.json`; the gated chunk reads it beside the index (with a media base only) and lays it over the page's resolver (`MediaResolver.extend`, `extendAppMedia`) | `catalog-v2/media.json` (NOT written yet: the owner's upload) |
| Check | `catalog:check` refuses a deck whose poster differs, whose clip or still is missing, empty, stale or over budget, a stray, or a file not in the gated `media.json` as on disk; `media:upload` refuses to run on a stale gated folder | `checkDeckCatalog`, `cli.ts` |

Decisions (PROVISIONAL where marked):

- The media sit in the gated folder (`apps/web/catalog-v2/assets/<id>/`, served at `/catalog/v2/assets/<id>/` by the dev server
  with byte ranges, emitted only by a gated or lint build), as v1's sit in `public/catalog/assets/<id>/`: committed, the source
  and the fallback. The gated `media.json` is the gated folder's own, so a build without the flag names nothing of the decks.
  `@sap/shared` `isMediaPath` and the clip schema accept a gated catalog's assets by shape (`/catalog/<folder>/assets/`), never
  by the folder's name: those modules ship in ungated bundles.
- The poster is an SVG, not the canvas WebP Studio publishes, so the form can make it with no browser and check it byte for
  byte. PROVISIONAL: it embeds each atlas it uses whole (25 to 110 KB a deck, ~77 KB on average, 2.46 MB for the 32) rather
  than cropped frames (cropping needs a WebP decoder in the check).
- A deck records in the card's frame (`host=card`: a game over in the demo loop draws the dim, as the card shows it); the v1
  games' clips stay as recorded (the game's own paper). The demo is the deck's own preview run: some decks' demos lose often
  (Puff Flyer's bird meets the first pillar), and the clip shows that, never staged.
- What was recorded (2026-11-27, 908 s for the 32): every deck sent `first-frame`; clips 77 to 590 KB each (crf 24/33 for most,
  27/37 for Glow Snake Arena), stills 7 to 54 KB, liveliness 0.03 (Lantern Path, a Tell card's reading) to 1.0 (Pearl Dive).
  Bytes added to the repo: 21,513,917 under `catalog-v2/assets/` (posters 2.46 MB, clips and stills 19.0 MB) plus the gated
  `clips.json`.
- `games-v2.sql` keeps `preview: null` (the client reads a catalog game's media from the index, never from the games row), so
  nothing on the server changes.

### Fix after the deck media step: the catalog's manifests never read stale (`hosting/sw.ts`, `catalog/catalog.ts`, `catalog/v2.ts`, `@sap/shared` `media.ts`)

Found live (2026-11-27) after the upload and the gated redeploy: the decks' tiles stayed blank for the conductor's browser.
Not the Supabase path (a fresh browser profile on the live site, Supabase answered by stand-ins with the ranked deal of ten,
showed every deck's R2 poster; `creator_games` returns no first-party deck, `submitted_by` is null, and the catalog's entry wins
an id anyway): a RETURNING player's first visit read the gated `index.json` from before the decks had a `preview`, served by the
service worker's stale-while-revalidate `sap-catalog` cache (and allowed by the header's `stale-while-revalidate=86400`).
Reproduced on a gated production build (visit 1 served the old index, visit 2 blank, visit 3 posters); after the fix visit 2
shows the posters. The catalog's manifests (`/catalog/[<folder>/]index.json|media.json|clips.json`) are NetworkFirst in the
worker (`catalogRuntimeCaching`, 4 s before the cache answers) and fetched `cache: 'no-cache'` by the app; the rest of the
catalog's data stays stale-while-revalidate. Held by `catalog/fresh.test.ts` (both indexes asked `no-cache`, a deck keeps the
fresh index's preview; the worker's routes per path) and `@sap/shared` `media.test.ts`. A browser still on the previous worker
gets the new one on the first visit after the deploy, which that worker still answers from its cache once.
