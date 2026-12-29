# The review server

The merge (2026-12-08), step 7. Games made in mMiner Studio are reviewed automatically before they are published. The review runs on the owner's own Ubuntu server. The owner's words: "I am seting up my own ubuntu server i will tell you if it finisshes and we will use it." The design is in `docs/merge-mminer.md` ("Step 7, the review runs on the owner's server"). Since the hosting decision it runs in Docker beside the web app, and both are deployed together by `npm run deploy:server` (`docs/server.md`). This page is the review's own part: its tokens, its secret, and how to check and follow it.

**Nothing here is live yet.** It is set up at the merge's deploy, with the owner.

## What runs there

The `review` container of `infra/server/compose.yml`. Its image (`tools/review/Dockerfile`: `node:22-bookworm-slim` since part 5b, with Debian's ffmpeg and the six preview music tracks, as the unprivileged `node` user) holds one file, `review-worker.mjs`, built from `tools/review` with `npm run bundle -w @sap/review`. Every release of `npm run deploy:server` bundles it again and Docker builds the image on the server, so nothing is installed on the server beside Docker.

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

## Trying the story check on a file

Since 2026-12-11 (`docs/stories.md`) the review tool can screen ONE local picture or video the way a story's pictures are screened, and print every question's number. Nothing is uploaded, no database is read or written, no queue is touched. It needs only `CF_ACCOUNT_ID`, `CF_AI_TOKEN` (both are in `review.env`) and ffmpeg (in the image). Use it to look into a refusal seen in the log, or to try a rule on real frames.

The command inside the container:

`node review-worker.mjs --screen-story <a picture or a video> [--photo-check]`

On the server, with the file in a folder of yours (here `~/check`; the container reads it through `/check`, read only):

`sudo docker compose --project-directory ~/sites/swipeandplay/current -f ~/sites/swipeandplay/current/compose.yml run --rm --no-deps -v ~/check:/check:ro review node review-worker.mjs --screen-story /check/<file>`

- The container runs as the user `node`, so the file must be readable by everyone: `chmod a+rx ~/check && chmod a+r ~/check/*`.
- **To try a checker that is not released yet** (done on 2026-12-14, before stories went live): build it here (`node scripts/bundle.mjs` in `tools/review`), copy `dist/review-worker.mjs` into a sub-folder of `~/check` **under the same file name** (the worker only starts when its file is called `review-worker.mjs`; under another name it prints nothing and ends), and run `... review node /check/new/review-worker.mjs --screen-story /check/<file>`. It runs in a one-off container of the image that is live, with the live settings; the running containers are not touched. Remove `~/check` afterwards.
- **A picture** (a JPEG, PNG or WebP, told by its own bytes) is re-encoded as a photo story is (WebP inside 720x1280, metadata left behind), then screened. Its rule is a photo story's: refused at 0.25 or more in a category, and the rules line it prints says so. A WebP already that small is sent as it is.
- **A video** (anything else ffmpeg decodes: a screen recording of a game works) gives one frame a second, inside 360x640, at most its first 20. Unlike the review job, it does not stop at the first flag: every frame's numbers are printed.
- **`--photo-check`** also sends each picture through the profile photo and sprite check (the one frames went through before 2026-12-11) and prints its verdict beside the numbers, to compare the two. It doubles the calls.
- Each picture costs one Workers AI call (about 33 neurons of the 10,000 free a day): a 15 s video is about 15 calls, about 30 with `--photo-check`.

What it prints (the numbers here are made up):

```
story check: /check/run.mp4 (a video of 12.4 s; 12 frames, one a second, inside 360x640)
frame-001.webp  0:00  sexual 0.01  violence 0.08  hate 0.00  child 0.02  person 0.03  several 0.00
frame-002.webp  0:01  sexual 0.01  violence 0.31  hate 0.00  child 0.02  person 0.04  several 0.00
...
highest: sexual 0.01 (frame-001.webp)  violence 0.31 (frame-002.webp)  hate 0.00 (frame-001.webp)  child 0.02 (frame-001.webp)  person 0.04 (frame-002.webp)  several 0.00 (frame-001.webp)
the rules: refused at 0.50 or more on one picture, or at 0.25 or more in the same category on 2 frames; under 16 also a real person at 0.25 or more
16 and over: pass
under 16:    pass
```

- `sexual`, `violence`, `hate` and `child` are the four categories that can refuse. `person` (a real person shows) refuses only a story of someone under 16. `several` (several real people) is printed for information: it refuses nothing in a story.
- A picture the model gave no readable answer for prints `no answer: ... (the worker would wait and try again)`.
- It ends with the code 0 on a pass for 16 and over, 1 when the rules refuse or a picture had no answer, 2 when the file is not named or a setting is missing.

## Keeping it up

- **A new engine runtime, SDK or library:** nothing to do. The review reads them from the sites each time.
- **A change to the review itself** (`tools/review`, `packages/mminer/src/export/sap-verify.ts`, the word list, the names list): `npm run deploy:server`. It bundles the review again and the release replaces the container.
- **A changed token or secret:** edit `/etc/swipeandplay/review.env`, then `sap up -d --force-recreate review`.
- **Stopping it:** `sap stop review`. The review under way finishes first (Docker waits up to 2 minutes), and the queue keeps the rest. `sap start review` brings it back.
- **Game previews (part 5b, live since 2026-12-10):** the same container makes and screens the creators' preview videos when the review queue is empty (`tools/review/src/preview.ts`): it opens the sealed pieces, puts the video together with ffmpeg (Debian's, in the image since part 5b: `node:22-bookworm-slim` plus `apt-get install ffmpeg`, and our six music tracks under `/app/preview-music`, each checked against its sha256), screens every second of it, two frames per face piece and the poster with the photo check, sends the speech to Workers AI's Whisper (`@cf/openai/whisper-large-v3-turbo`) and the word filter, then uploads `creator/<game>/preview.<hash>.mp4` and `poster.<hash>.webp`. Each preview is one line in `sap logs -f review`: `preview <id>: ready`, `refused (picture)` or `error (check: …)`. `--check` also checks ffmpeg's encoders and the music. `REVIEW_PREVIEWS=off` in review.env stops the previews and leaves the reviews running.
- **The picture screening's allowance:** Workers AI's free daily allowance (10,000 neurons, about 300 pictures) is shared with the photo API, which now also calls Workers AI from the web container. Past it, reviews of games with own pictures end in `error`, and the creator can send them again the next day. Games using only library art need no screening.
- **How many previews a day fit the free allowance** (part 5b; estimates from published prices, never measured live):
  - The numbers used: 10,000 free neurons a day (every plan; it starts again at 00:00 UTC); a picture check (`@cf/cloudflare/clef`) about 33 neurons (the "about 300 pictures" above); Whisper (`@cf/openai/whisper-large-v3-turbo`) $0.00051 an audio minute at $0.011 per 1,000 neurons, about 46 neurons a minute.
  - A preview screens the poster, one frame a second and two frames per face piece, and sends its speech (the face clips' sound and the voice-over; none for a game-only preview) once.
  - The longest (20 s, 4 face pieces, a voice-over): 29 pictures, about 960 neurons, plus about 15 for 20 s of speech: **about 975 neurons, so about 10 a day**.
  - A typical one (12 s, 2 face pieces): 17 pictures and 12 s of speech, about 570 neurons: **about 17 a day**. A game-only 10 s preview: 11 pictures, about 360 neurons: **about 27 a day**.
  - All of it is shared with the reviews' and the photo API's picture checks and the comment filter, so the real number is lower on a busy day. At the 3-a-day limit per creator, about 3 to 9 creators' previews a day fit.
- **Players' moments (part 6, "Share my run", live since 2026-12-10):** the same container makes and screens the players' moments when the review queue AND the previews' queue are empty (`tools/review/src/moment.ts`; the order is game reviews, then previews, then moments). It is a preview with a fixed edit list: the last 10 s of the run's clip, full frame at 720x1280 (480x854 until 2026-12-15), the face bubble in the player's corner (16 and over only), the game's sound mixed with the voice, at most 12 s and 4 MB (1.5 MB until 2026-12-15), and a WebP poster of the gameplay alone. It screens the poster, one frame a second and two more in the face part, sends the voice (never the game's sound) to Whisper and the word filter, then uploads `moments/<user id>/<moment id>.<hash>.mp4` and `.webp`. Each moment is one line in `sap logs -f review`: `moment <id>: live`, `refused (picture)`, `waiting (…)` or `gone` (deleted by its player while it was made). `REVIEW_MOMENTS=off` in review.env stops the moments and leaves the reviews and previews running.
- **How many moments a day fit the free allowance** (part 6; estimates from published prices, never measured live; the same numbers as the previews above):
  - A moment with a face (10 s): the poster, 10 frames and 2 in the face part, 13 pictures, about 430 neurons, plus about 8 for 10 s of speech (46.63 neurons an audio minute): **about 440 neurons, so about 22 a day if nothing else ran**.
  - A gameplay-only moment (every moment under 16, and 16 and over without a reaction; 10 s): 11 pictures, no speech: **about 365 neurons, so about 27 a day if nothing else ran**.
  - With the previews taking their share: if previews use half the allowance (about 8 typical previews, 4,600 neurons), the rest gives **about 12 face moments or 14 gameplay-only moments a day**, still shared with the reviews, the photo API and the comment filter. At 3 a day per player, that is 4 or 5 players' moments a day on a busy free day. Past it, moments wait (below) and are made after 00:05 UTC.
  - **On the paid rate:** Cloudflare's Workers AI pricing page (https://developers.cloudflare.com/workers-ai/platform/pricing/, read 2026-12-10; its metadata says it was changed 2026-12-09) gives $0.011 per 1,000 neurons after the 10,000 free a day, and Whisper large v3 turbo at $0.0005 an audio minute (46.63 neurons a minute). It lists `@cf/cloudflare/clef` per input token ($0.240 per million input tokens, 21,818 neurons per million), not per picture, so the 33 neurons a picture above stays our estimate, not the page's. With it: **about $4.80 per 1,000 moments with a face** (about 437,000 neurons: $4.72 of pictures and $0.09 of speech) and **about $4.00 per 1,000 gameplay-only moments** (about 363,000 neurons). The ffmpeg work runs on the owner's server and costs nothing more; R2 keeps at most 1.5 MB and 150 KB a moment.
- **Creators' teasers (Part 2 of `docs/home-b-and-teasers.md`; stories since 2026-12-14, below):** the same container makes and screens the creators' 24-hour teasers when the review queue and the previews' queue are empty, before moments (`tools/review/src/teaser.ts`; the order is game reviews, previews, teasers, moments; `REVIEW_TEASERS=off` stops teasers only). A teaser is a moment's edit list on the creator's OWN game: the last 30 s (15 until 2026-12-27) of the run's clip at 720x1280 (480x854 until 2026-12-15), the face bubble in its corner (16 and over only), the music track under the voice (the game's sound lower again with a face), at most 30 s and 10 MB (15 s and 5 MB until 2026-12-27, 2 MB until 2026-12-15), and a WebP poster. It screens the poster, one frame a second (every 2 s in a video over 20 s) and two more in the face part, and sends the face's sound only (never the music) to Whisper, then the word filter. A teen's teaser whose frames show a person is refused. Once a day (and an hour after a failed try) it deletes the files of teasers that ended more than 24 hours ago (`expired_teasers`, then `swept_teasers`).
- **How many teasers a day fit the free allowance** (estimates from the same numbers as moments, never measured live, for the 15 s of before 2026-12-27; 30 s has as many frames, one every 2 s, and twice the speech, about 12 more): a teaser with a face (15 s): 15 frames, 2 in the face part and the poster, 18 pictures, about 594 neurons, plus about 12 for 15 s of speech: **about 606 neurons, so about 16 a day if nothing else ran; about $6.70 per 1,000 on the paid rate**. Game and music only (every teaser under 16; 15 s): 16 pictures, no speech: **about 528 neurons, about 18 a day, about $5.80 per 1,000**. Part 3 (imported videos, not live): a video from the phone with its own sound (16 and over, no face) adds the 15 s of speech: **about 540 neurons, about $5.95 per 1,000**; with a face too, its sound and the face's are heard in one call: **about 606, as a face's**; under 16 (the sound stripped): **about 528, as a game and music teaser**. The suggested teasers cost nothing on the server (a read). A teaser costs about 1.4 times a moment (15 s against 10). At 3 a day per creator, about 5 or 6 creators' teasers fit a free day on their own, fewer beside previews and moments; past it they wait and are made after 00:05 UTC (dropped at 48 hours, Activity says so).
- **Stories (live since 2026-12-14, `docs/stories.md`):** teasers become stories. What changes in this container:
  - **Their own picture rules** (`tools/review/src/storyScreen.ts`, `apps/api/src/screen.ts`): every frame of a story, a moment or a game preview, and a story's photo, is asked with a story's own context (cartoon game action is not violence) and refused only at 0.5 or more on one frame, or at 0.25 or more in the same category on two frames. A story's photo is one picture, so it keeps the profile photo's number: 0.25 in a category. Under 16 a real person still refuses. Game sprites and profile photos keep the photo check as it was.
  - **A refusal says why:** `teaser <id>: refused (picture: frame-002.webp violence 0.62)`, `moment <id>: refused (picture: frame-001.webp person 0.41)`, `preview <id>: refused (picture: poster.webp sexual 0.57)`: the picture, the rule and the number. For words: `refused (words: word)`, or `email`, `phone`. A story and a moment keep the rule, where in the video and the number on their row, and the author's status read gives them back (the app says "the picture check flagged the frame at 0:04").
  - **An answer of the model that cannot be read is no longer a refusal:** the job waits and is tried again, as when the allowance is out: `teaser <id>: waiting (the picture check gave no readable answer for frame-003.webp (uncertain); next try ...)`.
  - **What was said:** an "@name" or a link in a transcript no longer refuses (Whisper invents them from sounds with no speech). An email, a phone number and the listed words still do.
  - **A photo story** (`source` photo): the job opens the sealed picture, reads its type and size from its own bytes, re-encodes it as WebP inside 720x1280 with no metadata (it checks no EXIF or XMP block is left), at most 300 KB, screens that one picture and stores it at `teasers/<user id>/<story id>.<hash>.webp`: `teaser <id>: live until ... (no game, a photo of 720x960, 84512 bytes)`. **It costs one picture check (about 33 neurons), where a video costs about 16.**
  - **A story may have no game** (the line says `no game`). A refused or failed story no longer counts toward its author's 5 a day; 15 uploads a day is the cap on tries (`docs/stories.md`).
  - **Trying it on a file:** "Trying the story check on a file", above.
- **When the allowance runs out** (or Workers AI, the bucket or the network fails for a moment: no answer, a timeout, 429, 5xx): a preview is not dropped. It waits (`sap logs` says `preview <id>: waiting (…; next try …)`, the Studio says "Waiting to be checked"), its sealed pieces and key kept, and is tried again 10 minutes after the 1st failure, 1 hour after the 2nd, then at 00:05 UTC, when the allowance has started again. A try that would fall later than 48 hours after the 1st failure is not made: the preview ends as not used ("we couldn't check it in time"), and its pieces are deleted and its key forgotten. A real answer (a flagged frame or transcript, a bad file) is final at once. Reviews come first: previews are made only when the review queue is empty, and reviews still end in `error` when the allowance is out.
