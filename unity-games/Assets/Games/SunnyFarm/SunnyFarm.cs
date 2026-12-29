using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Sap
{
    /// <summary>One day on the farm: sweep over the plots to bring in and to sow, tap the hens, the cow, the bakery and the orders. The rules are in FarmRules, what it looks and sounds like in SunnyFarm.Look.</summary>
    public sealed partial class SunnyFarm : Game
    {
        FarmRules R; int level; /* each thumb by itself: one takes seeds while the other sweeps */ readonly bool[] on = new bool[2]; readonly Vector2[] was = new Vector2[2]; readonly bool[,] done = new bool[2, FarmRules.PLOTS]; readonly int[] stroke = new int[2]; int known, learnt; /* the moves this player has made, kept from run to run */ float idle; double botAt, stepAt; Rng bot = new(3); readonly Queue<int> way = new();
        /// <summary>For the harness: a run begins so many seconds in, played by the demo.</summary>
        public static float from = 0;
        public override string Hand => "drag"; protected override float OverDelay => 2.6f; protected override void Halted() { on[0] = on[1] = false; R?.Lift(0); R?.Lift(1); } protected override void TouchedBack() { if (finger.held) Lands(0, new Vector2(finger.pos.x, Hud.H - finger.pos.y)); } void Lands(int f, Vector2 p) { on[f] = true; was[f] = p; stroke[f] = 0; for (int i = 0; i < FarmRules.PLOTS; i++) done[f, i] = false; } bool Lit(int i) => on[0] && done[0, i] || on[1] && done[1, i];
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 6 : 1 + rng.I(1 << 20); R = new FarmRules((uint)seed); on[0] = on[1] = false; known = Bot ? 31 : learnt; idle = 9; way.Clear(); botAt = .5; stepAt = 0; clock = 0; bot = new Rng(seed); float t = preview && from == 0 ? 46 : from; if (t > 0) { known = 31; while (R.t < t && !R.over) { Demo(1 / 60f); R.Step(1 / 60.0); } if (R.over) R = new FarmRules((uint)seed); R.events.Clear(); } LookBegin();
        }

        // ------------------------------------------------------------------ what is worth doing now: for the demo and for the thumbs of the tests
        enum Do { None, Sweep, Pick, Animal, Oven, Fill }
        int Short() { int best = 0; double gap = -99; for (int c = 0; c < R.Seeds; c++) { double w = R.Wanted(c); if (c == 0) w += Mathf.Max(0, 2 - R.have[0]); if (c == 1 && R.level >= 3) w += Mathf.Max(0, 2 - R.have[1]); for (int q = 0; q < 4; q++) if (q + 2 <= R.level && R.Wanted(7 + q) > 0) for (int i = 0; i < FarmRules.NEEDS[q].Length; i += 2) if (FarmRules.NEEDS[q][i] == c) w += Mathf.Max(0, FarmRules.NEEDS[q][i + 1] - R.have[c]); for (int i = 0; i < FarmRules.PLOTS; i++) if (R.crop[i] == c) w -= 2; w += FarmRules.VALUE[c] * .02; if (w > gap) { gap = w; best = c; } } return best; }
        Do Best(out int which, List<int> cells)
        {
            cells.Clear(); which = -1; int top = 0; for (int j = 0; j < 3; j++) if (R.CanFill(j) && R.Pays(j) > top) { top = R.Pays(j); which = j; } if (which >= 0) return Do.Fill; if (R.Oven == 3 || R.Oven == 1 && R.Next >= 0) return Do.Oven; for (which = 1; which >= 0; which--) if (R.Animal(which) == 3 || R.Animal(which) == 1 && R.have[FarmRules.FEED[which]] > 0) return Do.Animal;
            int ripe = 0, free = 0; for (int i = 0; i < R.Open; i++) { if (R.Ripe(i)) ripe++; else if (R.Empty(i)) free++; } if (free > 0 && (ripe == 0 || free > 3)) { which = Short(); if (R.seed != which) return Do.Pick; } else if (ripe == 0) return Do.None; bool sow = free > 0 && (ripe == 0 || free > 3);
            for (int r = 0; r < 3; r++) for (int c = 0; c < 4; c++) { int i = r * 4 + (r % 2 == 0 ? c : 3 - c); if (sow ? R.Empty(i) : R.Ripe(i)) if (!sow || cells.Count < 4) cells.Add(i); } return Do.Sweep;
        }
        readonly List<int> plan = new();
        void Demo(float dt)
        {
            stepAt += dt; if (way.Count > 0) { if (stepAt >= botAt) { R.Touch(way.Dequeue()); botAt = stepAt + .10; if (way.Count == 0) { R.Lift(); botAt = stepAt + .5 + .3 * bot.F(); } } return; } if (stepAt < botAt) return; botAt = stepAt + .5 + .35 * bot.F();
            switch (Best(out int k, plan)) { case Do.Fill: R.Fill(k); break; case Do.Oven: R.Bakery(); break; case Do.Animal: R.Stable(k); break; case Do.Pick: R.Pick(k); botAt = stepAt + .3; break; case Do.Sweep: foreach (int i in plan) way.Enqueue(i); break; }
        }

        // ------------------------------------------------------------------ the thumb
        /// <summary>A thumb is over a plot; each stroke touches a plot once, so a trembling thumb does not sow where it has just picked. The crops stand up from their plot, so a touch counts a little lower.</summary>
        void Over_(int f, Vector2 p) { int i = Cell(p + new Vector2(0, 8)); if (i < 0 || done[f, i]) return; done[f, i] = true; bool ripe = R.Ripe(i); if (!R.Touch(i, f)) return; stroke[f]++; if (stroke[f] >= 2 || ripe && R.Open == 12) known |= ripe ? 1 : 2; }
        void Sweep(int f, Vector2 a, Vector2 b) { int n = Mathf.Max(1, Mathf.CeilToInt((b - a).magnitude / 9)); for (int i = 1; i <= n; i++) Over_(f, Vector2.Lerp(a, b, i / (float)n)); }
        void Press(int f, Vector2 p)
        {
            if (p.y > Hud.H - 80) { int c = Mathf.Clamp(Mathf.RoundToInt((p.x - 206) / 78 + 2), 0, 4); int old = R.seed; if (R.Pick(c)) { if (c != old) known |= 16; bagT[c] = 1; Snd.Play((int)Sfx.Pick, .4f, 1 + .06f * c); } return; } if (p.y < CardY + 52) { if (p.y < CardY - 60) return; int j = Mathf.Clamp((int)(p.x / 137.4f), 0, 2); if (R.Fill(j)) known |= 4; return; }
            if (Cell(p) >= 0) { Over_(f, p); return; } int best = -1; float d = 62; for (int i = 0; i < 3; i++) { float e = (p - Spot(i)).magnitude; if (e < d) { d = e; best = i; } } if (best == 2) { if (R.Bakery()) known |= 8; } else if (best >= 0 && R.Stable(best)) known |= 8;
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } idle += dt; if (on[0] || on[1]) idle = 0;
            if (Bot) { if (dt > 0) Demo(dt); } else foreach (var e in touches) { var p = new Vector2(e.x, Hud.H - e.y); int f = e.type >= Bridge.Ev.Down2 ? 1 : 0; switch (f == 1 ? e.type - 10 : e.type) { case Bridge.Ev.Down: Lands(f, p); idle = 0; Press(f, p); break; case Bridge.Ev.Move: if (!on[f]) break; Sweep(f, was[f], p); was[f] = p; break; case Bridge.Ev.Up: case Bridge.Ev.Cancel: on[f] = false; R.Lift(f); break; } }
            if (!Bot) learnt = known;
            if (dt > 0) R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.level; if (!R.over) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
