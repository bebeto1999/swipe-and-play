# The Unity games

`glowcoil`, `slippyderby`, `chophop`, `noodlepup`, `skydip`, `octogoal`, `ropetroop`, `snowplop`, `toppletrain`, `clatterline`, `snugpot`, `whooshfish`, `zestyloop`, `ticktrot`, `crownswap` (a remake: same id as the old studio game), `foilfiesta`, `snakearena` (a remake), `hoopflick` (a remake), `swinghook` (a remake), `paintgrab` (a remake), `armymerge` (a remake), `quartetto` and `bopalong`, `puzzle` (a remake), `nightswarm` (a remake), `tankbrawl` (a remake), `sneakylevel` (a remake), `gridiron` (a remake), `hauntedkeep` (a remake), `arrowhero` (a remake), `beatcube` (a remake), `brickblitz` (a remake), `burgerstack` (a remake), `driveover` (a remake), `fruitdrop` (a remake), `helixfall` (a remake), `hillclimber` (a remake), `hoproad` (a remake), `idlemine` (a remake), `neonwave` (a remake), `pinpull` (a remake), `pizzarush` (a remake), `runner` (a remake), `shelfsort` (a remake), `snowoutpost` (a remake), `spicespill`, `stacktower` (a remake), `stuntbike` (a remake), `sunnyfarm` (a remake), `trafficrush`, `doubleup`, `brainbits`, `quizduel`, `poursort`, `mahjongmatch`, `patience` (remakes) are made in Unity 6000.7.1f1 (URP) and run in the feed like every other
build: `apps/games/public/builds/<id>/`. This folder holds their whole source. There are no hand-made assets: meshes, colours,
letters, sounds, music, scenes and settings are all made by code.

| Folder | What it is |
|---|---|
| `Assets/Core` | What the games share: the run's clock and modes (`Game.cs`), the page bridge (`Bridge.cs`), drawing (`Gfx.cs`), particles and letters (`Fx.cs`), the hand that shows a new player the move (`Teach.cs`), sounds and songs made on the phone (`Synth.cs`) |
| `Assets/Games/<Game>` | One file per game: rules, demo player, picture, sounds |
| `Assets/Shaders` | Clay, glow, letters and sky, and one shader each for the games that need their own ground or water |
| `Assets/Editor` | The models as distance fields (`<Game>Art.cs`), the mesher (`Sdf.cs`), project setup, the web build, and a command loop for batch mode (`Daemon.cs`) |
| `Assets/Harness` | Plays a game on a fixed clock and saves frames: test pictures and preview videos. Editor only |
| `Assets/Plugins/WebGL/Sap.jslib` | The thin door between C# and the page |
| `Shell` | The page around the game: `index.html`, `shell.js` (SDK, finger, sound, unpacking), the manifests, and `pack.mjs` |
| `reports` | What `npm run sap:check` said about each build (run with Microsoft Edge) |
| `tools/mix.ts` | Mixes the sounds a recorded take triggered into one WAV, as the page would play them |
| `tools/clip.ts` | Turns the frames and that WAV into the catalog's preview clip |
| `tools/touch.ts` | Touches a finished build in Edge at places seen in a screenshot, and checks that the right thing happens |
| `tools/start.ts` | How a game begins on a weak phone: Edge with the processor slowed, how long until its sounds are made and how smooth the picture is until then. Compare it with another game in the same go |
| `tools/song.ts` | Listens in Edge how far a game's recorded song is from the game's clock, over a whole run, and when the song is fetched |
| `tools/loops.ts` | Listens in Edge whether motor, wind and crowd are heard in every run, also after the card went back to its preview |

**Never put Unity's `Library` folder in this repository.** Copy this folder somewhere outside it and open the copy.

## Building

The scripts are for Git Bash on Windows and expect the working copy in `C:\Dev\SwipeAndPlay-unity`, and Unity's Web Build Support module.

```
./daemon.sh &                                   # one Unity in batch mode, waiting for orders
./start.sh                                      # waits until it is ready, or prints the compile errors
./do.sh project                                 # pipeline and project settings (once)
./do.sh "art game=NoodlePup"                    # bakes the models and makes the scene
./do.sh "shot game=NoodlePup mode=play seed=5 secs=30 at=1,5,20 out=test"   # pictures in Shots/test
LIMIT=1500 ./do.sh "build game=NoodlePup target=web opt=lto"
node Shell/pack.mjs NoodlePup <repo>/apps/games/public/builds/noodlepup <repo>/packages/sdk/bundle/sap-sdk.js
./do.sh quit
```

`ten-games.json` has the designs of the ten games after the first four. What playing changed in
them is under "Changed from the designs".

`go.sh` takes the same orders as `do.sh` but waits for exactly its own, so a picture is never the one from the order before.

Hundreds of whole runs without pictures, to see how they end, and small measurements of single rules:

