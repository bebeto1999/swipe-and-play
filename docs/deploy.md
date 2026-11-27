# Deploy: the app online

Step 42 (`7xeoepr`, "Web-first, no download required"). Players open a link and play: no store, no install, no account. The app is two static sites on Cloudflare Pages (free plan) on the owner's Cloudflare account, built and uploaded from this PC with `npm run deploy`.

| Site | URL | Pages project | Built from |
| --- | --- | --- | --- |
| The web PWA (the feed) | https://swipeandplay.pages.dev | `swipeandplay` | `apps/web` into `apps/web/dist-deploy` |
| The game origin (player and third-party builds) | https://swipeandplay-games.pages.dev | `swipeandplay-games` | `apps/games` into `apps/games/dist-deploy` |

Both live in `infra/deploy.json` (public values, committed). First deployed on 2026-11-18. Since step 37 the web project also runs two small server functions on the same origin (Pages Functions, "The server function" below).

## Deploy again

Once per PC: `npx wrangler login` (a browser approval; Wrangler keeps the OAuth token). `apps/web/.env.local` must hold `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (and `VITE_MEDIA_BASE`).

```powershell
npm run media:upload     # only after a clip, poster or library file changed (step 28, "Media on R2" below)
npm run deploy           # build both apps for production, check the output, upload the game origin, then the web app
npm run e2e:live         # the live smoke test (below)
```

`npm run deploy` (`scripts/deploy.mjs`):

1. Reads `infra/deploy.json` and `apps/web/.env.local`. It prints names, never values. It refuses a secret key in the publishable slot (`sb_secret_...` or a `service_role` JWT).
2. Runs `npm run catalog:check` (step 28): it refuses to build a catalog whose clips, stills, posters or library files are not in the R2 bucket as they are on disk (`npm run media:upload` fixes that); then `npm run packs:check` (v2.0 step 7: the asset packs under `apps/web/public/packs`, every manifest, file and frame as committed). Then builds each app (type-check, then `vite build --outDir dist-deploy`) with the production env in the child process only: `VITE_GAMES_ORIGIN` = the game origin, `VITE_HOST_ORIGINS` = the web origin (no localhost: dev runs its own game origin), the Supabase URL and publishable key, `VITE_MEDIA_BASE`, and `VITE_SUPABASE_OFF` empty. The local `dist` folders stay localhost builds for `npm run preview`.
3. Checks the output before anything goes up: each `_headers` has the noindex rule and the CORS detach, the web's CSP names the game origin and Supabase, the game origin's names the web origin, `robots.txt` disallows everything, `sw.js` and the manifest exist, the bundle names the game origin, and no dev fixture is in the game origin's build; with a media base, both CSPs name the bucket's origin in `img-src`, `media-src` and `connect-src`, the web's `index.html` repeats it, `sw.js` has the `sap-media` route, `catalog/media.json` is in the build and the player's bundle carries the base.
4. Uploads with `wrangler pages deploy <dist> --project-name <project> --branch main` (the production branch), the game origin first, so a web build that names it is never live before it. Stdin is closed: Wrangler can never wait on a question. Step 37: the web app is uploaded from `apps/api` (`--cwd` of the command), so its Pages Functions (`apps/api/functions/`) and their config (`apps/api/wrangler.toml`: the bindings, the Supabase URL) go up with it; the output checks also read that config (the project name, the output folder, the Supabase URL of `apps/web/.env.local`, the bucket) and the script lists the project's secret NAMES and warns when one is missing.

Flags: `--dry-run` (build and check only), `--skip-build` (upload what `dist-deploy` holds), `--only=web` or `--only=games`.

The publishable key ends up in the built JavaScript by design (it is the browser's key; row level security limits it, `docs/supabase.md`). It is in no committed file: `dist-deploy/` and `.env.local` are git-ignored.

### First time (done on 2026-11-18)

The two projects were made with `npx wrangler pages project create <name> --production-branch main --force`. Wrangler 4.164 hands new Pages projects to Workers static assets unless `--force` is given (and from the repo root its detection stops at the workspace); with the projects in place, later commands go to Pages directly and need no `--force`. Pages needs no workers.dev subdomain and its free plan allows commercial use. A new project whose name is taken gets a different `*.pages.dev` address: then update `infra/deploy.json` and `infra/r2-cors.json` before the first deploy.

## What is public now

- Anyone with the link can open the app and play every catalog game; nothing is behind a login. The catalog, the library, the clips and the built code are public files, as they must be for the game origin to read them.
- Not indexed yet (below): search engines are asked to leave both sites out.
- The live app talks to the Supabase **dev** project (`snlqgkthdmxovzfccoko`): every visitor gets an anonymous user there, and their events, likes, saves and reports land in dev, under the same rules as in development (`docs/supabase.md`). A separate prod project is the owner's decision before launch (`docs/supabase.md` "Open decisions"); switching is a new URL and key in the env the deploy reads, then `npm run deploy`, plus the Auth URLs below in the new project.
- Ads are the app's own placeholder cards (`docs/ads.md`); no network code ships.
- Each upload also gets its own address, `https://<id>.<project>.pages.dev` (printed by Wrangler). Use those only to inspect files: the game origin lets only the production web origin frame it, so games do not load on a web preview address.

