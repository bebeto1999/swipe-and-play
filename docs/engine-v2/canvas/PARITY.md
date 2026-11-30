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