```
./do.sh "shot game=ChopHop sim=60 who=demo,clumsy,hop,novice,mash,steady,idle cap=200 wall=12"   # Assets/Harness/Runs.cs
./do.sh "shot game=ChopHop check=gaps" "shot game=ChopHop check=quality" "shot game=SlippyDerby check=ends" "shot game=Glowcoil check=lost"
./do.sh "shot game=Skydip sim=60 who=demo,slip cap=200 wall=9"      # slip: the app takes the held touch away about every 2 seconds
./do.sh "shot game=Octogoal sim=48 who=repeat cap=200 wall=45"       # 24 strokes, each repeated at every kick without watching the arms: none may win
./do.sh "shot game=Octogoal check=Strokes" "shot game=Octogoal check=Strokes set.half=1"   # 315 blind strokes at 0 to 6 and at 9 to 28 goals
./do.sh "shot game=Octogoal check=Fingers" "shot game=Octogoal check=Drift" "shot game=Octogoal check=Rates" "shot game=Octogoal check=Shapes2"
./do.sh "shot game=Skydip check=Flops" "shot game=Skydip check=Ends" "shot game=RopeTroop check=Late" "shot game=RopeTroop check=After" "shot game=RopeTroop check=Seats"
./do.sh "shot game=Octogoal check=BendCheck" "shot game=RopeTroop check=Depth" "shot game=RopeTroop check=Windows"
./go.sh "shot game=Clatterline sim=100 who=demo,clumsy,slip,novice,mash,steady,idle,repeat,rest,late,early cap=250 wall=6"
# repeat: one move for ever (the results are listed per move); rest: the finger lies still first; late, early: good moves at the wrong time.
./go.sh "shot game=BeatCube twice=4 who=good,human,random wall=40"       # every game must pass this and fresh= below. Twice.cs: the same seed and the same player must score the same after itself, after a preview, after somebody else's run and after a run left half way
./go.sh "shot game=SwingHook words=20 who=learned,human w=375 h=553"        # Words.cs: whole runs without pictures; which words lie on each other, are cut by the edge or lie under the feed's Skip tab, with the run and second of the worst case. Do it at 375x553, 390x844 and 600x800
./go.sh "shot game=Clatterline fresh=11 fps=30 w=240 h=520"             # Fresh.cs: is a run after the preview, or after another run, the same as after loading?
./go.sh "shot game=Clatterline check=back" "shot game=ToppleTrain check=Tipping"   # the moment after Resume, and do the sound loops fall silent?; is the tower saved by letting go?
./go.sh "shot game=RopeTroop check=touch"             # is the touch that TOUCH TO GO ON asks for played as a move? a tap, a finger that stays, a lift after .8 s
./go.sh "shot game=SnugPot sim=300 who=sway"          # any blind cycle of pulling up and swaying; "set.react=.2" gives the demo player a reaction time
./go.sh "shot game=ToppleTrain sim=200 who=reacts"    # a player who never looks at the rail and only brakes once the tower tips
./go.sh "shot game=SnugPot check=AsDrawn" "shot game=SnugPot check=OnlyOut" "shot game=Whooshfish check=Press" "shot game=Whooshfish check=Boings"
./go.sh "shot game=ZestyLoop check=Pausing" "shot game=ZestyLoop check=Late" "shot game=TickTrot check=Circle" "shot game=TickTrot check=Jumps" "shot game=TickTrot check=After"   # in <Game>.Test.cs
./go.sh "shot game=CrownSwap check=Flicks" "shot game=CrownSwap check=Rush" "shot game=Quartetto check=Quick"   # quick touches that come within one frame; swaps while everything falls
./go.sh "shot game=CrownSwap check=Stagewise" "shot game=CrownSwap check=Sound"   # how often each stage is won; does the board always settle with a move left? "set.from=4" starts at stage 4
./go.sh "shot game=Quartetto check=Tunes" "shot game=Quartetto sim=40 who=human,novice,poor,late,mash,cycle"   # the tiles of every tune; players with their own spread and habit
./go.sh "shot game=Bopalong check=Road" "shot game=Bopalong check=Quick" "shot game=Bopalong check=Cloud" "shot game=Bopalong check=Still" "shot game=Bopalong check=Chart" "shot game=Bopalong check=Songs" "shot game=Bopalong sim=40 who=good,human,novice,poor,idle,sweep"   # Chart: is something heard at every landing; Songs: every change of songs, also with files that are late, broken or missing; is every drum in reach of a thumb; quick slides, two thumbs and pauses; landings after a rescue; a thumb that never moves; players
./go.sh "shot game=ColourMatch check=Bodies" "shot game=ColourMatch check=Quick" "shot game=ColourMatch sim=30 who=good,human,novice,poor,random,scrub,same,idle"   # can every monster be done, and how often by luck; quick strokes; players
./go.sh "shot game=NightSwarm check=Fingers" "shot game=NightSwarm sim=20 who=good,human,novice,poor,random,circle,line,zigzag,idle"   # touches and changing hands, hits in the safe time; players
./go.sh "shot game=TankBrawl check=Line" "shot game=TankBrawl sim=20 who=good,human,novice,poor,random,spin,swipe,tap,idle"   # does the shell end where the dotted line does, tables, touches; players
./go.sh "shot game=SneakyLevel check=Rooms" "shot game=SneakyLevel sim=20 who=good,human,novice,poor,random,mash,beat,idle"   # can every room be done, how wide is the window of each trick, touches, the pause; players
./go.sh "shot game=Gridiron check=PlaysCheck" "shot game=Gridiron sim=20 who=good,human,novice,poor,random,tap,wiggle,idle"   # is somebody always free, does the badge keep its word, how fast must a thumb be, touches, the pause; players
./go.sh "shot game=HauntedKeep check=Keep" "shot game=HauntedKeep sim=20 who=good,human,novice,poor,random,circle,bed,idle"   # do the drawn circles tell the truth, how long each ghost takes to melt, touches, the pause; players
./go.sh "shot game=HillClimber check=Hills" "shot game=HillClimber sim=20 who=good,human,novice,poor,hold,pulse,random,idle"   # can every land be crossed, jumps, frame rates, touches, the pause; players
./go.sh "shot game=StuntBike check=Show" "shot game=StuntBike sim=20 who=good,human,novice,poor,hold,pulse,spin,random,idle"   # is the green band true, frame rates, turns, the pause; players
./go.sh "shot game=DriveOver check=Room" "shot game=DriveOver check=Sheets" "shot game=DriveOver sim=20 who=good,human,novice,poor,tips,hold,pulse,random,idle"   # time to cross, 300 layouts of every sheet (pencil and green), frame rates, touches, the pause; players
./go.sh "shot game=NeonWave check=Ways" "shot game=NeonWave check=Trail" "shot game=NeonWave sim=20 who=good,human,novice,poor,hold,pulse,random,idle"   # is there always a way, frame rates, touches, the pause; players
./go.sh "shot game=BeatCube check=Track" "shot game=BeatCube check=Taps_" "shot game=BeatCube check=Chart" "shot game=BeatCube w=375 h=553 check=Sight" "shot game=BeatCube song=1 sim=24 who=good,human,novice,poor cap=1800 wall=60"   # how early or late a tap may be, frame rates, the pause; players
./go.sh "shot game=BurgerStack check=Kitchen" "shot game=BurgerStack check=Plates" "shot game=BurgerStack sim=20 who=good,human,novice,poor,aim,pulse,random,idle"   # time and room on every page, one mistake costs one plate, frame rates, the pause; players
./go.sh "shot game=BrickBlitz check=Glass" "shot game=BrickBlitz check=Thumbs" "shot game=BrickBlitz w=640 h=800 check=Last" "shot game=BrickBlitz sim=16 who=good,human,novice,poor,still,sweep,random,idle"   # time for each window, a change of thumbs, time under the lowest row, glass still falling when the last ball is lost, frame rates, the pause; players
./go.sh "shot game=PinPull w=412 h=892 check=Foundry" "shot game=PinPull w=640 h=800 check=Foundry" "shot game=PinPull check=Heads" "shot game=PinPull check=Late" "shot game=PinPull check=Same" "shot game=PinPull sim=16 who=good,human,novice,poor,random,spray,pulse,idle"   # every plate at both heights, taps all over every head and shank, a pour that ends after the clock, frame rates, players
./go.sh "shot game=IdleMine check=Shaft" "shot game=IdleMine check=Thumbs" "shot game=IdleMine w=640 h=800 check=Fair" "shot game=IdleMine sim=16 who=good,human,novice,poor,still,sweep,random,idle"   # demo runs, room beside the rocks, a change of thumbs, what a still thumb brings, frame rates, the pause; players
# "hz=30" plays the simulated runs at 30 frames a second. "pause=5" pauses and resumes a picture run after 5 s.
# A game plays these itself: `Game.Plays`. "set.from=94" starts Clatterline 94 s into a run, to look at the finale.
./do.sh "shot game=ChopHop mode=play seed=11 secs=25 all=1 over=1 tap=0.2 out=mash"               # pictures of a careless run
```