## Not indexed yet

Until the owner decides to launch, both sites send `X-Robots-Tag: noindex` on every response and serve a `robots.txt` that disallows everything. To launch: set `SEARCH_INDEXING = true` in `apps/web/src/hosting/headers.ts` and in `apps/games/vite.config.ts`, rewrite both `public/robots.txt` (`Allow: /` for the web app; the game origin can stay disallowed), drop the noindex checks from `scripts/deploy.mjs` and `tests/e2e/live/smoke.live.ts`, and deploy.

## Headers

Both `_headers` files are generated by the builds (Cloudflare Pages format): the web app's by `apps/web/vite.config.ts` from `apps/web/src/hosting/headers.ts` (unit-tested), the game origin's by `apps/games/vite.config.ts`. Pages joins the values when two matching rules set the same header, so no header is set by two rules that can match one path. Pages adds `Access-Control-Allow-Origin: *` to every file by default: each site detaches it on `/*` (`! Access-Control-Allow-Origin`) and sets it again only where another origin must read.

| Path | Web app (the feed) | Game origin |
| --- | --- | --- |
| Every path | CSP `connect-src 'self' <Supabase> <media>; img-src 'self' data: <media>; media-src 'self' <media>; frame-src <game origin>; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'` (`<media>` = the R2 bucket's origin, step 28), `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, geolocation, payment, USB off), `X-Robots-Tag: noindex`, no CORS | The full game CSP (`docs/game-host.md`: scripts and styles from itself, data from the web origin, pictures, sounds and fetches also from `<media>`, `frame-ancestors <web origin>`), CORP cross-origin, `nosniff`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`, no CORS |
| HTML, `sw.js`, the manifest (web) / `/`, `/play/`, `/builds/*` (games) | `Cache-Control: no-cache`: a deploy reaches a returning player on the next open (the service worker updates itself) | `no-cache` |
| `/catalog/*`, `/library/*`, `/packs/*` (v2.0 step 7: the asset packs, `npm run packs`) | CORS `*`, CORP cross-origin, `public, max-age=300, stale-while-revalidate=86400`, `Timing-Allow-Origin: *`, no `Vary` (the player reads them) | |
| `/assets/*` | `public, max-age=31536000, immutable` | the same, plus CORS `*` (a sandboxed build's module scripts) |

The feed's CSP is narrow on purpose: it closes framing, plugins and base rewrites, keeps step 23's connections and (step 28) takes pictures and media from itself and the media bucket only, without restricting scripts or styles until the ads origin is known (a real network adds `frame-src <ads origin>`, `docs/ads.md`). The built `index.html` carries `connect-src`, `img-src` and `media-src` as a `<meta>`. The service worker runs under the same header, so its fetches of R2 media need the bucket in `connect-src` too.

The game origin's dev fixtures (`apps/games/public/dev/`) are dropped from every build: they serve the dev server and the e2e only.

### The two origins are two sites

`pages.dev` is a public suffix, so `swipeandplay.pages.dev` and `swipeandplay-games.pages.dev` are different sites. Isolation is what the game origin is for, so that is fine, with one cost: Chrome keys its HTTP cache by the top site and the frame's site, so the player's requests for a game's JSON and assets do not hit what the feed prefetched (the warm card's held frame still hides the load). A custom domain with the game origin on a subdomain of the web app's (`play.<domain>` beside `<domain>`) brings the sharing back; buying a domain is the owner's call (setup 4) and nothing else changes but `infra/deploy.json`, `infra/r2-cors.json` and the Supabase Auth URLs.

## R2 CORS

The media bucket `swipeandplay-media` is public on its r2.dev address (`VITE_MEDIA_BASE`). Its CORS policy is `infra/r2-cors.json`: GET and HEAD from the two deployed origins and the two dev origins, any request header, 24 h preflight cache. Apply a change with:

```powershell
npx wrangler r2 bucket cors set swipeandplay-media --file infra/r2-cors.json --force
npx wrangler r2 bucket cors list swipeandplay-media
```

Before step 42 it allowed `http://localhost:5173` and `http://localhost:5174` only; since 2026-11-18 also `https://swipeandplay.pages.dev` and `https://swipeandplay-games.pages.dev`. Since step 28 the app reads its media from the bucket (below). The feed asks for clips and posters in CORS mode, so an origin missing from this list (a LAN address such as `http://192.168.1.20:5173`) gets no clips or posters from R2: add it here and apply, or leave `VITE_MEDIA_BASE` empty in that build.

## Media on R2 (step 28)

The preview clips (MP4 and WebM), their stills, the posters and the asset library's pictures and sounds are served from the R2 bucket `swipeandplay-media` (public on its r2.dev address, `VITE_MEDIA_BASE` in `apps/web/.env.local`). They also stay committed under `apps/web/public/catalog/assets/` and `apps/web/public/library/`, served by the web origin as before: tests, the design lint, the e2e and offline dev use those. Game JSON, `index.json`, `clips.json`, `library.json` and `media.json` are data and stay on the web origin only.

`npm run media:upload [-- --dry-run]` (`tools/catalog-form/src/media-cli.ts`, `src/media/`):

1. Refuses a stale catalog or library (the `catalog:check` floor), then reads every file the catalog and the library name and names each object by its SHA-256: `clips/<id>.<hash8>.mp4|webm`, `stills/<id>.<hash8>.webp`, `posters/<id>.<hash8>.svg`, `library/<template>/<slot>/<look>.<hash8>.svg|wav`, and (v1.2 step 6) a catalog game's own drawing `drawings/<id>/<slot>.<hash8>.png` (`/catalog/assets/<id>/<slot>.png`, the pixel tool's PNG the form writes). A changed file is a new key, so an object never changes.
2. Reads `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` from the ROOT `.env.local` (an R2 API token with Object Read & Write on this bucket only; never printed) and refuses any bucket but the one in `infra/deploy.json`. It signs its S3 calls itself (SigV4 with node:crypto, `src/media/sigv4.ts`, checked against AWS's published examples).
3. HEADs every key and PUTs only the missing ones, with `Content-Type` (`video/mp4`, `video/webm`, `image/webp`, `image/svg+xml`, `audio/wav`), `Cache-Control: public, max-age=31536000, immutable` and the file's SHA-256 as `x-amz-meta-sha256` (the payload hash is signed too). A key that holds other bytes stops the run: nothing is ever overwritten or deleted.
4. Writes `apps/web/public/catalog/media.json` = `{version: 1, objects: {<local path>: <key>}}`, sorted (the same files give the same bytes), then HEADs one object of each kind on the public address as the web origin (200, type, the cache header, CORS) and lists the bucket's total.

The deck media fix (found live after the first media upload and gated redeploy): a returning player's first visit read the catalog's index STALE (the service worker's `sap-catalog` cache was stale-while-revalidate, and the header above allows a day of `stale-while-revalidate` too), so the decks' new `preview` lines were missing and their tiles blank until the next visit. The catalog's manifests (`/catalog/[<folder>/]index.json`, `media.json`, `clips.json`) are now answered NetworkFirst by the worker (`src/hosting/sw.ts` `catalogRuntimeCaching`, the cache only offline or after 4 s) and the app asks for them with `cache: 'no-cache'` (a revalidation, a 304 when unchanged); game JSON and pictures stay stale-while-revalidate. A player whose browser still runs the previous worker gets the fixed one on the visit after the next deploy: that one visit can still show the old index.

The deck media step: the gated catalog's decks (`apps/web/catalog-v2/assets/<id>/`: `poster.svg`, `preview.mp4|webm|webp`) go up in the same run under the same kind of keys (deck ids are never v1 ids), and their entries go into the GATED folder's own manifest, `apps/web/catalog-v2/media.json` (served at `/catalog/v2/media.json` only behind the gate, read by the gated chunk), so a build without `VITE_SAP_V2_CATALOG=1` names none of them. Commit both manifests after an upload.

`--dry-run` lists what would go up and writes nothing (with the key it still HEADs, read only). `npm run catalog:check` fails while `media.json` lacks a published game's clip, still or poster or a library file, or names an older key than the file on disk (a re-recorded clip): run `npm run media:upload`, commit `media.json`, deploy. The old objects stay in the bucket for players still on the previous version.

How the app reads them (one resolver, `@sap/shared` `media.ts`): with a media base, `src/media/media.ts` fetches `/catalog/media.json` beside `index.json` (`loadCatalogIndex` waits for both), and every clip source, still, poster (card, grid and profile tiles) and every library file the prefetch warms resolves to `<VITE_MEDIA_BASE>/<key>`; a path without an entry loads from the web origin and is logged once; a manifest that cannot be read leaves everything local. The game origin's player does the same in its frame: it fetches `media.json` from the game JSON's origin in parallel with the game JSON and loads the game's pictures and sounds from R2 (`withResolvedMedia` in `@sap/engine`); the game JSON itself keeps its local `/library/...` paths. The switch is off in test and lint builds, with `VITE_MEDIA_OFF=1` (the e2e's dev servers) and in a dev build driven by automation (Playwright: the e2e and the clip recorder stay hermetic).

The service worker keeps what the feed loads from the bucket in its own cache, `sap-media`: CacheFirst (the keys never change), at most 150 objects for 30 days, emptied first if the origin runs out of quota, readable 200s only. The card's `<video>` and posters ask with `crossOrigin="anonymous"` (CORS requests: an opaque response could not be cut into the byte ranges a video asks for, and Chrome counts each at about 7 MB of quota); a range request the cache cannot answer is fetched whole (a clip is at most 600 KB) and later ranges come from the cache. The game frames are on the game origin, which has no service worker: the player's requests use the browser's HTTP cache (a year, immutable).

### Before launch: a custom domain with the CDN cache (the owner's decision and setup)

The r2.dev address is rate-limited and meant for development: Cloudflare does not put its CDN cache in front of it and may throttle a busy bucket. Before launch the bucket needs a custom domain on a Cloudflare zone, which serves it through Cloudflare's cache. It needs a domain on Cloudflare (setup 4's "custom domain later"), so it is the owner's call. Then:

