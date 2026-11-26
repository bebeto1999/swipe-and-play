# The v2.0 design canvas, digested

Source: the owner's design canvas "Swipe And Play engine redesign: build by playing",
https://claude.ai/artifact/ETPxwUcHwtNsW79wFDVJAU (13 phone artboards, 390 by 844, read 2026-11-24).
It is the owner's design intent for v2.0 "Engine: Lite + Studio", not a pixel spec: the boxes on the
Blueprint Board say what each feature does; this canvas says how it should look and flow. The prototype
on the board is still NOT the UI spec. When a box and the canvas disagree, the box decides what the feature
does and the canvas how it looks; record the difference in HANDOFF.md "Decisions to keep".

## "Style 3" (the look of screen 3, "The world is the editor")

The `credit0` box ("Lite in Style 3") and the canvas note "in the style of screen 3" mean this look:

- Paper `#F3EFE6` (cream) for sheets and bars, card `#FFFDF8`, ink `#141413` for every outline (2 px) and type,
  ink-2 `#3b3a37`, muted `#5c5a55`, lime `#C8F03A` for the selected or active thing, pink `#D4106A` with white
  type for the ONE loud action (Play it / Make / Publish to the feed), sky `#8ED3F5` is the sample game's sky.
  Hard offset shadows (`2px 2px 0 ink` on pills, `3px 3px 0` on the primary, `4px 4px 0` on sections), no blur,
  no gradients. Radii: 999px pills, 10 to 16 px cards, 22 px on a bottom sheet's top corners.
  Type: Bowlby One SC for heads, Sofia Sans 400/600/700 for everything else. These are the locked Hallmark
  "Sticker" theme's own tokens (`design.md`, `apps/web/src/styles/tokens.css`): reuse the tokens, do not add hexes.
- The editor IS the paused game: the preview fills the screen; a pill at the top says
  "Paused · tap anything to change it"; callouts sit on the things themselves ("Sky: day · clear", "Coins · a row of 3",
  "Your hero · Frog" in lime, "Block", "Ground: grass") with a hint line under each
  ("tap for dusk, night, rain", "drag to move · pinch for more", "hold to delete", "tap an empty spot to place something").
- A right rail of three 48 px square buttons: Undo, Shuffle the look, Feel (chill, normal, hectic).
- A bottom bar on paper: a 4-up row Look (lime when active) · Sound · Rules · Levels, then "Play it" (pink, full width)
  beside "Publish" (cream pill).

## The seven screens (top row): the creator's path

1. Start: three doors. "Make a game": Remix one you liked (three Saved games as small cards; "Change one thing or
   everything. The card says remixed from @kofi"); Start from a feeling (chips, pick up to two: Dodge, Catch, Chase,
   Aim, Guess, Choose, Rhythm; "Build it from Dodge + Catch"); Say it (one sentence, the agent fills the bricks:
   that door is the LATER AI build, show it disabled or leave it out until then). Footer: "No code. Nothing you make
   here can break the feed."
2. Pick your bricks (step 1 of 3): four rows, one pick each: Hero (Runs, Flies, Jumps, Stands), Move (Tap, Hold,
   Drag ↔, Tilt), Goal (Survive, Collect, Reach, Score), Trouble (Gaps, Blocks, Chasers, Clock). "Live · changes as
   you pick", "Your recipe: ...", "Bricks are the only parts. Any mix works, nothing can break, and vertical swipe is
   never a move." Button: Open the world.
3. The world is the editor (Style 3 above).
4. Your hero: draw it, pick it, shoot it. The hero lifted out of the dimmed world; a bottom sheet with Library ·
   Draw it (lime) · Photo · Shuffle; a pixel pad (a palette row, Eraser, Mirror, Clear) and an "In the game" live
   thumbnail ("hops, blinks"). "Drawings work at any age. Photo needs a 16+ account and goes through the picture
   check first." Button: Use this hero. (The canvas's "Drawings work at any age" means anyone may draw: in the app a drawing is SHARED only from 13 after
   the picture check, under 13 it stays on the device (v1.2's rule); Studio's Hero tray says so since v2.0 step 17.)
5. Levels: the timeline you paint on. A scrubber "0:18 of 0:60 · drop things here", lanes Air / Ground / Rules,
   rule markers on the timeline (night, faster), a sticker shelf "what this hero's bricks allow" (Block, Gap, Coin run,
   Chaser, Spring, Slow-mo, Boss, Finish), "Add level 2", "Play from here".
6. Rule cards: when this, then that ("Rules · 3 of 8 cards"). WHEN: time reaches 30 s · coins reach 10 · you miss 3 ·
   score beats your best · hero touches a spring. THEN: night falls · everything gets faster · slow motion for 3 s ·
   a boss appears · the music changes · you win. "Reads as:" sentence, "Try it from 0:25", "Stick it on".
   "The list is fixed on purpose: every card is tested and safe."
