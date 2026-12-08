# The review server

The merge (2026-12-08), step 7. Games made in mMiner Studio are reviewed automatically before they are published. The review runs on the owner's own Ubuntu server. The owner's words: "I am seting up my own ubuntu server i will tell you if it finisshes and we will use it." The design is in `docs/merge-mminer.md` ("Step 7, the review runs on the owner's server"). Since the hosting decision it runs in Docker beside the web app, and both are deployed together by `npm run deploy:server` (`docs/server.md`). This page is the review's own part: its tokens, its secret, and how to check and follow it.

**Nothing here is live yet.** It is set up at the merge's deploy, with the owner.

## What runs there

The `review` container of `infra/server/compose.yml`. Its image (`tools/review/Dockerfile`: `node:22-alpine`, as the unprivileged `node` user) holds one file, `review-worker.mjs`, built from `tools/review` with `npm run bundle -w @sap/review`. Every release of `npm run deploy:server` bundles it again and Docker builds the image on the server, so nothing is installed on the server beside Docker.

It only makes outbound HTTPS calls, so **the container has no port, no port is opened on the server and no router change is needed**:

- **Supabase:** takes the oldest queued review and records the verdict.
- **The R2 bucket:** reads the uploaded zip and writes a published game's files.
- **Workers AI:** screens the creator's own pictures.
- **The two sites:** reads the studio's SDK, the library list and the engine runtimes as they are deployed, so the review follows every deploy by itself.

Uploads never wait on the review. The studio uploads to the web origin, and the review is queued. If the container is stopped, reviews wait in the queue and start again when it is back. A review cut off mid-way goes back to the queue after 15 minutes.

## Setup (once, with the owner)

These go with the server's setup in `docs/server.md` (the folders and the two settings files).

1. **The settings file**, `/etc/swipeandplay/review.env`. Its names, with what each one is, are in `infra/server/review.env.example`. Make it with `sudo nano /etc/swipeandplay/review.env`, then `sudo chown root:root /etc/swipeandplay/review.env && sudo chmod 600 /etc/swipeandplay/review.env`. The owner types the values on the server. They never go in a chat, the repository or a command line. `SUPABASE_URL`, `R2_BUCKET`, `SAP_WEB_ORIGIN` and `SAP_GAMES_ORIGIN` are not set there: each release brings them (from `apps/api/wrangler.toml` and `infra/deploy.json`, the web origin being `server.origin`).
2. **The tokens.**
   - **The R2 token:** in the Cloudflare dashboard, go to R2, then Manage API tokens, and create one with Object Read & Write on `swipeandplay-media` only. It is the review's own: the web container has another (`docs/server.md`).
   - **The Workers AI token:** go to My Profile, then API Tokens, and create one with the Workers AI template.
   - `CF_ACCOUNT_ID` is the Cloudflare account id, and `R2_ENDPOINT` is `https://<account id>.r2.cloudflarestorage.com`.
3. **The job's secret in Supabase.** `REVIEW_JOB_SECRET` is a new random secret (`openssl rand -hex 32` on the server). Supabase keeps only its SHA-256. Get the hash on the server with `printf %s "<the secret>" | sha256sum`. Then run this in the SQL editor: `insert into private.review_job_secrets (hash) values ('<the hash>');`. It is a different secret from the owner's `SAP_REVIEW_SECRET` (so the server cannot move developer submissions) and from the web's `PHOTO_CHECK_SECRET`.
4. **Check it.** After the first `npm run deploy:server`, this claims nothing. It must answer that the sites and the bucket respond:
   `sudo docker compose --project-directory ~/sites/swipeandplay/current -f ~/sites/swipeandplay/current/compose.yml run --rm --no-deps review node review-worker.mjs --check`
   The container's health check runs the same `--check` every 15 minutes (`sap ps` shows it; `sap` is the shortcut in `docs/server.md`).
5. **Follow it** with `sap logs -f review`. Each review is one line: `review <id>: published (u-…)`, `refused (title, picture)` or `error (…)`.

## Keeping it up

- **A new engine runtime, SDK or library:** nothing to do. The review reads them from the sites each time.
- **A change to the review itself** (`tools/review`, `packages/mminer/src/export/sap-verify.ts`, the word list, the names list): `npm run deploy:server`. It bundles the review again and the release replaces the container.
- **A changed token or secret:** edit `/etc/swipeandplay/review.env`, then `sap up -d --force-recreate review`.
- **Stopping it:** `sap stop review`. The review under way finishes first (Docker waits up to 2 minutes), and the queue keeps the rest. `sap start review` brings it back.
- **The picture screening's allowance:** Workers AI's free daily allowance (10,000 neurons, about 300 pictures) is shared with the photo API, which now also calls Workers AI from the web container. Past it, reviews of games with own pictures end in `error`, and the creator can send them again the next day. Games using only library art need no screening.
