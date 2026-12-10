# Game previews: what the privacy page says

Part 5b (the owner's decisions of 2026-12-09). The text below goes on the privacy page (`infra/sholagames-site/privacy.html`, "Games and pictures you make") **in the same deploy that switches previews on** (`infra/deploy.json` `studio.previewUpload`). It is not on the page yet, because nothing it describes is live yet.

## The paragraph (plain words, for the page)

Paste it as one more `<li>` in "Games and pictures you make":

> **Game previews (optional).** You can make a short video of your game, up to 20 seconds, for its card in the feed. It is made from your own play, and, if you are 16 or over and say yes, your face and your voice. Under 16, a preview shows the game only. When you publish, the parts you chose are sent to us, locked so that only our checking service can open them. Our server puts the video together, and an automated check on Cloudflare looks at its pictures and turns its speech into text, to check for words that break our rules. If the preview does not pass, your game goes live without it and we tell you why. If our checks are busy, it waits and is tried again, for up to 2 days. The parts are deleted as soon as the check ends, whatever the result. A preview that passes is shown on your game's card to everyone and plays without sound until someone taps it. It comes off the card when your game is unpublished, and it is deleted with Delete my data. You can make at most 3 previews a day.

And one word in the list of services, Cloudflare's line: "hosts the games, checks pictures **and game previews**".

## What it rests on (for whoever changes it)

Every sentence of the paragraph is a fact of the code. If one changes, change the paragraph too.

| The paragraph says | Where it holds |
| --- | --- |
| up to 20 seconds; the face and voice from 16 and with a yes | `PREVIEW_LIMITS`, `checkPreviewEdit` (`packages/shared/src/preview.ts`); `public.open_preview` (the band and `consent_at`) in `supabase/migrations/20261210070000_previews.sql`; the worker again (`tools/review/src/preview.ts`, refused `age`) |
| locked so that only our checking service can open them | `POST /api/reviews/<id>/preview` (`apps/api/src/previews.ts`) seals each piece with AES-256-GCM under a key made for that upload, kept only in `private.preview_jobs.seal` (no browser role can read it). The bucket's public address serves the sealed bytes only. `claim_preview` gives the key to the review job (its own secret). |
| the server puts it together | The `review` container on the owner's server (ffmpeg, `tools/review/src/previewMedia.ts`) |
| an automated check on Cloudflare looks at its pictures | Every second of the video, two frames inside each face piece and the poster go through the photo check (Workers AI, as for photos; `screenPhoto`) |
| turns its speech into text, to check for words | Workers AI `@cf/openai/whisper-large-v3-turbo`, then `screenWords` (the comment filter's rules). **Wolof is a known gap**: Whisper does not transcribe it, so Wolof speech is not checked for words. |
| goes live without it, we tell you why | `finish_preview` never touches the game's review; the Studio shows `previewRefusalText` after Publish |
| busy checks: it waits, for up to 2 days; the parts are deleted as soon as the check ends | A failure of the moment (Workers AI's daily allowance, the network) makes the job wait with its sealed pieces and key (`finish_preview` 'retry', `PREVIEW_RETRY`, at most 48 hours); on every end `previewOne` deletes the pieces and `finish_preview` wipes the key (so a copy left anywhere cannot be opened). Pieces never claimed are deleted with the review (DELETE /api/reviews) or by Delete my data (the jobs go with their reviews). |
| plays without sound until tapped | The feed card (part 5b's playback): only the card on screen plays, muted until tapped; "Save data" shows the still until tapped |
| comes off the card when unpublished; deleted with Delete my data | The trigger `games_preview_hide` clears the card's video when a game leaves published (the files stay, like the game's own, so the owner can put a wrongly pulled game back: `private.restore_preview`); the files are under `creator/<game>/`, which DELETE /api/photos deletes with Delete my data |
| at most 3 a day | `PREVIEW_UPLOADS_PER_DAY` and the limit in `open_preview` |

Not promised, on purpose: deleting one preview by itself (not built; unpublishing or Delete my data removes it), and a human look at each preview (the checks are automatic; Report still pulls a game).
