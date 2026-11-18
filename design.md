# Design: Swipe And Play

The locked system. Every Hallmark run reads this first and pages share it. Change it on purpose; the file is the rule.
Locked 2026-11-17 in build step 3 (`hlmrk01`). Scope: HTML pages and app chrome (the feed shell, the creator editor, the landing page). Game canvases and template art are the engine's own and never read this file.

## System
- Genre: playful
- Shape of the first page: app screen (the feed shell: a top bar, one full-screen card at a time)
- Theme: Sticker (`references/themes/sticker.md`), colourway `sheet`. Squeeze was the fallback and was not needed.
- Axes: light/display-heavy/chromatic-magenta · posture: full-palette

## Tokens
`apps/web/src/styles/tokens.css` is the source of truth. The roles:
```css
:root {
  --color-paper: oklch(95.7% 0.013 82);  --color-paper-2: oklch(92.8% 0.021 79);  --color-paper-3: oklch(99.4% 0.007 89);
  --color-ink: oklch(21% 0.011 81);  --color-ink-2: oklch(30% 0.013 78);  --color-muted: oklch(50% 0.017 64);  --color-rule: oklch(89.7% 0.02 80);
  --color-accent: oklch(56% 0.225 2);  --color-accent-ink: oklch(99.5% 0.003 82);  --color-focus: oklch(56% 0.225 2);
  --color-accent-2: oklch(87.6% 0.179 119);  --color-white: oklch(99.5% 0.003 82);
  --font-display: "Bowlby One SC", "Arial Black", sans-serif;  --font-body: "Sofia Sans", ui-sans-serif, system-ui, sans-serif;  --font-outlier: "Sofia Sans", ui-sans-serif, system-ui, sans-serif;
  --radius-card: 18px;  --radius-pill: 999px;  --rule-hair: 1px;  --shadow-card: 5px 6px 0 var(--color-ink);
}
```
The spacing scale, the type scale (app ratio 1.2, no fluid heads), the easings and the durations are the scaffold's and live in `tokens.css`. Fonts are self-hosted from Fontsource (latin subsets) so the PWA keeps its faces offline.

## Material
- Warm off-white sheet, warm black ink. Pink is a fill that acts (primary, price, the one loud figure), lime is a fill that marks (tag, count, state), ink carries type. Never pink text on the paper.
- Raised surfaces (cards, fills, tags, the primary control) wear a white die-cut border, 4 to 6px, on a hard offset shadow; no blur, no gradient behind type, no texture. A raised surface may tilt between -6 and 6 degrees, never all one way; tables and inputs stay square.
- Display: Bowlby One SC 400 (capitals by design) for heads and the one figure a screen; never on labels, buttons or data. Body and everything else: Sofia Sans 400 / 600, labels 700 a step smaller, sentence case, untracked.
- Dividers: a 2px dashed `--color-rule`. Bands: paper-2, ink with paper type, or one lime field; two a screen at most.

## Controls
- Primary: pink fill, white 5px ring, `--shadow-card` · pill · 40px in app chrome (52px on the landing page and for the feed card's Play pill, the screen's one action, the width of the card), 44px hit target. Press pushes it onto `--shadow-press`. Nothing taller than 52px (gate 39b).
- Secondary: ghost pill, inset 2px ink border · same radius and height. Chips: pills with a 2px inset rule, the chosen one ink-filled.
- Inputs: 2px ink edge at `--radius-card`, focus by outline, 16px on phones.

## Motion
- Character: still. Hover lifts a clickable raised surface 2px and a degree; a press pushes it onto its shadow (`--dur-micro`, `--ease-out`). Nothing on scroll, no reveal on load; under reduced motion everything ends at once.

