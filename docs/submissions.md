# Creator and developer submissions: the whole loop

Step 41 (`u70s587`). Developers bring their HTML5 games to the feed; creators' games from the editor go the same review. One page shows a sender where everything they sent stands. Nothing anyone sends reaches another player until the owner has checked it and published it.

| Who | What they send | Where it waits | How it goes live |
| --- | --- | --- | --- |
| A creator (anyone, guests included) | A game made in Create (`submit_game`, step 35) | `public.games`, status `review` | `select private.publish_game('<id>')` in the SQL editor (`docs/safety.md` "Creator games") |
| A developer (a signed-in account of 16 and over) | A zipped HTML5 build from **Submit a game** | `public.submissions`, the zip in the media bucket | The checker, the packager, the catalog and a deploy on the owner's PC (below) |

## The developer's side: Submit a game

The page is reached from Create (`/?create=1`, "Made a game elsewhere?", the ghost **Submit a game**; `&submit=1`). Code: `apps/web/src/create/Submit.tsx`, `create/submissions.ts`.

- **Your submissions** (every signed-in player, guests' creator games included): one list of the builds they uploaded and the games they made in Create, newest first, each with where it stands: In review, Checked (it passed the checks, or did not: the decision follows), Published, Hidden (a game its creator hid from players, since 2026-12-28), Not accepted (with the review's reason). It comes from `GET /api/submissions` (`public.my_submissions()`).
- **Upload a build** (a signed-in account whose profile says 16 and over; a guest gets one line to sign in, a teen keeps the list only): the rules in six lines (the SDK, preview plays itself, no sound before Play, the input rule, nothing from other sites, portrait, `index.html`, 15 MB, WebAssembly yes and workers no), **Download the SDK** (`/sdk/sap-sdk.js`, the same file as `packages/sdk/bundle/`, kept in step by `npm run sdk`) and **Read the guide for game makers** (`/sdk/guide.html`, a public page, since 2026-12-22; the input line now names the two touch modes), then the form: title (60), one to three moods, how long a run is (short, medium), what kind of game (timing, runner, physics), an optional note for the review (500), the zip, and two ticks: "I made this game, or I have the rights to share it." and "It follows the rules above". The form checks everything in the browser first, the zip included (`@sap/shared` `inspectZip`: a zip, at most 15 MB, the checker's limits, no path that climbs out, `index.html` at the top or inside one folder, not a native app), then **Send for review**.

The full developer guide is `docs/sdk.md`; the page carries its rules in short.

## The server: `POST /api/submissions`

A Cloudflare Pages Function of the web project (`apps/api/src/submissions.ts`, `functions/api/submissions/index.ts`; `docs/deploy.md` "The server function"):

1. Verifies the session with Supabase Auth; refuses an anonymous session (even one whose profile says adult: uploads are up to 15 MB) and any profile that is not adult or is deleted, BEFORE it reads the body (401, 403).
2. Checks the fields and the zip with the same code as the page (422 `fields` or `zip`, 413 over 15 MB).
3. Opens the submission in Supabase with the player's own token and the web functions' service secret (`public.open_submission`): the daily limit, **3 builds per account per 24 hours** (`build_submits_per_day`), is enforced there, before anything is stored (429). The same zip sent again is the same submission (stored once, nothing counted).
4. Stores the zip in the media bucket at `submissions/<user>/<sha256>.zip` (`application/zip`, `private, no-store`, `attachment`, its SHA-256 verified by R2), then `close_submission` puts it in review. A store that fails drops the submission (503: the page says try again).

`GET` returns the caller's list; `DELETE` removes the caller's zips (Delete my data calls it first, beside `DELETE /api/photos`).

### Where the zip lives

The media bucket is public on its r2.dev address, so an object is reachable by anyone who knows its exact key. A submission's key is the uploader's user id plus the SHA-256 of their own file: nobody else can derive it, the page never shows it, the developer's list never returns it, and no client holds a write key. Before launch the owner's custom-domain step (`docs/deploy.md` "Before launch") also turns r2.dev off; add a rule there refusing `/submissions/*` on the custom domain (a WAF custom rule on the hostname). A private bucket for submissions would need a second R2 key; it was not made (no new Cloudflare resources in this step).

## The owner's review, step by step

On the owner's PC, in the repository. The owner's tools read the Supabase URL and publishable key from `apps/web/.env.local`, and the review secret (`SAP_REVIEW_SECRET`) and the R2 key from the root `.env.local`. None of them prints a key or a secret.

**Once:** `npm run submissions:secret` writes a random review secret into the root `.env.local` and prints the SQL that registers its SHA-256 (`insert into private.review_secrets ...`): paste it into the dev project's SQL editor. Done on 2026-11-19. To rotate: `npm run submissions:secret -- --rotate`, paste both printed statements.

1. **See what is waiting** (10 s): `npm run submissions:list`. Every uploaded build, newest first: its id, status, title, the developer's name, category, length, moods, size, files, when it was sent, the note, and the next command.
2. **Download it** (10 to 30 s for 15 MB): `npm run submissions:pull -- <id>`. The zip lands in `sap-submissions/<id>/build.zip` (git-ignored) with `submission.json`, its SHA-256 checked against the record. It prints the next commands with a catalog id suggested from the title.
3. **Check it** (10 to 25 s): `npm run sap:check -- sap-submissions/<id>/build.zip --id <game id> --json sap-submissions/<id>/report.json`. The checker unpacks the zip safely and runs it under the deployed game origin's rules (`docs/sdk.md` "What the checker checks"); it names the rule that stops a build.
4. **Record the report** (2 s): `npm run submissions:report -- <id> sap-submissions/<id>/report.json`. The developer sees Checked. A failed report prints a drafted rejection naming the rules that failed.
5. **Look at it yourself** (3 to 5 minutes): read the title, the note and the report; play it (the checker's run, or `npm run sap:package` below and the dev server). The checker cannot judge content: copyright, hateful or sexual content, impersonation, a misleading title. If it is not fine: `npm run submissions:reject -- <id> "<a reason the developer can act on>"` (1 to 200 characters; the developer reads it on the page). Done.
6. **Package it** (about 1 minute with the clip): the command `submissions:pull` printed, `npm run sap:package -- sap-submissions/<id>/build.zip --id <game id> --title "..." --creator "..." --moods a,b --length short --category runner --to-games`. It checks again, records the preview clip from the build's own preview mode, copies the build into `apps/games/public/builds/<game id>/` and writes the package (`sap-packages/<game id>/`).
7. **Add it to the catalog** (2 to 3 minutes; since 2026-12-22 the definition also takes `song`, the id of the song named at the end of the note as "Preview song: Chill" (`upbeat`, `chill`, `epic`, `funky`, `retro`, `calm`; none: the app picks one), and `added`, the day it goes live: a new game by @swipeandplay needs it to be shown to everyone first): `definition.json` from the package into `EXTERNAL_DEFINITIONS` in `tools/catalog-form/src/definitions.ts` (before `rope-drop`), the clip files and `clip.json` as the package's `package.json` says (or `npm run catalog:clips -- <game id>`), then `npm run catalog`, `npm run catalog:cards` (2026-12-29: the picture a chat shows of the game's link, `apps/web/public/share`, committed with it) and `npm run games:sql` (paste `supabase/seed/games.sql` into the SQL editor), `npm run media:upload`, `npm run catalog:check`.
8. **Ship it** (4 to 6 minutes): commit, `npm run deploy`, `npm run e2e:live`.
9. **Close the loop** (2 s): `npm run submissions:publish -- <id> <game id>` (only a checked build that passed, and only once the id is in the catalog). The developer sees Published.

**Time per game:** a rejection takes 4 to 6 minutes (steps 1 to 5); a published build about 15 minutes of the owner's time, most of it the look (step 5) and the deploy (step 8). Several builds can share one catalog change and one deploy (steps 7 and 8 once for all of them), which brings an accepted build to about 10 minutes.

Statuses move only through `public.review_submission` with the review secret (`report` → checked, `reject` → rejected with a reason, `publish` → published under a catalog id, a checked build that passed only); no client can read or write `public.submissions`. The SQL editor can do the same by hand: `select public.review_submission('<the secret>', <id>, 'reject', null, 'reason');` is the CLI's call; reading `select * from public.submissions order by created_at desc;` needs nothing.

## Creators' games

Unchanged from step 35: `submit_game`, reviewed in the SQL editor (`docs/safety.md` "Creator games"); since step 41 the creator sees them on the same list as any upload (In review, Published, Hidden, Not accepted with the review's reason from `private.remove_game`). Publishing creator games for everyone and loading them in other players' apps are open owner decisions (`docs/safety.md`).

## WebAssembly (the owner's decision, 2026-11-19)

Asked "Allow WebAssembly for submitted games, limited to their sandbox?", the owner said "Allow it". Since step 41 the build pages under `/builds/*` (and only they) get the game origin's policy with `'wasm-unsafe-eval'` in `script-src`, and CORS (`Access-Control-Allow-Origin: *`), so Unity WebGL and Godot web exports can run; the engine player keeps the strict policy. Why it is limited and safe enough: `docs/safety.md` "WebAssembly for submitted builds". Workers stay off.

## Tests

- SQL: `supabase/tests/submissions.sql` (12 checks, a rolled-back transaction): only adults with an account submit, the service secret, the fields, the daily limit, one submission per zip, the sender's list (builds and creator games, nobody else's), no client access, the owner's review (statuses move only through it), the key's constraint, Delete my data.
- Unit: `apps/api/src/submissions.test.ts` (auth, age, size, zip, the storage key, the limit, the list, the delete, with Supabase and R2 faked), `packages/shared/src/submissions.test.ts` (`inspectZip`, the fields, the keys), `apps/web/src/create/submissions.test.ts` and `Submit.test.tsx` (the client, the form's checks, the upload states, the list), `tools/submissions/src/*.test.ts` (the CLI's planners and client), `apps/web/src/supabase/schema.test.ts` (the grants, the secret gates, the limit).
- E2e: `tests/e2e/submit.spec.ts` (the phone, the function mocked).
- Live: `npm run check:submissions` (not in `npm test`): every refusal of the deployed function (no session, a forged one, no band, a teen, an anonymous adult with a valid zip; nothing stored), the SQL refusals through the API, the one list with a creator game, the owner's review secret and R2 download path, Delete my data. The upload's happy path needs a Google account of 16 and over, which no check can make here: it is proven by the SQL test and the unit tests. The owner's first real upload is the end-to-end proof (`docs/safety.md` "How to try it").
