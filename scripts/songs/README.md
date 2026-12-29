# The songs of the game maker

Ready-made songs of our own that creators put into their games (the Music tab in Assets, and the rule "Change the music"). Everything runs on the owner's PC; nothing here runs when the app is built or used. How the music works in a game: `docs/merge-mminer.md`, "Music in the games made here".

**A song that is hosted stays for good.** Published games play it by its id, and each game keeps the engine it was published with. So a hosted file is never renamed, changed or deleted, an id is never taken out of `songs.json` or given to another song, and there is never a way for a creator to bring in a song of his own: the songs in the two lists are the only ones.

## Where things are

| | |
|---|---|
| `scripts/songs/orders.json` | what each song is to be: id, moods, style, "good for", beats a minute, and either `take` (recorded already) or `prompt` and `lyrics` |
| `C:/Dev/Ace Step/output/maker-songs/` | the takes, and in `cut/` the finished songs with their numbers; not in the repo |
| `apps/games/public/assets/song-<id>-<8 of its sha256>.mp3` | the hosted files |
| `packages/mminer/src/library/songs.json` | what the engine needs to play a song |
| `packages/mminer/src/library/song-info.json` | what the maker shows: name, moods, style, length, size |

## Adding songs

1. **The order.** One line for each song in `orders.json`. The id is the name in small letters with hyphens, for good; `songTitle` makes the name from it. Look the name up on the web first: a known song or artist of that name means another name. The words are our own, and no prompt names or describes a real artist, band or song.
2. **Record:** `node scripts/songs/make.mjs --dry` says what is missing, `node scripts/songs/make.mjs` records it. It takes the graphics card one take at a time, waits while the games session needs it, never stops a program, and can be stopped and started again.
3. **Cut:** `node scripts/songs/cut.mjs [id ...]` finds the best loop of each take and writes the MP3. `--no-voice <id>` looks for a loop clear of places that sound like a voice. `noVoice: true` in the order is for a take a person has listened to and found nobody singing in.
4. **Measure:** `node scripts/songs/measure.mjs [id ...]` holds each song to the limits below, also in Edge with the engine's own loop code. A song that fails: `make.mjs --seeds=73,74 <id>` for two more takes, then cut and measure again.
5. **Host:** `node scripts/songs/measure.mjs --host [id ...]` copies what passed into the assets and writes the two lists. `--table` writes the section "Measured" below.
6. **French:** a new style, "good for" or mood needs its line in `apps/studio/src/i18n/fr-music.ts`; names stay as they are.
7. **Test:** `npx vitest run test/songs.test.ts` in `packages/mminer`, then the French test of the Studio, and after step 8 `test/songs-hosted.test.ts`: every hosted engine still finds its songs. `node scripts/songs/check.mjs` plays a small game with music in Edge and listens.
8. **The engine:** a changed line in `songs.json` makes a new engine (about 2.8 MB, kept for good like every other), so add songs in groups: `npm run dist -w @sap/mminer`, then `npm run engine:runtime`. Words in `song-info.json` are not in the engine and can change at any time. A song's first mood also decides which song its game gets on its card (`packages/mminer/src/export/song.ts`).
9. **Look at the diff before the commit:** new files only, no file gone, no line of an old song changed.

The scripts measure, they do not hear. Whether a song is good, and whether the words are sung right, only a person can say.

## The file

One channel, 64 kbit/s, -16 LUFS. First silence with a short sharp mark at 0.15 s, then beat 1 of the loop at 0.5 s, with 0.2 s of the song's own sound before the loop and after it. Decoders put a different length of silence before an MP3; the engine finds the mark and counts from there (`packages/mminer/src/runtime/loop.ts`), so the loop has no gap on any phone and the beats of the rules lie on the beats of the song.

A loop is a whole number of bars, 18 to 36.4 s long, best 28 s or more. A sung song begins with its first chorus and is 18 to 58 s long: from chorus to chorus where the take allows it. `entries` are the bars where a run may begin: each new run takes the next one.

## The limits

`measure.mjs` holds them (`LIMITS`); this is what they are for.

