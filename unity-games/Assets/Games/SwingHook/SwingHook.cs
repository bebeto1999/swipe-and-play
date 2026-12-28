using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Hold to catch the next lantern and swing, let go to fly on. One flight without an end, a great wave behind. The rules are in SwingRules (the first version's) and SwingRun (what is new), what it looks and sounds like in SwingHook.Look.</summary>
    public sealed partial class SwingHook : Game
    {
        SwingRules R; double rest; bool began; float botT, least; int level; Vector2 was; float wasAng;
        /// <summary>For the harness: a run begins at this stage of the day; the wave stays this far behind.</summary>
        public static float at = 0, near = 0;
        public override string Hand => "hold"; protected override bool AnyThumb => true; protected override float OverDelay => 2.0f;
        /// <summary>The run stands still on its drum until the first touch, and that touch already catches the first lantern.</summary>
        bool Holding => Bot ? began && R.Steady() : finger.held || least > 0;
        /// <summary>A touch counts for a moment even if it was over before the frame was.</summary>
        void Touched(float dt) { least -= dt; foreach (var e in touches) if (e.type == Bridge.Ev.Down) least = .07f; else if (e.type == Bridge.Ev.Cancel) least = 0; }
        protected override void Begin()
        {
            R = SwingRules.Endless(seedOverride != 0 ? seedOverride : preview ? 100 : rng.I(1 << 20)); rest = 0; began = false; least = level = 0; botT = preview ? 0 : .5f; Keep(); LookBegin();
            if (preview) { began = true; for (int i = 0; i < 260; i++) { R.Step(R.Steady()); R.events.Clear(); } Keep(); LookBegin(); }
        }
        void Keep() { was = new Vector2((float)R.x, (float)R.y); wasAng = (float)R.ang; }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } Touched(dt); if (!began) { if (Bot ? (botT -= dt) <= 0 : Holding) { began = true; Snd.Play((int)Sfx.Drum, .7f, 1); } }
            if (began) { rest += dt; int n = 0; while (rest >= SwingRules.DT && n++ < 6 && !R.over) { rest -= SwingRules.DT; Keep(); R.Step(Holding); if (near > 0) R.wave = R.x - near; } if (n >= 6) rest = 0; }
            if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.Score); level = R.gates; if (R.over) { if (preview) Restart(true); else { Ended(); EndRun(); } }
        }
    }
}
