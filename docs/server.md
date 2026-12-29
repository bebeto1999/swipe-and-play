# The owner's server

The merge (2026-12-08), hosting. The owner's decision: the web app (the feed, the studio and the server functions) and the automated review run on the owner's own Ubuntu server, in Docker, behind the owner's Cloudflare Tunnel, at a subdomain of `sholagames.com`. The game origin stays on Cloudflare Pages (`swipeandplay-games`), the media stay in the R2 bucket and the data stay in Supabase. This page is how it fits together, what the owner sets up once, and how to deploy, roll back and look after it. The review job's own setup (its tokens and its secret) is `docs/review-server.md`.

**Running, not public yet (2026-12-08).** The first release runs on the server (`web` on 127.0.0.1:8081; `review` stopped until its settings are typed), but the tunnel has no rule for the address yet: that is the cutover, with the owner (HANDOFF.md "Deploy progress"). Until then `https://swipeandplay.pages.dev` stays the web origin. The server's own handbook is `~/SERVER-NOTES.md` on the server (the port map, adding a site, Umami): read it before any server work.

## How a request goes

```
phone ──HTTPS──> Cloudflare (the <sub>.sholagames.com hostname; HTTPS ends here)
                   │ the tunnel "sholagames" (outbound from the server; no open port)
                   ▼
            cloudflared on the server ──http──> localhost:8081
                   ▼
            Docker: 127.0.0.1:8081 ──> the `web` container, port 8080: node server.mjs (apps/server)
                   ├─ /healthz              {"ok":true,"release":"<stamp>"}
                   ├─ /api/**               the matching function of apps/api/functions, as Pages runs it
                   │                          MEDIA ──> R2's S3 API (swipeandplay-media)
                   │                          AI    ──> Workers AI's REST API
                   │                          Supabase, Anthropic: as on Pages (fetch)
                   └─ everything else       the built app (apps/web/dist-deploy), as Pages serves it

            the `review` container (tools/review): no port; it only calls out
                   Supabase (the queue), R2 (the zips, the published files), Workers AI (pictures),
                   the web origin (the studio's SDK and library list), the game origin (the runtimes)
```

- **The static app.** The host serves `apps/web/dist-deploy` the way Pages does: its `_headers` file (the same rules, `!` removals and splats, the same default headers), clean URLs (`/about.html` becomes `/about`), the nearest `404.html` or else the app's `index.html` for an unknown path (the single-page fallback), ETags and `304`, ranges. The caching is whatever `_headers` says, so hashed assets stay `immutable` and `index.html` is revalidated. One difference from Pages (2026-12-28): a file missing under `/assets/`, `/studio/assets/` or `/share/` answers `404` with `no-store`, never the app's page. Another (2026-12-29): the app's page says what a shared link shows (below).
- **The functions.** `apps/api` is unchanged. The host maps its files to routes as Pages does (`[id]` params, `onRequest` and `onRequestGet`-style exports), gives each the same context (`request`, `env`, `params`, `waitUntil`), and finishes `waitUntil` work after the answer. The settings come from the container's environment. `MEDIA` and `AI` are the two Cloudflare bindings; the host gives the functions stand-ins with the same methods that go over R2's S3 API and Workers AI's REST API (`apps/server/src/r2.ts`, `workersAi.ts`).
- **Bodies.** A request body above 15 MiB plus 64 KiB (the review's zip limit with its form overhead) is refused with `413` before any function sees it, whether the size is declared or not. Bodies are streamed, never held whole by the host.
- **The visitor's address.** Cloudflare sends it as `CF-Connecting-IP`; the host passes the header through unchanged, as on Pages.

## What a shared link shows

2026-12-29 (the owner: "show extra info and the game picture not the app icon"). WhatsApp, Messages, Telegram, Instagram, Facebook, Discord and the like read a link's page once, run none of its scripts, and make the preview from the tags in its head. So the host writes those tags (Open Graph and Twitter's) into `index.html` for the address that was asked, `apps/server/src/linkPage.ts`:

