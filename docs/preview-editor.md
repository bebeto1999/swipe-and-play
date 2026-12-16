# The preview editor

Part 5a (the owner's decisions of 2026-12-09). The Studio's optional "Make a preview": a creator records their own play and, if they are 16 or over, face clips and a voice-over. They pick the best part of the play and one song from our library, and the result becomes the short video on the game's card. This part is the **client side only**: built, not live. Part 5b (the server: ffmpeg, screening, R2, the database, card playback) will build against the contract below. Until then, the upload stays behind a flag that is off, Publish is unchanged and the editor works on the device alone. A creator who skips the editor keeps today's preview.

- The contract in code: `packages/shared/src/preview.ts` (`@sap/shared/preview`, its own door, not in the index), with tests in `preview.test.ts`.
- Studio:
  - `apps/studio/src/studio/preview/` holds the editor's logic: `timeline.ts` (the pure editing rules), `keep.ts` (local data), `sweep.ts`, `access.ts` (the age rule), `capture.ts` (camera and microphone), `player.ts` (the live preview), `upload.ts` (the flagged send) and `record-words.ts`.
  - `screens/PreviewEditor.tsx` is the editor and `screens/PreviewRow.tsx` the row on Export's Swipe & Play card. "Rec" lives in `screens/Play.tsx`, and the flagged send in `screens/Publish.tsx`.
  - Tests: `apps/studio/test/preview-*.test.ts`.
- Recording the play test: `packages/mminer/src/play/record-play.ts`, wired in `packages/mminer/play-frame/play.ts` (the play frame only, never the runtime bundle that exports and hosted builds carry).
- Music: `apps/studio/public/preview-music/` (six MP3s and `NOTICE.txt`), made by `apps/studio/scripts/make-preview-music.mjs`.

## What the creator does

1. Export, Swipe & Play card, the "Video" row: **Make a preview** (optional).
2. No take yet: **Record my play** opens the play test with a hint. **Rec** records the running game, up to 60 s. Tapping it again keeps the take and returns to the editor.
3. The editor (portrait, 375×812 first) has a live preview with Play / Pause and a bar to scrub, then three lanes:
   - **Face** (16 and over only). Clips are recorded with the front camera: a 3-2-1 countdown, up to 10 s, a mirrored live view, then Retake or Use this.
     - *Before and after*: a clip goes before or after the game.
     - *Face bubble*: a clip shows in a circle over the game from the playhead; drag the circle to one of four corners.
     - Each piece can be trimmed, moved to the other side, mirrored or deleted.
   - **Game** (the band): the stretch of the take that is shown. Drag the band to move it and its handles to stretch it. "Show the whole screen" switches between cover and contain. With more than one take kept, a picker switches between them.
   - **Sound**:
     - one song from the library (or none), its level and where in the song the preview starts;
     - the game's own sound level, when the take has sound;
     - the voice in the face clips;
     - a voice-over (16 and over), recorded while the preview plays silent from the playhead, with its own level.
4. Undo (every change, one step per drag), **Done** (keeps the edit), **Cancel** (asks first if anything changed). **Delete my face and voice** removes every face clip and the voice-over from the device and from the kept edit, at any time.

The limits hold as the creator edits; there is no "invalid" state to fix later.

## The limits (`PREVIEW_LIMITS`)

| Rule | Value |
| --- | --- |
| The whole preview | at most 20 s |
| The game band | at least 5 s **and** at least half of the preview |
| One take of play | up to 60 s (the last 2 kept, plus the one the edit uses) |
| One face clip | up to 10 s; a piece at least 0.5 s; at most 4 pieces |
| The voice-over | up to 20 s, never past the end of the preview |
| The song | never runs out before the preview ends (`offsetMs + duration <= track length`) |
| Output | 720×1280 (9:16; 480×854 until 2026-12-15), 30 fps; the last 400 ms fade out (all sound) |

## Who gets the face and voice (the age rule)

The band comes from the account (`account.ts`, `gate.tsx`):
- `adult`: full controls.
- `teen`, an unknown band, or a guest: gameplay and library music only. The face and voice controls do not render at all, and the edit is stripped before it is kept or sent.
- The standalone Studio (no account): the controls show, but the first tap asks "Are you 16 or older?". "No" hides them for the session; a consent given earlier counts as "yes".

Before the first recording, a consent step shows the owner's exact words and a box to tick: "Your face and voice will be checked and shown with your game. You can delete them any time." The time of consent is kept with the recordings and cleared when they are deleted.

The server never trusts any of this (see "What the server re-checks").

## Where things are kept (never in the project)

- Record: IndexedDB meta `preview:<project id>` (`PreviewRecord`). It holds the takes, face clips and voice as refs (id, key, MIME type, ms, bytes), plus the kept edit and `consentAt`.
- Recordings: the blob store under `<project id>/preview/<id>`. Deleting the project deletes them with its other files, and `forgetPreview` is called beside `forgetAiRecord` when a project is deleted or a draft dropped.
- An index (`preview-projects`) lists the projects that have preview data. At start-up, `sweepPreviewsAtStart` lets go of the data of projects that are gone (a draft closed without saving), keeping saved games, the draft slot and the open game.
- Nothing about the preview is in the project, so nothing reaches an HTML export, a feed build or the review zip. A reload brings the edit and its recordings back.
- Not copied by Duplicate: the copy starts without a preview.

## The edit list (`PreviewEdit`, JSON, version 1)

```jsonc
{
  "version": 1,
  "layout": "before-after",              // or "bubble"
  "canvas": { "width": 480, "height": 854, "fps": 30 },
  "durationMs": 13500,                   // must equal what the pieces say (derivedDuration)
  "game":  { "media": "game", "inMs": 4200, "outMs": 14200, "atMs": 3500, "fit": "cover", "volume": 0.5 },
  "face":  [ { "media": "face-0", "inMs": 0, "outMs": 3500, "atMs": 0, "volume": 1, "mirror": true } ],
  "bubble": null,                        // { "corner": "top-left" | "top-right" | "bottom-left" | "bottom-right" } in "bubble"
  "voiceOver": { "media": "voice", "inMs": 0, "outMs": 6000, "atMs": 1000, "volume": 1 },   // or null
  "music": { "id": "chill", "volume": 0.6, "offsetMs": 0 }                                  // or null
}
```

- Every time is a whole number of milliseconds. `inMs` and `outMs` are inside the piece's own recording; `atMs` is where it starts in the preview.
- **Before and after**: the face pieces and the band follow each other from 0, with no gap and no overlap, in time order. The preview lasts until the last piece ends.
- **Bubble**: the band starts at 0 and the preview is the band's length. Face pieces sit inside the band, in order and not overlapping, in a circle 0.36 × the canvas width placed 0.05 × the width from its corner's two edges (`PREVIEW_BUBBLE`). The face is cropped to the circle (cover, centred).
- `mirror: true` means the face is shown as the creator saw themself while recording; the server flips it horizontally.
- `fit`: `cover` fills 9:16 and crops the edges; `contain` shows the whole take with bars.
- Volumes run from 0 to 1. Music is first evened out to −18 LUFS (`musicGain(track, volume)`), then scaled by its volume.

## The media pieces (`PREVIEW_MEDIA_RULES`)

| Name in the upload | Kind | Types (base, before `;codecs=`) | Cap | Longest |
| --- | --- | --- | --- | --- |
| `game` | the play take | `video/webm`, `video/mp4` | 12 MiB | 60 s |
| `face-0` … `face-3` | a face clip (the creator's voice in it) | `video/webm`, `video/mp4` | 4 MiB each | 10 s |
| `voice` | the voice-over | `audio/webm`, `audio/mp4`, `audio/ogg` | 1 MiB | 20 s |

- The whole request is capped at `PREVIEW_UPLOAD_MAX_BYTES` (about 29 MiB, including the edit list).
- Chrome, Android and Firefox give WebM (VP9 or VP8 video, Opus audio); Safari gives MP4 (H.264, AAC).
- Takes are recorded at the play frame's shape, at most 480 px wide with even sides (for example 480×1040), at about 30 fps and 1.2 Mb/s.
- **WebM from MediaRecorder has no duration in its header.** The lengths in the Studio's record come from our own timers. The server must take a piece's length from decoding (ffprobe with a full read), never from the header.
- The full take is uploaded, not trimmed on the device. The server cuts `inMs`..`outMs`.

## How it travels (the proposal: a second request keyed by the review id)

1. Publish runs exactly as now: `POST /api/reviews`, multipart, `build` (the zip) and `rules=yes`, answering 202 with `{ review: { id, status, reused } }`.
2. Then, only with the flag on and a kept edit: **`POST /api/reviews/<review id>/preview`** (`previewUploadPath(id)`), multipart, with the same `Authorization: Bearer <session>`:
   - `edit`: the edit list as JSON text, its media renamed to `game`, `face-<n>` and `voice`;
   - one file field per named piece (`game`, `face-0`, …, `voice`), with filenames like `game.webm`;
   - `consent=yes` when the edit has a face or a voice.
3. The answers part 5b should give:
   - `202 { preview: { status: "queued" } }` (statuses: `queued`, `making`, `ready`, `refused`, `error`; `PREVIEW_STATUSES`);
   - `400 { error: "<problem code>" }` for a broken edit;
   - `403 { error: "age" }` for a face or voice under 16 or without consent;
   - `404` for a review that is not the caller's;
   - `413` for too large;
   - `409` if the review is already decided and no longer takes a preview, if 5b wants that.
   - The Studio treats anything but 200 or 202 as "not sent". It shows "Your preview did not send. Your game is fine: its card plays the usual preview. Publish again to try." The game's review is never affected.

Why a second request and not a field in `/api/reviews`:
- The review dedups by the zip's sha256, and its 15 MB cap is sized for builds.
- Mixing media in would change both, and would make the build's review depend on a 20 MB video.
- Keyed by the review id, the preview can be re-sent (Publish again reuses the review) and replaced, and it fails on its own.
- The server needs no change until 5b adds the route.

## What the server re-checks (never trust the Studio)

Run `checkPreviewEdit(edit, { band, media })` from `@sap/shared/preview` on what arrived, with:
- `band` **from the database** (the account's age band), never from the request;
- `media` from the files themselves: the type sniffed from the bytes (not the declared one), the size, and the length from decoding;
- the edit's `version` (1), `canvas`, layout, shapes and integer times;
- the limits: total ≤ 20 s; band ≥ 5 s and ≥ half; face pieces 0.5–10 s, at most 4, in order, contiguous (before-after) or inside the band (bubble); voice inside the preview; volumes 0–1;
- the age rule: no `face-*` file and no `voice` file at all under 16 or with an unknown band (a stripped edit list alone is not enough), and `consent=yes` whenever there is a face or a voice;
- every named piece sent, of its kind, type and cap; no unnamed file; each `outMs` within its recording's real length;
- `music.id` one of `PREVIEW_MUSIC`, and `offsetMs + duration` within the track. The server uses its **own copy** of the track, checked against the listed `sha256`, never a file from the client;
- the review id belongs to the caller.

It should then screen the face frames and the speech (voice-over and face clips) as the owner's safety rules say, assemble the video at 720×1280 (480×854 until 2026-12-15) and 30 fps with the fades, and store it.

## The music library

- Six loops (Upbeat 124 bpm, Chill 84, Epic 100, Funky 108, Retro 140, Calm 72), each 23–31 s, mono MP3 at 64 kb/s, about 1.3 MB in all.
- **Source:** made by us, in code, by `apps/studio/scripts/make-preview-music.mjs`. Every sound is a synthesised wave or seeded noise, with no sample, loop or song from anyone else (nothing was downloaded). The script encodes with the repo's `ffmpeg-static` and measures loudness with ffmpeg's `ebur128`.
- **Licence:** ours and free to use. Creators may put them under their previews, and the previews may be shown, shared and downloaded with the music in them, with no credit needed (`apps/studio/public/preview-music/NOTICE.txt`).
- **Loudness:** each file is gained to about −16 to −19 LUFS with peaks under −1.5 dBFS. The listed `loudnessLufs` lets the player and the server even them to −18 LUFS before the creator's volume applies.
- `PREVIEW_MUSIC` lists each file's bytes and sha256; a Studio test checks the files on disk against them.
- Re-running the script rewrites the six files; update `PREVIEW_MUSIC` from its output.

## For part 5b and the deploy

**Part 5b is built (not live):** the upload (`apps/api/src/previews.ts`, `POST`/`GET /api/reviews/<id>/preview`), the database (`supabase/migrations/20261210070000_previews.sql`), the review job's assembly and screening (`tools/review/src/preview.ts`, `previewMedia.ts`), the Studio's cut and status (`apps/studio/src/studio/preview/cut.ts`, `status.ts`), the card's playback and Save data (apps/web), and the privacy text (`docs/privacy-preview.md`). The steps to switch it on are in HANDOFF.md ("Previews, server side and playback"). The notes below were written for it; the microphone is now `microphone=(self)` for `/studio/` only, and the flag is `infra/deploy.json` `studio.previewUpload`.

- **The game take is cut before it goes (5b):** the Studio plays the band plus half a second on each side into a canvas and MediaRecorder (`cut.ts`, real time) and moves the band to match; if the cut fails, comes out bigger or misses part of the band, the whole take goes as before.
- **Microphone in production:** `STUDIO_PERMISSIONS_POLICY` (`apps/web/src/hosting/headers.ts`) is `camera=(self)` with the microphone off today, so face clips would record without sound and the voice-over would fail. When 5b goes live, add `microphone=(self)` there. This part did not touch apps/web.
- **The flag:** build the Studio with `VITE_SAP_PREVIEW_UPLOAD=1` only once `POST /api/reviews/<id>/preview` is live. Off (the default), Publish sends nothing more and reads nothing about the preview (a test proves it).
- The play frame's CSP already allows `media-src blob:`. The Studio's CSP allows `blob:` and `data:` media and `connect-src`. The music is served from the Studio's own origin (`/studio/preview-music/`).
- The fades (the last 400 ms), the face mirror and cover/contain are the server's to apply. The Studio's player shows them the same way.
- The card's playback, the status shown to the creator and the deletion of a preview on the server ("You can delete them any time") are part 5b's.

## Known limits of this part

- Tested in Chromium with fake camera and microphone (desktop, 375×812). **Not tested on iOS Safari or any real phone.** Safari records MP4; its `canvas.captureStream` and the play frame's audio tap are untested there.
- The game's sound is in a take only when its audio was already running when Rec was tapped (otherwise the take is silent and the editor says so).
- Library pictures in the HUD (images without CORS) are left out of takes so the canvas stays origin-clean; the game and text HUD are in them.
- Leaving the play test while recording drops that take.
