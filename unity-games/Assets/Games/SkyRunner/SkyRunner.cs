using UnityEngine;

namespace Sap
{
    /// <summary>He runs by himself: a tap jumps, a tap in the air jumps once more. The rules are in SkyRules, what it looks and sounds like in SkyRunner.Look.</summary>
    public sealed partial class SkyRunner : Game
    {
        SkyRules R; int level; double done, aim; bool began; Rng slip = new(3);
        /// <summary>For the harness: a run begins so many seconds in, played by the demo.</summary>
        public static float from = 0;
        public override string Hand => "tap"; protected override bool DragMode => false; protected override float OverDelay => 2.6f;
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 11 : 1 + rng.I(1 << 20); R = new SkyRules(seed); done = 0; aim = -1; level = 1; began = Bot; slip = new Rng(seed); float t = preview && from == 0 ? 13 : from; if (t > 0) { began = true; while (R.t < t && !R.over) { Demo(0); R.Step(1 / 60.0); } R.events.Clear(); } LookBegin();
        }
        /// <summary>Taps where the scenes mean it, almost to the point.</summary>
        void Demo(double err) { foreach (var c in R.cues) { if (c.x <= done) continue; if (c.no) { if (R.x > c.x) done = c.x; else return; continue; } if (aim < 0) aim = c.x + err * slip.G() * R.V; if (R.x >= aim) { R.Tap(); done = c.x; aim = -1; } else if (R.x > c.x + .4 * R.V) { done = c.x; aim = -1; } return; } }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(.022); } else foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) { if (!began) { began = true; R.Tap(); } else R.Tap(); }
            if (began && dt > 0) R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.reel + 1; if (!R.over) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
