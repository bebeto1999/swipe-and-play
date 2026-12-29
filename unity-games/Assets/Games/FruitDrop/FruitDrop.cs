using UnityEngine;

namespace Sap
{
    /// <summary>The thumb carries the fruit along the branch, letting go drops it into the jar; two alike become the next bigger one. The rules are in FruitRules, what it looks and sounds like in FruitDrop.Look.</summary>
    public sealed partial class FruitDrop : Game
    {
        FruitRules R; int level; bool want, thumb, taught, knows; /* knows: this player has let one go, in this run or an earlier one */ double botAt; float botX; Rng bot = new(3);
        /// <summary>For the harness: a run begins so many seconds in, played by the demo.</summary>
        public static float from = 0;
        public override string Hand => "drag"; protected override float OverDelay => 2.4f; protected override bool AnyThumb => true; protected override void Halted() { thumb = want = false; } double backAt = -9; protected override void TouchedBack() { thumb = finger.held; backAt = Real; }
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 12 : 1 + rng.I(1 << 20); R = new FruitRules((uint)seed); want = thumb = false; backAt = -9; taught = Bot || knows; botAt = .6; botX = 0; bot = new Rng(seed); float t = preview && from == 0 ? 52 : from; if (t > 0) { taught = true; while (R.t < t && !R.over) { Demo(1 / 60f); R.Step(1 / 60.0); } if (R.over) R = new FruitRules((uint)seed); R.events.Clear(); } LookBegin();
        }
        /// <summary>Plays on the twin that hangs highest, gold first, or on the lowest place.</summary>
        void Demo(float dt)
        {
            if (R.held > 0 && R.t >= botAt) { botAt = R.t + (preview ? .62 : .75) + .2 * bot.F(); double rad = FruitRules.Rad(R.held), best = -1; botX = 0; foreach (var b in R.pile.list) if (b.lvl == R.held && R.Top(b.x, rad) < b.y + b.r + .05 && b.gold * 100 + b.y > best) { best = b.gold * 100 + b.y; botX = (float)b.x; } if (best < 0) { double low = 99; for (int i = 0; i <= 12; i++) { double c = -3 + i * .5, top = R.Top(c, rad) + .25 * bot.F(); if (top < low) { low = top; botX = (float)c; } } } R.aim = FruitRules.Clamp(botX, rad); R.Drop(); }
            else if (R.held > 0) R.aim += (botX - R.aim) * Mathf.Min(1, dt * 9);
        }
        void Let() { if (R.held > 0) { R.Drop(); taught = knows = true; want = false; } else want = R.cool < .3; }
        protected override void Step(float dt)
        {
            if (Over) { R.Step(dt); R.events.Clear(); Lively(dt); return; }
            if (Bot) { if (dt > 0) Demo(dt); } else foreach (var e in touches) switch (e.type) { case Bridge.Ev.Down: thumb = true; want = false; R.aim = X(e.x); break; case Bridge.Ev.Move: if (thumb) R.aim = X(e.x); break; case Bridge.Ev.Up: if (thumb) { R.aim = X(e.x); thumb = false; if (Real - backAt > .25) Let(); } break; case Bridge.Ev.Cancel: thumb = false; break; }
            if (want && R.held > 0) Let(); if (!Bot && !taught && !thumb && Teach.Seen > .2f) R.aim = X(Teach.At.x);
            R.grip = thumb; if (dt > 0) R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.biggest - 1; if (!R.over) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