Preview clip, from the repository's root:

```
./do.sh "shot game=NoodlePup mode=preview secs=20 all=1 ss=2 sound=1 out=clip-noodlepup"
npx --no-install vite-node unity-games/tools/mix.ts -- C:/Dev/SwipeAndPlay-unity/Shots/clip-noodlepup
npx --no-install vite-node unity-games/tools/clip.ts -- noodlepup C:/Dev/SwipeAndPlay-unity/Shots/clip-noodlepup
npm run catalog
```

`--from 11` after the folder picks the seconds yourself instead of the liveliest ones. The clips in the catalog: Glowcoil from 11,
Slippy Derby from 12.9, Chop Hop from 10.6, Noodle Pup the liveliest, Skydip from 5.5, Octogoal from 9.4, Rope Troop from 2.6,
Snowplop from 5.3, Topple Train from 8.5, Clatterline from 10.2, Snug Pot from 2.5, Whooshfish from 5.2, Zesty Loop from 7.2, Tick Trot from 5.5,
Dakar Rapide from 16.9 (24 s take), Hill Climber from 9.7, Stunt Bike from 8.6, Drive Over from 7.6, Neon Wave from 10.6, Burger Stack from 6.4, Brick Blitz from 9, Pin Pull from 7, Idle Mine from 12, Swing Hook from 12.8, Paint Grab from 9, Army Merge from 5.6, Hop Road from 7.8, Stack Tower from 3.4, Helix Fall from 12.9, Shelf Sort from 0.6, Sky Runner from 4.2, Snow Outpost from 2.6, Sunny Farm from 9.6, Fruit Drop from 1.9, Traffic Rush from 1.2, Double Up from 0, Brain Bits from 0.9, Quiz Duel from 2, Pour Sort from 8.5, Mahjong Match from 8.9, Patience from 5.4, Word Wheel from 1.3, Five Letters from 6.3, Number Place from 7.8, Tile Trio from 0, Clean & Shine from 0.5, Block Drop from 0.2, Spice Spill from 34.5 (`secs=52`: the plate between two trays), Quartetto from 62, Beat Cube from 10.6 (`set.from=4 set.beat=124`, `song=1`) and Bopalong from 41.5 (longer takes with the song, `secs=76` and `secs=54`: the flight from one song into the next).

The clips have the run's own sound. A preview is silent in the game, so with `sound=1` the harness writes down what the game would
have told the page (`sound.json`: which sound, when, how loud) beside the samples themselves. `mix.ts` does with them what
`shell.js` does with WebAudio, limiter included (with `song=1` the game plays its recorded song, and `mix.ts` takes it from `Shell/songs`): when the sound part of `shell.js` changes, change `mix.ts` too. `clip.ts` brings
every clip to -16 LUFS with true peaks under -1 dB, and searches for the best picture quality that fits the size budget.

## Checking a build on a PC without Playwright's own browser

