# Designing a good casual game for Swipe And Play

Written 2026-12-26 from research on four topics (feel, match-three, music games, what keeps people playing), with a second pass that tried to refute the main claims. Nobody has studied feed games with runs of 30 to 120 seconds, so test everything on real phones.

How to read it: **[S]** a study, **[F]** first-hand from developers or platforms, **[O]** opinion, **[ours]** our own target or idea without a source. "Unchecked" means that the second pass did not open the source.

## Ten rules for every game

1. **Playable within 5 seconds of the tap, about 6 MB at most.** Google asks games in YouTube for input within 5 s (a recommendation) [F1]. On Poki, a rebuild from 40 MB to 6 MB cut the median load from 29.5 to 3.7 s and raised the share of clickers who really played from 50 % to 72 %; the engine changed too, so size was not the only cause [F2].
2. **Teach by playing.** In a test with 45,000 players, tutorials did not help simple games, and forced steps helped no game [S1]. At most one ghost thumb over live play, gone after the first right move. The first obstacle is safe and solved by the obvious gesture.
3. **Start easy, then climb.** In two large tests, easier versions were played longer in almost all cases [S2]. Nearly every new player should get through the first 10 to 15 seconds [ours]. But easy alone is not fun: variety matters too.
4. **Let the player choose the risk.** A harder lane or a bonus beside the safe path for more points. Moderate difficulty worked best when players chose it themselves [S3, unchecked].
5. **Effects follow success.** Feedback that depends on how well you did raised competence and curiosity; simply making everything louder lowered them [S4]. None and extreme were both worse than medium and high [S5]. So: ok, good, perfect and combo look and sound different, and the big show stays rare.
6. **Always something new just ahead.** Curiosity was the only thing that predicted how long people kept playing by choice [S4]. Put a new element just past the point where most runs end [ours].
7. **Forgive the thumb.** Remember an early tap, accept a slightly late one, nudge past grazed corners, and be more generous the harder the move [F3]. Hazards count smaller than they look, prizes bigger [ours]. Touch areas of 9 to 10 mm [S6]. React when the finger goes down, and move dragged things without smoothing.
8. **Failing is fair and quick.** Show what went wrong, then one tap restarts at once. Under one second is our target [ours]; near-instant restart is what the maker of Super Meat Boy names against frustration [F4].
9. **Readable at a glance.** Bright, colourful art tends to get more plays than muted, dark or pixel art, says Poki, without figures [F2]. Never colour alone: shapes differ too. Contrast of 4.5:1 for things that matter, 3:1 for large ones [F5]. Look at every game once in greyscale and once without sound.
10. **One idea of our own.** A fresh twist on a known mechanic, one consistent style.

## Match-three (Crown Swap)

- **A short score run is proven.** PopCap tried 5, 4, 3 and 2 minutes and settled on one [F6].
- **Skill and luck together.** In the first version good players always won, so they added random multiplier pieces for luck and a speed bonus for skill [F6]. Multipliers that last for the run give a build-up and a harvest [O1].
- **First stage for everyone, then climb.** King found that very hard levels do not pay off in the long run, that long levels are less likely to be fun, and that slow puzzle-like ones engage least [F7].
- **Levers:** goal, moves or time, number of colours, number and kind of blockers [F8]. Change one or two per stage, at most one new idea per stage, and a generous stage after a tense one [F9].
- **Blockers:** first those that any match beside them clears. No locked pieces, no time bombs, no many-layer ones in a short run [weak S7, unchecked].
- **Never a dead board.** Never steal time: lock only the cells that move, and let swaps on settled cells through. Swap in 0.25 s or less [O2, unchecked].
- **Simulate:** a random player and a best-move player, thousands of runs per stage. The gap between them shows how much skill counts [F9].

## Music games (Beat Steps, the hopping ball)

- **One clock.** Place tiles and the ball from the song's time on the audio clock, never by adding up frame times [F10]. Schedule sound ahead.
- **Delay:** read `outputLatency` where the browser has it (Chrome and Edge 102, Firefox 70, Safari 18.4), use a default elsewhere, and read it again during play, because headphones change it [F11]. Then centre on the player's own early or late habit: people tap early by tens of milliseconds [S8].
- **Windows to start from:** perfect ±65 ms, great ±120 ms, still counted ±170 ms. That is the easy range of osu!, a game for practised players [F12], so be kind first and tighten only after the delay is corrected.
- **Do not hang the melody on the tap sound.** An extra delay of about 27 ms is already noticed when there are 64 ms to begin with [S9]. Safest: the melody plays in the backing track and ducks for a moment on a miss, so a miss is heard [ours].
- **Every tile is a note you can hear.** Repeated phrases get repeated patterns [ours, close to F13].
- **Tempo:** one action every 400 to 600 ms is comfortable (100 to 150 beats per minute) [S8]. One thumb over four lanes: about 4 taps a second at most, in short bursts [ours].
- **Difficulty:** first more notes and patterns, then speed. First 10 to 15 s one action per beat, then groups of up to three quick ones with a rest every two bars [based on F13].
- **Music:** the tune and its recording are separate works, and a modern arrangement can be protected too [F14]. We write the notes ourselves from an old original and play them with recorded instruments (our own synth until 2026-12-27). Composers dead for well over 70 years only.
- **In the game maker:** a beat game chooses one of our songs and leaves the timing to the engine. Rules: "On the beat" makes things come and move (twice a beat, every 1, 2, 4 or 16 beats), "Right on the beat" judges a tap (Easy, Normal, Strict). Scripts read `game.music.beat`, which already follows what the player hears; never count seconds next to it.

