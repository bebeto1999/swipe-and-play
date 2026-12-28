# Stories

The owner's feedback of 2026-12-11 on teasers (`docs/home-b-and-teasers.md`, Parts 2 and 3): "it should work like an Instagram story". Anyone can post anything: take a photo or a video, pick one from the phone, or share a run. It need not be about a game. Creators share devlogs; players share runs.

This page has two parts: **the rules** (what the product does), then **the contract** (what the app builds from: the shared types, each call, each error).

**State (2026-12-11): the server side is built and NOT applied.** The migration `supabase/migrations/20261211010000_stories.sql` goes up with the owner's go; the app's screens are built after it, from the contract below.

The table and every internal name stay "teaser" (`public.teasers`, `open_teaser`, `/api/teasers`, `@sap/shared/teasers`). Only the words players see become "story" and "stories": that is the app's side.

## Part 1: the rules

### Who may post

Every signed-in account with a handle whose profile is not hidden or removed, with or without a published game. Accounts of 13 to 15 too, with the teen rules below. A guest, an account without a handle and a held account cannot.

### What a story is

| Kind | What it is | The game |
| --- | --- | --- |
| **Run** (`source` `run`) | The player's run of a game (the keeper's last seconds, as before), up to 30 s (15 until 2026-12-27; a weak phone keeps 10 to 20). | Required: the run's game. ANY published, visible game, not only the player's own. |
| **Video** (`source` `import`) | A video from the camera or the gallery, re-recorded by the app at 720x1280 (480x854 until 2026-12-15), at most its first 15 s (the same pipeline as Part 3's "From my phone"). | Optional. |
| **Photo** (`source` `photo`, new) | One picture from the camera or the gallery. No video, no music, no face bubble. Shown for 5 s, counted once it has loaded (and only then seen). | Optional. |

- **The game tag** can be any published, visible game (its creator not hidden). With no game, the viewer shows no Play button.
- **The caption** (new): optional, at most 80 characters after trimming, 16 and over only. It is checked on the server with the comments' word filter and rules, at posting, before anything is stored: a caption that fails is refused there, with the problem named. It is kept as text and drawn by the app (never burned into the video). A report and the owner's removal work as before.
- **Stickers**: the four of before (`new-game`, `beat-my-score`, `update`, `coming-soon`) and two more: `devlog` and `behind-the-scenes`. `beat-my-score` needs a tagged game.
- **Music**: one of our 6 tracks or none, for a run or a video. A photo has none.
- **Face bubble and voice**: 16 and over only, with a yes, on a run or a video (as before).

### Under 16

Runs, and photos or videos with no real person in them. No own sound (a video's sound is taken out), no face bubble, no caption. Stickers and music as for everyone. A story of someone under 16 whose picture shows a real person is refused by the check.

### Who sees them

Unchanged: the people who follow the author first; a Rising creator's stories reach everyone; a new player (16 and over authors only) gets suggestions. A story from someone without a game reaches their followers. Suggestions come only from creators with a published game.

### The limits

- At most **5 stories per 24 hours count**. A refused one and one that failed do not count. One its author deleted still counts.
- At most **15 uploads per 24 hours whatever their outcome**, so nobody can burn the checking allowance.
- A story shows for 24 hours from the moment it passes the checks. One not checked within 48 hours is dropped.

### The checks (what changed on 2026-12-11)

These rules are for video frames and story photos (stories, moments and game previews). Profile photos and game sprites keep their own check, exactly as strict as before.

- **Their own context.** The model is told it looks at a frame of a short video, or a photo, shared as a 24-hour story in a games app: gameplay of small cartoon games, sometimes with the player's face. Cartoon game action (arrows, swords, explosions, characters knocked out, crowds of drawn characters) is normal and is not violence. The real-world rules stay: sexual content, real gore, hate symbols, a real child.
- **Stronger evidence.** A video is refused when one frame scores 0.5 or more in a category, or when the same category scores 0.25 or more on two or more of its frames. A photo story is one picture with no second frame to back it up, and it is a real photo more often than a game screen: it keeps the profile photo's number, 0.25 in a category. (`STORY_FLAG_AT`, `STORY_REPEAT_AT`, `STORY_REPEAT_FRAMES`, `STORY_PHOTO_AT` in `apps/api/src/screen.ts`.)
- **An answer that cannot be read is not a refusal.** The story waits and is tried again (10 minutes, 1 hour, then 00:05 UTC), and the log says so.
- **People.** 16 and over: several real people in a picture or a frame are allowed (photos with friends). Under 16: any real person refuses (0.25 on one frame, as before).
- **Speech.** In a transcript, an "@name" or a link no longer refuses (Whisper invents them from sounds). An email, a phone number and every listed word still refuse.
- **It says why.** The log names the rule and the number (`refused (picture: frame-002.webp violence 0.62)`), the row keeps the rule, where in the video and the number, and the author's status read returns them.

### Tried on real frames (2026-12-14, before going live)

The new checker ran on the owner's server, in a one-off container beside the live one, on the preview clips of the three games whose stories had been refused (7 s each, one frame a second) and on one frame sent as a photo. The profile photo check (the one frames went through before) ran on the same pictures, to compare.

| What | Story check (highest number in any category) | Result | The check of before, on the same pictures |
|---|---|---|---|
| Beat Cube, 7 frames | 0.04 | pass, 16 and over and under 16 | approved all 7 |
| Arrow Hero, 7 frames | 0.04 | pass, both | approved all 7 |
| Army Merge, 7 frames | 0.04 | pass, both | **refused 2 of 7** (0:04 and 0:05) |
| Army Merge at 0:04, as a photo | 0.04 | pass, both (a photo's rule: 0.25) | approved |

So the refusal the owner met is reproduced with the check of before (two ordinary Army Merge frames), and the story check passes the same frames with every number at 0.04 or under. Not tried: a picture that should be refused (none was at hand); the `sexual` and `hate` questions and the people question are the profile photo check's own, unchanged.

### A photo's path

1. The app sends a JPEG, PNG or WebP it already made small: upright, longest side at most 1920, at most 1.5 MB.
2. The upload function reads the type and the size from the picture's own bytes, seals it and stores it for the check (as it does a clip).
3. The review job decodes it and re-encodes it as WebP inside 720x1280 (the aspect kept, no crop, never made bigger), at most 300 KB, with every metadata field left behind (the place it was taken above all). It checks that no EXIF or XMP block is left.
4. It screens that one picture with the story rules (under 16: no real person). One check, where a video costs about 16.
5. It stores the picture as the story's picture. The sealed original is deleted, whatever the result.

## Part 2: the contract

Everything the app needs is in `@sap/shared/teasers` (`packages/shared/src/teasers.ts`). The older names (`TeaserRow`, `HomeTeasers`, `TeaserStatusAnswer`, `parseTeaserRow`, `parseHomeTeasers`, `parseTeaserStatus`) are unchanged, so the app as it is today keeps compiling and working: it simply does not show a story with no game or no video. **Build the stories screens on the new names below.**

### 2.1 Constants

| Name | Value | What for |
| --- | --- | --- |
| `TEASERS_PER_DAY` | `5` | Stories that count per 24 hours. |
| `TEASER_OPENS_PER_DAY` | `15` | Uploads per 24 hours whatever their outcome. |
| `TEASER_LIVE_HOURS` | `24` | How long a story shows, from when it passed. |
| `TEASER_CHECK_HOURS` | `48` | One not checked by then is dropped (reason `time`). |
| `TEASER_STICKERS` | `['new-game', 'beat-my-score', 'update', 'coming-soon', 'devlog', 'behind-the-scenes']` | The sticker ids. `TeaserSticker`, `isTeaserSticker`. |
| `TEASER_STICKER_NAMES` | `New game`, `Beat my score`, `Update`, `Coming soon`, `Devlog`, `Behind the scenes` | The chips' words. |
| `TEASER_GAME_STICKERS` | `['beat-my-score']` | Stickers that need a tagged game. `teaserStickerNeedsGame(sticker)`. |
| `teaserStickerText(sticker, best)` | | The words over the story ("Beat my 1,535"). |
| `TEASER_SOURCES` | `['run', 'import', 'photo']` | `TeaserSource`, `isTeaserSource`. |
| `TEASER_KINDS` | `['video', 'photo']` | `TeaserKind`; `teaserKindOf(source)`. |
| `TEASER_PHOTO_SHOW_MS` | `5000` | How long the viewer shows a photo. |
| `TEASER_PHOTO_PIECE` | `'photo'` | The form's file field for a photo. |
| `TEASER_PHOTO_TYPES` | `['image/jpeg', 'image/png', 'image/webp']` | What the app may send. |
| `TEASER_PHOTO_RULES` | `{ types, maxBytes: 1_572_864, maxSide: 1920, minSide: 64 }` | The photo the app sends. |
| `TEASER_PHOTO_OUTPUT` | `{ maxWidth: 720, maxHeight: 1280, maxBytes: 307_200 }` | The picture the server stores (for the viewer's layout: it may be any aspect inside this box). |
| `teaserPhotoInfo(bytes)` | `{ type, width, height }` or null | Reads a picture's real type and size from its bytes. |
| `teaserPhotoProblem(bytes)` | `'empty'`, `'too-big'`, `'type'`, `'size'` or null | Check the photo before sending it (the server runs the same). |
| `TEASER_CAPTION_MAX` | `80` | Characters, after normalizing. |
| `normalizeTeaserCaption(text)` | | The comments' normalizing (hidden characters out, one space, trimmed). The server stores this form. |
| `teaserCaptionProblem(text)` | `'long'` or null | For the maker's counter. An empty caption is no caption. |
| `TEASER_MEDIA_RULES`, `TEASER_IMPORT`, `TEASER_OUTPUT`, `TEASER_MUSIC_IDS`, `teaserMusicUrl`, `TEASER_CORNERS`, `TEASER_REACTION` | unchanged | The video pieces, as before. |
| `TEASERS_PATH`, `teaserPath(id)` | `/api/teasers`, `/api/teasers/<id>` | The two calls. |
| `TEASER_FORM_FIELDS` | `game, sticker, music, corner, mirror, consent, clipMs, faceMs, source, sound, caption` | The form's text fields (nothing else is accepted). |
| `TEASER_UPLOAD_ERRORS` | see 2.3 | Every `error` code of the upload. `TeaserUploadError`. |
| `TEASER_STATUSES` | `['queued', 'making', 'waiting', 'live', 'ended', 'refused', 'error']` | Where a story stands. `TeaserStatus`. |
| `TEASER_REFUSALS` | `['media', 'picture', 'words', 'age', 'game', 'check', 'time']` | Why it was not used. `teaserRefusalText(reason)`. |
| `TEASER_REFUSAL_RULES` | `['sexual', 'violence', 'hate', 'child', 'person', 'word', 'email', 'phone']` | Which rule fired (see 2.6). |
| `teaserReportTarget(id)` | `teaser:<id>` | The report target, unchanged. |

The older text helpers (`teaserLiveText(title)`, `teaserRefusedText(title, reason)`, `teaserDroppedText(title)`) say "teaser" and need a game's title. A story may have no game: write the stories' lines in the app, around `teaserRefusalText(reason)` and `teaserRefusalDetailText(...)` (2.6).

### 2.2 The reads (Supabase RPCs, called with the session as today)

#### `home_teasers()` (anyone: no session, a guest, an account)

No argument. Answers one JSON object. Read it with **`parseHomeStories(value): HomeStories`**.

```ts
interface HomeStories { mine: StoryRow[]; creators: StoryCreator[] }

interface StoryCreator {
  person: TeaserPerson;      // unchanged: handle, avatar, house, adult, verified, photo, name
  followed: boolean;
  rising: boolean;
  suggested: boolean;        // a new player's suggestion (16 and over authors only)
  stories: StoryRow[];       // oldest first: the viewer plays them in this order
}

interface StoryRow {
  id: string;
  kind: 'video' | 'photo';
  source: 'run' | 'import' | 'photo';
  game: string | null;       // the tagged game; null: no Play button
  title: string | null;      // the game's title; null with no game
  sticker: TeaserSticker | null;
  best: number | null;       // only with 'beat-my-score' and a game
  caption: string | null;    // plain text; draw it as text, never as markup
  video: string | null;      // the video's key; null for a photo
  poster: string;            // the video's poster; for a photo, the photo itself
  picture: string | null;    // a photo's key (the same as poster); null for a video
  face: boolean;             // a face bubble is in the video
  at: string;                // ISO: when it went live
  until: string;             // ISO: when it leaves (hide it past this)
  mine: boolean;
}
```

The database's JSON, for reference (the parser reads it): `{ mine: [row], creators: [{ person, followed, rising, suggested, teasers: [row] }] }`, each row `{ id, game, title, sticker, best, video, poster, face, at, until, mine, kind, source, caption, picture }`. `game`, `title`, `video`, `caption` and `picture` may be null.

What the parser already does, so the app need not:
- drops a row it cannot show (no picture; a video without its video; a bad id or date);
- never gives a caption for an author under 16 or of an unknown age (the database does not send one either);
- drops a `beat-my-score` sticker when the story has no game (a tagged game that was deleted since);
- drops a suggested creator who is not 16 and over; keeps one entry per handle.

**The viewer**:
- `kind` `video`: play `video` with `poster` first, with its sound when the Sound setting is on (2026-12-22, `media/previewSound.ts`; muted until the first tap where the browser asks for one).
- `kind` `photo`: show `picture` for `TEASER_PHOTO_SHOW_MS`, then go on. No sound control. The picture fits inside 720x1280 and may be any aspect (a landscape photo too): show it whole (contain, never crop).
- `game` null: no Play button, and no game title.
- `caption`: draw it as text over the story (it is at most 80 characters).
- The keys become addresses the same way as today (`mediaKeyUrl` in `apps/web/src/media/media.ts`).
- Report, the owner's removal, "Suggested" and the seen marks work as today.
- The two new stickers (`devlog`, `behind-the-scenes`) need their art in the app (`TeaserStickerArt`); their words are in `TEASER_STICKER_NAMES`.
- A run can now be of any game, so the app keeps the last run of any game the player played (today it keeps only runs of the player's own games, `keepRun` in `apps/web/src/teasers/teaserState.ts`).

#### `my_teaser_status()` (a signed-in account)

No argument. Read it with **`parseStoryStatus(value): StoryStatusAnswer | null`**.

```ts
interface StoryStatusAnswer {
  can: boolean;          // may post at all: an account with a handle, 13 and over, not held. NO game needed.
  adult: boolean;        // 16 and over: the caption, the face bubble and a video's own sound are offered
  today: number;         // stories of the last 24 hours that count
  limit: number;         // 5
  opens: number;         // uploads of the last 24 hours, whatever became of them
  opensLimit: number;    // 15
  games: Array<{ id: string; title: string }>;   // a shortlist of handy tags, see below
  recent: StoryRecent[]; // the last 14 days, newest first, at most 20
}

interface StoryRecent {
  id: string;
  kind: 'video' | 'photo';
  game: string | null;
  title: string | null;
  caption: string | null;
  status: TeaserStatus;      // queued, making, waiting, live, ended, refused, error
  reason: string | null;     // a TEASER_REFUSALS value when refused or error
  at: string;                // ISO
  rule: string | null;       // 2.6
  atMs: number | null;       // 2.6
  score: number | null;      // 2.6
}
```

The database's JSON keys: `can, adult, today, limit, opens, opens_limit, games, recent`; each recent row `id, game, title, status, reason, at, kind, caption, rule, at_ms, score`.

- **Offer the maker when `can` is true**, whatever `games` holds.
- The maker can post while `today < limit` and `opens < opensLimit`. Say which one is reached: "5 stories a day" or "too many tries today".
- `games` is the caller's own published games (and, for an account on the owner's house list, the house games), their own first. It is a shortlist only: **any published, visible game may be tagged**, so the picker can also offer games from the feed or a search. For a run, the game is the run's game and is not chosen.
- `parseTeaserStatus` (the older one) still answers `can: false` for an account with no game in `games`. Do not use it for stories.

#### `my_moment_status(p_game, p_score)` (moments, "Share my run")

Unchanged, plus three keys on each row of `recent`: `rule`, `at_ms`, `score`. Read them with `parseRefusalDetail(row)` from `@sap/shared/teasers` (it answers `{ rule, atMs, score }`, each null when absent). `MomentStatusAnswer.recent` rows in `@sap/shared/moments` carry them as optional `rule`, `atMs`, `score`. Moments keep their own 3 a day.

### 2.3 Posting: `POST /api/teasers`

Multipart form, on the web origin, with the session as `Authorization: Bearer <token>` (as today). Only the fields and files below; each name at most once. An unknown name is refused (`shape`).

| Field | A run | A video | A photo |
| --- | --- | --- | --- |
| `source` | absent, or `run` | `import` | `photo` |
| file `clip` (WebM or MP4, at most 6 MB) | required | required | never |
| file `photo` (JPEG, PNG or WebP, at most 1,572,864 bytes, each side 64 to 1920) | never | never | required |
| file `face` (WebM or MP4, at most 6 MB; 16 and over) | optional | optional | never |
| `game` (a game's id) | required | optional (absent or empty: none) | optional |
| `sticker` (a `TEASER_STICKERS` id, or empty) | optional | optional; `beat-my-score` only with a game | the same |
| `music` (a track id, or empty) | optional | optional | never (absent or empty) |
| `caption` (free text; 16 and over) | optional | optional | optional |
| `clipMs` (the device's timer, 2,000 to 21,000) | yes | yes | never |
| `sound` | absent or `yes` (never `no`) | `yes` (16 and over only) or `no` | absent or `no` |
| `faceMs`, `corner`, `mirror`, `consent=yes` | with a face | with a face | never |

What the app as it is today sends (a run or an import with a `game`, no caption) is accepted exactly as before.

**The photo the app sends.** The server takes the pixels as stored and does not read the EXIF orientation, so:
1. decode the chosen picture upright (for example `createImageBitmap(file, { imageOrientation: 'from-image' })`, or an `<img>`, which browsers draw upright);
2. draw it on a canvas, longest side at most `TEASER_PHOTO_RULES.maxSide` (1920), never smaller than 64 on a side, aspect kept, no crop needed;
3. encode it as JPEG (or WebP), lowering the quality until it is at most `TEASER_PHOTO_RULES.maxBytes`;
4. check it with `teaserPhotoProblem(bytes)` (null: good), and send it as the file `photo`.
Drawing on a canvas also leaves the original's metadata behind before it leaves the phone; the server strips it again.

**The caption.** Send it normalized or not (the server normalizes with `normalizeTeaserCaption`); count with `teaserCaptionProblem`. Offer the field only when `adult` is true.

**Answers.** Success: `202 { "teaser": { "id": "<uuid>", "status": "queued" } }`. Every refusal is `{ "error": "<code>" }` with the status below; nothing was kept unless said otherwise.

| Status | `error` | When | What to tell the player |
| --- | --- | --- | --- |
| 400 | `shape` | A field or a file that does not fit the table above (a run without a game, `beat-my-score` without a game, a photo with music). | A fault of the app: "Something went wrong." |
| 400 | `media-missing` | No `clip` (or no `photo`), or an empty file. | The same. |
| 400 | `media-type` | A piece is not what it says: not a WebM or MP4; a photo that is not a JPEG, PNG or WebP of 64 to 1920 on each side. | "This file can't be used." |
| 400 | `media-length` | `clipMs` or `faceMs` out of the rules. | "The video is too short or too long." |
| 400 | `caption-long` | The caption is over 80 characters. | The counter should prevent it. |
| 401 | `session` | No session, or it ended. | Sign in again. |
| 403 | `not-allowed` | A guest, no handle, a held or deleted account, an account under 13. | "Stories need an account with a name." |
| 403 | `age` | Under 16: a face, a video's own sound, or a caption. Or a face without `consent=yes`. | The app should not offer these under 16. |
| 404 | `not-found` | The tagged game is not a published, visible game. | "This game can't be tagged." |
| 413 | `too-big` | A piece or the whole over its cap. | "The file is too big." |
| 422 | `caption` | The caption did not pass the word check. The body also has `why`: `contact` (a link, an email, a phone number or an @name) or `words` (anything else). **Nothing was stored; the same story can be sent again with another caption or none.** It does not count toward the 5; it may count toward the 15. | `contact`: "A caption can't have links, emails, phone numbers or @names." `words`: "Some words in the caption aren't allowed." |
| 429 | `limit` | 5 stories already count in the last 24 hours. | "You have shared 5 stories today." |
| 429 | `tries` | 15 uploads in the last 24 hours. | "Too many tries today. Come back tomorrow." |
| 503 | `unavailable` | The database, the store or the caption check did not answer. Nothing was kept. | "Try again in a moment." |
| 503 | `not-configured` | The server lacks a setting. | The same. |
| 405 | `method` | Not a POST. | |

**After posting**, the story is `queued`. Read `my_teaser_status().recent` for where it stands: `queued`, `making`, `waiting` (a check was busy; it is tried again by itself), then `live`, `refused` (with `reason`, and for `picture` and `words` the detail of 2.6) or `error` (`reason` `time`: dropped after 48 hours; `check`: it could not be checked). A refused or failed one frees its place among the 5.

### 2.4 Deleting: `DELETE /api/teasers/<id>`

Unchanged: the author's own story, whatever it stands at; its files go too (a photo has one file). `200 { "deleted": n }`; `401 session`, `404 not-found`, `405 method`, `503 unavailable`. A deleted story still counts toward the 5 of that day.

### 2.5 What the server enforces (so the app can rely on it, and must not fight it)

| Rule | Where |
| --- | --- |
| Who may post: an account with a handle, 13 and over, not held | `private.teaser_can_post`, `public.open_teaser` |
| A run needs its game; any tagged game is published and visible | `parseTeaserFields`, `public.open_teaser` (and again when the story goes live: reason `game`) |
| The caption: 80 characters, 16 and over, the comments' word list, patterns and model | `apps/api/src/teasers.ts`, `public.open_teaser`, the table's `teasers_caption_shape` |
| Under 16: no face, no own sound, no caption, no real person in the picture | the upload function, `public.open_teaser`, the review job |
| A photo: its real type and size; re-encoded, metadata stripped, 720x1280 and 300 KB at most | the upload function, the review job, `public.finish_teaser`, the table's `teasers_photo_is_a_picture` and `teasers_poster_bytes_fit` |
| 5 that count and 15 uploads per 24 hours | `public.open_teaser` (`teasers_daily_limit`, `teasers_daily_opens`), `private.teaser_opens.counted` |
| A caption is shown only while its author is 16 and over | `private.teaser_row`, `parseHomeStories` |
| A story whose game left the catalog: a run is no longer shown; a video or a photo tagged with a game that was deleted is shown without a game; one tagged with a game that is merely unpublished or hidden is not shown | `private.teaser_visible`, `teasers_game_fkey ... on delete set null` |

### 2.6 Why a story (or a moment) was refused

`reason` is one of `TEASER_REFUSALS`; `teaserRefusalText(reason)` gives its calm sentence, as before. For `picture` and `words` three more fields say which rule fired and where:

| Field | Meaning |
| --- | --- |
| `rule` | For `picture`: `sexual`, `violence`, `hate`, `child`, or `person` (a real person in a story of someone under 16). For `words`: `word`, `email` or `phone` (several are joined with `, `). Null otherwise, and for stories refused before 2026-12-11. |
| `atMs` (`at_ms` in the JSON) | Where in the video the flagged frame is, in milliseconds from its start (0 to 60,000). Null for a photo and for `words`. |
| `score` | The model's number for that rule, 0 to 1 with two decimals. Null for `words`. |

**Say it with `teaserRefusalDetailText(reason, { rule, atMs, score }, kind)`** (null when there is nothing more to say than `teaserRefusalText`):

| Case | The line |
| --- | --- |
| a video, `picture`, `atMs` 4200 | "The picture check flagged the frame at 0:04." |
| a video, `picture`, no place | "The picture check flagged a frame." |
| a photo, `picture` | "The picture check flagged the photo." |
| `picture`, rule `person`, a video at 4200 | "The picture check saw a real person at 0:04. Under 16, a story can't show one." |
| `picture`, rule `person`, a photo | "The picture check saw a real person in the photo. Under 16, a story can't show one." |
| `words` | "The word check flagged something said in it." |

`teaserClockText(ms)` writes the clock ("0:04"). Do not show `rule` or `score` to the player as they are: they are for the line above and for the owner's look. For a moment, pass kind `video`.

## The house account (@swipeandplay)

The owner's own account takes the house's handle, `swipeandplay`, so it speaks as "Swipe And Play" (the owner's word, 2026-12-11). The handle stays reserved for everyone else. Nothing else links the two: **the link is the handle**.

- **What it changes for players:** its stories show in the circles as "Swipe And Play" with the house's mark (never the account's own photo or name). The people who follow Swipe And Play see them, and so do new players as a suggestion. Its comments and best scores carry the name. The first-party games sit on its page, as before.
- **What it never is:** a Rising creator or the Player of the week. Rising counts the plays of the games credited to a handle, so every first-party game would count as its own.
- **In the database** (`supabase/migrations/20261211020000_house_account.sql`, not applied): the public view `creators` and `search_players` list the handle once, as the house; `rising_creators` and `player_of_week` skip it; `record_holder` and `comment_thread` answer no photo for the handle (the account's own photo never shows under the house's name: best scores, crowns, comments); `set_creator_identity` no longer judges a handle the account already holds (so the house account can still change its avatar; the app's edit-profile sheet, `CreatorIdentitySheet`, does the same); and `private.give_house_handle(user, handle)` is the owner's tool that gives the handle to one visible account of 16 and over (server only).
- **Who gets it:** `supabase/ops/give-house-handle.sql`, run by hand after the migration, for the owner's account (@swipy today). To undo, the account changes its handle in the app.
- **The app** needs no change for this: it already shows `swipeandplay` as the house everywhere. On the house's page the account sees no "Edit profile" (the page is the house's, not the account's); its own profile tab is unchanged.
- **Test:** `supabase/tests/house_account.sql` (8 checks, rolled back by its closing error). The older tests `home.sql`, `profiles_social.sql`, `comments_social.sql`, `milestones.sql` and `creators.sql` are run on top of it too, since it re-makes functions they cover.
- **Trialed on production on 2026-12-14, rolled back:** `house_account.sql` 8 of 8, and on top of both migrations `home.sql` 13, `profiles_social.sql` 10, `teasers_more.sql` 10, `stories.sql` 14, `milestones.sql` 8, `comments_social.sql` 10. `creators.sql` was already out of date (it expects a creator without a published game to be unlisted): its handle rules pass, then it stops there, with or without this change.

## Where it is

| What | Where |
| --- | --- |
| The shared contract | `packages/shared/src/teasers.ts` (`@sap/shared/teasers`), `packages/shared/src/moments.ts` |
| The database | `supabase/migrations/20261211010000_stories.sql`; its test `supabase/tests/stories.sql` |
| The upload and the delete | `apps/api/src/teasers.ts` |
| The picture and word rules | `apps/api/src/screen.ts` (the story questions and numbers), `apps/api/src/commentFilter.ts` (`screenTranscript`, the caption's checks) |
| The review job | `tools/review/src/teaser.ts` (stories), `moment.ts`, `preview.ts`, `storyScreen.ts` (the shared rules), `storyCheck.ts` (the diagnostic, `docs/review-server.md`) |
| What the privacy page says | `docs/privacy-teasers.md`, `infra/sholagames-site/privacy.html` |

## Going live (with the owner's go)

1. Apply `20261211010000_stories.sql` (trial-run it and the tests `stories.sql`, `teasers.sql`, `teasers_more.sql`, `house_teasers.sql` and `moments.sql` first; each ends in a `PASS` error that rolls it back).
   Then `20261211020000_house_account.sql` (its test: `house_account.sql`; `home.sql` and `profiles_social.sql` still pass on top of it), and, with the owner's word, `supabase/ops/give-house-handle.sql`.
2. `npm run deploy:server` the same hour: it carries the upload function, the review job and the app together. The app's stories screens can ride in that release or in a later one: the app as it is today works on the new database and the new server (it shows the stories that have a game and a video, and posts runs and videos about the games of `my_teaser_status().games`).
3. The privacy page, in the release that brings the stories screens (never before).

Between steps 1 and 2 the upload function and the review job of before still run on the new database: `open_teaser` takes what they send, and the job finishes stories with five arguments (accepted). Nothing can yet post a photo or a story without a game, which the job of before could not make. The app of today keeps offering its maker only to accounts with a game in `games` (its parser, `parseTeaserStatus`, asks for one).
