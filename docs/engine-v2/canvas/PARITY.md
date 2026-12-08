# Canvas parity: "The rest of the app" (A1 to A7)

The canvas "Swipe And Play — Engine UI/UX" (https://claude.ai/artifact/7UX6rh6nhwhW39tYUovWF8, the owner's Design canvas) is the
spec for these seven screens. Its artboards are copied here as they were on 2026-11-30 (version 1796076152-5c5e):
`AppCreate.dc.html` (A1), `AppResult.dc.html` (A2), `AppDiscover.dc.html` (A3), `AppCard.dc.html` (A4),
`AppCreator.dc.html` (A5), `AppActivity.dc.html` (A6), `AppSettings.dc.html` (A7), and the canvas index `canvas.json` (its
notes `s5` and `s6` state the surface rules and what is not drawn). Each artboard is a 390x844 phone frame; open one in a
browser to see it (its `support.js` is the canvas runtime and is absent here, so read the markup and its `<style>` for exact
sizes, colours and copy).

## The owner's request (2026-11-30)

Each live screen must match its artboard one to one (structure, order, sizes, stickers, copy) at 375x812. The artboards are the
spec; where the app shows less only because data is missing (no record yet, no remixes, a guest), the conditional parts must
render exactly as drawn when the data exists, proven with the dev seeds (`&record=seed`, `&seed=runner`, `&catalog=v2`).

- A1 `#artboard-AppCreate`, the Create tab root: "Your games" rows with plays and hold rate, the ⋯ band open under a row with
  "Open in Studio" and "See its stats"; "Start from a game" rows; the line, the ghost "+ New game", the underlined "Use a classic
  template"; "Remix one you liked" rows with "Remix" in ink; "Made a game elsewhere?". Same heads, same order, no pink.
- A2 `#artboard-AppResult`, the result sticker v2: the whole title readable on the end state (DEFECT 1), one even dim over the
  whole card (DEFECT 2); "Game over" + "New best" tag; the figure in Bowlby; "Next rung: top 10 at 980." and "@sam's 1,300 still
  stands." with the holder's tag when a record exists; ghosts Challenge a friend and Remix this across the row; the beaten state
  "You did it!" in the win green with "New record" and "Best · you · 1,340".
- A3 `#artboard-AppDiscover`, Discover as shelves: "Pick a game" + line; shelf heads in Bowlby with the underlined Change link;
  tiles with the 4px white die-cut and the 5px 6px shadow, alternately tilted, the lime "Studio" tag on Studio tiles; "All games"
  grid under. No scrollbar on a phone.
- A4 `#artboard-AppCard`, the feed card v2: the game sticker 12px down with the title on one row and the length tag, the mood tag
  riding the top edge; the record tag under it as a 44px lime button; the rail Like, Comments (16+), Save, Challenge (cup), More
  round; the creator pill with the 28px avatar, the handle and the 36px Follow chip; the "Tap to play" tip pill with its × on a
  first game. No ink outlines, no type on the game.
- A5 `#artboard-AppCreator`, the creator page: 72px avatar, "@handle" in Bowlby and one line; Following (ink-filled chip) and
  ghost Report; the scorecard sticker with followers, plays, remixes; "Games" tiles with the Studio tag and the remix by-line.
- A6 `#artboard-AppActivity`, Activity: "Your games" above "Challenges" with the rows "<game> is live", "@x remixed <game>", "@x
  took the record on <game>", then "Likes on your games". Plain rows on dashed rules, the day on the right.
- A7 `#artboard-AppSettings`, Settings: round Back; "Creator" group first (Let others remix my new games, Open my games in
  Studio, the Studio tier lines), then Feed, Sound, Motion, Hidden games, Your data, Your privacy; the 52x32 switch.

For each screen, a `lint:design` page is added or extended so the comparison can be repeated, and HANDOFF.md lists any gap left
with its reason.

## Where the request and an artboard differ

Where the request names something the artboard does not draw (A4's Comments rail button for 16+, drawn on no artboard because the
artboard's viewer is a guest), the request wins for that element and the artboard for everything else.

## How to compare

`npm run canvas:parity -- <artboard> "<live url>" [options]` (`scripts/canvas-parity.mjs`) screenshots the artboard and the live
screen and writes them side by side into one PNG, plus each alone (`<name>.png`, `<name>-artboard.png`, `<name>-live.png`), under
`.parity/` (git-ignored) or `--out <dir>`.

- The artboard: `A1` to `A7` or the file's name (`AppCard`), opened as a file in Playwright's headless shell at its 390x844 frame.
  The canvas runtime is absent, so `<x-dc>` and `<helmet>` are plain wrappers; the artboard's own `renderVals()` runs on its
  props (their defaults, then each `--state key=value`), and each `<sc-if value="{{ x }}">` keeps its children when `x` is truthy
  and is dropped otherwise (A2: `--state beaten=true` draws the beaten state). Google Fonts' request is answered with the app's
  own Fontsource files (Bowlby One SC 400, Sofia Sans 400 to 800); every other request of the artboard is refused.
- The live screen: the URL on the running dev server (`npm run dev`; the dev seeds below), at 375x812 as a touch phone, reduced
  motion, no service worker (its one-time "works offline" note would lie on the screen). `--wait <selector>` waits for a part to
  show, `--click <selector>` taps one (in order), `--settle <ms>` (default 1200) lets the game draw.
- Both at a pixel ratio of 2 (`--scale`); `--name` sets the files' prefix (default `parity-<artboard>`).

The seeds that draw the conditional parts (dev and lint builds; `g=<game>&order=hand&variant=swipe` first):

| What is drawn | Seed |
| --- | --- |
| A4, a first game's "Tap to play" tip | `&tip=play` |
| A4, the record's tag | `&record=seed` (@sam's 1,300 on every game) |
| A4, a remix's line | `&remixseed=card` ("Remix of Frog Hop by kofi" on the first card) |
| A4, the rail's counts | `&counts=seed` (1,240 likes, 212 saves) |
| A4, the rail's Comments (16 and over) | `&account=seed&comments=rail` |
| A2, the record stands | `&record=seed&continue=record&catalog=v2` (38 in 32 s, New best, the rung at 980) |
| A2, the record falls | `&record=beaten&continue=beaten&catalog=v2` (1,340 in 58 s, an account whose claim is kept) |
| A2, a game with no record | `&continue=seed&catalog=v2` (the design lint's seed: 42 in 18.5 s, the Continue offer) |

For example:

```
npm run canvas:parity -- A4 "http://localhost:5173/?g=neon-metronome&order=hand&variant=swipe&record=seed&remixseed=card&counts=seed&tip=play" --name parity-a4-record-remix --wait "[data-testid=card-sticker]" --settle 2500
npm run canvas:parity -- A2 "http://localhost:5173/?g=neon-metronome&order=hand&variant=swipe&record=beaten&continue=beaten&catalog=v2" --state beaten=true --name parity-a2-beaten --wait "[data-testid=over]" --settle 2500
```

The same pages are in `npm run lint:design` (`CARD_PARITY_URL`, `RESULT_STANDS_URL`, `RESULT_BEATEN_URL`), so the comparison
repeats with every lint run.

## A4 and A2: what was matched, and what is left (2026-11-30)

Matched one to one at 375x812: A4's game sticker (12px in, 12px down, at most 320px, -1.5deg, the 6px die-cut and 5px 6px shadow;
the title on one row with the length tag, the mood tag on the top edge; a remix's 14px arrows 6px from the words, the maker's name
bold), the record's tag 28px under it as the 44px lime button, the tip row 356px down (the 48px pill: the 22px hand, Sofia 700
17px, opaque, and its 44px round 12px away), the rail 12px in and 84px up (Like, Comments for 16 and over, Save, Challenge, More;
the counts from 20 plays), the creator pill (the 28px avatar in its white ring and ink hairline, the handle, the 36px Follow chip
in Sofia 600 15px); the artboards' icons (the heart, the save, the two arrows, the dots, the hand). A2's end state: one even dim
(the card's own over its whole screen; the game in the card's frame draws none), the game's sticker with its WHOLE title (it wraps
on the end state, nothing lies on it), the result sticker under it at the left (292px, 1deg, 16px in, 8px gaps), "Game over" with
New best, the figure in Bowlby grouped ("1,340"), the rung, the record that stands and the holder's tag, the ghosts Challenge a
friend and Remix this (with its arrows) across the row; the beaten state in the win green with New record and Best · you; the rail
at its foot; no creator pill.

Left, with the reason:
- A4's "kofi" is drawn as an underlined link to the maker's page: a remix's chain carries the maker's display name, not a handle
  (step 22's credit is names only), so there is no page to open; the name is bold, not a link.
- A2 is drawn on an opened game (its round Back at the top left, no game sticker); the feed's end state keeps the game's sticker at
  the top (the request: the whole title readable on the end state), so the result sticker starts under it, not 150px down.
- The first-games tip on the end state ("Tap to play again, swipe up for the next") is not drawn on A2; it keeps to the foot left,
  where the creator pill stood, wrapping to three lines beside the rail.
- The artboards' game pictures, titles, moods and counts are stand-ins; the live card shows the game's own.
