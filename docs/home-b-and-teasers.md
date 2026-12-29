# Home B and Teasers (the owner's pick of 2026-12-10)

The owner looked at the design canvas "Swipe And Play: Home and Stories proposals"
(https://claude.ai/artifact/BPxxDviKMHnzQBf3hX19hn) and answered **"B with Teasers"**. This file is the spec both builds
follow. The drawn boards are copied in `docs/design/home-b-teasers/` (`HomeB.dc.html`, `StoryView.dc.html`, `StoryMake.dc.html`; plain HTML with inline styles, readable as text). The style is Afterglow
(`design.md`, `apps/web/src/styles/tokens.css`). The boards are a guide, not pixels: use the app's tokens, primitives and
icons, never the boards' inline hexes.

**Stories (the owner's feedback of 2026-12-11): `docs/stories.md` changes rules of Parts 2 and 3 below.** Anyone with an
account and a handle may post (no game needed); a story may be a photo; the game is optional for a photo or a video and
may be any published game; an optional caption for 16 and over; two more stickers; 5 a day that count; and the picture
check has its own rules for video frames. Where this file and `docs/stories.md` differ, `docs/stories.md` holds.

Nothing here goes live until the owner says so. Build locally, test, and trial-run each migration rolled back. Commit,
push, deploy and apply only on the owner's go.

## Part 1: Home B (shelves)

Home keeps everything it has (posts from `home_feed`, the search screen, the circles, Rising creators, Player of the week,
moments). From the top, it becomes:

1. **The header:** the name "Swipe And Play" (Unbounded), with two round icon buttons at the right: Search, which opens
   the existing search screen (`HomeSearch.tsx`, unchanged), and a crown, which opens **This week's crowns** (item 5's full
   list as a screen with its own history entry, like search). The search bar under the header goes; search is the icon.
2. **The circles row (stories):** as today, plus Part 2's teasers once that part is wired in. Part 1 leaves the row's
   look and data as they are.
3. **Game of the day:** one big card, the same game for everyone for one UTC day. The art is the game's poster or clip
   (as posts show it; muted clip while on screen, poster on Save data). Under it: "GAME OF THE DAY", the title, the best
   player when there is one ("Best · @handle · 1,110", with the face rules of the record pill), and a Play button that
   opens the game in the Feed. Chosen by the server from the last 7 days' published, visible games (never a game held or
   reported down, never a teen's game unless the counts rules allow it), favouring the games players keep playing, and
   rotating by the date so it changes daily. With too little data, a house game.
4. **Trending this week:** a horizontal shelf of up to 10 tiles (poster, title, "640 plays" where counts may show:
   never for a teen or unknown-band creator's game, the same rule as `game_counts`), ranked by plays in the last 7 days,
   with "#1" to "#3" on the first three. "See all" opens the same list as a screen.
5. **Crowns up for grabs:** a game that shows a best, "Best 66 · @yacinee" and a "Beat it" button that opens the game in the
   Feed. Ranked by plays this week, never the caller's own crowns. Since 2026-12-25 (the owner) it comes first, right over
   the game of the day, and looks like it: up to 10 big cards side by side, each with the game's preview (only the card in front plays),
   its title, the best and a wide red Beat it; the next card's edge shows. The full screen keeps the rows.
6. **Player of the week:** the existing card (`WeekPlayerCard`), moved up here, only when someone holds a crown this week.
7. **The posts** as today, under a heading: "From people you follow" while the posts are followed creators' (reason
   `followed`), then "More for you". The Rising creators card stays where it is among the posts.

Data: one new call, `public.home_shelves()`, answers the game of the day, trending and crowns up for grabs in one round
trip (counts only where allowed, handles through `private.record_holder`). Its migration is
`supabase/migrations/20261210100000_home_shelves.sql`, with `supabase/tests/home_shelves.sql` ending in a PASS error.
Without the server (tests, the seeded dev build), the device fills the shelves from the catalog it has.

## Part 2: Teasers (stories for creators)

A **teaser** is a creator's short video about one of their own published games. It lasts up to 30 s (15 until
2026-12-27; a video from the phone still 15), shows for 24 hours in the circles row, and opens the game.

- **Who:** a signed-in account with at least one published game that is visible (not held, not reported down). At most
  3 teasers a day (a deleted one still counts).
- **What it is made of:**
  - the creator's play of that game (the keeper's last run, `game/clip.ts`; its last 30 s at most, 15 until
    2026-12-27);
  - for 16 and over, with a yes, the creator's face in a bubble and their voice (as moments do);
  - one of our 6 music tracks, or none (the preview library, `apps/studio/public/preview-music/`);
  - one sticker from a fixed set: New game, Beat my score, Update, Coming soon. A sticker is data drawn by the viewer,
    never burned into the video. "Beat my score" reads the creator's live best on that game.
  - No free text anywhere.
  - Under 16: the game and music only. Their drawn avatar on the circle, no counts.
- **Making one:** a full-screen sheet in the web app (the board `StoryMake.dc.html`):
  - a picker of the creator's own published games;
  - the clip: "My last run" (a run of that game kept in this session), or "Play to record" (opens the game in the Feed;
    after the run, the result offers "Use for my teaser");
  - the Face and voice switch (16 and over), Music, Sticker;
  - "Checked before anyone sees it. Gone after 24 hours. 3 a day.", then **Share teaser**.
  Entry points: the "Your teaser" circle at the start of the row (shown only to accounts that can post one), and the
  result of a run of your own game ("Use for my teaser"). The moment composer (`moments/MomentComposer.tsx`) is the
  pattern to reuse.
