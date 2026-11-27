# The card kinds' decks: Aim, Beat, Ask, Tell and Dress (step 18)

v2.0 step 18 (`crtmpl2`, milestone M19), built in parts from 2026-11-26. The card kinds beyond Run and Arena, three
hand-made JSON v2 decks a kind, each visibly its own (a different pack, layout, feel and twist: never a reskin), written
like step 10's loops (`loops.md`) and Glow Road. They live in `packages/deck/fixtures/cards/` and play only on the dev
servers at `/dev/decks/cards/<name>.json`: NOT public (the owner's decision: the new-engine games go public at step 20,
after the five-teen Studio test), not in the catalog, the feed or `catalog:check`'s list. Studio opens any of them as it
opens a starter (a copy under a new id; `apps/web/src/studio/cardDecks.test.ts`). Every seam they needed, every number and
reason is in `README.md` ("What step 18 built" and its decisions); this page is the short form the owner's feel check reads.

Art: the existing packs only (no credit spent). Sounds: the packs' own (the loops are the packs' synth loops at 120 a minute).
Taps count when the finger lifts (the input rule); an Aim pull starts as a sideways drag (the input rule's claim) and then
reads the finger's whole offset; a vertical swipe is always the feed's.

Part 18a (2026-11-26): Aim and Beat. Part 18b (2026-11-27): Ask and Tell. Part 18c (2026-11-27): Dress; the fifteen are done.

## How to run the feel check

The same as the loops' (`loops.md` "How to run the feel check"): `npm.cmd run dev` in `C:\SwipeAndPlay`, then each URL
below on this PC (a phone-shaped window) or on a phone on the same Wi-Fi (`npm.cmd run dev -w @sap/games -- --host`, then
the PC's address in place of `localhost`). Ten seconds each, then one line: does it feel like a game of its kind within ten
seconds (yes or no), and what felt off (the controls, the speed, the difficulty, the look). Add `&debug=1` to read the run's
numbers (`__sapRuntime()` in the console). On its own page a lost game plays again on a tap.

| Deck | Kind | Pack | Dev URL |
|---|---|---|---|
| Pearl Ricochet | Aim | `reef` | http://localhost:5174/play/?game=/dev/decks/cards/pearl-ricochet.json&mode=play |
| Ghost Knock | Aim | `creaky-manor` | http://localhost:5174/play/?game=/dev/decks/cards/ghost-knock.json&mode=play |
| Moon Putt | Aim | `moon-camp` | http://localhost:5174/play/?game=/dev/decks/cards/moon-putt.json&mode=play |
| Dumpling Drums | Beat | `snack-kitchen` | http://localhost:5174/play/?game=/dev/decks/cards/dumpling-drums.json&mode=play |
| Keep the Fire | Beat | `ember` | http://localhost:5174/play/?game=/dev/decks/cards/keep-the-fire.json&mode=play |
| Rooftop Records | Beat | `night-city` | http://localhost:5174/play/?game=/dev/decks/cards/rooftop-records.json&mode=play |
| Dino Hop Quiz | Ask | `fern-valley` | http://localhost:5174/play/?game=/dev/decks/cards/dino-hop-quiz.json&mode=play |
| Ice Quiz Slide | Ask, Run | `ice` | http://localhost:5174/play/?game=/dev/decks/cards/ice-quiz-slide.json&mode=play |
| Sun Riddles | Ask | `desert` | http://localhost:5174/play/?game=/dev/decks/cards/sun-riddles.json&mode=play |
| The Lost Kite | Tell, Run, Aim | `sky-islands` | http://localhost:5174/play/?game=/dev/decks/cards/lost-kite.json&mode=play |
| Candy Clock | Tell | `candy` | http://localhost:5174/play/?game=/dev/decks/cards/candy-clock.json&mode=play |
| Lantern Path | Tell | `creaky-manor` | http://localhost:5174/play/?game=/dev/decks/cards/lantern-path.json&mode=play |
| Pollen Bug | Dress, Arena, Tell | `bug-garden` | http://localhost:5174/play/?game=/dev/decks/cards/pollen-bug.json&mode=play |
| Show Day | Dress, Run, Ask | `sunny-farm` | http://localhost:5174/play/?game=/dev/decks/cards/show-day.json&mode=play |
| Beach Ball | Dress, Aim | `beach` | http://localhost:5174/play/?game=/dev/decks/cards/beach-ball.json&mode=play |

How they are proved (as step 10 proved its loops): `packages/deck/src/cardDecks.test.ts` (each valid with the names, every
pack slot in its pack, its reading, no pack twice in a kind), `packages/runtime/src/cardDecks.test.ts` (loads for play,
replays to the tick, a scripted good player wins, an idle one loses, the twist fires), `packages/packs/src/cardBeats.test.ts`
(every Beat note lands on a note of its pack's music), `apps/web/src/studio/cardDecks.test.ts` (Studio opens each),
`tests/e2e/cards.spec.ts` (a sample on the phone: Moon Putt, Keep the Fire, Sun Riddles, The Lost Kite, Pollen Bug). An Aim deck's good player is the pulls a search
over a pull's angle and length found, card by card (kept in the test as the deck's proof: `GOOD_PULLS`).

## Aim: pull and release

Three decks of three cards (rooms, keeps, holes): a sideways drag from anywhere pulls the shot back, the dotted path shows
where it goes, letting go launches it. Each card has its shots and a clock (an idle player loses to it).

### Pearl Ricochet (`reef`)
- **Deck:** `pearl-ricochet.json` (`cards-pearl-ricochet`): the lagoon (2 shots), the cave (2), the wreck (3); 60 s a card.
- **The loop:** a yellow fish in a box of coral walls; clear every pearl; a starfish is a bonus (25); jellyfish bob or drift as
  moving bumpers.
- **The twist:** no gravity: the fish flies dead straight and banks off the walls (Gravity none, a `bounces` fish), so a pearl
  behind a rock is a bank shot; one good shot can sweep a room.
- **Feel numbers:** a mighty pull (720 a second at a full pull, 120 units); the bounce keeps about 0.7 of the speed a wall.
- **What to look for:** does a straight bank shot read from the dotted path (it shows the first second only); is two shots a
  room fair.

### Ghost Knock (`creaky-manor`)
- **Deck:** `ghost-knock.json` (`cards-ghost-knock`): the hall (4 shots), the library (4), the attic (5, pitch black); 60 s a card.
- **The loop:** the lantern kid is the shot; ghosts drift on their paths (a hover, a sway); bats flit as bumpers; candles on
  ledges; knock every ghost (the score counts ghosts: 3, then 7, then 11 in all).
- **The twist:** the dark: the manor is dark (the attic black), lit only by the kid's warm lantern (it flies with the shot), the
  candles and the ghosts' own cool glow, so the ghosts are glimpsed, not seen.
- **Feel numbers:** floaty gravity (620) and a mighty pull: a high lob over a ledge; the ghosts move 40 to 70 units over 1.5 to 2 s.
- **What to look for:** is the dark fun or frustrating; is floaty right for a haunted house.

### Moon Putt (`moon-camp`)
- **Deck:** `moon-putt.json` (`cards-moon-putt`): three holes, 4 shots each, 90 s a hole.
- **The loop:** the orange rover is the ball on a traced crater course; reach the flag in its dip; a crystal is a bonus.
- **The twist:** play it where it lies (the new `reload: rest`): each shot goes from where the last one stopped; the rover stays
  put while you pull (a club's line shows the pull) and the dotted path ends on the ground; low moon gravity.
- **Feel numbers:** floaty gravity; holes 1 and 2 a gentle pull (360 a second at most), hole 3 a normal one (540) over the ridge.
- **What to look for:** is a putt's strength easy to judge; is a hole in one too easy on holes 2 and 3 (the search finds a few).
- **Open feel questions:** the course is drawn in the stand-in ground's colours (green over brown), not grey moon rock.

## Beat: timing to music

Each Beat deck's notes are on its pack's music: a note reaches the line two seconds after its tap time, the loop starts with
the card, and every note lands on a note of the loop (`cardBeats.test.ts`). The notes wear things of the pack (the new
`notes`: one thing a lane), and the card's first placed thing hops on every hit. Tap in the note's lane as it reaches the
line; a hold note is held.

### Dumpling Drums (`snack-kitchen`)
- **Deck:** `dumpling-drums.json` (`cards-dumpling-drums`): one card, 59 notes over 36 s, lost at 8 misses.
- **The loop:** three lanes of snacks (strawberries, cookies, cheese) fall to the counter between two big pots; the dumpling chef
  hops on every hit; the long notes are held (stirring).
- **The twist:** the kitchen fills: every 8 snacks a cupcake (then two, then three) drops onto the counter and they pile up.
- **What to look for:** are three lanes readable on a phone; is 8 misses fair.

### Keep the Fire (`ember`)
- **Deck:** `keep-the-fire.json` (`cards-keep-the-fire`): one card, 51 notes, lost at 6 misses; night, dark.
- **The loop:** two lanes (fireballs, lava rocks) down to a little dragon between three glowing flames.
- **The twist:** every second miss puts a flame's light out (the fire goes darker); at 16 and 32 hits a flame lights again.
- **What to look for:** does the darkness read as the score of your mistakes.

### Rooftop Records (`night-city`)
- **Deck:** `rooftop-records.json` (`cards-rooftop-records`): the verse (2 lanes, forgiving, 20 notes) then the chorus (3 lanes,
  strict, 41 notes), the score carried.
- **The loop:** records and stars (then cats) to the night runner on a rooftop; the roof cat dances the chorus.
- **The twist:** a song in two parts: the chorus adds a lane and a stricter window (70 ms against 180).
- **What to look for:** is the jump to strict too steep.

The open questions of the kind: the Beat card's reading still says "tap on the rhythm you tapped" (a starter's words) for a
made song; the notes come straight down every lane at one speed.

## Ask: answers you tap or jump onto

The question on a paper card, the answers as pills you tap or as platforms you jump onto; a clock answers wrong when it runs
out; a wrong answer costs a life. New in 18b: an answer may SHOW a thing (`shows`: its picture on the pill's left end or above
the platform), and a jump card's platforms may be `through` (jumped up through from below and landed on: step 4's platforms
stand closer than a hero is wide, so a jump from below met one's underside and none could be reached; `solid` stays the
default so the starter and its golden are unchanged).

### Dino Hop Quiz (`fern-valley`)
- **Deck:** `dino-hop-quiz.json` (`cards-dino-hop-quiz`): one card, five questions, four right to pass, a calm clock, three eggs.
- **The loop:** the little dino runs (a sideways drag) and jumps (a tap) up through the answer platforms and lands on one; a
  wrong one crumbles.
- **The twist:** picture answers you jump onto: "Which one can fly?" over a raptor, a pterosaur and a three-horned dino.
- **Feel numbers:** floaty gravity (620), so a jump clears the platforms' line (440) from the valley floor.
- **What to look for:** is steering under the right answer and jumping natural; are the pictures readable above their labels.

### Ice Quiz Slide (`ice`)
- **Deck:** `ice-quiz-slide.json` (`cards-ice-quiz-slide`): a quick quiz (three questions, two right), a 14-second slide (a Run
  card, hectic), a last quick quiz; three lives travel.
- **The twist:** the quiz and the slide alternate: a wrong answer's life is missing on the slide, where pucks cost lives and
  snowflakes score.
- **What to look for:** is the quick clock (6 s) fair for a kid; does the jump from quiz to slide surprise in a good way.

### Sun Riddles (`desert`)
- **Deck:** `sun-riddles.json` (`cards-sun-riddles`): six picture riddles, every one played (`pass: 0`), a calm clock, three lives.
- **The twist:** a day in the desert: the sun moves with the right answers (dawn; one right, day; three, dusk; five, night and
  the fox's warm light).
- **What to look for:** do the pictures help a young reader; does the sky's change read as the score.

## Tell: a choice story

A page of story on a paper card, two or three choice pills; an ending ends it (a good one wins the card, another ends the
game). New in 18b: the page's speaker (`who`) is drawn as a portrait on the paper's corner with its name, and a page may GO
into play (`go: <card>`: "Tap to go!", then that card; the story's way out into a Run or an Aim card).

### The Lost Kite (`sky-islands`)
- **Deck:** `lost-kite.json` (`cards-lost-kite`): the gust (Tell, 60 s), the chase (Run), the throw (Aim), home (Tell).
- **The twist:** the story branches into play: "Fly after it" goes into the chase (flap through storm clouds to the kite),
  "Ask the paper plane" into the throw (knock the kite off a cloud), "Let it go" is an ending; both games lead home.
- **What to look for:** does going from a page into a game feel like one story; is the chase too short or too hard.

### Candy Clock (`candy`)
- **Deck:** `candy-clock.json` (`cards-candy-clock`): eight pages, three endings, a 40-second `timer` count ("Melting in").
- **The twist:** race the clock: Gingerbread melts at zero (the game is lost); "Ten seconds! Hurry!" at ten; the characters
  speak in turn (Donut, Swirl, Jelly), each with its portrait.
- **What to look for:** is 40 seconds the right pressure for reading.

### Lantern Path (`creaky-manor`)
- **Deck:** `lantern-path.json` (`cards-lantern-path`): seven pages, two endings, a walk home past the old house.
- **The twist:** night falls while you choose: dusk at 8 s, dim and Wren's lantern at 14, night at 20, dark at 26, a warning
  at 32, lost at 38: dawdling (resting on the wall) is a choice the sky answers.
- **What to look for:** does the dark make the choices feel urgent without words.

## Dress: style a thing once, worn across the other cards

A Dress card shows a thing's looks (one row of pills, or the garage's rows of chips and a confirm pill); the pick is that
thing's look for the rest of the run, on every card after it, its SIZE too (a look carries its size word), so a style is
also how it plays. New in 18c: a one-row Dress card draws each look's picture on its pill and says its `label` as the
heading ("Which bug?"; else "Pick a look"). Every Dress card has a clock (45 s) so an idle player loses.

### Pollen Bug (`bug-garden`)
- **Deck:** `pollen-bug.json` (`cards-pollen-bug`): which bug? (Dress, one row), the pollen rain (Arena, 40 s), the garden party (Tell).
- **The loop:** the bug walks the grass (a sideways drag) under falling pollen (10 to win) and spiders (each costs one of
  three lives); the story ends in a party, or alone.
- **The twist:** the bug you pick is the bug that plays: the ladybug and the bee are small (40), the big beetle 96 across, so it
  catches more and is hit more; the party's portrait wears it too.
- **What to look for:** is the big beetle a fair choice; is the catch fun with a sideways drag only.

### Show Day (`sunny-farm`)
- **Deck:** `show-day.json` (`cards-show-day`): getting ready (Dress with rows: Animal (chick, lamb, crow) and Rosette (star,
  golden, apple), "To the show!"), the show ring (Run, 15 s), the judging (Ask, the judge bull).
- **The twist:** the rosette you pick rides on your animal (`with-you`) round the ring and stands by it at the judging; the lamb
  is a size up (harder to hop the bales).
- **What to look for:** does the garage-style row read for a farm show; is the ring's 15 s enough.

### Beach Ball (`beach`)
- **Deck:** `beach-ball.json` (`cards-beach-ball`): which ball? (Dress, one row: beach ball, starfish, big shell), into the bucket
  (Aim), sandcastle smash (Aim, three castles, one between two piers).
- **The twist:** the ball's size is how it throws: the big shell never fits between the piers to the low castle; the small
  starfish does; the beach ball is in between.
- **What to look for:** is the size difference read before the throw (the picture on the pill); is losing with the shell fair.

## The catalog's mixed decks (step 20c)

v2.0 step 20c (`e2catlg`, 2026-11-27): eight more hand-made decks, each two card kinds or more that make one game (what one
card does carries into the next), in `packages/deck/fixtures/catalog/`, in the GATED catalog under the ids below (not public:
the catalog gate). The feel check is the same, ten seconds each, at:

| Deck | Cards | Pack | Dev URL |
|---|---|---|---|
| Driving Test | Ask → Run | `hill-road` | http://localhost:5174/play/?game=/dev/decks/catalog/driving-test.json&mode=play |
| Pearl Dive | Run → Ask | `reef` | http://localhost:5174/play/?game=/dev/decks/catalog/pearl-dive.json&mode=play |
| Snack Shack | Ask → Arena | `snack-kitchen` | http://localhost:5174/play/?game=/dev/decks/catalog/snack-shack.json&mode=play |
| Candy Parade | Beat → Run | `candy` | http://localhost:5174/play/?game=/dev/decks/catalog/candy-parade.json&mode=play |
| Moon Base Lights | Arena → Tell | `moon-camp` | http://localhost:5174/play/?game=/dev/decks/catalog/moon-base.json&mode=play |
| The Ogre's Gate | Tell → Arena, Ask or Run → Tell | `stone-keep` | http://localhost:5174/play/?game=/dev/decks/catalog/ogre-gate.json&mode=play |
| Hatchling Hike | Run → Arena | `fern-valley` | http://localhost:5174/play/?game=/dev/decks/catalog/hatchling-hike.json&mode=play |
| Two Pots Trail | Aim → Run or Ask → Tell | `desert` | http://localhost:5174/play/?game=/dev/decks/catalog/two-pots.json&mode=play |

- **Driving Test:** the theory test (five road questions, some with pictures) on a running engine: the Fuel gauge drains while
  you think, each right answer adds 5; then the road test (tap to hop the cones, a bump spills fuel, fuel cans refill) to the
  finish flag. Look for: is draining fuel in a quiz fair pressure for a kid; is the road too long for a slow reader; (added
  2026-11-27, the lead's feel note) the Fuel bar STARTS nearly empty on the quiz card (8 of 40, a fifth of the gauge, and pink
  under a quarter): does a child read it as "about to lose" before the first question, rather than "answer to fill it up"?
  Not redesigned: the owner's call (a fuller start, a gauge that is not pink at the start, or a line under it).
- **Pearl Dive:** tap to swim through the reef as it darkens, the glowing pearls are your lives (hearts); then the pufferfish's
  picture riddles, four of five right, each wrong answer costing a pearl. Look for: does a kid see that pearls are lives.
- **Snack Shack:** five picture orders; four right and the dumpling chef grows giant; then the lunch rush (drag sideways, catch
  25 snacks in 25 s, dodge the flies). Look for: is the small chef's loss read as "get the orders right next time".
- **Candy Parade:** learn the march on the drum (one lane of wrapped sweets on the candy loop), then march it: the cupcakes come
  on the same beat; a missed note costs a life for the parade. Look for: does the parade feel like the song you just played.
- **Moon Base Lights:** a pitch-black base; catch batteries (drag sideways), every three light a beacon and the dark lifts; the
  blob aliens follow you; then a saucer lands and you choose. Look for: is pitch black too dark at the start.
- **The Ogre's Gate:** three ways past the ogre king: dodge his barrels (catch 8 gems), answer three riddles, or sneak along the
  wall hopping goblins. Look for: do the three feel equally fair.
- **Hatchling Hike:** hop the rocks out of the rumbling volcano, then find five eggs in the valley (drag to walk, tap to jump to
  the ledges); each egg follows you; a raptor paces the floor. Look for: do the eggs read as following (they keep their spot).
- **Two Pots Trail:** pull back the sun stone and throw: the near pot takes the long dunes (a run over cacti), the far pot on its
  pillar the cactus's riddle shortcut; both reach the oasis. Look for: is the choice by throw clear without the line.

How they are proved: `packages/deck/src/catalogDecks.test.ts`, `packages/runtime/src/catalogDecks.test.ts` (a good player
wins, an idle one loses, each twist changes the outcome, a run replays to the tick), `packages/packs/src/cardBeats.test.ts`
(Candy Parade's notes), `apps/web/src/studio/cardDecks.test.ts` (Studio opens each), `tests/e2e/catalog-decks.spec.ts`.
