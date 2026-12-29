using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>The number puzzle of a newspaper, nine by nine, 27 numbers to place. The rules are in PlaceRules, what it looks and sounds like in NumberPlace.Look.</summary>
    public sealed partial class NumberPlace : Game
    {
        PlaceRules R; int level; static bool placed, penned; /* what this player has done since the page was opened */ System.Random dice; float think, showPen; (int i, double e) easy; int step;
        public override string Hand => "tap"; protected override bool WaitsBack => false; protected override float OverDelay => R.solved ? 2.7f : 1.8f;
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 9 : 1 + rng.I(1 << 30); R = new PlaceRules((uint)seed); dice = new System.Random(seed); think = preview ? .4f : 1; step = 0; showPen = 0;
            if (preview) while (R.left > 13) { var q = R.Easiest(); R.Cell(q.i); R.Digit(R.whole[q.i]); } R.light = 0; easy = R.Easiest(); LookBegin();
        }
        void Demo(float dt)
        {
            if (R.over || (think -= dt) > 0) return; if (R.sel < 0) { R.Cell(easy.i); if (!preview && dice.NextDouble() < clumsy * .1) R.Digit(1 + R.whole[easy.i] % 9); think = preview ? .34f : .7f; } else { R.Digit(R.whole[R.sel]); think = preview ? .62f : 1 + 2 * (float)dice.NextDouble(); } Heard();
        }
        void Touch(Vector2 p)
        {
            if (R.over) return; int c = CellUnder(p); if (c >= 0) { R.Cell(c); Heard(); return; } int d = SlipUnder(p); if (d == 0) return; press[d] = 1; if (R.sel < 0) penned |= !Bot && R.Lacks(d) > 0; R.Digit(d); Heard();
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(dt); } else foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) Touch(new Vector2(e.x, Hud.H - e.y));
            if (dt > 0) R.Step(dt); Lively(dt); SetScore(R.score); level = PlaceRules.OPEN - R.left; if (!R.over) return; if (preview) { if (endT > 2.2f) Restart(true); } else { Ended(); EndRun(); }
        }
    }
}
