# Friend challenges

Step 31 (`zfhkcvs`, "Friend challenges via shareable links"). After a run, a player sends a friend a link that says "beat my score on this game". The friend opens it as a guest, plays, and sees whether they beat it. Built local-first: no server exists yet (steps 23 to 28 wait on the owner's setup), so everything below happens on the two devices.

- The token: `packages/shared/src/challenge.ts` (`@sap/shared`), with its own SHA-256 in `sha256.ts`.
- The web app: `apps/web/src/social/challengeLink.ts` (the link, reading it, the texts, the send), `social/challenges.ts` (what the device keeps), the card (`feed/GameCard.tsx`) and the profile (`profile/Profile.tsx`).
- Events: `challenge` in `docs/events.md`.

## The link

`/?g=<game>&c=<token>&s=challenge`, on the feed's origin.

- `g` opens that game first and skips the welcome, as any game link does (on the grid arm the game comes first among the tiles).
- `c` carries the challenge. `s=challenge` says how the visit came (`app-open.from: 'challenge'`).
- `l=fr` is there when the sharer's app is in French (2026-12-29; every shared link, `packages/shared/src/links.ts`). It picks the language of the preview a chat shows (`docs/server.md` "What a shared link shows"), never of the app that opens the link.
- The app reads `c` and `s` once, then drops them and `l` from the address bar, so a reload or a copied address bar does not count again. The challenge stays on that game's card for the app open; the profile's Challenges list keeps it after that, and its row opens the game with the target again.

The token, version `v1`, is readable on purpose (a parent or a teacher can see what a link carries):

```
v1.<game>.<target>.<id>.<issued>.<check>
v1.dune-dash.1240.Ab3_x-.t5xxb4.Q7aNl4XJ
```

| Field | What |
| --- | --- |
| `game` | The catalog id. It may contain dots, so a reader takes the other fields from the ends. |
| `target` | The score to beat: a whole number in decimal, from -1,000,000,000 to 1,000,000,000. No leading zeros, no `-0`. |
| `id` | 6 random base64url characters (36 bits). It tells two challenges of the same score apart on a device. It is not a person. |
| `issued` | When the challenge was made, in whole seconds since 1970, base 36. |
| `check` | The first 6 bytes of SHA-256 over `swipe-and-play:challenge:v1`, a newline and everything before the last dot, written in base64url (8 characters). |

Nothing about a person is in the link: no name, no guest id, no device, no account. The share text is generated, never typed: "Beat my 1,240 on Dune Dash".

A token that does not read is ignored silently, and the game still opens with no target. That covers a malformed token, an edited one (the check does not match), a token pasted onto another game's link, and a version this build does not know. The app logs `challenge {act: 'invalid'}`. Readers refuse unknown versions, so a later format is a new `v2`, never a changed `v1`.

## What the check protects, and what it does not

The check is **tamper-evident against casual edits only**. It is not a signature.

- **It stops** someone from changing the numbers in a link by hand. Change `1240` to `12`, swap the game, or alter the id or the time, and the app ignores the link. That keeps a forwarded link honest against the obvious edit.
- **It does not stop** a determined cheat. The salt ships in the web bundle, so anyone who reads the code (or this page) can mint a valid token for any score. The e2e does exactly that with Node's own SHA-256.
- **It says nothing** about whether the score was really played. The score comes from the game frame over the bridge (`sap:score`, `sap:over`), and the device keeps it. Anyone with the browser's tools, or a modified game, can report any number. Most third-party builds report no score at all; those never offer a challenge (below).
- **The friend's result is the friend's device's word.** "You beat your friend's 1,240" is computed on that device from the run it just saw.

Why that is acceptable for now: challenges are private, between two people who chose to send and open a link. Nothing is ranked, listed or shown to anyone else, so the worst case is a friendly lie between friends. Anything public (a leaderboard, creator stats, rewards) must wait for the server check below.

### The server-side check (after step 23)

Designed, not built: it needs accounts from step 24 and a signing function on the server (step 23 made the Supabase project and stores `play-start` and `play-exit` in `public.events` for 14 days; challenges have no table yet and stay on the two devices).

1. **Signed scores from the game origin.** The engine player, which runs on the game origin and not in the feed's page, asks a server function for a short-lived run ticket at `sap:mode play`. At `sap:over` it returns the run's score, length and the template's own checks (levels reached, inputs counted) with that ticket. The server signs `{game, score, run, at}` with a key that never reaches a browser. A challenge then carries that signature, and a `v2` token says so.
2. **Recorded runs.** The `play-start` and `play-exit` events of step 16 already describe every run (time played without pauses, last score, exit reason). The server cross-checks a challenged score against the sender's recorded run (a run that existed, lasted long enough for that score on that template, and ended with that score) and drops impossible scores.
3. **Third-party builds** keep "unverified": step 40's checker proves a build's `sap:score` and `sap:over` are well formed (`npm run sap:check`, docs/sdk.md), not that a score is honest. Their challenges stay device-only.

Until that exists, the token stays `v1` and every challenge is a private, device-trusted game between friends.

### Records (v2.0 step 23): the first score the server checks

A game's record ("Best · @sam · 1,300" on its card) is the first score the server checks, by the second way above taken further: the run's recording (its seed and its inputs) is replayed on the deterministic v2 runtime by the records function before the record is kept (`docs/engine-v2/README.md` "What step 23 built"). The record's tag can ARM a challenge against it ("Beat 1,300": the target shows under the live score, as a friend's does, and the run starts); that target is the server's checked record, not a token, and nothing is sent unless the run beats it (then the run itself is the claim). A player's own record offers "Challenge a friend to beat it", the usual `v1` token with the record's score. Friend challenges themselves are unchanged: still `v1`, still device-trusted.

