using UnityEngine;

namespace Sap
{
    /// <summary>Foil balloons on ribbons rise through a street on a feast day. Tap one: the ribbon snaps short, two of a kind that meet burst as well, and the next two meet. The rules are in FoilRules, what it looks and sounds like in FoilFiesta.Look.</summary>
    public sealed partial class FoilFiesta : Game
    {
        FoilRules R; FoilHand hand; string how = ""; int level; /** <summary>For the harness: a run begins so many seconds in.</summary> */ public static float from = 0;
        protected override bool DragMode => false; public override string Hand => "tap"; protected override float OverDelay => 2.6f; protected override float OnlyBack => .25f;
        float Tall => Hud.H / PerUnit;
        protected override void Begin() { int seed = seedOverride > 0 ? seedOverride : preview ? 21 : rng.I(1 << 30) + 1; R = new FoilRules(seed, Tall); hand = new FoilHand("learned", 5); how = ""; level = 1; LookBegin(); while (R.t < (preview ? 23 : from)) { if (hand.Next(R, 1 / 60f) is Vector2 q) R.Tap(q); R.Step(1 / 60f); R.events.Clear(); } shown = R.points; }
        Vector2 At(Vector2 up) => new((up.x - 206) / PerUnit, (up.y - Hud.H / 2) / PerUnit);
        protected override void Step(float dt)
        {
            Eye(); if (Over) { Lively(dt); return; }
            if (Bot) { if (hand.Next(R, dt) is Vector2 q) Touch(q); } else foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) Touch(At(new Vector2(e.x, e.y)));
            if (dt > 0) { R.Step(dt); Heard(); } Lively(dt); SetScore(R.points); level = R.party; if (!R.over) return; how = R.longest + " longest"; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
        void Touch(Vector2 q) { touched = true; if (!R.Tap(q)) Missed(q); Heard(); }
    }
}
