# Afterglow: the app's new style (approved 2026-12-07)

The owner asked to rework the whole UI style on 2026-12-07. Four directions were drawn on the design canvas https://claude.ai/artifact/YYJ1zbne5LtH3KJUQSavRZ (row "A · Afterglow" and the rows below it). The owner picked **A · Afterglow** and approved it as drawn the same day. It replaces the Sticker theme that `design.md` locks today.

`canvas/` holds a copy of every Afterglow artboard as it was approved (390×844 portrait, Settings drawn full length at 390×1540). They are design-canvas files: plain HTML inside `<x-dc>`, with `<sc-if>` for the states a property switches (open one in a browser and both states show; the property is named in the list below). The canvas itself stays the source of truth if the two ever differ.

| File | Screen | States |
|---|---|---|
| `AfterglowFeed.dc.html` | The feed card (game full screen, chips, record tag, Tap to play, the icon rail, creator line, title) | |
| `AfterglowDiscover.dc.html` | Discover | |
| `AfterglowCreate.dc.html` | Create (drawn before the makers were removed: its maker rows wait for the new engine's studio) | |
| `AfterglowWelcome.dc.html` | Welcome | |
| `AfterglowSignIn.dc.html` | Sign in and the age question | |
| `AfterglowResult.dc.html` | The result panel after a run | `beaten`: a record fell, or not |
| `AfterglowActivity.dc.html` | Activity | |
| `AfterglowProfile.dc.html` | Your profile, social (photo, name, counts, highlights, games grid) | `teen`: 13 to 15 |
| `AfterglowCreator.dc.html` | Someone else's page, social | `teen`: a creator of 13 to 15 |
| `AfterglowSettings.dc.html` | Settings and privacy (search, grouped lists), full length | |
| `AfterglowMood.dc.html` | The mood card in the feed | |
| `AfterglowSaved.dc.html` | Saved games | |
| `AfterglowComments.dc.html` | Comments (16 and over) | |
| `AfterglowSubmit.dc.html` | Submit a game | |
| `AfterglowReport.dc.html` | Report a game | |
| `AfterglowChallenge.dc.html` | A friend's challenge on the card, and the won panel | `over`: the run ended |

## Tokens

- Colour: background `#0E0A14`; text `#F6F1FF`; muted text `#B9AECB` (also `#D9D0E6` for secondary text on glass); the one main action coral `#FF6A4D` with dark text `#1A0B07`; cyan `#7EE0FF` for records, bests, info and the Creator tag; green `#6EDC8C` for wins and challenges.
- Surfaces: glass, `rgba(255,255,255,.06)` to `.16` with 1px borders at `rgba(255,255,255,.1)` to `.2`; sheets `#1A1424` with a 28px top radius and a 40×4 grabber; grouped lists in 18px-radius glass cards with hairlines `rgba(255,255,255,.07)`.
- Type: Unbounded 700 for heads (`letter-spacing: -.01em`), Manrope 500 to 800 for everything else; numbers in `tabular-nums`.
- Controls: at least 44px; main buttons 56px pills; profile buttons 44px with a 12px radius; switches 52×32, on = coral track with a dark knob; chips 32 to 40px pills.
- Tab bar: Feed, Discover, Create, Activity, Profile; 11px 600 labels in `rgba(246,241,255,.62)`, the current tab `#F6F1FF`; Create is a 46×30 coral rounded square with a dark plus (white with a dark plus when current); the Profile tab shows the player's avatar.

## Owner decisions that came with it (2026-12-07)

- Profile photos and real names: **16 and over only**. 13 to 15 keep their handle and a drawn avatar, and their pages show no follower or play counts. This replaces `design.md`'s "No photos, for every age".
- The profile is social, like Instagram: photo, name, bio, counts, highlight circles, a grid of the player's games with tabs.