1. Cloudflare dashboard, R2, `swipeandplay-media`, Settings, Custom Domains, Connect Domain: for example `media.<domain>` (Cloudflare adds the DNS record and the certificate).
2. A Cache Rule on that hostname, "Eligible for cache", respecting the origin's `Cache-Control` (the objects say a year, immutable). Without it Cloudflare caches by extension only, which leaves the `.wav` sounds out.
3. `VITE_MEDIA_BASE=https://media.<domain>` in `apps/web/.env.local`, then `npm run deploy` and `npm run e2e:live`. The keys and `media.json` do not change; the CSPs and the service worker follow the env. `infra/r2-cors.json` lists the requesting origins, so it changes only if the web or game origin moves.
4. Later, once no cached copy of the old app points at r2.dev, turn the r2.dev address off in the bucket's settings.
5. Step 41: a WAF custom rule on that hostname blocking paths starting with `/submissions/` (developers' uploaded zips live there under keys nobody else can derive, but they are never meant to be served; the owner's CLI reads them through the S3 API, which the rule does not touch).

With the game origin on a subdomain of the same domain ("The two origins are two sites" above), the player's and the feed's requests share the browser cache again.

## The server function (step 37)

The picture check (`docs/safety.md` "Pictures are checked") runs as **Cloudflare Pages Functions of the `swipeandplay` project**, on the web origin itself: no CORS, no new CSP entry (`connect-src 'self'` covers it), no workers.dev subdomain, no new project. The code is the workspace `apps/api` (`@sap/api`):