| Link | Title | Line | Picture |
| --- | --- | --- | --- |
| `/?g=<id>&s=share`, any address with `g` | the game's name | "Best score: 5,005 by @sam.", then the game's line | the game's card |
| `/?g=<id>&c=<token>&s=challenge` | "Beat 5,005 on Beat Cube" | the game's line | the game's card |
| `/?creator=<handle>` | "@mia on Swipe And Play" | "See @mia's games on Swipe And Play" | the app's card |
| everything else, and a game or a player that is not there | Swipe And Play | Swipe. Play. No more choosing. | the app's card |

- **Words:** `packages/shared/src/linkCard.ts`, through the project's translation. English, or French when the link says `l=fr`: the app adds it to the links it makes in French (`packages/shared/src/links.ts` writes and reads every shared link), and whoever opens the link keeps their own language.
- **Pictures:** `/share/cards.json` and its JPEGs, part of the site and committed, made with `npm run catalog:cards` (`tools/catalog-form/src/cards/`: 1200 by 630, the game's still and its name, 150 KB at most: WhatsApp is said to leave out pictures above 300 KB), read once at start (the log says how many games have one). `npm run catalog:check`, and so the deploy, refuses a game without its card, or whose still or name changed since. A card's name carries its hash, so a changed one is fetched anew. A creator's game shows its own cover or poster when it is a PNG; a WebP does not show everywhere, so the app's card stands in.
- **What it asks Supabase** (`linkFacts.ts`): a creator's game, the best score, whether a player's page is there. Only for what reads links, never for a player opening the page; as a visitor without an account (the publishable key), so a hidden, deleted or unapproved game never shows. It waits 0.8 s at most, then shows the general words; at most 8 questions are out at once. Answers are kept a minute, in memory.
- **Safety:** nothing of the request is written back: the link is read into a game, a sound challenge or a handle, and `og:url` is made again from that on `SAP_WEB_ORIGIN`. Names and titles are escaped. The page keeps its headers and has an ETag of its own for each set of tags.
- **Settings**, both public and written by the deploy: `SAP_WEB_ORIGIN` (without it the page goes out as built, and the log warns) and `SAP_MEDIA_ORIGIN` (`apps/games/wrangler.toml` `MEDIA_ORIGIN`).
- **To look at it:** `curl -A "WhatsApp/2" "https://play.sholagames.com/?g=beatcube&s=share"`. Facebook and WhatsApp keep a preview for days; Facebook's Sharing Debugger asks again (its reader may keep an older `robots.txt` for a day). If a reader gets Cloudflare's challenge page in place of ours, its bot protection needs an exception for this hostname.

## The files

| File | What it is |
| --- | --- |
| `apps/server/` | The host (`@sap/server`): `src/main.ts` starts it; `headers.ts`, `static.ts` the Pages asset serving; `linkPage.ts`, `linkFacts.ts` what a shared link shows; `routes.ts`, `app.ts` the functions; `nodeHttp.ts`, `server.ts` Node's HTTP side; `r2.ts`, `workersAi.ts`, `env.ts` the bindings and settings. `npm run bundle -w @sap/server` makes one file, `dist/server.mjs`, with the functions built in. |
| `apps/server/Dockerfile` | The `web` image: `node:22-alpine`, the bundle and the site, as the `node` user. |
| `tools/review/Dockerfile` | The `review` image: `node:22-bookworm-slim` with Debian's ffmpeg (part 5b's game previews), `review-worker.mjs` and the six preview music tracks, as the `node` user. |
| `infra/server/compose.yml` | The two containers: locked down (read-only, no capabilities, no new privileges), restarted unless stopped, logs rotated (5 × 10 MB), memory capped (web 1 GB, review 1 GB), health checks. `web` is published on `127.0.0.1:8081` only. |
| `infra/server/activate.sh` | Puts one release live on the server; also the rollback. |
| `infra/server/web.env.example`, `review.env.example` | The names of the settings each container needs, with what each is. Names only. |
| `infra/deploy.json` `server` | The ssh alias, the folder, the port, the address (a placeholder until chosen), how many releases stay, where the settings files are. |
| `scripts/deploy-server.mjs` | `npm run deploy:server`: builds, bundles, assembles and (without `--dry-run`) uploads and activates a release. |