| What | Limit | Why |
|---|---|---|
| The joint of the loop | at most 4.5 dB unlike the places around it, no jump in the wave | nobody hears where it begins again |
| Silence inside | at most 0.35 s | a hole sounds like a fault |
| Quiet and loud places | not below -9 dB, not above +5 dB of the whole | the song lies under a game |
| Chorus and verse | at most 3 dB apart | the same |
| Beats | half of them within 20 ms of the grid, none more than 45 ms off, 90 % of them clear | the rules follow the grid |
| Beat 1 | at most 20 ms beside the drums | "On the beat" must hit the drum |
| A phone's small speaker | at most 10 dB quieter, 80 % of the beats clear | most people play on it |
| Voice in a loop | -30 dB or less | a loop has no words |
| Voice in a sung song | every line of the chorus at -18 dB or more | no line is missing |
| Loudness | -16.7 to -15.3 LUFS | songs can be changed without touching the volume |
| Size | 300 KB, sung 480 KB | it loads while the game already runs |

## The licence

The songs are made with ACE Music V1 Flash, under the "ACE Music v1 Flash Community License Agreement" of TimeDomain, Inc.: <https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/raw/main/LICENSE>. Read on 2026-12-29 by a machine, not by a lawyer. What it says about the songs made with it:

- They are ours to use as far as the maker of the model is concerned: it claims no rights in them (6.2), and they are not a copy of the model (1.5). We answer for what is in them.
- Commercial use is allowed (4.1). Above USD 500,000 of revenue in twelve months: write to them within 30 days, and a licence of its own after 90 days (4.2).
- A single song needs no credit line (end of 3). A product that runs the model for its players must show "ACE Music"; ours only carries finished songs, so it seems not to need one. A line in the credits would settle the doubt.
- Not allowed: training other AI models on the songs (5.3), imitating real singers, passing a song off as somebody's own recording (Exhibit A).

Nothing in it forbids a song inside a game file that a creator downloads and passes on. Still, `SONGS_IN_DOWNLOADS` in `packages/mminer/src/export/song-files.ts` stays `false` until the owner says yes: a downloaded file plays without music, and the maker says so. To switch it on, change that one line and the tests that expect it off. The Help text and the check follow by themselves.

## Measured

Written by `measure.mjs --table`. Seam, quiet and loud place, small speaker and voice in dB (voice: beside the whole; in a sung song the faintest line of the chorus), beats in ms off the grid (the middle one, the worst).