| Route | File | What |
| --- | --- | --- |
| `POST /api/photos/check` | `apps/api/functions/api/photos/check.ts` → `src/photoCheck.ts` | Screens a picture (body: the PNG or WebP, `Authorization: Bearer <the player's Supabase access token>`), stores an approved one in R2 at `photos/<user>/<sha256>.<ext>`, records every step in Supabase. Answers `{verdict: 'approved', key}` or `{verdict: 'refused'}`, else `{error}` with 401, 403, 405, 413, 415, 422, 429 or 503. v2.0 step 6: `?slot=<kind>` checks a v2 asset against the art spec first (422 `art`; `docs/engine-v2/art-spec.md`); in the code since step 6, live with the next deploy (no client sends a slot before step 16). |
| `DELETE /api/photos` | `apps/api/functions/api/photos/index.ts` → `src/photoDelete.ts` | Deletes the caller's pictures under `photos/<user>/` and (v1.2 step 1) its own creator games' posters and clips under `creator/<game id>/` (Delete my data calls it first). |
| `POST /api/comments`, `DELETE /api/comments/<id>` (v1.1 step 6) | `apps/api/functions/api/comments/index.ts` and `[id].ts` → `src/comments.ts` (+ `src/commentFilter.ts`) | A comment between accounts of 16 and over (JSON `{game, body}`): the caller verified (an account, adult), the attempt opened in Supabase (the daily limit), the filter (a word list, patterns, then Workers AI `@cf/cloudflare/clef`; fail closed), then stored and shown. Answers `{verdict: 'posted', comment}` or `{verdict: 'refused'}`, else `{error}` with 401, 403 (`not-allowed`, `handle`), 404 (`game`), 405, 413, 422, 429 or 503. DELETE: the author or the game's creator. `docs/safety.md` "Comments". |
| `POST /api/games/publish` (v1.2 step 1) | `apps/api/functions/api/games/publish.ts` → `src/publish.ts` (+ `src/gameText.ts`) | A creator game published for everyone once its checks pass (JSON `{game, poster?}`; a signed-in account): the template schema (`validateCreatorGame` of `@sap/templates`, bundled), `open_publish` in Supabase (the shape, every picture the caller's own with an approved screening, the id, not removed or paused, the daily limit of 10), since v2.0 step 9 other games' names (`@sap/shared` `nameProblems`, no model: refused `title` or `words` with `names`), the comment filter on the title and the words (word list, patterns, Workers AI clef, fail closed), the poster stored at `creator/<game id>/poster.<hash8>.webp` (screened like a photo when it shows the creator's picture), then `close_publish`: live at once. Answers `{verdict: 'live', id, creator, publishedAt, poster}` or `{verdict: 'refused', reason, names?}` (title, words, picture, game, limit, paused, removed, owner, account), else `{error}` with 401, 405, 413, 422 or 503. `docs/safety.md` "Creator games". |
| `POST`, `GET`, `DELETE /api/submissions` (step 41) | `apps/api/functions/api/submissions/index.ts` → `src/submissions.ts` | A developer's zipped HTML5 build (multipart: the fields and the zip; an account of 16 and over; at most 15 MB; 3 a day), stored at `submissions/<user>/<sha256>.zip` and recorded in review; the caller's list (builds and creator games); the caller's zips deleted. `docs/submissions.md`. |
| `POST /api/records` (v2.0 step 23) | `apps/api/functions/api/records/index.ts` → `src/records.ts` | A run that beat a game's record (JSON `{game, score, run}`; a signed-in account; 20 a day): `open_record_claim` hands back the game's own definition, the run is REPLAYED on the v2 runtime (`@sap/runtime/verify`; a v1 game converted by `@sap/deck/convert`) and `close_record_claim` keeps it only when the replay ends the same way with the same score. Answers `{verdict: 'record', record}` or `{verdict: 'refused', reason}`. Needs `20261127030000_records.sql` applied. The replay costs CPU (milliseconds to a second a call by game and length): the Workers free plan's 10 ms a request is too little, so the Pages Functions plan is the owner's item before it is deployed. |

Pages generates the routing (`_routes.json`) from `functions/`: only `/api/photos/check`, `/api/photos`, (step 41) `/api/submissions`, (v1.1 step 6) `/api/comments` and `/api/comments/:id` (v1.2 step 1) `/api/games/publish` and (v2.0 step 23) `/api/records` invoke a function; every other path is served as static files under `_headers` as before (`_headers` does not apply to function responses, which set `Cache-Control: no-store` and `nosniff` themselves).

**Config, committed** (`apps/api/wrangler.toml`, public values only): `name = "swipeandplay"`, `pages_build_output_dir = "../web/dist-deploy"`, `compatibility_date`, the Workers AI binding `AI` (`[ai]`), the R2 binding `MEDIA` on `swipeandplay-media` (written under `photos/`, `submissions/` and, since v1.2 step 1, `creator/` only), and `[vars] SUPABASE_URL` (the dev project; change it with the prod project). With a config file the project's bindings are managed from it, not the dashboard.

**Secrets, never in git** (Pages secrets of the production environment, read at deploy):

- `SUPABASE_PUBLISHABLE_KEY`: the browser key of `apps/web/.env.local` (every call to Supabase also carries the player's own token; there is no service key).
- `PHOTO_CHECK_SECRET`: 32 random bytes that `public.record_photo_check` wants (and, since step 41, `open_submission` and `close_submission`; since v1.1 step 6 `open_comment`, `close_comment` and `delete_comment`, since v1.2 step 1 `open_publish` and `close_publish`: the web functions' service secret; no new secret was made for comments or publishing). Supabase keeps only its SHA-256, in `private.photo_check_secrets` (no client can read it), so the secret itself exists only in the Pages project.

Step 41's owner side is not a Pages secret: the review CLI's `SAP_REVIEW_SECRET` lives in the ROOT `.env.local` of the owner's PC (`npm run submissions:secret`; Supabase keeps its SHA-256 in `private.review_secrets`), beside the R2 key the CLI downloads submitted zips with (`docs/submissions.md`).

`npm run photo:secret` (`scripts/photo-secret.mjs`) sets both: it reads the publishable key from `apps/web/.env.local` (refusing a secret key), makes the new secret, pipes each value into `wrangler pages secret put` on stdin (never on a command line, never printed or written to a file) and prints the SQL that registers the new secret's hash. Set on 2026-11-18. `--key-only` sets the publishable key alone.

**Rotating the secret:** `npm run photo:secret`; paste the printed `insert into private.photo_check_secrets ...` into the dev project's SQL editor (both the old and the new hash are now accepted); `npm run deploy` (Pages reads secrets at deploy); `npm run check:photos`; then paste the printed `delete from private.photo_check_secrets where hash <> '<new hash>';` so the old secret stops working. If the secret ever leaks, run the same steps at once: a leaked secret lets someone record verdicts only for their OWN account (the recorder records as the caller), never for another player.

**Logs:** the check logs one line per screening with the model's scores and token count (no player, no key, no picture): `cd apps/api && npx wrangler pages deployment tail <deployment URL> --project-name swipeandplay --format json` (the URL Wrangler printed for the upload).

**Checks:** `npm run test:unit` runs `apps/api`'s tests in Node (the bindings and Supabase faked); `npx wrangler pages functions build --outdir <scratch>` in `apps/api` compiles the bundle without deploying; `npm run check:comments` (v1.1 step 6, NOT part of `npm test`) calls the deployed comment function and Supabase as throwaway anonymous players (the refusals and the gates; no model call); `npm run check:photos` (step 37, NOT part of `npm test`) calls the DEPLOYED function as two throwaway anonymous players (refusals; the e2e fixture picture approved, stored, read back, deleted; one model call per run).

## Creator clips (v1.2 step 1): the recorder on the owner's PC

A creator game goes live for everyone poster first (the device draws the poster at Publish; the card plays the live engine preview over it, as for any game without a clip). Its clip is recorded afterwards by **`npm run clips:watch`**, a recorder that runs on the owner's PC during the beta (`tools/catalog-form/src/creator-clips-cli.ts`, the planner in `src/creator-clips/plan.ts`):

1. Every few minutes (3 by default) it asks Supabase for the published creator games (`public.creator_games`, the publishable key of `apps/web/.env.local`) and picks the ones without a clip, the longest waiting first, three a pass at most.
2. It records each with the catalog's own recorder (`clips/record.ts`: the web DEV server's `/?record=<id>` with the game seeded by init script, Playwright's headless shell on a fake clock, the game's own preview played for 20 s, the liveliest 7 s window clear of the title card, MP4 and WebM under 600 KB each, the still), about 40 s a game. A checked picture of the creator's is fetched from the bucket's public address and handed to the game with it.
3. It puts the three files in R2 under `creator/<game id>/preview.<hash8>.mp4|webm` and `still.<hash8>.webp` with the ROOT `.env.local` key (HEAD first; a key is never overwritten), then marks the clip ready with `public.set_creator_clip` and the owner's review secret (`SAP_REVIEW_SECRET` in the root `.env.local`, step 41's). Nothing of either file is printed.
4. Idempotent and safe to stop and start again: a game with a clip is never recorded again; a game published again while it was recorded is refused as stale (its new version is recorded at the next pass); a failure backs off 10 minutes, doubling, and a version is left alone after 5 failures until it is published again. Every pass logs one line, and one per game (`+` clip ready, `~` stale, `x` failed and why).

**How to run it** (the owner, in PowerShell from the repo root; the PC must stay on and the terminal open):

```powershell
npm.cmd run clips:watch                 # every 3 minutes until Ctrl+C (Ctrl+C finishes the game in hand, a second one stops at once)
npm.cmd run clips:watch -- --once       # one pass, then exit (exit 1 when a game failed)
npm.cmd run clips:watch -- --every 10   # every 10 minutes
```

It starts the web and game dev servers itself when they are not running (and stops them on exit); do not edit web, engine or game sources while it records (a dev-server reload fails that take: it is tried again later). Optional, the owner's choice: a Windows scheduled task that runs `npm.cmd run clips:watch -- --once` every 10 minutes at log-on (Task Scheduler, "Start in" the repo folder); none was set up from here.

**At launch (the owner's later decision):** the recorder moves off the PC to a hosted headless browser. Cloudflare Browser Rendering (Workers Paid plan for real use: the free plan allows about 10 minutes of browser time a day and 3 concurrent browsers at the time of writing, roughly 15 recordings a day; check Cloudflare's pricing) can run Playwright from a Worker, but ffmpeg does not run in a Worker, so the encode needs another home (a container); or a small VPS (a few dollars a month) running this same command under systemd, with the R2 key and the review secret in its environment. Until then a game without a clip shows its poster and the live preview, which is the product working as designed, only less lively in a grid.

## Supabase Auth URLs (the owner, in the dashboard; added by the owner on 2026-11-18, not checked from here)

Google sign-in (step 24) returns to a URL Supabase allows. In the project's dashboard, Authentication, URL Configuration:

- **Site URL**: `https://swipeandplay.pages.dev`
- **Redirect URLs**: `https://swipeandplay.pages.dev/**` and `http://localhost:5173/**`

Anonymous sign-ins need neither: the live site's guests work without them.

Since step 24 the app sends Google's way back as its own origin's root (`https://swipeandplay.pages.dev/` live, `http://localhost:5173/` in dev), so sign-in works from those two addresses only; a LAN address falls back to the Site URL and cannot finish (`docs/supabase.md`). The live CSP needs nothing more for it: the calls to Supabase Auth (`/auth/v1/user/identities/authorize`, `/auth/v1/token?grant_type=pkce`) go to the Supabase origin `connect-src` already names, and leaving for Google (`location.assign`) and coming back are top-level navigations, which no directive of the feed's CSP governs (`form-action` covers form posts only, and the app posts none). The Google round trip itself is the owner's manual test (`docs/safety.md` "Accounts and age"), with a Google account listed as a test user of the Google Cloud app (Testing mode).

## The live smoke test

`npm run e2e:live` (`tests/e2e/live.config.ts`, `tests/e2e/live/smoke.live.ts`; NOT part of `npm test`; it reads `VITE_MEDIA_BASE` from `apps/web/.env.local`, the value the deploy built in) opens the deployed web app on the Pixel 7 profile: the headers of both sites (the CSPs with the media bucket's origin, noindex, caching, CORS only on the shared data, `catalog/media.json`, no dev fixtures), then a first visit: the welcome, Play as guest (and Skip on the mood screen), the feed, (step 28) the first card's clip and poster from the R2 bucket (the MP4 source and the poster are `<VITE_MEDIA_BASE>/clips|posters/<id>.<hash8>.*`, asked for with CORS; each answers 200 with its type, `Access-Control-Allow-Origin` = the live web origin and the immutable cache header; the video plays that MP4 and the poster decodes), a vertical swipe to the next card, Play until the game reaches `playing` in its cross-origin sandboxed frame, an engine player frame (`allow-scripts allow-same-origin`, on the game origin) loading its library sprites from the bucket (`library/<template>/<slot>/<look>.<hash8>.svg`, 200, `image/svg+xml`), the service worker activated, the manifest installable (Chrome's own installability check over CDP: no errors), the anonymous Supabase session (`sap:auth`, `sap:cloud`, the sign-up and `feed_next` answering 200), no CSP violation in the page or any frame and no console error, and the shell opening offline; since step 24 also the Sign in screen: the age question, then Continue with Google reaching Google's own sign-in page with the project's callback (`redirect_uri` = `<project>.supabase.co/auth/v1/callback`), no CSP violation on the way; it stops there, no Google account is used. Each run leaves two anonymous users in the dev project (one marked adult, with a pending sign-in in its throwaway browser), like `npm run check:supabase`.

## Rolling back

Pages keeps every upload. To go back:

- **Dashboard** (fastest): Workers & Pages, the project, Deployments, the "..." menu of an earlier production deployment, "Rollback to this deployment". It is live in seconds; do the same on the other project when the release touched both (the game origin first when the bridge changed).
- **From the code**: `git checkout <earlier commit>`, `npm install`, `npm run deploy`, then back to `main`. `npx wrangler pages deployment list --project-name swipeandplay` lists the uploads with their commit.

A rollback never needs a cache purge: the HTML and the service worker are revalidated on every load and the hashed assets of every deployment stay addressable.

## Costs

$0. Cloudflare Pages' free plan: unlimited static requests and bandwidth, direct uploads from Wrangler, 20,000 files per site (the web app has about 225) and 25 MiB per file; R2's free tier (10 GB stored a month, 1 million Class A operations such as PUT and LIST, 10 million Class B operations such as GET and HEAD, no egress fees); Supabase's free plan (`docs/supabase.md` for its limits). No custom domain, route or paid feature was created (v1.2 step 1 added the one Pages Function route `/api/games/publish` and the bucket prefix `creator/`: posters, and clips from the owner's recorder). Step 37 added Pages Functions to the existing web project (they count against the Workers free plan: 100,000 requests a day) with a Workers AI binding (10,000 neurons a day free on every plan, about 300 picture checks; past it, on the Free plan, checks fail until midnight UTC and pictures stay on their devices; a Workers Paid plan is the owner's decision, `docs/safety.md` "Pictures are checked") and the R2 binding (screened pictures, at most 200 KB each). Check the providers' pricing pages before relying on a number.

The bucket holds 184 objects, 3,984,526 bytes (3.8 MB, about 0.04% of the free 10 GB) since step 28's first upload on 2026-11-18: 28 clips, 14 stills, 14 posters, 128 library files. A full upload is 184 PUTs plus a HEAD per object and one LIST per run. Every player's request for an object on r2.dev is a Class B read; behind a custom domain the CDN answers most of them from its cache.
