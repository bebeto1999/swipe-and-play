using System;
using UnityEngine;

namespace Sap
{
    /// <summary>Five tiny tests in one workout: does the word fit the colour, sort, sums, which tiles, which tune. The rules are in BrainRules, what it looks and sounds like in BrainBits.Look.</summary>
    public sealed partial class BrainBits : Game
    {
        BrainRules R; int level; static readonly bool[] taught = new bool[7]; /* what this player has done right since the page was opened: the five tests, 5 a NO in the first, 6 a changed rule in the second */ float think; System.Random dice; bool halted;
        /// <summary>For the harness: a run begins with this test.</summary>
        public static float from = 0;
        public override string Hand => "tap"; protected override float OverDelay => .5f;
        protected override void Halted() => halted = true; protected override void GoesOn() { if (halted && R != null) R.Again(); halted = false; }
        protected override void Begin() { int seed = seedOverride != 0 ? seedOverride : preview ? 4 : 1 + rng.I(1 << 30); R = new BrainRules((uint)seed, preview ? 4.6 : 0); dice = new System.Random(seed); halted = false; think = .6f; for (int i = 0; i < 4000 && R.test < (int)from; i++) { R.Step(.05); if (R.test < 4) R.running = true; } if (preview) R.Step(BrainRules.OPEN + .01); LookBegin(); }
        /// <summary>What is right just now, or -1: a key, an answer, a tile, a pad.</summary>
        int Right { get { if (R.phase != BrainRules.Phase.Play || R.shut > 0) return -1; switch (R.test) { case 0: return R.yes ? 1 : 0; case 1: return (R.byColour ? R.warm : R.round) ? 0 : 1; case 2: return Array.IndexOf(R.choice, R.ans); case 3: if (R.open) foreach (int k in R.lit) if (!R.found.Contains(k)) return k; return -1; default: return R.open && R.pos < R.seq.Count ? R.seq[R.pos] : -1; } } }
        void Demo(float dt) { int k = Right; if (k < 0) { think = .3f; return; } if ((think -= dt) > 0) return; think = (preview ? .42f : R.test < 3 ? .8f : .5f) + .2f * (float)dice.NextDouble() + (R.test == 2 ? .35f : R.test == 0 ? .2f : -.08f); if (clumsy > 0 && dice.NextDouble() < .12) k = (k + 1) % (R.test < 2 ? 2 : 4); Hit(k); }
        void Hit(int k) { int t = R.test; bool yes = R.yes, changed = R.since == 1 && R.item > 1; int was = R.wrong[Mathf.Min(4, t)]; if (!R.Press(k)) return; Pressed(t, k); if (Bot || R.wrong[t] != was) return; if (t == 0 && !yes) taught[5] = true; else taught[t] = true; if (t == 1 && changed) taught[6] = true; }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(dt); } else foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) { int k = Under(new Vector2(e.x, Hud.H - e.y)); if (k >= 0) Hit(k); }
            if (dt > 0) R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = Mathf.Min(4, R.test); if (!R.over) return; if (preview) Restart(true); else EndRun();
        }
    }
}