| Song | Take | Bars | BPM | Seam | Quiet | Loud | Beats | Small | Voice | KB | |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `bronze-shields` | bronze-shields_71 | 12, 24.2 s | 119.1 | 2.97 | −6.1 | 3.6 | 6, 20 | 8 | −35 | 195 | hosted |
| `quiet-marbles` | brickblitz_72 | 8, 25.4 s | 75.5 | 3.04 | −6.8 | 3.5 | 5, 14 | 9.9 | −59 | 205 | hosted |
| `small-planet` | glowcoil_72 | 12, 30.3 s | 95.2 | 3.99 | −8.5 | 2.8 | 5, 13 | 9.7 | −64 | 243 | hosted |
| `soft-signal` | heartmaze_72 | 12, 26.6 s | 108.4 | 3.54 | −2.9 | 2.3 | 6, 22 | 9.8 | −55 | 214 | hosted |
| `easy-sunday` | hoopflick_71 | 8, 24.8 s | 77.3 | 4.42 | −4.9 | 4 | 5, 15 | 9.4 | −62 | 200 | hosted |
| `barn-boots` | idlemine_71 | 10, 20.6 s | 116.3 | 3.38 | −3.2 | 2.1 | 6, 19 | 7 | −59 | 168 | hosted |
| `old-kingdom` | old-kingdom_71 | 12, 27.5 s | 104.5 | 1.58 | −4.1 | 4.7 | 20, 35 | 5.6 | −64 | 222 | hosted |
| `lemon-shade` | minigolf_72 | 8, 19.2 s | 100.1 | 2.83 | −5.7 | 3.5 | 10, 20 | 5.7 | −58 | 156 | hosted |
| `copper-blues` | copper-blues_71 | 8, 18.9 s | 101.6 | 2.51 | −5.5 | 4.6 | 5, 11 | 9.6 | −60 | 154 | hosted |
| `high-breeze` | skydip_72 | 8, 18.7 s | 102.6 | 4.15 | −5.2 | 3.4 | 5, 14 | 9.6 | −62 | 152 | hosted |
| `splash-street` | splash-street_72 | 12, 18.5 s | 156.1 | 2.97 | −2.1 | 2.6 | 6, 16 | 7 | −60 | 151 | hosted |
| `kitchen-sun` | kitchen-sun_71 | 12, 32.8 s | 87.9 | 3.5 | −7.3 | 3.8 | 11, 24 | 9.6 | −63 | 262 | hosted |
| `tall-waves` | tall-waves_72 | 12, 25 s | 115 | 2.58 | −3.4 | 3.5 | 5, 14 | 4.6 | −43 | 202 | hosted |
| `clockwork-mouse` | ticktrot_72 | 12, 20.9 s | 138 | 3.79 | −8.2 | 3.1 | 5, 19 | 7.4 | −64 | 169 | hosted |
| `picnic-blanket` | tiletrio_72 | 8, 19.7 s | 97.5 | 2.53 | −8 | 2.1 | 5, 15 | 5.7 | −59 | 160 | hosted |
| `rope-bridge` | cliffdash_61 | 12, 22.2 s | 129.9 | 3.21 | −4.5 | 1.9 | 10, 25 | 8.4 | −55 | 180 | hosted |
| `gecko-grand-prix` | driveover_61 | 16, 25.3 s | 152 | 2.26 | −1.5 | 1.5 | 7, 20 | 5.3 | −56 | 204 | hosted |
| `hay-wagon` | hillclimber_62 | 16, 32 s | 120 | 3.73 | −1.4 | 2.4 | 4, 14 | 4.3 | −33 | 256 | hosted |
| `tavern-table` | tavern-table_71 | 12, 27.4 s | 105.1 | 2.88 | −5.1 | 3.1 | 9, 24 | 9.4 | −61 | 221 | hosted |
| `all-lights-green` | trafficrush_61 | 12, 20.5 s | 140.2 | 2 | −2.5 | 3 | 16, 31 | 7.8 | −55 | 167 | hosted |
| `underwater-stars` | tunnelglide_62 | 16, 32.3 s | 119 | 4.23 | −8.4 | 3.7 | 8, 23 | 7.6 | −45 | 259 | hosted |
| `muddy-thunder` | wheelrush_62 | 16, 27.7 s | 138.5 | 2.24 | −4.3 | 1.3 | 12, 28 | 5.7 | −56 | 223 | hosted |
| `whole-wide-town` | neonwave_62 | 15, 27 s | 133.2 | 2.85 | −3 | 2.8 | 7, 22 | 5.8 | −11 | 218 | hosted |
| `kite-weather` | kite-weather_72 | 16, 31.3 s | 122.8 | 1.92 | −7.6 | 2.3 | 6, 18 | 5.5 | −57 | 251 | hosted |
| `evening-tram` | evening-tram_72 | 16, 33.9 s | 113.2 | 4.31 | −5.4 | 2.5 | 7, 21 | 8.9 | −59 | 271 | hosted |
| `rain-on-the-skylight` | rain-on-the-skylight_71 | 8, 25.1 s | 76.4 | 3.77 | −3.8 | 4.2 | 6, 17 | 9 | −48 | 203 | hosted |
| `moon-laundry` | moon-laundry_72 | 12, 30.9 s | 93.3 | 2.41 | −2.5 | 3.1 | 7, 20 | 9 | −45 | 248 | hosted |
| `paper-moths` | paper-moths_72 | 8, 21.7 s | 88.5 | 2.92 | −4.3 | 5 | 10, 21 | 8.2 | −53 | 176 | hosted |
| `cable-runner` | cable-runner_72 | 16, 22.1 s | 174.1 | 2.5 | −1.3 | 2.5 | 5, 16 | 9.1 | −54 | 179 | hosted |
| `jelly-bass` | jelly-bass_72 | 10, 19.1 s | 125.9 | 2.57 | −7.9 | 3 | 6, 23 | 9 | −59 | 155 | hosted |
| `noodle-stall` | noodle-stall_72 | 8, 20.3 s | 94.4 | 3.99 | −5.7 | 2.9 | 6, 15 | 9.1 | −60 | 165 | hosted |
| `strutting-pigeon` | strutting-pigeon_72 | 8, 18.4 s | 104.4 | 3.23 | −5.9 | 2 | 5, 15 | 8.3 | −56 | 150 | hosted |
| `silver-shoes` | silver-shoes_72 | 12, 24.2 s | 119.2 | 3.13 | −2.8 | 1.4 | 5, 13 | 8.6 | −59 | 195 | hosted |
| `pavement-chalk` | pavement-chalk_72 | 12, 31.1 s | 92.5 | 2.54 | −2.4 | 3.5 | 7, 29 | 9.6 | −55 | 250 | hosted |
| `brass-taxi` | brass-taxi_72 | 12, 26.8 s | 107.6 | 1.95 | −2 | 3.2 | 5, 13 | 5.6 | −61 | 216 | hosted |
| `dune-riders` | dune-riders_71 | 16, 31 s | 123.9 | 4.22 | −3.7 | 3.7 | 16, 36 | 5.3 | −60 | 249 | hosted |
| `final-floor` | final-floor_71 | 16, 25.6 s | 150 | 1.91 | −5 | 1.3 | 0, 40 | 7 | −66 | 206 | hosted |
| `coin-pocket` | coin-pocket_71 | 12, 20.4 s | 141.5 | 2.87 | −6.7 | 1.9 | 6, 20 | 6.2 | −61 | 166 | hosted |
| `chrome-sunset` | chrome-sunset_71 | 12, 26.9 s | 106.9 | 1.72 | −1.3 | 2.6 | 7, 21 | 5.7 | −54 | 217 | hosted |
| `cellar-steps` | cellar-steps_74 | 12, 31 s | 93 | 2.9 | −8.9 | 3.1 | 7, 19 | 8.9 | −56 | 248 | hosted |
| `skeleton-swing` | skeleton-swing_71 | 20, 33.6 s | 143 | 2.98 | −7 | 3 | 5, 16 | 7.1 | −63 | 269 | hosted |
| `penguin-parade` | penguin-parade_72 | 16, 32 s | 120 | 3.49 | −7 | 4.5 | 1, 21 | 4.6 | −38 | 256 | hosted |
| `missing-sandwich` | missing-sandwich_72 | 10, 21.8 s | 110 | 4.19 | −7.7 | 4 | 7, 17 | 7.9 | −58 | 177 | hosted |
| `grandmas-radio` | grandmas-radio_72 | 14, 29.1 s | 115.4 | 3.93 | −5.2 | 3.8 | 4, 7 | 3.8 | −10 | 234 | hosted |
| `run-for-the-train` | run-for-the-train_71 | 17, 27.2 s | 150 | 2.24 | −5.8 | 3.2 | 0, 39 | 3.3 | −6 | 219 | hosted |
| `three-little-dots` | three-little-dots_71 | 12, 22.6 s | 127.3 | 2.73 | −6.6 | 2.2 | 9, 21 | 7.1 | −11 | 183 | hosted |
| `sign-my-shirt` | sign-my-shirt_72 | 22, 33.9 s | 155.6 | 3.2 | −3.3 | 2.5 | 6, 24 | 3.1 | −8 | 271 | hosted |
| `scraped-knees` | scraped-knees_72 | 16, 29.1 s | 131.8 | 4.07 | −2.4 | 3 | 6, 21 | 4 | −8 | 234 | hosted |