`npm run sap:check` needs Playwright's Chromium. Microsoft Edge works too: start it with `channel: 'msedge'` and the flags
`--disable-site-isolation-trials --disable-features=IsolateSandboxedIframes,IsolateOrigins,site-per-process`; without the flags Edge
gives the game's frame the wrong size (157 px wide instead of 412) and every game looks broken.

## Touches: up is up

The page sends y counted up from the bottom of the screen (`shell.js`), the Hud and most drawing code count it down from the top.
Gridiron Drive and Haunted Keep once mixed the two, and no simulated run noticed, because their tests handed the drawn numbers straight
to the rules. So:

- A simulated thumb touches with `Thumb(...)` or `Tap(...)` in `Game.cs`, at a place of the picture; `Seen(world)` gives the place of a
  thing the camera shows. `Send` is only for pause and resume.
- Sounds are made while the player already plays: `Synth` works 12 ms a frame, so a long loop yields null when `Synth.Late` says so, and a tone used by many notes is made once into a table. Check with `tools/start.ts`.
- A game that aims at something on the screen, or moves something up and down, gets a check in `tools/touch.ts`, run on the finished build:

```
npx --no-install vite-node unity-games/tools/touch.ts -- apps/games/public hauntedkeep 375x553
```

Haunted Keep can take six minutes: its cards only come after a night that was survived. The older games' tests still use `Send`.

Three things every game gets from `Game.cs`, so that nobody works them out again:

- **From the world to the glass and back.** `Seen(world)` gives the place of the picture, `OnPlane(seen)` the place in the world, `PerUnit` the pixels of one unit in a game that is 10 units wide. Never write 41.2: on a screen wider than .72 the camera shows more than the 10 units.
- **A change of thumbs.** The page numbers the fingers, and a second one stays the second after the first is lifted. A slide game says `AnyThumb => true` and then sees one thumb, whichever it is.
- **`TouchedYet`.** Also true when the first touch was the one that ended a pause; a flag of the game's own that is set on `Down` misses that one.

## How a build fits the platform

