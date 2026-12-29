using UnityEngine;

namespace Sap
{
    /// <summary>A tap on a place sends somebody there, a tap on a sign builds, a tap on the furnace feeds it: seven nights, each colder than the last. The rules are in SnowRules, what it looks and sounds like in SnowOutpost.Look.</summary>
    public sealed partial class SnowOutpost : Game
    {
        SnowRules R; int level; float think; bool began;
        /// <summary>For the harness: a run begins so many seconds in, played by the demo.</summary>
        public static float from = 0;
        public override string Hand => "tap"; protected override bool DragMode => false; protected override float OverDelay => 3.0f;
        /// <summary>Everything that can be tapped: the places, the furnace, somebody lost, and the signs that stand there now.</summary>
        static readonly int[] ALL = { SnowRules.LOST, SnowRules.UPFIRE, SnowRules.UP, SnowRules.UP + 1, SnowRules.UP + 2, SnowRules.HUT, SnowRules.HUT + 1, SnowRules.HUT + 2, SnowRules.HUT + 3, SnowRules.WOOD, SnowRules.COAL, SnowRules.ICE, SnowRules.FIRE }; readonly float[] sign = new float[SnowRules.UP + 3];
        static bool IsSign(int k) => k >= SnowRules.HUT && k < SnowRules.LOST; bool Open(int k) => k == SnowRules.LOST ? R.lost >= 0 : !IsSign(k) || sign[k] > .4f && (R.Sign(k) || k == SnowRules.UPFIRE && Wish);
        /// <summary>The furnace's sign also stands there, dim, while it cannot be paid: so one knows what to save for.</summary>
        bool Wish => !R.over && R.fire < 5 && R.Short > 0;
        int What(Vector2 p) { int b = -1; float bd = 1; foreach (int k in ALL) { if (!Open(k)) continue; var c = Spot(k); float r = IsSign(k) ? 33 : k == SnowRules.LOST ? 40 : k == SnowRules.FIRE ? 50 : 54, d = (p - c).magnitude / r; if (d < bd) { bd = d; b = k; } } return b; }
        void Press(int k) { if (k < 0) return; if (k != SnowRules.FIRE || R.stoke <= SnowRules.STOKE * .8) press[k] = 1; R.Tap(k); }
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 5 : 1 + rng.I(1 << 20); R = new SnowRules(seed); think = 1; level = 1; began = Bot; System.Array.Clear(sign, 0, sign.Length); float t = preview && from == 0 ? 62 : from; if (t > 0) { began = true; float w = 1; while (R.t < t && !R.over) { if ((w -= .05f) <= 0) { w = .7f; int k = R.Plan(); if (k >= 0) R.Tap(k); } R.Step(.05); } R.events.Clear(); } LookBegin();
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if ((think -= dt) <= 0) { think = .6f; int k = R.Plan(); if (k >= 0) Press(k); } } else foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) { began = true; Press(What(new Vector2(e.x, Hud.H - e.y))); }
            if (began && dt > 0) R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.Day; if (!R.over) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