## Which games offer a challenge

Only games that keep score:

- Every engine game: the engine's templates always report `sap:score`.
- A third-party build once it has sent a live `sap:score` during a run on this device. The play history remembers this (`PlayRecord.scored`). The bridge requires a score on `sap:over`, so a build that only ever sends that required number (often 0) never offers one.

The score must be a whole number within the token's range. A score of 0 counts.

## Sending

- **From the result sticker** after a run: "Challenge a friend" (or "Challenge back", after a run against a friend's challenge) is a ghost pill across the row under Play again and Next.
- **From the profile**: a ghost "Challenge" pill under each personal best of a game that keeps score. Its accessible name is "Challenge a friend to beat your 1,240 on Dune Dash".

Both use Share's route (`social/share.ts` `shareLink`). The token is made synchronously in the tap, so nothing is awaited before the share sheet. The route is the system share sheet first (title, the line "Beat my 1,240 on Dune Dash", and the link), else the copied link alone with "Link copied", else the link shown to copy by hand. A dismissed sheet is the player's answer: it is logged as `cancelled` and nothing is kept. Every other route keeps the challenge among the device's sent ones.

## Receiving

- The card shows the target as a small lime sticker on the panel's shoulder ("Beat 1,240"), and under the live score during the run. The Play pill stays the one pink fill.
- When a run ends at game over, the result sticker says how it went:
  - beat: "You beat your friend's 1,240."
  - tied: "You tied your friend's 1,240."
  - missed: "Not this time: your friend's 1,240 still stands."
- Each finished run is logged and counted against the challenge. Play again keeps the challenge. "Challenge back" sends a new challenge with the new score.
- A run that ends without a game over (a swipe away, Escape then Next) is not judged.

## On the device

`sap:challenges:<owner>` (`social/challenges.ts`, the owner is the guest id) holds `{v: 1, sent: {[id]: {game, target, at}}, received: {[id]: {game, target, issuedAt, at, tries, best?, last?}}}`, the newest 50 of each kind. Where storage refuses, it lives in memory.

The profile's Challenges list shows both kinds, newest first:

- received: "A friend's 1,240, beaten with 1,300", "A friend's 50, tied", "A friend's 0, your best -2", or "A friend's 7, not played yet"
- sent: "Your 1,240, sent to a friend"

A sent challenge has no outcome on the sender's device: the friend's runs happen on the friend's device, and only the server could join the two. That join is deliberately not built: it would link two players. Clear my history removes the challenges too.

The account seam is the same as steps 29 and 30: `ChallengesSync {push, pull?, clear?}`, with `merge` and `adopt(formerGuestId)` for step 24. The upsert of `(owner, kind, id)` keeps the earlier `at`, the larger `tries` and the higher `best`.

## Dev and the design lint

`?g=<id>&c=seed` stands for a valid challenge of 1,240 on that game, made with the real codec. It works in dev builds and in the design lint's `--mode lint` build only. In production, `seed` is a malformed token and is ignored. The lint's profile seed (`?profile=1&seed=<id>`) also adds a received challenge that the seeded run beat, and a sent one.
