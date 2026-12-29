# Polished games without forcing creators

The owner, 2026-12-09: "we want polished game in platefomem but i know that creators who know not much about game making may
creat realy unpolished game, and if that happen simple player may juge the platform instead of the creator who make it."

The rule behind every measure: **nobody is blocked for being rough, only for being broken or unsafe.** Rough games get a
fair, small trial; players decide how far each one goes; creators get clear numbers and advice; good work is rewarded
where everyone can see it.

## 1. Earned reach

- **Fair trial.** The feed's Stage 1 (`apps/web/src/feed/thompson.ts`) deals every game by a draw from its record: a new
  game has a wide spread, so it gets shown, and a game players leave quickly sinks. Studio games are drawn among
  themselves for the Studio slot (one card in five), so a new creator never competes with the catalog's best for the slot.
- **"New" chip** (`feed/trial.ts`). A player's game published in the last 14 days with fewer than 150 (decayed) showings
  wears a lime "New" chip on its card. A player meeting a rough edge sees a newcomer's game, not the platform's standard.

## 2. The platform does part of the polish

- **Defaults** (`packages/mminer/src/library/polish.ts`). A new game, and every game the Studio's AI makes, gets the
  touches that fit it, as ordinary rules in a "polish" group:
  - a tap sound;
  - a score sparkle (chime, stars, "+N");
  - hit feedback (thud, red blink, a short buzz) and a small shake when a life is lost;
  - a smooth start ("Go!" and a soft sound);
  - a game-over moment (a falling sound, a short slow-motion beat);
  - a difficulty ramp (5% faster every 5 seconds, 6 times).

  An empty game gets only the smooth start, and opened examples are not changed.
- **The Polish helper** (`apps/studio/src/studio/screens/Polish.tsx`, the Polish button in Logic). It lists each touch as
  "Has it", "Add" (one tap, no AI) or "Not yet" with what the game needs first (a score, lives, a tap rule). Undo takes a
  touch back.
- Games already published never change: the engine's runtime is untouched, so their builds still verify byte for byte.

## 3. "Ready to publish?"

Seven checks, written once (`packages/mminer/src/export/readiness.ts`) and used by the Studio and the review:
- light: at most 5 MB without the shared engine (its song counts, though the build does not hold it);
- made for a phone held upright;
- has sound (one of our songs counts, wherever the game names it);
- a run ends and keeps a score;
- says what to do (an action phrase like "Tap to …" at the start);
- a real title;
- a cover picture.

The score is the share of checks passed; `passed` means 5 of 7. The Studio shows it, with one advice line per missing check,
above the publish button, which always stays available. The review job stores it with the published game
(`games.readiness`, `supabase/migrations/20261209030000_readiness.sql`), and the web catalog marks a game that passed
(`ready`), so it can later weigh in the trial. It **advises, never blocks**: the review still refuses only broken or unsafe
builds.

## 4. Creator numbers with advice

Create tab, "Your games" (`apps/web/src/create/YourGames.tsx`, `reactions.ts`; the server's `my_games_reactions()` in
`supabase/migrations/20261209020000_creator_advice.sql`). For each of a creator's games, five numbers over the last 90 days:
- saw it;
- started it;
- kept playing past 20 seconds;
- left within 5 seconds;
- played again.

Each comes with what is typical on the platform (the median over games with enough plays), then one to three lines of
advice, or praise. Below 30 players the card says "Advice after 30 players". A number is called off only when the gap is
larger than chance at that sample size.

## 5. Rewarding quality

- **Players' pick** (`feed/picks.ts`). A player's game past its trial whose hold rate (kept playing past 20 seconds) is at
  least 1.5 times the catalog's mean wears a coral "Players' pick" chip on its card (its shelf went with
  Discover on 2026-12-09). Every device reads the same records the same way; nothing is
  stored.
- **Weekly challenge** (`create/WeeklyChallenge.tsx`). One of 8 themes a week (Monday to Sunday, UTC), each a polish lesson:
  one tap to play, clear in 5 seconds, make it juicy, one more try, chase the score, getting faster, tiny puzzle, calm game.
  Players judge it through the picks. No prizes until the money parts exist.
- **New creators send fewer builds a day** (`supabase/migrations/20261209040000_new_creators.sql`). Until a published
  game of theirs has been out 7 days, a creator may send 2 Studio builds a day for review instead of 5. A beginner's first
  games get their trial and their numbers before the next ones come; nobody is blocked for good.
- **Earnings, when the money parts are built** (not built yet). A creator's share of ad income is split by **quality
  minutes** and **returning players**, never by views or taps:
  - quality minutes: time players spent in the game after its first 20 seconds;
  - returning players: players who came back to the game on another day.

  So a game that grabs a tap and loses the player earns nothing, and a game players keep playing earns the most. Rules to
  keep: no earnings from a game in its trial (the first 150 showings); minutes from the creator's own account, or from
  accounts that only ever play that creator's games, do not count; a game pulled by reports pays nothing while it is held.
