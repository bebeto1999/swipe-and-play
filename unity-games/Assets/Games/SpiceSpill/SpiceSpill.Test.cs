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
        /// <summary>`check=First`: the very first stroke, by somebody who knows nothing: the thumb lands from on the peppercorns to 60 px below them and is swept sideways to their side, through real touches. How many points does it bring?</summary>
        public void First(System.Action<string> log)
        {
            autoplay = false; foreach (var (below, behind) in new[] { (-36, 0), (-10, 0), (0, 0), (15, 0), (30, 0), (45, 0), (60, 0), (-20, 110), (0, 100), (0, 125), (30, 110), (60, 125) }) { int low = 99, high = 0, sum = 0, n = 0; for (int k = 0; k < 24; k++) { seedOverride = 300 + k; Restart(false); var m = R.Loose().Value; int side = R.Side(SpiceRules.Kind.Pepper); float dir = SpiceRules.OUT[side].x, speed = 5 + k % 4 * 3; var p = Seen(new Vector3(m.x, m.y, 0)) + new Vector2((k % 5 - 2) * 12 - dir * behind, below); p.x = Mathf.Clamp(p.x, 12, 400); Thumb(Bridge.Ev.Down, p); Sim(1 / 60f); float gone = 0; while (gone < 5.2f + behind / px) { gone += speed / 60; Thumb(Bridge.Ev.Move, p + new Vector2(dir * gone * px, Mathf.Sin(gone) * 6)); Sim(1 / 60f); } Thumb(Bridge.Ev.Up, Vector2.one * 200); for (int i = 0; i < 40; i++) Sim(1 / 60f); int got = Score; low = Mathf.Min(low, got); high = Mathf.Max(high, got); sum += got; n++; } log($"FIRST thumb {below,3} px below the pepper, {behind,3} px behind it: {low} to {high} points, {sum / (float)n:0.0} on average"); } seedOverride = 0;
        }
        /// <summary>`check=Still`: a pause in the middle of a stroke, then a touch elsewhere: does the brush jump there, or is it dragged across the board? And does the second portion move a grain that lies there already?</summary>
        public void Still(System.Action<string> log)
        {
            autoplay = false; seedOverride = 5; Restart(false); Thumb(Bridge.Ev.Down, new Vector2(120, Hud.H * .6f)); Sim(1 / 60f); Thumb(Bridge.Ev.Move, new Vector2(150, Hud.H * .6f)); Sim(1 / 60f); Halted(); bool lifted = !R.down; Thumb(Bridge.Ev.Up, new Vector2(150, Hud.H * .6f)); Sim(1 / 60f); Thumb(Bridge.Ev.Down, new Vector2(300, Hud.H * .4f)); Sim(1 / 60f); float miss = (R.brush - Brush(at)).magnitude; Thumb(Bridge.Ev.Up, Vector2.one * 200); Sim(1 / 60f);
            float moved = 0; int looked = 0; for (int seed = 1; seed < 40; seed++) { var q = new SpiceRules(seed, seed % SpiceRules.TRAYS); var h = new SpiceSweeper("learned", seed); for (int i = 0; i < 3000 && q.rest <= 0 && !q.over; i++) { var was = new Dictionary<int, (Vector2 p, Vector2 v)>(); foreach (var g in q.grains) was[g.id] = (g.p, g.v); q.Step(1 / 60f, h.Next(q, 1 / 60f)); if (!q.poured) continue; foreach (var g in q.grains) if (was.TryGetValue(g.id, out var o) && !g.held) { looked++; moved = Mathf.Max(moved, (g.p - o.p).magnitude - Mathf.Max(o.v.magnitude, g.v.magnitude) / 60 * 1.5f); } } }
            log($"STILL the pause lifts the brush: {lifted}; the next touch sets it down {miss:0.000} from its place. Second portion: {looked} grains lay there, the furthest was moved by {Mathf.Max(0, moved):0.00}"); seedOverride = 0;
        }
        /// <summary>`check=Aim`: a touch anywhere on the glass: is the brush that far ahead of it, and does it reach every trough?</summary>
        public void Aim(System.Action<string> log)
        {
            autoplay = false; firstTray = 1; Restart(false); firstTray = 0; float worst = 0; for (int i = 0; i < 200; i++) { var p = new Vector2(rng.R(-3.4f, 3.4f), rng.R(-4.2f, 4.8f)); Thumb(Bridge.Ev.Down, Seen(new Vector3(p.x, p.y, 0)) + Vector2.up * ABOVE); Sim(1 / 60f); worst = Mathf.Max(worst, (R.brush - p).magnitude); Thumb(Bridge.Ev.Up, Vector2.one * 200); Sim(1 / 60f); } var low = Brush(new Vector2(206, 14)); var wood = Brush(new Vector2(206, 30));
            log($"AIM {Hud.H:0} high: the brush misses its place by {worst:0.000} at most; the lowest place of a thumb (14 px from the edge) puts the brush at {low.y:0.00}, a thumb 30 px from it at {wood.y:0.00}, its hair reaches {SpiceRules.B:0.00} further, the lowest trough begins at {-SpiceRules.H:0.00}; one unit is {px:0.0} px");
        }
    }
}
#endif