## The address

`infra/deploy.json` `server.origin` is `https://play.sholagames.com`: the owner picked it on 2026-12-08 (before that, a placeholder `<sub>` that a real deploy refuses and a dry run warns about). `apps/games/wrangler.toml` `HOST_ORIGINS` and `infra/r2-cors.json` name it too (in the repository; the bucket's CORS is set with Wrangler at the deploy). `www` and `ssh` are refused. Setting `server.origin` is the one change in this repository that moves the review's web origin and the release's checks. The built app names no origin of its own (the deploy checks that), so the same build serves the new address as it is.

These must name the new address too, before or at the first deploy:

1. **The game origin's `frame-ancestors`.** The games' CSP lets only the web origin frame them. `scripts/deploy.mjs` builds the games with `VITE_HOST_ORIGINS` = `web.origin`, then `server.origin` once it is set (not the placeholder), comma-separated, and checks the built frame-ancestors, img-src, media-src and connect-src name both. So: set `server.origin`, put the same two origins in `apps/games/wrangler.toml` `HOST_ORIGINS` (`"https://swipeandplay.pages.dev,https://<sub>.sholagames.com"`; the deploy refuses a mismatch), then deploy the games (`npm run deploy -- --only=games`). `npm run deploy:server` warns while the last games build does not allow the new address.
2. **The media bucket's CORS.** Add the address to `infra/r2-cors.json`, then `npx wrangler r2 bucket cors set swipeandplay-media --file infra/r2-cors.json --force` (`docs/deploy.md`).
3. **Supabase Auth URLs** (Authentication, URL Configuration): add `https://<sub>.sholagames.com/**` to the Redirect URLs; make it the Site URL when it becomes the main address. The app sends Google's way back as its own origin, so sign-in from the new address needs it (`docs/supabase.md`).
4. **Google Cloud's OAuth client:** if its Authorized JavaScript origins list the Pages address, add the new one. Its redirect URI is Supabase's callback and does not change.
5. **The live tests:** `tests/e2e/live.config.ts` reads `web.origin`. When the server becomes the main site, `web.origin` moves to it (and `docs/deploy.md` with it).
6. **Cloudflare's zone settings for the hostname:** Rocket Loader and Email Obfuscation must stay off for it (they rewrite pages, which the CSP refuses). A Configuration Rule for the hostname can turn them off without touching `sholagames.com`.

## Setup on the server (once, with the owner)

The server already has Docker and Compose, the tunnel and the ssh alias `sholagames-server` on the PC. None of these steps opens a port, changes ufw, or touches SSH or the tunnel's `ssh.sholagames.com` rule.

1. **The folders.**
   `mkdir -p ~/sites/swipeandplay/releases`
   `sudo mkdir -p /etc/swipeandplay && sudo chmod 700 /etc/swipeandplay`
2. **The two settings files**, `/etc/swipeandplay/web.env` and `/etc/swipeandplay/review.env`. Their names and what each one is are in `infra/server/web.env.example` and `review.env.example` (each release also carries them in its `env/` folder). Make each with `sudo nano /etc/swipeandplay/web.env`, type the values there, then
   `sudo chown root:root /etc/swipeandplay/*.env && sudo chmod 600 /etc/swipeandplay/*.env`.
   The owner types the values on the server. They never go in a chat, the repository or a command line. Public values (the Supabase URL, the bucket's name, the two origins) are not set there: each release brings them.
   - `PHOTO_CHECK_SECRET` is the same value as the Pages secret of the `swipeandplay` project (`npm run photo:secret` made it; Supabase keeps only its hash).
   - **Separate tokens for the two containers.** An R2 token each (R2, Manage API tokens: Object Read & Write on `swipeandplay-media` only) and a Workers AI token each (My Profile, API Tokens, the Workers AI template), so one can be revoked without stopping the other.
   - The review's job secret and its hash in Supabase: `docs/review-server.md`, step 3.
3. **The first release.** On the PC, with `server.origin` set: `npm run deploy:server -- --dry-run`, read the plan, then `npm run deploy:server`. The server's `sudo` asks its password during the activation. Then, on the server, `curl -s http://127.0.0.1:8081/healthz` answers the release's stamp.
4. **The tunnel's hostname rule.** Keep a copy first: `sudo cp /etc/cloudflared/config.yml /etc/cloudflared/config.yml.bak`. Then `sudo nano /etc/cloudflared/config.yml` and add these two lines **above** the last rule (`- service: http_status:404`), with the same indentation as the other rules, changing nothing else (the `ssh.sholagames.com` rule stays exactly as it is):
   ```
     - hostname: play.sholagames.com
       service: http://localhost:8081
   ```
   Check the file before restarting anything, because a broken file would also stop SSH through the tunnel:
   `cloudflared tunnel --config /etc/cloudflared/config.yml ingress validate`
   `cloudflared tunnel --config /etc/cloudflared/config.yml ingress rule https://play.sholagames.com` (must name `http://localhost:8081`)
   `cloudflared tunnel --config /etc/cloudflared/config.yml ingress rule https://ssh.sholagames.com` (must still name `ssh://localhost:22`)
5. **The DNS route and the restart.** `cloudflared tunnel route dns sholagames play.sholagames.com` (as when `sholagames.com` was routed), then `sudo systemctl restart cloudflared`. An SSH session that came through the tunnel drops for a moment; connect again.
6. **Check from the PC.** `https://play.sholagames.com/healthz` answers `{"ok":true,...}`; the app opens; sign-in, the studio and the review work once the address steps above are done.

## Deploying

**The games site goes first** (`npm run deploy -- --only=games`): a game that is published with an engine the game origin does not have yet is refused, and a song that is not there is silence. A real deploy asks the game origin for both and stops when something is missing.

`npm run deploy:server` on the PC:

1. Reads `infra/deploy.json` `server` and prints the remote plan.
2. Builds and checks the web app with `node scripts/deploy.mjs --dry-run --only=web` (the same build and checks as for Pages; it uploads nothing). It fails if the built app names the Pages origin, and warns if the games' last build does not allow the new address to frame them.
3. Bundles the host and checks it against the built app (`server.mjs --check`: the `_headers` file parses, no Pages-only files the host would ignore), then bundles the review.
4. Assembles the release in `apps/server/dist/release`: `compose.yml`, `activate.sh`, `.env` (the release's stamp, the port, the origins, where the bucket is read, the Supabase URL, the bucket), `release.json` (stamp, commit, whether uncommitted changes went in), `env/` (the two templates), `web/` (its Dockerfile, `dist/server.mjs`, the app as `site/`) and `review/` (its Dockerfile and `dist/review-worker.mjs`).
5. Without `--dry-run` only: checks that the game origin has the engine and the songs the app names, streams the release as a tar over `ssh sholagames-server` into `~/sites/swipeandplay/releases/<stamp>` (unpacked beside, renamed when complete), then runs its `activate.sh` there.

`activate.sh` points `current` at the new release, builds both images, swaps the web container and then the review's (`sudo docker compose build`, `up -d web`, `up -d`; the site is away only while web itself is swapped), and waits up to 90 seconds for `/healthz` to answer the new stamp. If it does not, `current` goes back and the previous release is started again. Then it keeps `previous`, removes releases beyond the newest five (never `current` or `previous`) and Docker's unused images.

`--dry-run` does everything on the PC and prints the plan; nothing connects. It needs no network and no Wrangler sign-in. `--skip-build` uses the app already built. A stamp is `YYYYMMDD-HHMMSS-<commit>`.

On the server:

```
~/sites/swipeandplay/
  releases/20261208-154459-22c5385/   compose.yml, activate.sh, .env, release.json, env/, web/, review/
  current  -> releases/<the live one>
  previous -> releases/<the one before>
/etc/swipeandplay/web.env, review.env  (root, 600)
```

## Rollback

`bash ~/sites/swipeandplay/previous/activate.sh` puts the release before back (its images are rebuilt from its folder, about a minute). Any kept release works the same way: `ls ~/sites/swipeandplay/releases`, then `bash ~/sites/swipeandplay/releases/<stamp>/activate.sh`. The settings files are shared by all releases.

## Looking at it

A shortcut for the server's shell (add it to `~/.bashrc` once):

```
alias sap='sudo docker compose --project-directory ~/sites/swipeandplay/current -f ~/sites/swipeandplay/current/compose.yml'
```

- `sap ps`: the two containers and their health.
- `sap logs -f web`: one line per function call (`api: POST /api/reviews 202 840ms`), failures (`api: ... threw ...`, `waitUntil: failed ...`), the start (`server: release ..., functions ..., settings set: <names>`; a missing setting is named with a warning: those functions answer `503 not-configured`).
- `sap logs -f review`: one line per review, as in `docs/review-server.md`.
- `cat ~/sites/swipeandplay/current/release.json`: what is live.

## Keeping it up

- **A changed secret or token:** edit the file (`sudo nano /etc/swipeandplay/web.env`), then `sap up -d --force-recreate web` (or `review`). The files are read when a container is created.
- **Node's security updates:** `sap build --pull && sap up -d`, or the next deploy after `sudo docker pull node:22-alpine && sudo docker pull node:22-bookworm-slim` (`--pull` also takes Debian's ffmpeg updates).
- **Disk:** a release is about 40 MB; five are kept. `sudo docker system df` shows the images.
- **A reboot:** Docker starts both containers again by itself (`restart: unless-stopped`); cloudflared is a systemd service.
- **Stopping:** `sap stop`. The web container finishes the answers under way (up to 30 s), the review finishes the review under way (up to 2 min), and the queue keeps the rest. `sap start` brings them back.
- **Never** for this app: a ufw change, a port on a public address, the tunnel's `ssh.sholagames.com` rule, SSH's settings, port 8080 (the owner's main site).
- **The main site's pages** (sholagames.com: the homepage, about, privacy policy, contact, `ads.txt`) are kept in `infra/sholagames-site/`, with how to change them. The privacy policy there describes this app's data: a change to what the app collects, keeps or shares updates it too.

## How it differs from Pages

- **Big uploads.** At most six bodies over 2 MB are taken at once (`UPLOADS_AT_ONCE` in `apps/server/src/server.ts`); the next one answers `503 {"error":"unavailable"}` without being read, and the app says to try again.
- **Time limits.** A call to Supabase is given up after 20 seconds, one to Workers AI after 60 (a streamed answer has none), a stored file after 2 minutes and any other bucket call after 30 seconds; the function answers `503` then. A comment not checked within 10 seconds is never posted.
- An `/api/...` path no function routes answers `404 {"error":"not-found"}`, and a method a function does not take answers `405 {"error":"method"}` with `Allow`. Pages would hand both to the app (`index.html`); the app never asks for either.
- `_redirects`, `_routes.json`, `_worker.js` and `_middleware` functions are not supported; the deploy refuses a build that has them.
- `MEDIA` and `AI` go over the public APIs with tokens instead of bindings. They cost the same (R2 operations; Workers AI neurons from the same daily allowance, shared with the review).
- `request.cf` does not exist (`apps/api` does not use it).
- Cloudflare's edge cache in front of the tunnel follows the same `Cache-Control` headers.