## Feed gestures (step 13)
- The vertical swipe is the feed's in every state; games get tap, hold, horizontal drag and tilt. The scroll is the browser's own (no touch handler, no `preventDefault`).
- In preview a swipe pages at the browser's snap (a flick of a quarter screen moves on). During play the snap is off and leaving is deliberate: the drag peeks the next card and holds the game still past `PEEK_PAUSE_PX` 8px; the rest position decides at `PLAY_EXIT_FRACTION` 0.5 of the stage height (half a screen: glide back and resume under it, glide on past it).
- A card left mid-run keeps its game paused for `GRACE_MS` 5 s under a dim (60% ink) and the cue sticker "Paused, swipe back to resume"; a swipe back resumes, after the grace the card resets.
- Handle mode (a game that needs vertical input): the scroller is locked while it plays; the edge handle is a white tab 44×52 on the right edge at mid-height with a chevron, `HANDLE_DRAG_PX` 48 up or down or a tap leaves; Escape leaves in both modes; the hint sticker shows once per session for `HINT_MS` 4 s. The handle's strip is the one `touch-action: none` in the app.
- The landing rule (step 14): leaving a game by any route ends in a known place. The swipe (and a feed key) during play lands on the next card: that is the skip. Escape and the edge handle stop the run in place: the dimmed game under the Paused sticker (a paper sticker like the result's: "Paused", the score so far as the one figure, Resume as the pink pill across the row, Play again and Next as ghosts beneath); the player chose to stop, not to skip. Next or a second Escape pages on and drops the run at once (no grace); Resume goes on with the same run; Play again restarts it. Next on the result after game over pages on the same way (Play again stays the primary there: the replay is the yes signal). One pink fill on screen in every state.
- The signals (step 14, perf ring until step 16): `play-start`, `replay`, and one `play-exit` per run with `reason` swipe | handle | escape | next | over, `secondsPlayed` (pauses excluded), `exitSecond`, `score?`, `swipeOutUnder5s` (left before the end, under 5 s, not replayed: the strong no) and `heldPast20s` (the key yes). The exit is written when the run is final: at game over; for a swipe when the grace runs out (a swipe back forgives it); for a stop in place when the paused run is dropped.
- Settling without `scrollend` (Safari): a quiet spell of `FEED_SETTLE_MS` 150 ms after the last scroll event, held while a finger is down (the feed's own touches, and the touches each game frame reports as `sap:event finger`), capped at `FEED_REST_MAX_MS` 2 s of rest.

## Welcome and Sign in (step 15)
- The first open is the welcome, built like a feed card on the sheet: a tilted (-1.5deg) paper sticker holding the tagline as the head (one sentence a line, Bowlby) and one Sofia line on what this is, then level beneath it the pink Play as guest pill across the column (52px, the screen's one action) and a ghost Sign in. No art, no figures, no quotes; about 30 words on screen. It shows until the visitor chooses Play as guest; `?welcome=1` and the wordmark (the About entry) bring it back; a game link skips it.
- Top bar, 56px on every screen: the wordmark on the left is a link to the welcome (a pink underline on hover); on the feed a compact ghost Sign in (40px) sits on the right (the welcome carries its own); the offline tag is a lime sticker stuck across the bar's lower edge under the right end, out of the flow, so the bar keeps one row and the stage never shrinks. Step 29 puts the Saved entry before Sign in (see below) and step 30 puts the Profile entry in Sign in's place (Sign in moved onto the profile; the welcome keeps its own), so the wordmark steps down to `--text-lg` under 24rem and to `--text-md` under 22rem (where the right end's gap closes to 4px): one row from 320px up.
- The Sign in sheet (a placeholder until accounts, step 24): a paper sticker tilted 1deg over the ink scrim (60%), a bottom sheet on phones and centred from 40rem: "Accounts arrive soon", what an account will keep (scores, likes, the games you make), what a guest leaves on the device (a random id, never a name or email), one ghost Back. Modal: the rest of the app inert, keys stop at it, Escape, the scrim and Back close it, the game under it holds still.
- The type scale gains `--text-4xl` (2.488rem, the ratio's next step) for the welcome head from 60rem.

## Mood and session (step 20)
- The one question after the welcome's Play as guest, for a new player (once, until answered; `?taste=1` and the welcome's "Change your moods" link bring it back): built like the welcome, a paper sticker tilted the other way (1.5deg) carrying the head "What’s your mood?" (Bowlby) and one Sofia line, then level beneath it the answers and the actions. The answers sit level, not on the sticker: a tilted surface makes its controls read taller than they are (gate 39b).
- Six mood chips (the Controls' chips: 44px pills with the 2px inset ink rule, the picked ones ink-filled with paper type), up to three: the rest turn `aria-disabled` and fade; then "How long have you got?" (a Sofia 700 label a step smaller) over a native select (the input rule: a 2px ink edge at the card radius, 48px, 16px type; Not sure, A couple of minutes, About ten minutes, Longer); then the pink "Start playing" across the column (52px, the screen's one action) and "Skip" under it as an underlined text link (a pink underline on hover). About 40 words; one screen on a 375×667 phone, nothing to scroll; no Sign in in the bar during onboarding.
- Behind the scenes, never a browse menu: the picks deal the feed's first cards; the card shows a game's moods as its lime tags (the labels: Chill, Quick reflexes, Aim, Rhythm, Brainy, Silly).

## The grid (step 18)
- The control arm of the swipe-versus-grid test, a portal-style home over the same games in the same order: under the top bar, the head "Pick a game" (Bowlby) and one Sofia line, then tiles in a grid (two columns on a phone, three from 40rem, four from 60rem, five from 80rem). A tile is a paper sticker: a 4px white die-cut on `--shadow-card`, tilted 1 degree, alternately one way and the other; the poster across its top (3:4, cover), the title (Sofia 700) and "by <creator>" (muted 600) beneath. The whole tile is the link; hover lifts it 2px and levels it, a press pushes it onto its shadow. No pink on the grid: nothing on it is the screen's one action.
- A tile opens the game over the grid: a 56px bar under the top bar (paper, the dashed rule) with a ghost "Back to the grid" pill and a chevron, then the feed's own card filling the rest (preview, the pink Play pill, the result and Paused stickers; the card offers no Next there, the bar is the way back). Escape and the browser's Back go back too; the grid keeps its scroll position behind the game.
- `/?results=1` is a tool page (the test's numbers): plain tables and fields, square, tokens only, outside the render tier.

## Like, save, share and Saved (step 29)
- The card's rail: Like and Save are toggles (`aria-pressed`). Pressed, the icon fills in ink (the outline heart and bookmark turn solid) and the sticker stays white: the Play pill stays the one filled control (a filled rail sticker read as a second primary, Hallmark F4). A reaction turning on pops its icon once (scale 1.3 at 40% of `--dur-short`, transform only; nothing under reduced motion). No counts anywhere. Share is an action; "Link copied" shows for 2.5 s as a white note sticker at the top of the card (a polite live region); when nothing can copy, the note carries the link to copy by hand. Report stays the faded placeholder until step 32.
- The Saved entry: a ghost pill before Sign in on the feed, the grid and the Saved screen (not during onboarding): the bookmark and the word "Saved" from 30rem, the bookmark alone in a 40px round pill on phones (the word stays its accessible name); ink-filled (a chosen chip) while the Saved screen shows.
- The Saved screen (`/?saved=1`) replaces the home under the top bar: the grid player's 56px bar with a ghost "Back to the feed" (or "Back to the grid") and a chevron; the head "Saved games" (Bowlby) and one Sofia line ("3 games you saved, newest first."); two filter chips, Saved and Liked (the Controls' chips, 44px, the chosen one ink-filled); then the grid's poster tiles, newest first. Empty: a paper sticker tilted -1.5deg, "Nothing saved yet" (or "No liked games yet") and one line on how (tap Save on a game's card), no button that pushes. A tile opens the game over the list in the grid's player with "Back to Saved"; Escape and the browser's Back go back too. No pink on the screen: nothing on it is the one action.

## Profile (step 30)
- The top bar's right end is two entries, the same build: the Saved bookmark, then the Profile head-and-shoulders, each a 40px round ghost pill on phones and icon plus word from 30rem, ink-filled while its screen shows. Profile replaced Sign in (TikTok's pattern: the account lives under the profile), so the bar stays one 56px row from 320px with room to spare and Saved stays one tap from the feed.
- The profile (`/?profile=1`) replaces the home like Saved: the grid player's 56px bar with a ghost "Back to the feed" (or "Back to the grid"); the head "Your profile" (Bowlby) and one Sofia line, "Private, and kept on this device until you sign in.", with a ghost Sign in beside it (no name, no avatar: a guest has none). Then a paper scorecard sticker tilted -1deg: three numbers counted from the history, each the figure in Sofia 700 (`--text-2xl`) over its unit (games tried, played, personal bests), dashed rules between; never Bowlby (data). Then "Personal bests" (Bowlby, `--text-lg`): the grid's poster tiles with "Best <score>" and the day it was set; then "Recent games": plain rows on 2px dashed rules (a 48px poster, the title, "Played 3 times, 4 min", the day: Today, Yesterday, else the date), the whole row the link, a nudge right on hover. Last, "Clear my history" as a ghost pill; asked, it becomes a paper sticker tilted 1deg ("Clear this device's history?", one line that names the likes and saves, Keep it first and focused, then Clear it, both ghosts). No pink on the screen. Empty (a new guest): a paper sticker tilted -1.5deg, "No games played yet" and one line, nothing that pushes.
- A game opens from a tile or a row in the grid's player with "Back to your profile"; Escape and the browser's Back go back too.
- The result sticker: when the run beat the player's best on that game, a lime "New best" tag (tilted -2deg) sits beside "Game over"; the score stays the one figure and Play again the one pink fill. Never on a game's first score.

## Friend challenges (step 31)
- A friend's challenge on the card: a small lime sticker (the tag, tilted 2deg against the panel) on the panel's shoulder, "Beat 1,240" (Sofia 700, the number grouped); during the run the same tag waits under the live score, level with it. A state, so lime; the Play pill stays the one pink fill.
- The result sticker after a run of a game that keeps score: under Play again and Next, a ghost "Challenge a friend" across the row ("Challenge back" when the run answered a challenge; in the grid's player, which has no Next, Play again spans the row above it). After a run against a challenge, one Sofia 600 line under the score says how it went: "You beat your friend’s 1,240.", "You tied your friend’s 1,240.", "Not this time: your friend’s 1,240 still stands." The score stays the one figure; no Bowlby on the line.
- The share text is generated, never typed: "Beat my 1,240 on Dune Dash"; a copy shows the card's one note, "Link copied" (the white note sticker at the top of the card).
- The profile: a ghost "Challenge" pill (40px) under each personal best of a game that keeps score, its accessible name the whole sentence; the note at the foot of the screen. Then "Challenges" (Bowlby, `--text-lg`) after the recent games: the same plain rows (a 48px poster, the title, one line, the day): "A friend’s 1,240, beaten with 1,300", "A friend’s 50, tied", "A friend’s 0, your best -2", "A friend’s 7, not played yet", "Your 1,240, sent to a friend". A received row opens the game with its target on the card. No pink on the screen.

## Checker
`npm run lint:design` builds the web app, serves it and runs Hallmark's `sloplint --render --scope app --genre playful` over the sources and seven live pages, `/` (the welcome, a fresh browser), `/?taste=1` (the mood-and-session screen, step 20), `/?g=<first game>&order=hand&variant=swipe` (the feed: a game link skips the welcome), the same link with `variant=grid` (the grid) `/?saved=1&seed=<first game>&variant=swipe` (the Saved screen with one saved tile, step 29: the seed works in dev builds and the lint's own `--mode lint` build only, served from `apps/web/dist-lint`) `/?profile=1&seed=<first game>&variant=swipe` (the profile with one recorded run and its best, step 30, the same seed rule; since step 31 also a received challenge it beat and a sent one) and `/?g=<first game>&c=seed&order=hand&variant=swipe` (step 31: the feed whose first card carries a friend's challenge of 1,240; `c=seed` is valid in dev and lint builds only); it fails on any FAIL. Every new screen runs it before its step is marked done. A REFLEX is waived with a reason in the stamp block of `apps/web/src/styles/app.css`.

## Exports
`tokens.css` in this project. Tailwind, DTCG or shadcn blocks are added here on request, per `export-formats.md`.