7. Play it once, then it is live (step 3 of 3). "You played it. It works. Your test run became the preview clip."
   The feed card as it will show (title, @you · remixed from @kofi, mood, length, Play), CHECKS (ticks), YOUR RUN
   ("34 s · held past 20 s, so the clip starts at the fun part"), Name it, "Let others remix this" toggle,
   "Publish to the feed": "Live in the new-games slot within a minute. No one approves it by hand."

## The six screens (bottom row): Studio, "the engine from the ground up"

A. Tap a thing: its stickers. A bottom tray "Frog's stickers · tap a pill to swap it", six rows: Look (Drawn by you,
   Size: medium), Body (Bounces), Moves (Stays with you), Control (Tap → Jump, Hold → Float), Touch (Coin → +1,
   Block → Ouch, Teacher → Eat +5), Counts (Homework eaten, Lives: 3); a dashed "+" per row; "Reads as:" sentence;
   buttons "Copy to another game" and Done (pink).
B. Pinch two things: a rule. "When Frog touches Coin…": an 8-grid of effects (+1 homework, Ouch, Bounce, Carry it,
   Open a door, Say a line, Go to a card, Win), "AND THE COIN" disappears · stays · comes back in 5 s · follows you;
   "Reads as:"; Try it · Stick it on. "Works for any pair... Same list every time, so every game stays safe."
C. Teach by doing: Draw a path (drag a thing: it repeats the trip), Tap a beat, Trace the ground (that is the floor),
   Say a line (type or speak). "THE BIRD WILL: repeat it, every 4 s · do it once, when you arrive · do it when you get
   close". Record again · Keep it.
D. A game is a deck of cards. "Card 1 of 4 · Run"; the deck 1 Run → 2 Ask → 3 Arena → 4 Tell with the rule that jumps
   between cards (coins reach 10 → ; 3 right → ; boss down →); "Add a card: six kinds, any order": Run (the world
   scrolls, you keep up), Arena (one screen, things come at you), Aim (drag back, let go, hit it), Beat (tap on the
   rhythm you tapped), Ask (a question, answers you can touch), Tell (a page of story, two choices). "Your frog, your
   coins and your rules travel with you from card to card." Button: Set the feel. (The board's boxes add Dress as
   the seventh kind.)
E. The dials: feel, not numbers. Gravity, Speed, Time of day (light, sky, music), Bounce, Chaos, each a row of feel
   words; "Try it for 5 s"; "Every dial changes the game you can see, right now."
F. A mixed card: the quiz you jump. "Card 2 · Ask · question 2 of 5", counters on top (Homework eaten: 7, Lives: 3),
   the question is said by the frog, the answers are platforms you still jump onto: right → next question; wrong →
   the platform crumbles, −1 life; 3 right → card 3, Arena.

## The model, as the canvas states it (notes s4 to s7)

- Things: everything on screen is a thing (hero, coin, block, bird, text, platform).
- Stickers, six fixed trays: Look; Body (still, falls, floats, bounces, slides, spins); Moves (stays with you,
  patrols a path you drew, follows, flees, wanders); Control (tap, hold, drag left-right, tilt; never vertical
  swipe); Touch (what happens when it meets another thing); Counts (score, lives, timer, your own counter).
- Cards: a game is a deck of cards, each of one kind; things and counters travel between cards.
- Moments: rule cards on the timeline, "when this, then that".
- Four ways in, one result: tap a thing, pinch two things, teach by doing, turn a dial. Every one writes the same
  JSON; nothing is typed, nothing is a number with a name.
- Under the hood: one 2D runtime (a list of things, a fixed set of sticker behaviours, simple physics with a gravity
  vector, a card stack, an event bus: touch, verb, moment), deterministic fixed-step ticks with a seeded random (a
  recorded run replays exactly: the preview clip is the real play, scores can be checked), caps (60 things per card,
  8 cards, 12 rule cards, 64 by 64 drawings), Game JSON v2 (cards, things with stickers, paths, beats, rules,
  counters, dials), validation (schema plus caps, text through the filter, pictures through screening; the harness
  fuzzes random valid games from the sticker vocabulary), the editor = the runtime plus an edit layer (hit-test on tap,
  drag to move, pinch to pair, hold to delete, undo as JSON patches). The AI draft (a later build) fills the same JSON.
- Why: stickers on things give combinations, cards give mixed genres, teach-by-doing gives personal motion and
  rhythm, the fixed vocabulary keeps every game loadable in under a second, safe for 13-year-olds and free of
  moderation by construction. Remix spreads all of it, with credit on the card.
