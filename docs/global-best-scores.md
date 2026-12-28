# Global best scores, with sensible checks

**The owner's decision, 2026-12-08:** global best scores come back, with "sensible checks first" (asked to choose between
sensible checks and replay checks only). This replaces the part of decision 5 in `docs/merge-mminer.md` that removed the
global records. Personal bests stay as they were. **BUILT on 2026-12-08, NOT APPLIED:** nothing applied, nothing live;
what was built, the final numbers and the words are under "Built" below.

**Changed by the owner's feedback of 2026-12-09 (built, NOT APPLIED: `supabase/migrations/20261210010000_records_counts.sql`,
its check `supabase/tests/records_counts.sql`):** the board opens from a game's first play (no 20-play gate; still never a
teen's or an unknown band's game); the first claim with no other player's best above 0 is shown at once instead of held (the
3x jump hold, the 10th-best comparison, the play-start window, the 3 s minimum, 20 claims a day and 3 reports hiding a best
stay); the holder is any account's handle with its library avatar, and "@sam's page" only when a creator page exists.
Claims held before it are listed by `supabase/ops/release-first-claims.sql` (its release left commented out for the owner).

## Why the old records went, and what changes

The old records (v2.0 step 23, `supabase/migrations/20261127030000_records.sql`, written but NOT APPLIED) kept a score only
after the web origin's function replayed the run on the old engine. A PlayCanvas build cannot be replayed that way, and the
free plan has no CPU for it, so decision 5 dropped them. The new rule trusts the player's score but checks that it makes
sense, all inside Supabase on the free plan: **this needs neither a paid plan nor the owner's server.**

A determined cheater can still fake a score. The checks stop casual faking, a direct call with no game played, and
scores far beyond everyone else's; reports and the owner's removal handle the rest. The display says "best score", never
"verified".

## The checks (proposed numbers; the owner may change them)

A claim is a signed-in account's score on one game, sent after a run that beat the record. It is kept only when:

1. **An account, not a guest**, not deleted. A guest's score still counts for their own best and for "you beat X% of
   players" (`public.game_bests`, `public.score_rank`), unchanged.
2. **The game has a board:** published, not held, from `private.counts_min()` plays (20), never a game whose creator is
   under 16 (the old gate, `private.record_gate`, minus its two old-engine conditions: `source = 'engine'` and a
   `definition`, which no new game has).