## After the run

- Show one reachable target: your own best, or the next player just above. Meta says boards of friends work best and world boards least, because most people feel they cannot reach the top [F15].
- **Honest closeness only.** Just missing gives the strongest urge to go on, and is also the most frustrating result [S10, unchecked]. Show the true distance. Never arrange a near miss.
- **Fair to young players.** The EU guidelines on minors ask for streaks, autoplay and push notifications to be off by default [F16]; they are not binding and leave out small companies, but we follow the idea. No streak to lose, no guilt messages, no automatic restart. Replay and leave are equally easy.

## What to measure per game

Tapped Play against run started; share of first runs that last 20 seconds; share that start a second run. If fewer than half get through the opening, repair the opening before adding content [ours, after a Poki developer's rule of thumb].

## Checklist before a remake goes live

- [ ] Playable within 5 s on a mid-range phone, 6 MB or less
- [ ] The first gesture understood without words, no loss in the first 10 s
- [ ] Every touch answered at once; ok, good and perfect clearly different
- [ ] Early and late taps forgiven; hit areas checked with a thumb
- [ ] A risk the player may choose, and something new after the usual end
- [ ] A blind repeated move scores far below real play
- [ ] Cause of the failure visible, restart in one tap
- [ ] Clear in greyscale and without sound
- [ ] An idea of our own; own name, art and music

## Sources

F1 [YouTube Playables, stability and performance](https://developers.google.com/youtube/gaming/playables/certification/requirements_stability) ·
F2 [Poki, What makes a high-quality browser game (2026)](https://poki.com/blog/what-makes-high-quality-browser-game) ·
F3 [Maddy Thorson, Celeste & Forgiveness (2020)](https://maddymakesgames.com/articles/celeste_and_forgiveness/index.html) ·
F4 [McMillen on Super Meat Boy (2010)](https://www.gamedeveloper.com/game-platforms/-i-super-meat-boy-i-s-mcmillen-explains-why-so-hard-) ·
F5 [Xbox Accessibility Guideline 102](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/102) ·
F6 [PopCap on Bejeweled Blitz (2010)](https://gamedeveloper.com/game-platforms/gdc-europe-popcap-s-kapalka-talks-i-bejeweled-blitz-i-origins-calls-social-games-a-bit-evil-) ·
F7 [King at GDC 2024, press report](https://mobilegamer.biz/how-king-defines-a-good-candy-crush-saga-level-and-why-it-constantly-prunes-the-bad-ones/) ·
F8 [Jeremy Kang, King, slides (2017)](https://speakerdeck.com/wnconf/jeremy-kang-king) ·
F9 [King on blockers and bots (2026)](https://www.pocketgamer.biz/crafting-candy-crushs-difficulty-blockers-level-design-ai-and-the-complexity-staircase/) ·
F10 [web.dev, A tale of two clocks](https://web.dev/articles/audio-scheduling) ·
F11 [web.dev, outputLatency](https://web.dev/articles/audio-output-latency) ·
F12 [osu! overall difficulty](https://osu.ppy.sh/wiki/en/Beatmap/Overall_difficulty) ·
F13 [osu! ranking criteria](https://osu.ppy.sh/wiki/en/Ranking_criteria/osu!) ·
F14 [Duke, Public Domain Day 2026](https://web.law.duke.edu/cspd/publicdomainday/2026/) ·
F15 [Meta, Instant Games leaderboards](https://developers.facebook.com/documentation/games/retain/leaderboards.md) ·
F16 [European Commission, protection of minors (2025)](https://digital-strategy.ec.europa.eu/en/library/commission-publishes-guidelines-protection-minors)

S1 [Andersen et al. 2012](https://grail.cs.washington.edu/projects/game-abtesting/chi2012/chi2012.pdf) ·
S2 [Lomas et al. 2013](https://www.stat.cmu.edu/~brian/463-663/project-part-one/Optimizing%20Challenge.pdf) ·
S3 [Lomas et al. 2017, summary](https://hcii.cmu.edu/news/chi-preview-researchers-hcii-believe-difficulty-can-be-overrated-games) ·
S4 [Juicy feedback, CHI 2024, abstract](https://spiral.imperial.ac.uk/entities/publication/253c32f5-d124-4a23-88b5-9aaaf114608d) ·
S5 [Kao 2020, abstract](https://www.x-mol.com/paper/1307980428882448384) ·
S6 [Parhi et al. 2006](https://www.microsoft.com/en-us/research/?p=155150) ·
S7 [The Royal Crush 2024](https://downloads.hci.informatik.uni-wuerzburg.de/2024-CoG-RoyalCrush.pdf) ·
S8 [Review of rhythm and tapping](https://pmc.ncbi.nlm.nih.gov/articles/PMC6371985) ·
S9 [Audio latency, Audio Mostly 2024](https://epub.uni-regensburg.de/59003/1/JND_Audio_Latency.pdf) ·
S10 [Larche et al. 2016](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5445157/)

O1 [Juul and Keldorff, Depth in One Minute](https://jesperjuul.net/text/depthinoneminute/) ·
O2 [Six Match, Game Developer](https://gamedeveloper.com/design/six-match-or-how-i-learned-to-stop-worrying-and-finish-the-game)