- **The checks:** the same as moments. The upload goes to `POST /api/teasers`, sealed (AES-256-GCM, a key per upload kept
  only in a private jobs table). The review container on the owner's server puts it together with ffmpeg (9:16, at most
  30 s, the music mixed under the voice) and screens it:
  - frames once a second (every 2 s in a video over 20 s), the face part and the poster through the photo check;
  - Whisper, then the word filter.
  It is refused or passed, Activity says why when refused, and the sealed pieces are deleted when the check ends.
  - Temporary failures retry like moments.
  - Queue order: reviews, previews, teasers, moments.
  - The 24 hours start when it passes, not when it is posted. One not checked within 48 h is dropped, and Activity says so.
- **Seeing one:** the circles row shows creators with a live teaser first (a coral-to-cyan ring until all their teasers
  were seen on this device):
  1. followed creators;
  2. then Rising creators with a teaser (so a new creator reaches everyone);
  3. then today's circles (followed creators with a new game).
  A tap opens the viewer (the board `StoryView.dc.html`):
  - full screen, one segment per teaser in the progress bars, and taps right/left move between teasers and creators;
  - the creator's line (photo or drawn avatar, handle, RISING when rising, the age "3 h");
  - the sticker drawn over the video;
  - **Play <game>** (and swipe up) opens the game in the Feed;
  - Follow, Like (likes the game), Share (the game's link), and ··· with Report.
  It plays with sound when the Sound setting is on (2026-12-22), like posts, and on Save data shows the poster.
- **Reports:** a report keyed `teaser:<id>` pulls the teaser at once and puts it in the owner's review queue (moments' rule).
- **Deleting:** the creator deletes their own teaser from the viewer's ··· at any time. Delete my data deletes all of them
  (rows and files).
- **Expiry:** past 24 hours a teaser is no longer read anywhere. A daily sweep deletes the files of teasers expired
  more than a day ago.
- **Data:** migration `supabase/migrations/20261210110000_teasers.sql` (table, open, finish, delete, the circles read
  `public.home_teasers()`, the report and delete-my-data hooks), test `supabase/tests/teasers.sql` ending in a PASS error.
- **Privacy:** `docs/privacy-teasers.md`, the paragraph for sholagames.com's privacy page on the day teasers go live.

## Part 3: suggested teasers and imported videos (the owner's last add, 2026-12-10)

Parts 1 and 2 are LIVE (release 7c76658). Their migrations are applied: never edit `20261210100000_home_shelves.sql` or
`20261210110000_teasers.sql`. Every database change here goes in a NEW migration, `20261210120000_teasers_more.sql`,
with its test `supabase/tests/teasers_more.sql` (ending in a PASS error).

The owner: "If a user is new we should show other stories as recommendation. Also a teaser can be a plain video that the
user imports."

### A. Suggested teasers for new players

- **Who counts as new:** a guest, or an account that follows fewer than 5 creators. The number is a `private.rank_config`
  row, `teaser_suggest_until_follows` = 5.
- **What they get:** after the followed creators and the Rising creators, `public.home_teasers()` adds suggested creators.
  These are other creators with a live teaser, at most 10 (`teaser_suggest_max`), ranked by their games' plays in the last
  7 days, then the newest teaser.
- **Each suggested creator** carries `suggested: true`. They go through the same read rule (`private.teaser_visible`, held
  creators out, reported teasers out).
- **Teens are never suggested:** a creator under 16, or of an unknown age, is never suggested to strangers. They still
  show to their followers and on the Rising list, as today.
- **A player who is no longer new** (5 follows or more) sees no suggestions.
- **In the app:** a suggested creator's circle looks like the others, with its ring. The viewer's header line reads
  "Suggested" where a Rising creator's reads "Rising", and Follow is there as usual.

### B. Import a video as a teaser

- **The maker gets a third way to fill the clip,** next to "My last run" and "Play to record": **"From my phone"**. It
  opens the phone's file picker for a video (`accept="video/*"`). The teaser stays about one of the creator's own
  published games: the game picker, the sticker, Play <game> and the rules are unchanged.
- **The app makes the upload small before sending.** It plays the chosen video once and re-records it at 720x1280 (480x854 until 2026-12-15; 9:16,
  cover-cropped, like the run clip) with MediaRecorder from a canvas, at most the first 15 s. If the video is shorter
  than 3 s, it's refused with a plain line. The result must fit the existing clip piece's caps
  (`TEASER_MEDIA_RULES.clip`), so a phone's 40 MB original never goes over mobile data.
  - A "Use the part from…" start picker is optional. The first 15 s is fine for now.
  - It must work on Android Chrome and iPhone Safari. MP4 from Safari's MediaRecorder must pass the server's sniff.
- **The video's own sound:**
  - **16 and over:** kept, mixed under the music like the voice, and checked by Whisper and the word filter, the same as
    the face's sound. The face bubble stays optional on top.
  - **Under 16:** the sound is removed, so it's the video and our music only. The worker's existing rule refuses a teen's
    teaser whose frames show a person. Imported videos go through it too.
- **Checked like any teaser:** frames once a second plus the poster through the photo check, then the word filter on the
  speech. Refused teasers show their reason in Activity.
- **Server:** the upload says where the clip came from (`source`: `run` or `import`) and whether its sound is kept, and
  the database records it (a column on `public.teasers`, through `open_teaser`'s new version in the new migration). An
  under-16 upload claiming kept sound is refused, by the function and again by the database. The worker strips or keeps
  the clip's sound by that column.
- **Privacy text:** `docs/privacy-teasers.md` and the live page paragraph (`infra/sholagames-site/privacy.html`) change
  in two ways, both put live on the same day:
  - "made from a run of your own game" becomes "made from a run of your own game, or a video you choose from your phone
    (its sound is kept only from 16, and checked)";
  - "first to the people who follow you, and, if you are a Rising creator, to other players too" also says new players
    may see it as a suggestion (16 and over only).