3. **A run happened:** a `play-start` event for that game from that user within the run's window before the claim (30
   minutes, or the run's seconds plus 10 minutes when that is longer, at most 3 hours), and the claim's seconds played at
   least 3 (the seconds the app measured itself, not the game's word).
4. **No wild jump** (since 2026-12-28, migration `20261228010000_first_bests.sql`): nothing is held until at least 10 OTHER
   players have a best above 0 on the game. The owner's rule: the first player sets the best, and whoever beats it is shown
   at once. From then on a score more than 3 times the greater of the shown best and the 10th-best other player's best is
   **held**: kept for the owner to look at and not shown.
5. **Not too many:** at most 20 claims a day per account, one at a time (the old limit; refused claims count).

After a score is shown:

- **Reports:** any signed-in account can report the best score on a game, once per best and at most 20 reports a day.
  3 reports from different accounts hide it until the owner looks.
- **The owner's removal:** `private.remove_record(game, why)` (the old function); the next claim sets the best again.

## What players see

- The feed card's best-score pill (cyan in Afterglow) and the result sticker, as the old records showed them
  (`apps/web/src/records/`, still in the app): the score and who holds it.
- **Who holds it (the old rule, unchanged):** the holder's in-app name only when they already have a public creator page;
  otherwise "a player". No photo, no real name; nothing that the card's creator line doesn't already show.

- **Runs that wait (2026-12-28, `apps/web/src/records/waitingRuns.ts`).** A claim that got no answer, and a guest's run over
  the best, stay on the device (`sap:waiting-runs:<owner>`, one run a game, 3 hours at most) and go through the same
  `claim_best` when the internet is back, at the next start, or right after Google is linked to the guest. Every check above
  still decides: the stored run is only a reminder to ask. A guest who signs in to an account made on another device keeps
  none of them (the server knows no play of that account).

## What it changes in the merge plan

- Step 9 no longer removes the record tag, the record page, the holder or `@sap/shared`'s record parts: they are pointed at
  the new claim.
- The claim goes straight to Supabase with the player's session, a `claim_best(game, score, seconds)` function. No web
  function and no service secret are needed: `POST /api/records` stays deleted.
- A new migration after `20261127030000_records.sql` replaces `open_record_claim` / `close_record_claim` with `claim_best`
  and adds the held state and the reports. `public.game_records`, `private.record_claims` and `public.records_for` stay.
  The deploy no longer drops them; `remove_engine_games` and `delete_my_data` already clear them per game and per user.
- `docs/supabase.md` and `supabase/tests/` get the new function's dry run, as for every migration.

## Built (2026-12-08; NOT APPLIED, nothing live)

**The database:** `supabase/migrations/20261208040000_best_scores.sql`. It goes up at the deploy, last, after
`20261127030000_records.sql`, `20261127040000_creator_activity.sql` and `20261208030000_reviews.sql` (name order). Then
`supabase/tests/best_scores.sql` (the DEV dry run, written with it, NOT RUN yet) must end in PASS. The full list is in
`docs/supabase.md`, "Global best scores".

- `public.claim_best(game, score, seconds)`: the checks above, in this order: account, limit, gate, no-run, too-short,
  not-better, then the jump check (held). `public.open_record_claim` and `public.close_record_claim` are dropped.
- `public.report_best(game)`: one report per account per shown best, 20 a day per account; 3 open reports from
  different accounts hide it.
- `public.records_for`, `public.score_rank` (its rungs only at or under the shown best), `public.my_creator_activity`
  and `public.delete_my_data` are re-made. A hidden best is in none of them.
- `private.record_gate` no longer requires an engine game.
- `public.game_records`: the `run` column is now nullable and never written; `seconds` goes up to a day; there is a new
  `hidden_at` column.
- `private.record_claims` keeps every claim with its verdict (record, refused, held, dropped, beaten, removed), its
  reason, its seconds and the owner's note.
- `private.best_reports` holds the reports.
- The owner's tools, in the SQL editor:
  - `select * from private.best_review();` lists the held claims and the reported bests.
  - `select private.release_best(<claim>);` shows a held claim, or shows a reported best again.
  - `select private.drop_held(<claim>, 'why');` drops a held claim.
  - `select private.remove_record('<game>', 'why');` takes a best down.

**The final numbers** (`private.best_setting`, and `@sap/shared`'s `BEST_*` and `RECORD_CLAIMS_PER_DAY`):

| What | Number |
|---|---|
| Play-start window | 30 minutes, or the run's seconds plus 10 minutes when longer, at most 3 hours; by the server's receive time |
| Run seconds | measured by the app (the play-exit's `secondsPlayed`, pauses excluded; a continued run adds its parts) |
| Shortest run | 3 seconds |
| Jump factor | 3 times |
| Jump reference | the greater of the shown best and the 10th-best other player's best |
| Fewer than 10 other players with a best above 0 | nothing is held (since 2026-12-28) |
| Daily claims | 20 a rolling day per account (refused and held claims count) |
| Reports that hide a best | 3 |
| Daily reports | 20 a rolling day per account, on top of one per account per best |

**The claim's answers:**

- `{verdict: 'best', best: {game, score, handle, house, mine}}`
- `{verdict: 'held'}`
- `{verdict: 'refused', reason}`, where the reason is one of `account`, `limit`, `gate`, `no-run`, `too-short`,
  `not-better`

**The report's answers:** `reported`, `hidden`, `already`, `own`, `none`, `account`, `limit`.

**The app** (`apps/web/src/records/`, `packages/shared/src/records.ts`):

- The claim goes straight to `claim_best` with the player's session, after the device's queued events are sent, so the
  run's play-start is on the server.
- The card passes the seconds it measured for the run (the play-exit's), not the game's own figure. There is no replay
  payload any more.
- **Report this score** is in the best's tap menu (the pill on the card and on the result), beside the holder's page and
  Beat. It is offered only to a signed-in account on someone else's best. It asks in place first, the comments' pattern:
  one muted line, a focused "Keep it" and "Report it". Then one calm muted line shows under the pill (a polite live
  region), and the menu offers no second report.
- The dev stand-ins are `window.__sapRecords` (the reads), `window.__sapRecordClaim` (stands in for the claim RPC; with
  it, the device counts as an account) and `window.__sapRecordReport` (stands in for the report RPC). The lint seed is
  unchanged and offers no report.

**The words** (never "record" or "verified" on screen):

| Where | Words |
|---|---|
| Tag | "Best · @sam · 1,300" or "Best · you · 1,340" |
| In every run, beside the live score | "Best · 1,300", "Your best · 1,340", "Set the best!" with none yet; past it "You’re ahead!" |
| Result head | "You did it!" with "New best score" |
| A best that stands (yours) | "Your 1,340 is still the best score." |
| A best that stands (someone else's) | "@sam's 1,300 still stands." |
| Beat lines | "You beat @sam's 1,300.", "You beat your own 1,300.", "You set the first best score on this game." |
| Rung | "Next rung: the best score." |
| Guest | "Sign in on your profile to hold the best score." |
| Refused | "This run wasn't kept, so the best score stays as it was." |
| No answer (a bad connection, 2026-12-28) | "We'll send your score when you're back online." under the beat line |
| Held | "Big jump! It shows once we've had a look." |
| Report pill | "Report this score" |
| Report ask | "Report this score as not a real run?", then "Keep it" or "Report it" |
| After a report (reported, or this report hid it) | "Thanks, we'll take a look." |
| Already reported | "You've reported this score already." |
| No best shown any more | "This score isn't shown any more." |
| A guest | "Sign in on your profile to report a score." |
| The day's reports spent | "That's a lot of reports for one day. Try again tomorrow." |
| The report did not go | "That didn't send. Try again later." |

## Weekly crowns (the owner's approval of 2026-12-09; built 2026-12-09, NOT APPLIED)

`supabase/migrations/20261210030000_weekly_crowns.sql`, its test `supabase/tests/weekly_crowns.sql` (applied after
`20261210010000_records_counts.sql` and `20261210020000_comments_social.sql`).

- **The week.** Each game with a best also keeps a top 3 of the week (`public.weekly_bests`), from Monday 00:00 UTC. A run
  counts under the checks above, through the same `claim_best`: kept when it beats the best (`{verdict: 'best', best,
  week}`) or the player's own best of the week (`{verdict: 'week', week}`); neither is `not-better`. Ties go to the first.
  A held jump is on no board; when the owner releases it, it goes on the board of the week it was claimed in. Claims a
  day: 60 (was 20), since weekly runs are claims too.
- **What players see.** The card's shoulder: "Best · @sam · 1,300" and under it "@kim · this week" with a drawn crown.
  The result: "Top 3 this week" and the player's place ("You're 4th this week."). Activity: "@kim took your crown on Hop
  — take it back" (`public.crown_alerts`, through `my_creator_activity` kind `crown`), when a kept claim takes this week's
  first place or the all-time best; in the app only.
- **Trophies.** `public.player_trophies(p_handle)`: crowns and bests held now, weekly top-3 finishes, the daily play
  streak (adults only). Read by `apps/web/src/records/trophies.ts`; no screen yet.
- **The owner.** `private.remove_record` takes the run's crown and alerts too; `private.remove_crown('<game>', 'why')`
  takes this week's first place down.

## Later, on the owner's server

- **Notifications:** "someone beat your best on <game>" to the previous holder, and "your game passed review". These are
  sent by the server as web push notifications, which cost nothing to send. Players must allow notifications, and on
  iPhone only an app added to the home screen gets them.
- **Replay checks for the top scores**, where a game can replay a run exactly. This needs mMiner engine work (recorded
  input and a seeded random number) and may not work for every game: a phone's browser and the server's can compute some
  maths slightly differently. A score that passes gets a "checked" mark.
