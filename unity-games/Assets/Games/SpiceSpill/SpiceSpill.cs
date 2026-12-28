using UnityEngine;

namespace Sap
{
    /// <summary>Spilled spices on a slate board: a soft brush under the thumb sweeps each kind into its trough. A gentle stroke takes only saffron, a firm one everything, a flick sends pepper rolling and slips over rice and anise. The rules are in SpiceRules, what it looks and sounds like in SpiceSpill.Look.</summary>
    public sealed partial class SpiceSpill : Game
    {
        SpiceRules R; SpiceSweeper hand; bool held; Vector2 at; string how = ""; int level; /** <summary>For the harness: the tray a run begins with.</summary> */ public static float firstTray = 0;
        /// <summary>The brush runs this far ahead of the thumb, so that the thumb hides nothing.</summary>
        const float AHEAD = .80f;
        protected override bool AnyThumb => true; public override string Hand => "drag"; protected override float OverDelay => 3.2f;
        protected override void Begin() { int seed = seedOverride > 0 ? seedOverride : preview ? 11 : rng.I(1 << 30) + 1; R = new SpiceRules(seed, preview ? 5 : (int)firstTray); level = 0; hand = new SpiceSweeper("learned", 5); held = false; how = ""; LookBegin(); }
        protected override void Halted() => held = false; protected override void TouchedBack() { held = finger.held; at = finger.pos; }
        Vector2 Floor(Vector2 up) { var r = cam.ViewportPointToRay(new Vector3(up.x / 412, up.y / Hud.H, 0)); return r.origin - r.direction * (r.origin.z / r.direction.z); }
        protected override void Step(float dt)
        {
            Eye(); if (Over) { Lively(dt); return; } Vector2? to;
            if (Bot) to = hand.Next(R, dt); else { foreach (var e in touches) switch (e.type) { case Bridge.Ev.Down: held = true; at = new Vector2(e.x, e.y); R.Hurry(); break; case Bridge.Ev.Move: if (held) at = new Vector2(e.x, e.y); break; case Bridge.Ev.Up: case Bridge.Ev.Cancel: held = false; break; } to = held ? Floor(at) + Vector2.up * AHEAD : null; }
            if (dt > 0) { R.Step(dt, to); Heard(); } Lively(dt); SetScore(R.points); if (!R.over) return; how = R.clean + " clean"; level = R.tray; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
