#if UNITY_EDITOR
using System;
using UnityEngine;

namespace Sap
{
    /// <summary>Small measurements for the harness.</summary>
    public sealed partial class CrownSwap
    {
        /// <summary>Set by the harness: the run starts at this stage.</summary>
        public static float from;
        /// <summary>How often each stage is won, how many moves are left, and what it pays.</summary>
        public void Stagewise(Action<string> log)
        {
            autoplay = true; for (int l = 1; l <= 10; l++) { string s = $"STAGE {l,2} "; foreach (float who in new[] { 0f, 1f, 2f }) { int won = 0, left = 0, n = 0; float secs = 0, pts = 0; for (int run = 0; run < 24; run++) { clumsy = who; from = l; seedOverride = 5 + run * 7; Restart(false); n++; float t = 0; while (t < 200 && !Over && phase == Phase.Play) { Sim(1 / 30f); t += 1 / 30f; } if (!Over) { won++; left += moves; while (t < 220 && level == l) { Sim(1 / 30f); t += 1 / 30f; } } secs += t; pts += Score; } s += $"| {(who == 0 ? "good" : who == 1 ? "middle" : who == 2 ? "novice" : "random")} {100 * won / n,3}% left {(won > 0 ? (float)left / won : 0),4:0.0} {secs / n,3:0} s {pts / n,5:0} "; } log(s + $"goal {goal} x{need}"); } from = 0; clumsy = 0; autoplay = false; seedOverride = 0;
        }
        /// <summary>One swipe on a move that works, from anywhere within its sweet, sent over several frames, over two and within one: is it always that pair that moves?</summary>
        public void Flicks(Action<string> log)
        {
            autoplay = false; string[] name = { "over many frames", "over two frames", "within one frame", "lift of the last tap with it" }; for (int way = 0; way < 4; way++)
            {
                int right = 0, wrong = 0, lost = 0; var q = new Rng(4 + way); for (int run = 0; run < 150; run++)
                {
                    seedOverride = 40 + run; Restart(false); for (int i = 0; i < 150 && !Quiet; i++) Sim(1 / 30f); if (!Best(5, out int c, out int r, out int d)) continue; var a = Glass(c, r) + new Vector2(q.R(-.44f, .44f), q.R(-.44f, .44f)) * PX; var b = a + new Vector2(DX[d], DY[d]) * PX * q.R(.45f, 1.1f); if (way == 3) { var z = Glass(6, 7); if (c == 6 || r == 7) { right++; continue; } Send(Bridge.Ev.Down, z.x, z.y); Sim(1 / 30f); Send(Bridge.Ev.Up, z.x, z.y); }
                    Send(Bridge.Ev.Down, a.x, a.y); if (way == 0) for (int i = 1; i < 6; i++) { Sim(1 / 30f); var m = Vector2.Lerp(a, b, i / 5f); Send(Bridge.Ev.Move, m.x, m.y); } else { if (way == 1) Sim(1 / 30f); Send(Bridge.Ev.Move, b.x, b.y); } int left = moves; Send(Bridge.Ev.Up, b.x, b.y); bool seen = false, good = false; if (swaps.Count > 0) { seen = true; good = swaps[0].c == c && swaps[0].r == r && swaps[0].c2 == c + DX[d] && swaps[0].r2 == r + DY[d]; } Sim(1 / 30f);
                    if (!seen && swaps.Count > 0) { seen = true; good = swaps[0].c == c && swaps[0].r == r && swaps[0].c2 == c + DX[d] && swaps[0].r2 == r + DY[d]; } if (!seen) lost++; else if (good) right++; else wrong++;
                }
                log($"FLICKS {name[way]}: right {right}, wrong pair {wrong}, lost {lost}");
            }
            seedOverride = 0;
        }
        /// <summary>A player who never waits: swaps on every settled pair while blasts, flyers and falling go on. Is a move ever spent on nothing, does a sweet lie in two places, or in the wrong one?</summary>
        public void Rush(Action<string> log)
        {
            int swapped = 0, back = 0, twice = 0, off = 0, stuck = 0, cakes = 0, nothing = 0; autoplay = false; for (int run = 0; run < 60; run++)
            {
                seedOverride = 700 + run; from = 1 + run % 12; Restart(false); var q = new Rng(run); var seen = new System.Collections.Generic.HashSet<P>(); var paid = new System.Collections.Generic.List<(float t, int score, int left, string what)>(); float still = 0; for (float t = 0; t < 90 && !Over; t += 1 / 60f)
                {
                    if (phase == Phase.Play && q.Chance(.3f)) { int c = q.I(W), r = q.I(H), d = q.I(4); if (c + DX[d] >= 0 && r + DY[d] >= 0 && c + DX[d] < W && r + DY[d] < H && Worth(c, r, DX[d], DY[d]) > 0) { int m = moves; Try(c, r, DX[d], DY[d], true); if (moves < m) { swapped++; paid.Add((t + .45f, Score, moves, $"{swaps[^1].a.k}/{swaps[^1].a.sp} at {c},{r} with {swaps[^1].b.k}/{swaps[^1].b.sp} d{d}")); } } }
                    for (int i = paid.Count - 1; i >= 0; i--) if (t > paid[i].t) { if (Score == paid[i].score && moves + swaps.Count <= paid[i].left && phase == Phase.Play) { nothing++; log($"  run {run} at {t:0.0}: {paid[i].what}; now hits {hits.Count} flights {flights.Count} swaps {swaps.Count} speed {speed:0.00}"); } paid.RemoveAt(i); }
                    int before = moves, n = swaps.Count, cake = 0; Sim(1 / 60f); if (moves > before && phase == Phase.Play) back++; seen.Clear(); for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) { var p = g[c, r]; if (p == null) continue; if (p.k == CAKE) cake++; if (!seen.Add(p)) twice++; if (phase != Phase.Sweep && !p.fall && !p.busy && !settling.Contains(p) && (Mathf.Abs(p.x - c) > .01f || Mathf.Abs(p.y - r) > .01f)) off++; }
                    if (goal == 3 && phase == Phase.Play && cake + got < need) cakes++; still = Quiet ? 0 : still + 1 / 60f; if (still > 15) { stuck++; break; }
                }
            }
            log($"RUSH 60 runs, {swapped} swaps: moves spent on nothing {nothing}, given back {back}, a sweet in two places {twice}, off its cell {off}, cakes lost {cakes}, stuck {stuck}"); from = 0; seedOverride = 0;
        }
        /// <summary>Whole random boards: does the board always have a move, does every piece land, and does no line stay behind when all is quiet?</summary>
        public void Sound(Action<string> log)
        {
            int stuck = 0, lines = 0, quiet = 0, holes = 0; autoplay = true; for (int run = 0; run < 40; run++) { clumsy = 30; seedOverride = 900 + run; from = 1 + run % 12; Restart(false); float since = 0; for (float t = 0; t < 120 && !Over; t += 1 / 30f) { Sim(1 / 30f); since = Quiet ? 0 : since + 1 / 30f; if (since > 12) { stuck++; break; } if (Quiet && calm > .2f && phase == Phase.Play && moves > 0) { quiet++; if (Groups().Count > 0) lines++; if (!Any()) holes++; } } } log($"SOUND 40 runs, {quiet} quiet moments: lines left {lines}, no move {holes}, stuck {stuck}"); from = 0; clumsy = 0; autoplay = false; seedOverride = 0;
        }
    }
}
#endif
