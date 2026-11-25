# The five proven loops: the runtime's acceptance write-up

v2.0 step 10 (`e2five0`, milestone M15), built in three parts on 2026-11-25 (10a, 10b, 10c). Five well-known one-thumb
loops rebuilt as our own JSON v2 decks: the same loop and feel, our art, names and layouts, a twist each. They are the
runtime's acceptance test, and the gate in `e2scope` asks that they pass the owner's ten-second feel check before group 3
is called done. They live in `packages/deck/fixtures/loops/` and play only on the dev servers until the catalog step
(step 20). Every seam they needed, every number and every reason is in `README.md` ("What step 10a built", "What step
10b built", "What step 10c built" and their decisions); this page is the short form the feel check reads.

Taps count when the finger lifts in every game, during play too (the input rule: a vertical swipe is the feed's, so a
press is never a tap until it is clearly not a swipe; the owner closed the question on 2026-11-25). A hold starts after
350 ms, except the buggy's pedal (130 ms, step 10c). On its own page a lost game plays again on a tap.

## How to run the feel check

1. In PowerShell in `C:\SwipeAndPlay`: `npm.cmd run dev` (the web app on http://localhost:5173, the game origin on
   http://localhost:5174). Leave it running.
2. On this PC: open each game's URL below in the browser (a phone-shaped window, or the browser's device mode, plays
   closest to a phone; the mouse is the finger).
3. On a phone on the same Wi-Fi: stop the game origin and start it open to the network instead,
   `npm.cmd run dev -w @sap/games -- --host` (Windows may ask to let Node through the firewall: allow it on private
   networks), then open the URL with `localhost` replaced by the PC's address that Vite prints ("Network: ...").
4. For each game, ten seconds of play, then write down: did it feel like the original within ten seconds, yes or no; and
   what felt off (the controls, the speed, the jump or the turn, the difficulty, the look). One line per game is enough;
   the next step tunes the numbers from those lines.

| Game | Deck | Dev URL |
|---|---|---|
| Puff Flyer | `puff-flyer.json` | http://localhost:5174/play/?game=/dev/decks/loops/puff-flyer.json&mode=play |
| Neon Rhythm Run | `neon-rhythm-run.json` | http://localhost:5174/play/?game=/dev/decks/loops/neon-rhythm-run.json&mode=play |
| Hilltop Buggy | `hilltop-buggy.json` | http://localhost:5174/play/?game=/dev/decks/loops/hilltop-buggy.json&mode=play |
| Owlet Sling | `owlet-sling.json` | http://localhost:5174/play/?game=/dev/decks/loops/owlet-sling.json&mode=play |
| Glow Snake Arena | `glow-snake-arena.json` | http://localhost:5174/play/?game=/dev/decks/loops/glow-snake-arena.json&mode=play |

Add `&debug=1` to see the run's numbers (`__sapRuntime()` in the console). The proof script plays all five in the
headless shell at 390 by 844 and writes screenshots, six-frame strips and the frame rate: start the game origin
(`npm.cmd run dev -w @sap/games`), then `node scripts/loops-proof.mjs --out <folder> [--only flyer,runner,buggy,sling,snake] [gpu]`.
All five run at 60 frames a second there.

## Puff Flyer (the one-tap flyer)

- **Deck:** `puff-flyer.json` (`loop-puff-flyer`), pack `puff-sky` (Sky Islands with the songbird of the saved hero sheet).
- **The loop:** a songbird flaps between pairs of plank towers; a golden feather in each gap is a point; a tower or the
  ground ends the run. It hovers until the first tap.
- **The twist:** night falls with the score: at 5 feathers dusk and the songbird's warm glow, at 12 dark, at 25 black; the
  feathers light up in its glow.
- **Feel numbers:** the world goes past at 180 a second; gravity 1400; a flap sets the fall to 358 upward (a kick, never a
  force: it rises 46 units, a half-second cycle); the gap is 3 heroes (120 units) in towers 64 wide; a pair every 1.4 to
  1.8 s.
- **Controls:** a tap (on release) flaps.
- **What to look for in ten seconds:** does a flap feel like the original's kick (height and fall), is the gap fair, is
  the pace right.
- **Open feel questions:** the release lag of a tap (the owner's decision keeps it); whether the gap or the flap should be
  a notch kinder for the first few pairs.

## Neon Rhythm Run (the rhythm runner)

- **Deck:** `neon-rhythm-run.json` (`loop-neon-rhythm-run`) and its recording `neon-rhythm-run.recording.json`, pack
  `neon-pulse`.
- **The loop:** a cube runs at one speed over a 32-second level, jumping spikes and landing on rows of blocks; a crash
  starts the level again in half a second ("Attempt N"); the progress bar is the score.
- **The twist:** the level is a recorded beat: each spike and block row sits where a jump made on the music's tap lands,
  so the player jumps on the music; the loop restarts with every attempt, in step.
- **Feel numbers:** 260 a second; gravity 2200; a jump of 627 upward (89 high, 0.57 s in the air, 148 along); spikes 24
  wide (a jump on the beat clears one from 80 ms early to 120 ms late); blocks 40, a held press of half a second lays a
  row of four; 120 beats a minute.
- **Controls:** a tap (on release) jumps; a hold keeps jumping on every landing.
- **What to look for:** do the jumps land on the beat, is the restart instant enough, does the cube's spin read.
- **Open feel questions:** the release lag against the beat (the recording carries the thumb's own lag, so it should line
  up); whether the hold should start sooner than 350 ms here too.

## Hilltop Buggy (the hill driver)

- **Deck:** `hilltop-buggy.json` (`loop-hilltop-buggy`), pack `buggy-hills`.
- **The loop:** a buggy on two sprung wheels over traced hills, the camera following; coins and fuel cans; a flip (the
  driver's head on the hill) or an empty tank ends the run; the metres are the score.
- **The twist:** the garage: a Dress card with rows (paint, wheels, hat) and a Drive! pill; the style is worn on the hill.
- **Feel numbers:** top speed 340 a second (17 m/s); the gas 1000 a second squared, the brake 1500, reverse to 130; in the
  air the pedals turn the car (20 radians a second squared, up to 6); springs 520 and 26, 10 units of travel; the tank 12
  seconds, a can fills it; the lap 864 m with cans every 95 to 145 m. A gas-only thumb flips at 189 m; a steady hand runs
  dry at about 920 m.
- **Controls:** the right half of the screen is the gas, the left half the brake and then reverse; a hold is the pedal
  held (since step 10c it starts after 130 ms, not 350), a tap a 0.3 s burst. In the air the gas tips the nose down, the
  brake tips it back.
- **What to look for:** does the pedal answer at once, does the car feel heavy and springy, does the air control save a
  bad landing, is the tank's pressure right.
- **Open feel questions:** the air tip follows the brief (gas nose down), the original turns the other way; whether 130 ms
  is short enough for a pedal (a press still never fires on touch, by the input rule).

## Owlet Sling (the slingshot wrecker)

- **Deck:** `owlet-sling.json` (`loop-owlet-sling`), pack `owlet-keep`.
- **The loop:** three keeps of plank, ice and stone blocks with goblins on them (3, 4 and 5 shots); pull the owlet back in
  the sling, see the dotted path, let go; blocks and goblins break when hit hard enough; clear every goblin.
- **The twist:** ropes: on keeps two and three a barrel hangs from a hook over a goblin; a shot through the rope cuts it
  and the barrel drops.
- **Feel numbers:** a pull starts as a sideways drag (12 px, the input rule's claim) and then reads the finger's whole
  offset (at most 120 units), the owlet held back 0.55 of it; a full pull launches at 720 a second; breaks by closing
  speed (feather 170, normal 320, heavy 560 a second); a rope cut by a crossing faster than 200; a goblin 10 points, a
  stone 2, a plank or ice 1; the owlet rolls on after it lands. Since step 10c each keep's card frames its play (the view
  zoomed 1.32, 1.32 and 1.17 to fit the sling, the pull's room and the keep, the ground at the screen's foot) and draws its
  castle and tent backdrop hazy (pale, low contrast), so the blocks and goblins read as the things in play.
- **Controls:** a drag that starts sideways from anywhere, then back and down; release to shoot.
- **What to look for:** does the pull start easily, does the path help, do the blocks break when they should, does the
  rope cut read.
- **Open feel questions:** the break speeds; whether the frame's zoom and the haze are enough (the scene is still a
  landscape in a portrait screen, the sky above it).

## Glow Snake Arena (the snake arena against bots)

- **Deck:** `glow-snake-arena.json` (`loop-glow-snake-arena`), pack `glow-coils` (Moon Camp with the three snakes of the
  second saved hero sheet and a drawn glow berry).
- **The loop:** a snake in a dark arena two screens across and two down, the camera on its head, the arena's edge a pink
  wall; glow berries everywhere (44 laid by hand, each back 5 s after it is eaten); eight bot snakes come in out of view,
  wander, chase berries and dodge heads; a head on another snake's body ends that snake and leaves its length as berries
  along it; the score is the length. It waits for the first touch.
- **The twist:** light trails: each snake leaves a short fading streak of its light's colour behind its tail, drawn over
  the darkness, and its glow lights the arena at its head, the middle of its body and its trail (the hero's first, then
  the snakes nearest the middle of the screen, never more than the eight-light cap).
- **Feel numbers:** 135 a second (three quarters of the normal pace; the bots 0.92 and 0.8 of it); a full turn rate of 4.2
  radians a second (the bots 3.2); a segment every 12 units of the path, 10 to start, one more a berry; the boost 1.8 times
  as fast, a length shed (a berry at the tail) every quarter second, never below 10; the bots see berries within 240
  units and look 84 ahead for danger. Measured: 60 frames a second, the light pass 1.4 ms on the shell's software path and
  0.08 ms on WebGL (0.37 at 4x CPU throttling).
- **Controls:** a sideways drag steers: how far the finger sits sideways from where it touched sets the turn rate (80
  units, about 87 px on a phone, is a full turn), so a finger held to the right circles right; lifting goes straight. A
  hold (a still finger, 350 ms) boosts; a hold that then slides sideways boosts and steers with one finger. A vertical
  swipe is the feed's.
- **What to look for:** does the turn feel like steering a snake, is the boost worth its cost, are the bots a threat
  without being cheap, is the arena too small or too dark.
- **Open feel questions:** the steering is relative (the original points the snake where the finger is; the input rule
  allows no vertical drag, so a direction cannot be pointed); the boost waits for a hold (350 ms) and goes straight while
  it starts; the arena is two screens each way (the original's is huge) and the bots die about every five seconds.