- **Size.** `code.bin` and `data.bin` are gzip files that `shell.js` unpacks with the browser's own `DecompressionStream`, because
  the game origin does not compress unknown file types. It needs Safari 16.4, Chrome 91 or newer (so does Unity's WebAssembly 2023).
  The live site also has both a quarter smaller (brotli, under `/packed/`): `npm run deploy` makes them (`scripts/packed.mjs`, about a
  minute for a new game) and names them in the page once the live site sends them right. When one does not come right on a phone,
  `shell.js` takes the gzip file. Nothing to do when a game is packed; the builds in the repository stay as they are.
- **Policy.** No inline script, no eval, no worker, no storage, no request to another site.
- **Input.** `shell.js` listens on a layer over the canvas with passive listeners, so Unity never takes the browser's swipe. Chop Hop
  and Rope Troop are played with taps, Skydip, Topple Train and Whooshfish with a hold (swipe mode); the others use drags (`needsVerticalInput: true`). In swipe mode
  the app may take a touch away once the thumb drifts. `shell.js` passes that on as a release that is not a tap: Skydip's penguin stops
  turning where it is, and pressing again goes on from there.
- **Slow connections.** The feed gives a page 10 seconds to say ready. When loading takes longer than 5, `shell.js` says it before Unity
  is there: the card keeps its clip (or the page's loading bar, after Play) and the game starts by itself once it has arrived.
  It also says that its files are still coming (the event `files`, `{coming: true}`, later `false`): until then the feed loads no
  other game beside this one, which would halve the line. The recorded instruments and the music wait for the same moment,
  also when Play was tapped before: beside the game's own files they made it come later. A song (`song`, `songs`) does not wait: the game gives it 4 seconds.
- **Holding still.** On `sap:pause`, and after loading until its turn, the frame loop is stopped, not just the game's clock.
- **Going on.** After `sap:resume` a run waits for a touch, 2.5 s at most (`Core/Game.cs`); its sound loops are silent and its messages hidden until
  then. A game in which a tap, a hold or a lift is a move says with `OnlyBack` for how many seconds that touch only means "go on"; a finger that
  stays longer plays on as a hold. In Zesty Loop the blade stays up when the touch comes over a bump (`TouchedBack`).
- **Slow phones.** `Quality` in `Gfx.cs` lowers the drawing size, then the edge smoothing, then the shadows when frames take too long. A
  step that does not make the frames at least 7% faster is taken back and no more follow; a steady 30 frames a second (a battery saver)
  does not count as slow.

## Changed from the designs

- **Skydip.** The spin is slower (420 degrees a second) and eases onto the line in the last 30 degrees. Swirl globes, from the third on, let the
  penguin out at another angle, so no fixed length of hold works all the way down. The first two flops cost nothing. Scores are ten times higher.
  After a flop the penguin leaves as fast as after a clean dive, because the next globe hangs at the distance for that.
- **Octogoal.** The arms start slower, a nearly straight swipe flies straight, the first two kicks cost no ball, ten points a goal. The keeper
  sits in a bucket, and the score is on the board behind the goal. Its two longest arms reach the top corners, and it holds its arms where
  the last three kicks went (and in the four corners), so one stroke repeated does not win. A way through always stays open for half a second
  or more. A stroke counts from when the finger moves towards
  the goal (a thumb that drifts or pulls back first loses nothing), and one that has begun may be finished after the clock runs out. A swipe that is
  over before the next ball is there does nothing.
- **Rope Troop.** The camera stands much further round (62 degrees): from the front the depth of the rope could not be read. A jump lasts 42%
  of a turn, not half; the first three trips cost nobody; who tripped comes back before a new animal does. A tap while the
  rope lies on the ground does nothing. The camera steps back as more animals rest in front.

- **Snowplop.** Things stuck to the ball are worth more the bigger they are (3 to 15 points) plus a bonus for a row, without the design's limit of
  40: with the limit every good run ended on the same score.
- **Topple Train.** The track winds over an endless table instead of going round. Nobody can fall off before the first station, and losing one
  animal steadies the others for a moment. Letting go slows the clock of a tipping tower, the less the faster the bend was taken: 10 to 20 % too fast is
  saved by a quick release, 35 % seldom, 60 % never. When every release saved it, not looking at the rail scored more than braking ahead.
- **Clatterline.** The line only runs forward, and a domino turns at most 30 degrees from the last. Every book or mug that is bumped makes the falling
  wave faster for good, and so does running back along the same book: without that, swaying or shaking blindly reached the finale. The first ten seconds forgive one catch, and the wave waits up to
  seven seconds for the first touch.
- **Snug Pot.** The clay gives way at a limited speed, so a pot is shaped and not swiped. A finished part turns green and stays. The lines
  beside the clay are as high as the clay and grow with it up to the wanted rim, so the line next to the finger is the one that counts. The clay
  follows the finger equally in both directions: when it went more gladly the right way, shaking without looking finished every pot. After three wide
  turns to and fro within 4 s a part is only done once the finger rests on it for .5 s or is lifted; a rest for everybody would cost people with a
  normal reaction time an eighth to a quarter of their score. The candle also burns
  while an animal moves in, and faster when nobody touches the clay.
- **Whooshfish.** The foam rises more slowly than designed and speeds up evenly, a sting costs half a second (a press during it counts when it is over), and every biscuit lid has a small hole
  beside it for those who cannot break it.
- **Zesty Loop.** After a bump the blade stays off until the finger has been lifted, at most .8 s, so that one mistake costs one slice.
  It runs in drag mode although it only needs a hold: holds last many seconds, and in swipe mode the feed takes a thumb that drifts.
  The thread holds .72 s at first and .46 s at the tenth fruit. The top of the tower stays at one height on the screen; the balcony sinks.
  Golden skin has moving stripes, because plain gold looked like peeled flesh.
- **Tick Trot.** The circle where a leap would come down is always shown, also before the leap. All toys ahead trot at one speed, which makes the circle
  honest. A leap keeps the kindness the circle showed at the lift. During the first three leaps a lift counts only when there is a back under the circle. A block costs a duck or a frog part of its spring.

## The remakes

- **Crown Swap.** The board stands a little left, so that the Skip tab covers no sweet, and runs in real time: whatever lies still can be swapped while
  the rest falls, and a swipe on something that falls waits for it. Everything on the board falls, the cream too, so there are never holes. Nothing
  moves by itself, so there is no wait after a pause (`WaitsBack`). A run without moves never ends. Points count like in the old game (10 for a sweet,
  20 for ice and cream, 100 for a move left over), times the chain up to 4: the old game's best simulated player made 14,000 to 19,300 in a run; here a
  beginner makes about 14,500 and a good player 26,500.

## A song on the audio clock

Games played to the beat (Quartetto, Bopalong) place everything on `Snd.Song`, the time of the song that is heard at this moment. `shell.js` works it out from the
AudioContext's own time less `outputLatency`, smoothed, and lets it run on without sound. `Snd.At` plans a note ahead; it is heard when `Snd.Song` shows its
time. Every touch comes with its age (`Bridge.Event.age`), so a frame that is late does not make the player late. A second finger comes as the events 20 to 23.
A pause cuts what is planned (`Halted`), and `GoesOn` starts the tune 1.6 s earlier. Measured in Edge on 2026-12-26, before and after a pause: a note leaves
the page 11 ms after its time (middle value; mostly 5 to 15), and the tile is on the line where it should be, mostly within 10 ms. Builds made before this keep their own `shell.js`. Hand notes over `Snd.Ahead` before their time, never a fixed third of a second: on slow headphones or a television the way to the ear is longer than that, and late notes are dropped.

- **Quartetto.** The tunes are old (Beethoven, Tchaikovsky, Mozart, Pachelbel, Offenbach, Grieg), written down note by note in `Quartetto.Music.cs` and played by our own synth.
  Every tile is a note of the melody. Difficulty comes as more tiles first, then more speed. The first tune cannot be lost by somebody who plays along. How
  late a touch may come starts at 220 ms and shrinks to 130; the player's own habit is learnt (at most 90 ms).

- **Bopalong.** An endless row of sung songs (`Bopalong.Songs.cs`), no tune of the synth's any more. `Choose` finds the best way through what one hears: sung words first, then kicks, then whatever is clearly
  heard, never closer than the level allows and never where nothing sounds. A long sung note is a spring or a glide of the same length, quick words are low quick hops, a loud kick a high bounce. The road goes right
  when the voice goes up, wide in a chorus, and forks where a chorus begins; it climbs through a build and falls at the drop. The last drum of a song throws the ball through a ring onto the first beat of the next.
  The ball is judged where it is seen at the moment it lands. After the seventh song it goes round again from the second, harder.

- **Colour Match.** A monster is painted backwards from one colour, one piece at a time, so it can always be done with the splashes it gets, also in the colour of its ears (double points). A short look ahead takes splashes away again where fewer do. The body is one square: its shader measures the distance to cells of another colour. A finished monster gives time back, a failed one costs 3 s, and what it gives shrinks, so every run ends.

- **Night Swarm.** The edge of the lantern's light is how far the sparks reach. Creatures come from just outside a fixed frame, so every phone has the same game, and more often on the side one walks to, so walking in circles does not help. Gifts are flowers in the grass; time almost stands still until one is taken (2.6 s at most). Each night the swarm has 1.95 times the strength, so every run ends.

- **Tank Brawl.** The dotted line and the flying shell use the same sum (Cast), so what is shown is what counts, bounces too. The barrel helps by up to nine degrees when that meets a tank. Tables are eight half layouts, mirrored; tanks are only laid on squares that can be reached. A table that takes longer than 22 s gets another tank, and the others get quicker with every table, so every run ends.

- **Sneaky Level.** The puppet walks by itself, a tap jumps. Pins, a cart and a cardboard door need a jump; a duck under a lamp must be walked into, a spring stepped on; the real door may run off once. A room keeps its size and only runs faster (Pace), so every room can be done and every run ends. A trick pays once, also after a fall.

- **Gridiron Drive.** Routes and guards are worked out before each play (Routes), so the badge, the throw and the catch all ask the same sum (Free). A defender dives at where the runner is heading and cannot change his mind; running across costs speed, so weaving is caught from behind. A play costs a try, the yellow line and a touchdown give one back. Later drives only run faster (Pace), so every run ends.

- **Haunted Keep.** The light and the king each have a circle: where the two touch he wakes within a second, so the light cannot be left on guard. Out of the light a ghost grows whole again. The red pumpkin only comes if it is lit. A morning offers two gifts of six (none if nobody chooses); nights get faster and tougher without end, gifts have a limit, so every run ends.
- **Hill Climber.** The jeep is a body on two springy wheels, stepped 240 times a second whatever the frame rate. Time empties the tank, never the thumb: smooth landings, flips, cans and flags fill it, a crash costs a third. Holding in the air turns the jeep over backwards, letting go levels it for the ground ahead, so holding blindly crashes at nearly every ramp. The ground is a line of knots; the steepest hill of each land can be climbed from a standstill, and `check=Hills` crosses every land to prove it. The drawn wheels ride up by as much as the springs give.
- **Stunt Bike.** The green band is worked out, not written down: `Make` tries every speed and keeps those that come down on the slope. Turns are counted against the flight path, not against the ground: the bike dips its nose by itself, and counting that made front flips too easy and backflips too hard. Hitting the front wall of the slope is a crash even though the place is right. The middle of a slide is where the thumb rested before it, not where it is at the lip: people begin the slide early. Levelling fades out with the size of the slide instead of stopping at the first pixel. The show ends after three crashes or thirty jumps.
- **Drive Over.** Every machine is open for as long as a truck needs from a standstill plus a spare that shrinks with the sheet; `check=Room` says how much is left. The gauge before it is green only while there is still time to cross from where the truck is, orange when it is open but too late, red until the next opening. The words on the screen follow the same sum, and LET GO TO STOP stays until the truck stands: the player `tips` does just what they say and must lose nothing on the first sheet (`check=Room` plays 40). After a crash the machine waits, open, for a new touch. The pencil lasts as long as a good driver needs for just these machines (`Drive`) and a spare. The look is lines, not models: `Draft` collects them, the shader keeps them equally wide on every screen and draws them up to where the pencil is.
- **Neon Wave.** The way is laid piece by piece from the seed and there is no model at all, only ribbons and curtains that add light. `check=Ways` follows every zigzag there could be through sixty zones of each kind and says how much choice the tightest place leaves; it must never be nothing. The hole of a shutter goes by the game's own clock, so a pause stops it too.
- **A recorded song** (Quartetto). `"song"` in `Shell/<Game>.json` names the file; `pack.mjs` and `share.mjs` put it under `/assets/` with a hashed name. `shell.js` fetches it when a run begins: never for a preview, not with the sound off, not with the phone's data saver on. The game asks `Snd.Track` (0 none, 1 on its way, 2 ready), waits a few seconds at most, and starts it with `Snd.PlayTrack(at, from, volume)`; after `Snd.Cut` (a pause) it starts it again. The page joins it from inside if the sound wakes up late. Without it the game plays its own band as before. The song must have an exact tempo. `check=Sung` compares runs with and without it; `npx --no-install vite-node unity-games/tools/song.ts -- apps/games/public quartetto 100 0.1` listens to the finished build.
- **A list of songs** (Bopalong, Beat Cube). `"songs"` in `Shell/<Game>.json` names the files. `Snd.Want(i)` fetches one (Bopalong asks for the next from the middle of the present one), `Snd.State(i)` says how it stands (3: it did not come), `Snd.AddSong(i, at, from, volume)` puts it on the clock beside what already plays, `Snd.EndSong(at, fade)` lets the last one added fade. Only the song that plays and the next one stay unpacked (about 9 MB each). If the next one is late, the last 16 bars come once more; if it does not come, another one does; without sound the road goes on in silence. `tools/song-charts.mjs` turns the lists beside the songs into `<Game>.Songs.cs` and measures at every quarter beat how much new sound begins; `Core/Sung.cs` reads them. `npx --no-install vite-node unity-games/tools/songs.ts -- apps/games/public bopalong` plays the finished build in Edge and listens: the time in every song, the changes, a pause before a change, late, missing and broken files (`tools/songs-ways.json` holds the road, from `check=Script`: print it again when the road changes).
- **Beat Cube.** An endless journey: seven songs, each with its own place, then round again, harder and in other colours. The cube's place is the song's own time (`Snd.Song`) and nothing else. `Choose` picks the quarter beats that ask for a jump: only where something is heard, never closer than a jump lasts, as dense as the part and the level ask. `Spoken` picks the sung words one runs over. `check=Chart` lists all of that song by song, `check=Track` taps every note of two rounds early and late (60 ms early is always safe; the triple point of the second round forgives 54 ms), `check=Songs` plays the ways a song can come late or not at all, `check=Sight` looks at every place (run it at every size). `set.from=4 set.beat=64` starts in the fourth place at beat 64; set both back to 0 afterwards. The places are in `BeatCube.Places.cs` and `.Places2.cs`: `K`, `S` and `Vo` are the kick, the snare and the voice at this moment. `Path` bends the way (falls, climbs, waves) in the picture only; `Seam` cuts one poster off along a torn line or a circle, and both are printed. 
- **Burger Stack.** Everything on the page is card that `Paper` cuts at the start: an outline, a colour, a print, one sheet glued on the next. An animal is three meshes (body, head, jaw) round one pin. `check=Kitchen` says how long each page takes at best, how long one waits for the wanted layer and how many milliseconds a tap may be off.
- **Brick Blitz.** The only lamp is the ball. The shader works out the wall behind each pane, moves it by the cut edges and tints it, so the glass bends the brass lines without a second camera; each ball throws the colour of a pane on the wall on the far side. The bar glows by itself: clear glass vanished in front of a bright wall. `check=Glass` says how long each window takes.
- **Pin Pull.** Up to 90 round drops push each other apart 120 times a second. They are painted as soft dots on a small texture, one channel each for gold, lava, water and stone; the shader draws an edge where a channel is dense enough and lights it by its slope, so the drops look like one liquid. The steel, the pins and the cast pieces are distances in the same shader. A plate is one line in `SHOP` with one way to solve it; `check=Foundry` tries that way at three speeds and 24 orders by luck.
- **Idle Mine.** The whole earth is one shader: six layers, each with its own strokes (waves, dots, bricks, slate, columns, cross strokes), whose width makes the shade. What has been dug is a strip of 112 x 256 bytes that is used round and round; the shaft and the crew's galleries are painted into it with soft circles, so they join by themselves. Low light draws the strokes together from the edges. `check=Shaft` plays six demo runs, looks for the narrowest place beside the rocks in 20 mines, and compares frame rates.
- **Spice Spill.** Everything but the chalk letters is drawn by one shader: slate, wood, brush, plate and every grain. The brush runs after the thumb and feels its speed over a moment (`FOLLOW`, `QUICKER`, `SLOWER` in `SpiceRules.cs`), because phones report touches unevenly and the speed decides what is carried: slow takes saffron, firm takes all, a flick throws pepper and slips over the rest. `SpiceSweeper.cs` holds the simulated hands; `check=Sort` and `check=Aim` measure sorting and where the brush lies.
- **Foil Fiesta.** `FoilRules.cs`: balloons on a ribbon, one tap pops one, the ribbon snaps shut and equal neighbours burst, link by link. Foil, street and crowd are one shader. `check=Aim` touches every balloon; `FoilHand` holds the simulated hands.
- **Snake Arena.** `SnakeRules.cs` began as an exact port of the old game (`tools/port-group8.ts`), the changes are listed at its top. The floor is a mosaic worked out per point, so it can lose its stones from the edge. A thumb that lands turns the snake that way; one that lands in the lowest third is a stick and does not. `check=Aim`, `check=Dash`, `check=Shows` (finds a good run for the preview).
- **Hoop Flick.** `HoopRules.cs`, the same way. The court is twelve boxes worked out per point with one sun, so shadows cost no shadow map. The flick is timed with the device's own clock, never with the game's (slow motion and slow phones would make it stronger).
- **Swing Hook.** `SwingRules.cs` is an exact port of the old game (`tools/port-group9.ts`), `SwingRun.cs` the endless flight laid from its parts. Six sheets of a woodblock print, all flat shapes in one shader. `set.from` starts further on (stays set: reset it).
- **Paint Grab.** `PaintRules.cs` and `PaintRun.cs`, the same way. The paint is one picture of the owners, filtered in the shader, so land costs no meshes. A tap turns the tin towards it, a thumb low on the glass is a stick. `check=Steer`.
- **Army Merge.** `ArmyRules.cs` and `ArmyRun.cs`, the same way. A vase painting: every figure is drawn by the shader, no models; the key-pattern border is the front line and moves with the battle. A finger picks a fighter by his body (`BodyAt`), and he is put down by the way the finger has moved (`DropAt`). `check=Hands`, `check=Drags`.
- **Hop Road.** `HopRules.cs` is the old game's rules made exact (`tools/port-group10.ts`), `HopRun.cs` what is new: spare lives, fish, non-stop runs. `HopPlan.cs` looks ahead for the preview and the simulated hands. Coloured chalk on asphalt, every drawing by one shader. `check=Hands`; `set.at` starts further on, `set.safe` keeps the cat alive.
- **Stack Tower.** `StackRules.cs`, the same way. Stones cut from marble, malachite, lapis and onyx, worked out per point; the clouds are a variant of the shader (`CLOUDS`). A tap counts from the moment the finger landed, not from the next picture. `check=Taps`.
- **Helix Fall.** `HelixRules.cs`, the same way. Leaves and petals are grown in `HelixFall.Look.cs`; the garden is discs of light in the shader (`GARDEN`), and the drop shows the same garden upside down. The drop's size is its water. `check=Drags`.
- **Shelf Sort.** `ShelfRules.cs` is the old game's rules made exact (`tools/port-group11.ts`) and what is new: one evening for all walls, the kind asked for. Bottles are one shader: twelve outlines, glass, liquid, label. The sun in the strip on the right is the clock. `check=Drags`; `set.at` starts at a later wall.
- **Sky Runner** (`runner`). `SkyRules.cs`, the same way. Scenes are built in time, not in metres, so each can be done at any speed. A silent film coloured by hand: canvas (`BACK`), cloud boards (`SET`), the acrobat (`FIG`), grain and iris (`OVER`). `check=Taps`; `set.from` starts so many seconds on.
- **Snow Outpost.** `SnowRules.cs`, the same way. Seen through a heat camera: the shader works out a temperature per point, `Iron` turns it into colour; frost grows on the lens as the camp cools. `check=Taps` (also: no two targets lie on each other); `set.from` as above.
- **Sunny Farm.** `FarmRules.cs` is the old game's rules made exact (`tools/port-group12.ts`) and what is new: orders that differ, sweeps that pay more, one day of 100 s. The camera's angle and the depth of the plots follow the phone's height; a finger is turned back into a place on the ground (`Cell`). Two thumbs work separately, each with a sweep of its own. `check=Touches`; `set.from` starts so many seconds on.
- **Fruit Drop.** `FruitRules.cs`, the same way: a small physics of its own with fixed steps, golden fruit, three times the points for a fruit dropped straight onto its twin (only that starts a row; `who=blind` taps one spot and must stay below careful play). Fruit, jar, branch and orchard are one 2D shader in four variants. `check=Touches`; `set.from` as above.
- **Traffic Rush.** `TrafficRules.cs`, the same way, with the turbo, one spare bump, traffic that always leaves a gap and six cars on the road at the start. The road is straight for the rules; the shader bends everything by the square of the distance (`_TrBend`, `Bent` is the same for words and sparks). Five hours of the day, 720 m each. `check=Touches`; `set.from` as above.
- **Silent tests** (owner, 2026-12-29). Every browser starts with `--mute-audio`, Unity plays with `EditorUtility.audioMasterMute`. Record sound in the page or from files, never through the speakers.
- **The hand instead of words** (owner, 2026-12-29). A new game shows its move with `Teach.Tap`, `Teach.Hold` or `Teach.Drag`, called in `Draw` for as long as the player has not made it once: on the real thing, where a thumb goes, and the real thing moves along (`Teach.At`, `Teach.Down`). Colours: `Teach.skin`, `edge`, `ring`. The hand is a sign of the letter sheet, so run `art game=X` first.
- **No `CreatePrimitive`.** It wants a collider that a web build has not got, and the console says so at every start. `Shapes.Cube`, `Shapes.Rod` and `Shapes.Ball` are the same shapes.
- **One count, compiled once.** Every new shader for instanced quads says `#pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap`. Without the fixed count Unity compiles the whole shader again each time more things are drawn together (2, 32, 64, 96 ...), in the middle of play. The number 125 also fits the small buffers of phones. Everything must be drawn in the first frame at the latest, so that it is compiled before "ready"; `Fx` draws one empty quad for that.
- **Long shaders.** What is called three times stands in the shader three times, loops are written out. Arrow Hero's had 409,569 characters and took a computer up to 18 s, again and again (2026-12-28: ready after 35.6 s; now 3.1 s). Ask for the costly function once, choose first which figure is near, and split into a few variants (`multi_compile_local_fragment`, one material each) where the drawing order allows it.
- **`tools/firststart.ts`** measures the very first start with an empty Edge profile: ready, longest stop, which shaders are compiled when. Run it on every new game: no shader "again", none during play.
- **Whole numbers in shaders.** On the web a whole number given back by a function, or read from a constant list, came out as 0 (Edge, 2026-12-28; the editor is right). Give back colours or use decimals, and look at the built game in Edge.
- **Never choose a whole number in a shader** (`int n = a ? 2 : 6`, also hidden: a constant that a function turns into an index). The compiler packs it into a decimal of 1e-45 and the graphics chip makes 0 of it, so the loop never runs. The editor and most checks show nothing: Sky Runner had no ground in Edge and Safari (2026-12-29). Use a decimal and `if (k > n) break;`. After every build run `tools/shaders.ts`: it reads the shaders the game really hands over, in normal Edge, and leaves two pictures to look at.
- **Letters.** A game with `public static Pen Letters()` in its art class gets its own lettering from `Editor/Strokes.cs`: our own letter paths, drawn with that game's pen (weight, thin strokes, width, slant, serifs, shaky hand). No font file and no licence. Without it a game has Bowlby One SC.

## Sources and licences

- Letters: Bowlby One SC, SIL Open Font License 1.1 (`Assets/Fonts/BowlbyOneSC-OFL.txt`), the same family the app ships.
- Everything else (models, shaders, sounds, music, levels) was written for these games.
- Unity packages: Universal RP and its dependencies, from Unity's own registry.

After `pack.mjs`, always run `node unity-games/Shell/share.mjs` from the repository’s root: the games built together are one Unity project, so their code and framework go once to `apps/games/public/assets/` under a hashed name, and every build gets today’s `shell.js`. Delete the older `unity-*` files there only once no live build names them.

**Quiz Duel's questions** stand in `Assets/Games/QuizDuel/bank.txt`, one a line. `node unity-games/quiz-bank.mjs [file]` checks them (six subjects, plain letters, four different answers, lengths) and writes `DuelBank.cs`; never edit that file by hand. Afterwards run `shot game=QuizDuel check=Touches` (does every text fit) and build every game that shares its code file again: the questions are in the code.

**Patience's deals** stand in `Assets/Games/Patience/Deals.cs`: 1920 deals that a steady player opens within 40 actions, found and played through beforehand, each shown in 8 looks. The game never searches. After a change of `PatienceRules.cs` they must be proven again.

**Names Unity calls by itself** (`Start`, `Update`, `Reset` ...) must not be used for a function with parameters: the editor plays such a game, the web build never starts. `Builder.cs` refuses it.

**Real touches on Brain Bits** (`tools/touch.ts`): no answer counts in the first 0.25 s of a new question, so the check waits 0.3 s after it sees the keys. Without that wait it reported a dead key on small screens only, where its pictures are quickest.
