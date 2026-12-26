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
        /// <summary>Whole random boards: does the board always have a move, does every piece land, and does no line stay behind when all is quiet?</summary>
        public void Sound(Action<string> log)
        {
            int stuck = 0, lines = 0, quiet = 0, holes = 0; autoplay = true; for (int run = 0; run < 40; run++) { clumsy = 30; seedOverride = 900 + run; from = 1 + run % 12; Restart(false); float since = 0; for (float t = 0; t < 120 && !Over; t += 1 / 30f) { Sim(1 / 30f); since = Quiet ? 0 : since + 1 / 30f; if (since > 12) { stuck++; break; } if (Quiet && calm > .2f && phase == Phase.Play && moves > 0) { quiet++; if (Groups().Count > 0) lines++; if (!Any()) holes++; } } } log($"SOUND 40 runs, {quiet} quiet moments: lines left {lines}, no move {holes}, stuck {stuck}"); from = 0; clumsy = 0; autoplay = false; seedOverride = 0;
        }
    }
}
#endif
