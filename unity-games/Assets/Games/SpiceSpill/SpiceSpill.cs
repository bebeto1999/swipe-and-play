using UnityEngine;

namespace Sap
{
    /// <summary>Spilled spices on a slate board: a soft brush under the thumb sweeps each kind to its side. A gentle stroke takes only saffron, a firm one everything, a flick sends pepper rolling and slips over rice and anise. The rules are in SpiceRules, what it looks and sounds like in SpiceSpill.Look.</summary>
    public sealed partial class SpiceSpill : Game
    {
        SpiceRules R; SpiceSweeper hand; bool held; Vector2 at; string how = ""; int level; /** <summary>For the harness: the tray a run begins with.</summary> */ public static float firstTray = 0; /** <summary>For the harness: the bot sweeps without looking who else lies there.</summary> */ public static float clumsy = 0;
        /// <summary>The middle of the brush lies so many of the 412 px above a finger, its nearest hair 20 above it, so that one sees what one pushes; a mouse hides nothing and has it nearer.</summary>
        const float ABOVE = 60; bool mouse; /** <summary>How far above in this stroke: always ABOVE, but for the very first stroke of a run.</summary> */ float above = ABOVE, beside; Vector2 Brush(Vector2 up) => mouse ? Floor(up) + Vector2.up * .80f : Floor(up + Vector2.up * above) + Vector2.right * beside;
        /// <summary>Nobody knows yet that the brush runs above the thumb: until something is home, it comes down on the free pepper, a little behind the middle of it, wherever the thumb lands from on it to ABOVE below it.</summary>
        void Land() { mouse = Bridge.Mouse(); above = ABOVE; beside = 0; if (mouse || R.Loose() is not Vector2 m) return; var low = Floor(at); float dir = SpiceRules.OUT[R.Side(SpiceRules.Kind.Pepper)].x; /* from anywhere behind the pepper, or on it */ if ((low.x - m.x) * dir < 2.2f && m.y > low.y - 1.1f) { above = Mathf.Clamp((m.y - low.y) * px, -.3f * px, ABOVE); float late = (low.x - m.x) * dir + .45f; if (late is > 0 and < 1.5f) beside = -late * dir; } }
        protected override bool AnyThumb => true; public override string Hand => "drag"; protected override float OverDelay => 3.2f;
        protected override void Begin() { int seed = seedOverride > 0 ? seedOverride : preview ? 11 : rng.I(1 << 30) + 1; R = new SpiceRules(seed, preview ? 5 : (int)firstTray); level = 0; hand = new SpiceSweeper(clumsy > 0 ? "novice" : "learned", 5); held = false; above = ABOVE; beside = 0; how = ""; LookBegin(); }
        /// <summary>A pause lifts the brush, so that the next touch sets it down anew and does not drag it across the board.</summary>
        protected override void Halted() { held = false; R?.Lift(); } protected override void TouchedBack() { held = finger.held; at = finger.pos; Land(); }
        Vector2 Floor(Vector2 up) { var r = cam.ViewportPointToRay(new Vector3(up.x / 412, up.y / Hud.H, 0)); return r.origin - r.direction * (r.origin.z / r.direction.z); }
        protected override void Step(float dt)
        {
            Eye(); if (Over) { Lively(dt); return; } Vector2? to;
            if (Bot) to = hand.Next(R, dt); else { foreach (var e in touches) switch (e.type) { case Bridge.Ev.Down: held = true; at = new Vector2(e.x, e.y); Land(); R.Hurry(); break; case Bridge.Ev.Move: if (held) at = new Vector2(e.x, e.y); break; case Bridge.Ev.Up: case Bridge.Ev.Cancel: held = false; break; } to = held ? Brush(at) : null; }
            if (dt > 0) { R.Step(dt, to); Heard(); } Lively(dt); SetScore(R.points); if (!R.over) return; how = R.clean + " clean"; level = R.tray; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