Takes that were left out. Each song has a new order in the same style in `orders.json`.

| Song | Take | Why |
|---|---|---|
| `bronze-shields` | armymerge_71 | something like a voice (−16 dB beside the whole); its order asked for a reed pipe. If a person hears that nobody sings, it can come back with noVoice |
| `old-kingdom` | mergekeep_71 | something like a voice (−13 dB beside the whole); its order asked for a soft choir |
| `copper-blues` | pinpull_71 | a sudden loud place of 7.3 dB |
| `splash-street` | slippyderby_72 | something like a voice (−21 dB beside the whole); its order asked for a saxophone. If a person hears that nobody sings, it can come back with noVoice |
| `kitchen-sun` | snugpot_71 | a sudden loud place of 8.8 dB |
| `tall-waves` | swinghook_73 | a sudden loud place of 8.7 dB |
| `tavern-table` | kingdomguard_61 | a sudden loud place of 8.7 dB |
| `cold-march` | lastsquad_61 | a sudden loud place of 8.5 dB |
| `laser-weather` | skysweep_62 | something like a voice (−22 dB beside the whole); its order asked for a synth lead. If a person hears that nobody sings, it can come back with noVoice |
| `bent-handlebars` | stuntbike_61 | on a small speaker the snare between the beats is taken for the beat |
| `said-in-cars` | driftline_62 | the joint may be heard (5.5 dB at best) wherever no sung word is cut; the take ends before the second chorus |
