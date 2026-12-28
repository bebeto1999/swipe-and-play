#if UNITY_EDITOR
using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that play through real touch events, and `check=Sort`.</summary>
    public sealed partial class SpiceSpill
    {
        SpiceSweeper player; bool on;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("careful" or "learned" or "novice" or "hasty" or "idle")) return false; if (t < 0) { player = new SpiceSweeper(who, 70 + run); on = false; return true; } if (who == "idle" || R.over) return true;
            if (player.Next(R, 1 / 60f) is Vector2 q) { Thumb(on ? Bridge.Ev.Move : Bridge.Ev.Down, Seen(new Vector3(q.x, q.y, 0)) + Vector2.up * ABOVE); on = true; } else if (on) { on = false; Thumb(Bridge.Ev.Up, Vector2.one * 200); } return true;
        }
        /// <summary>`check=Sort`: every tray by each hand, by the rules alone: seconds, wrong ones in the middle of all runs, how often clean.</summary>
        public void Sort(System.Action<string> log)
        {
            foreach (var who in new[] { "careful", "learned", "novice", "hasty" }) { string line = ""; int n = who == "careful" ? 5 : 12; for (int k = 0; k < SpiceRules.TRAYS; k++) { float sec = 0; int clean = 0; var wr = new List<int>(); for (int run = 0; run < n; run++) { var q = new SpiceRules(100 + run, k); var h = new SpiceSweeper(who, run * 7 + 3); while (q.rest <= 0 && !q.over) q.Step(1 / 60f, h.Next(q, 1 / 60f)); sec += q.t; wr.Add(q.trayWrong); if (q.left == 0 && q.trayWrong <= SpiceRules.NEAT) clean++; } wr.Sort(); line += $" | {sec / n:0} s, {wr[n / 2]} wrong, clean {clean} of {n}"; } log($"SORT {who,-8}{line}"); } Restart(false);
        }
        /// <summary>`check=Aim`: a touch anywhere on the glass: is the brush that far ahead of it, and does it reach every trough?</summary>
        public void Aim(System.Action<string> log)
        {
            autoplay = false; Restart(false); float worst = 0; for (int i = 0; i < 200; i++) { var p = new Vector2(rng.R(-3.4f, 3.4f), rng.R(-4.2f, 4.8f)); Thumb(Bridge.Ev.Down, Seen(new Vector3(p.x, p.y, 0)) + Vector2.up * ABOVE); Sim(1 / 60f); worst = Mathf.Max(worst, (R.brush - p).magnitude); Thumb(Bridge.Ev.Up, Vector2.one * 200); Sim(1 / 60f); } var low = Brush(new Vector2(206, 14)); var wood = Brush(new Vector2(206, 30));
            log($"AIM {Hud.H:0} high: the brush misses its place by {worst:0.000} at most; the lowest place of a thumb (14 px from the edge) puts the brush at {low.y:0.00}, a thumb 30 px from it at {wood.y:0.00}, its hair reaches {SpiceRules.B:0.00} further, the lowest trough begins at {-SpiceRules.H:0.00}; one unit is {px:0.0} px");
        }
    }
}
#endif
