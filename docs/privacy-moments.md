# Moments ("Share my run"): what the privacy page says

Part 6 (the owner's design of 2026-12-09). The text below goes on the privacy page (`infra/sholagames-site/privacy.html`, next to "Game previews") **in the same deploy that switches moments on** (the migration `20261210090000_moments.sql`, the web functions and the review job with `REVIEW_MOMENTS=1`). It is not on the page yet, because nothing it describes is live yet.

## The paragraph (plain words, for the page)

> **Moments (optional).** While you play a game in the feed, your phone keeps up to the last minute of your play in its memory, and nothing else: it is thrown away when your next run ends, or when you close the app, unless you choose to share it. You can turn this off in Settings ("Keep my last 30 seconds"); it is off when "Save data" is on. After a great run (a new best, a record, or a place in this week's top 3) you can post the last 10 seconds to Home as a moment, under your handle. If you are 16 or over and say yes, you can add your face and your voice in a small bubble. Under 16, a moment shows the game only, under your handle and drawn avatar, with no counts. The words under a moment are written by us from your real score, never typed by you. When you post, the video is sent to us, locked so that only our checking service can open it. Our server puts the moment together, and an automated check on Cloudflare looks at its pictures and turns its speech into text, to check for words that break our rules. If it does not pass, it is not shown, and Activity tells you why. If our checks are busy, it waits and is tried again, for up to 2 days. The locked parts are deleted as soon as the check ends, whatever the result. A moment that passes is shown on Home and on your page, plays without sound until someone taps it, and can be liked, shared and reported. You can delete one of your moments at any time, and Delete my data deletes all of them. A moment stops being shown if its game is taken down. You can post at most 3 moments a day.

And Cloudflare's line in the list of services: "hosts the games, checks pictures, game previews **and moments**".

## What it rests on (for whoever changes it)

Every sentence of the paragraph is a fact of the code. If one changes, change the paragraph too.

| The paragraph says | Where it holds |
| --- | --- |
| the phone keeps up to the last minute in memory, nothing else, thrown away at the end | The game origin's keeper (`packages/mminer/src/play/keep-clip.ts`, hosted as `/assets/sap-keep-<sha8>.js`): two recorders in memory during a run only; `stop()` drops both on a preview, a restart and after every clip. The clip goes to the app at the game over (`sap:clip`) and lives in the card's state until the card is left or played again (`forgetClip` in `feed/GameCard.tsx`). Nothing is stored or sent unless Post is pressed. |
| Settings, "Keep my last 30 seconds"; off with Save data | `keepClip` in `settings/prefs.ts`; `useKeepClips` and `keepBlock` in `moments/keepClip.ts` (also off where the device can't: no MediaRecorder or captureStream, or 2 GB of memory or less) |
| a new best, a record, a place in this week's top 3 | The claim is the DATABASE's: `private.moment_claim` in `20261210090000_moments.sql` reads `game_records`, the week's board and `weekly_bests`, set in the last 20 minutes at that very score (`MOMENT_CLAIM_FRESH_MINUTES`); the client's words are never used |
| face and voice from 16 and with a yes; under 16 the game only, no counts | The composer draws no face controls unless the account is 16 and over (`moments/MomentComposer.tsx`); `public.open_moment` reads the band from `profiles` and refuses a face under 16 or without consent; the worker refuses a face again (`tools/review/src/moment.ts`). Counts are null for under 16 (`private.moment_row`). |
| the words are written by us | `private.moment_claim` writes the caption ("beat @awa's record on Paint Grab"); there is no free text in this version |
| locked so only our checking service can open it | `POST /api/moments` (`apps/api/src/moments.ts`) seals each piece (AES-256-GCM, a key per upload kept only in `private.moment_jobs`), under `reviews/<user>/moments/<id>/` |
| our server puts it together; Cloudflare checks pictures and speech | The `review` container (ffmpeg, 720x1280, at most 12 s and 4 MB; 480x854 and 1.5 MB until 2026-12-15); frames once a second (every 2 seconds in a video over 20 s) plus the face part and the poster through the photo check; Whisper then the word filter. **Wolof is a known gap**, as for previews. |
| not shown, Activity tells why | `public.finish_moment` 'refused' with a reason; Activity's "Your moments" (`activity/Activity.tsx`, `momentRefusedText`) |
| busy checks wait up to 2 days; the locked parts are deleted when the check ends | `MOMENT_RETRY` (part 5b's rule); `momentOne` deletes the pieces and `finish_moment` forgets the key on every end |
| Home and your page, muted until tapped, like, share, report | `home_feed` (about one post in five, never two in a row), `player_moments` (the profile's Moments tab), `PreviewMedia` (muted until tapped, one at a time, Save data shows the poster); reports keyed `moment:<id>` |
| delete one at any time; Delete my data deletes all | `DELETE /api/moments/<id>` (`public.delete_moment` answers the files' keys, the function deletes them); `DELETE /api/photos` deletes `moments/<user>/`, and `public.delete_my_data` the rows, likes, shares and jobs |
| stops being shown if its game is taken down | Every read shows a moment only while its game is published and not held, and its player not held (`private.moment_row`, `home_feed`) |
| at most 3 a day | `MOMENTS_PER_DAY` and `private.moment_opens` (a deleted moment still counts that day) |

Not promised, on purpose: a human look at each moment (the checks are automatic; Report pulls a live moment into the owner's review queue), and how long a moment stays up (until the player deletes it or the game is taken down; Home deals it for 7 days, the player's page keeps it).
