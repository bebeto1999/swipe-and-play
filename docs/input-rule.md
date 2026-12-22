# The input rule: no vertical swipe in games

> **2026-12-22, the rule restated as two modes** (the owner's report: "when you are playing some games that have a drag up or down move the game will start swiping"). The rule below stands for **swipe mode**, the default: taps, holds, sideways drags and tilt, and every vertical swipe is the feed's. A game played with drags that go up, down or anywhere is not bent to fit it any more: it runs in **drag mode** (`settings.feed.verticalInput` in an mMiner game, `SAP.ready({ needsVerticalInput: true })` in a build, `handleMode: true` in the catalog; "handle mode" below and in the code). While it plays the feed holds still, every touch is the game's, and the player moves on with the **Skip** tab on the card's right edge, at thumb height (a tap lands on the next card; in the top band for the first hours, moved the same day at the owner's word: "too high to reach"). Before Play, when paused and at game over the swipe is the feed's as everywhere. 36 games moved to drag mode that day (42 of 81 in all): every game whose play follows the finger. What changed with it: the edge handle on the right became the Skip button at the top right; SDK 1.1.0 sets `touch-action: none` on a drag game's page and reserves the top band only; the checker passes a game that declares drag mode and warns one that keeps vertical swipes without saying so. Where this page says "handle mode" or "the edge handle", read drag mode and the Skip button.

Every game in Swipe And Play, made in the engine or submitted to it, may use **tap**, **hold**, **horizontal drag** and **tilt**. It never uses a **vertical swipe** or a **vertical drag**. That gesture is the feed's, in every state, so one swipe works everywhere and the rule stays simple to teach. (Reels and the games inside Snapchat keep one swipe working the same way.)

## For creators (engine games)

You cannot break the rule by accident: a template only offers the four allowed inputs, and the editor shows nothing else. Design around them:

| Input | What the player does | Good for |
|---|---|---|
| tap | a quick touch | jump, shoot, hit the beat |
| hold | a touch kept down (start and end) | charge, float, brake |
| horizontal drag | a finger moved sideways (start, moves with `dx` and `total`, end) | aim, steer, flick |
| tilt | the phone leaning (x and y in -1..1) | nudge, balance |

The text templates (v1.2 step 2: Quiz and Choice story) are tap only: a tap on an answer or a choice, nothing else; their pages never scroll inside the game.

The template variants (v1.2 step 3, the editor's "How it plays") stay inside the same four inputs:

| Variant | What the thumb does |
|---|---|
| Runner: Jump (the default) | tap to jump, hold to jump higher, as before |
| Runner: Jump and duck | a tap on the **lower half** of the screen ducks for a moment (a hold there keeps the runner down until the finger lifts); the top half still jumps. Never a swipe down: that is the feed's, and a hold only starts after 350 ms, too late to duck, so the duck is a tap by where it lands |
| Runner: Double jump | a second tap in the air jumps again, once per jump |
| Tap Timing: 2 or 3 lanes | tap the lane the note rides in (the lane nearest the finger, by height); a tap in another lane is a stray tap |
| Tap Timing: Hold notes | press on the beat and keep the finger down to the end of the long note; a tap on it, or letting go early, misses. The template lists `hold` among its inputs for these; a game without hold notes ignores a hold, as before |
| Flick: Moving goals, Wind | the same sideways drag and power meter; wind only ever pushes sideways, so it is answered by aiming against it, never by a vertical drag |

The level painter and the rule cards (v1.2 step 4, the editor's "Advanced: paint the level") add no input: a painted level places things the template already has (crates, gaps, coins, power-ups; notes and long notes on lanes) on its timeline, and a rule card changes the run (speed, time of day, sound style, a boss, a power-up, wind) when time, score, coins or a level reach a number. In the editor the painter's timeline scrolls sideways under a horizontal drag (the page's own pan, nothing prevented): never a vertical drag.

The preview as the editor (v1.2 step 5, `credit0`) adds no input to any game either. In the editor's Edit mode a tap on the live preview lands on a transparent layer of the editor's own page over the game frame (the game hears nothing; the editor asks the engine what is drawn there with `sap:hit`), and a vertical swipe on that layer is the page's scroll (no `touch-action`, nothing prevented). Play mode removes the layer, so the thumb plays the game exactly as in the feed. The level chips move by a long press then a SIDEWAYS drag; the chips are `touch-action: pan-y`, so a vertical swipe that starts on one is still the page's scroll, and before the long press a sideways move scrolls the chip row.

Draw it yourself (v1.2 step 6, `crdraw0`) adds no input to any game either: a drawing is a picture in a slot. In the editor the pixel tool's canvas is the one more `touch-action: none` in the app (beside the photo tool's frame and the edge handle): the canvas only, inside its modal sheet, so one finger draws in any direction there while the rest of the sheet keeps its own scroll (a vertical swipe off the canvas scrolls the sheet) and the feed is not on screen. A second finger is ignored; nothing calls `preventDefault`.

If a game idea needs an up-or-down gesture, turn it sideways (drag left/right instead of up/down) or make it a tap or a hold.

The editor (step 35, `/?create=1`) is generated from the template's manifest, so it shows exactly the template's inputs ("Players tap and hold. Never a vertical swipe: that one is the feed’s.") and has no control that could add another; a game made there carries no `handleMode` (the creator rules refuse it in the editor, in the game frame and on the server). `tests/e2e/create.spec.ts` swipes over an editor-made game in the feed: the browser keeps the gesture and the engine produces nothing.

## For developers (submitted and licensed games)

- The runtime never claims a vertical movement: the input layer listens passively, never calls `preventDefault`, sets `touch-action: pan-y pinch-zoom` on the canvas and emits nothing once a touch moves vertically. The feed, scrolling behind the game, keeps the gesture.
- A template manifest cannot list a vertical input (`@sap/templates` rejects it with a message that says why), so an engine game cannot need one.
- Submitted games are checked before they go live (`npm run sap:check`, step 40, `docs/sdk.md`): during a run the checker swipes up over the game with a real finger and tags the game handle mode (`handleMode: true`, a warning, never a failure) when the game calls `preventDefault` on a touch or pointer start or move, when the swipe does not move the feed (a `touch-action: none` canvas, for one), or when the drag changes the game against a still finger (runs on a fixed clock and seed, compared frame for frame; the still finger is taken away at the step where the browser took the swiping one, so holding to steer is not read as a drag).
- A build does the same as the engine (the reference build `apps/games/public/builds/pop-parade/pop-parade.js` is the example, on the SDK since step 40): passive pointer listeners, no `preventDefault`, `touch-action: pan-y pinch-zoom` on its canvas, a tap counted only when the finger lifts in place, so a vertical swipe becomes the browser's pan (`pointercancel`) and the feed's.
- **Licensed games cannot be changed.** They are not rejected: the checker tags them as needing vertical input (`handleMode: true` in the game JSON and the catalog index), they say `sap:ready { needsVerticalInput: true }` over the bridge, and the feed runs them in **handle mode** (step 13): while such a game plays the feed's scroller is locked (`overflow-y: hidden`, the one state in which a vertical swipe over a game does not move the feed), the swipe reaches the game's document untouched, and the player leaves with the slim white handle on the right edge (drag it up or down 48px, or tap its chevron), with Escape, or with the keyboard. A one-line hint says so the first time in a session. The two behaviours never mix inside one game. Engine games send `needsVerticalInput: false` unless their JSON carries `handleMode` (the catalog's `rope-drop` is such a stand-in, so handle mode can be felt and tested end to end; no template offers vertical input).

## Leaving a game (step 13)

The swipe stays the feed's during play, but leaving is deliberate: the snap is off while a game plays, so a drag shows the next card as a peek and holds the game still; lift the finger short of half a screen and the feed glides back and the game goes on, past it and the feed glides on to the next card. The card that was left keeps its game paused for five seconds ("Paused, swipe back to resume"): a swipe back within them resumes the same run, after them the card resets. `apps/web/src/feed/Feed.tsx` (`PLAY_EXIT_FRACTION`, `PEEK_PAUSE_PX`) and `GameCard.tsx` (`GRACE_MS`, `HANDLE_DRAG_PX`, `HINT_MS`) hold the numbers; `design.md` records them.

Since 2026-12-22 the feed claims no touch of its own: the Skip button is a plain tap (`touch-action: manipulation`), and the edge handle's `touch-action: none` strip is gone. Nothing anywhere calls `preventDefault` on a touch.

Where a game lands (step 14): the swipe lands on the next card, the skip. Escape and the edge handle stop the game in place under a Paused sticker (Resume, Play again, Next): Next or a second Escape pages on, Resume goes on with the same run. After game over (since v2.0 step 10+) the result has no buttons for it: a tap on the screen plays again, a swipe goes on, a double tap likes; the tap layer over the ended game is the feed's own document, so the vertical swipe stays the feed's there too. The player page also reports its touches to the feed (`sap:event finger {down}`, passive, nothing prevented) so that, where the browser has no `scrollend`, the feed never settles a swipe under a finger that rests mid-drag; a third-party game that does not send it still works, the feed then settles on its timer alone.

## Where the rule lives in the code

- `@sap/shared` `input-rule.ts`: `INPUT_KINDS`, `FORBIDDEN_INPUTS`, `INPUT_LABELS`, `INPUT_RULE` (the paragraph above), `isInputKind`, `isForbiddenInput`. The one source of truth.
- `@sap/templates` `manifest.ts`: `InputKindSchema` built from the same list.
- `@sap/engine` `rules.ts` re-exports the rule for the editor and the checker; `input.ts` and `player.ts` enforce it at runtime.
- Proof on a phone: `tests/e2e/input-rule.spec.ts` (game side and host side, same-origin and cross-origin); `apps/games/public/dev/scroll.html` lets you feel it by hand at `http://localhost:5174/dev/scroll.html`.
