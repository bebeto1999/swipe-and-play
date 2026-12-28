using UnityEngine;

namespace Sap
{
    /// <summary>Leave your paint, draw a loop, come home: what it closes in is yours. Whoever drives over an open line cuts its painter off. One floor, ninety seconds, the last fifteen count double. The rules are in PaintRules (the first version's) and PaintRun (what is new), what it looks and sounds like in PaintGrab.Look.</summary>
    public sealed partial class PaintGrab : Game
    {
        PaintRules R; bool began; int level; float think;
        /// <summary>For the harness: a run begins so many seconds in, painted by the demo.</summary>
        public static float from = 0;
        public override string Hand => "drag"; protected override bool AnyThumb => true; protected override float OverDelay => 3.0f; const float TILT = 62, STICK = 46, FAR = 84, DEAD = 12, LOW = .34f;
        // ------------------------------------------------------------------ the thumb
        bool steers; Vector2 hub, at;
        protected override void Halted() => steers = false;
        protected override void TouchedBack() { if (finger.held) { Land(finger.start); Slide(finger.pos); } }
        void Aim(Vector2 o) { R.me.want = Mathf.Atan2(o.y / Mathf.Sin(TILT * Mathf.Deg2Rad), o.x); began = true; }
        /// <summary>Where the thumb lands is where the painter turns to, as in the first version; a thumb that rests low, out of the picture's way, is a stick. From there both follow a slide.</summary>
        void Land(Vector2 p)
        {
            steers = true; at = p; var me = Seen(new Vector3((float)R.me.x, 0, (float)R.me.y)); var o = p - new Vector2(me.x, Hud.H - me.y); float d = o.magnitude; if (p.y < Hud.H * LOW || d < 26) { float a = (float)R.me.ang; hub = d < 26 && p.y >= Hud.H * LOW ? p : p - new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * (STICK * .5f); began = true; return; } Aim(o); hub = p - o / d * STICK;
        }
        void Slide(Vector2 p) { if (!steers) return; at = p; var o = p - hub; float d = o.magnitude; if (d > FAR) { hub = p - o / d * FAR; } if (d > DEAD) Aim(o); }
        void Thumbs() { foreach (var e in touches) { var p = new Vector2(e.x, e.y); switch (e.type) { case Bridge.Ev.Down: Land(p); break; case Bridge.Ev.Move: Slide(p); break; default: steers = false; break; } } }
        protected override void Begin()
        {
            R = PaintRules.Open(seedOverride != 0 ? seedOverride : preview ? 12 : rng.I(1 << 20) + 1); began = false; steers = false; think = 0; level = 1; float t = preview ? 32 : from; if (t > 0) { began = true; for (float s = 0; s < t && !R.over; s += .05f) { Pilot(.05f); R.Step(.05f); R.events.Clear(); } } LookBegin();
        }
        void Pilot(float dt) { if ((think -= dt) > 0) return; think = .1f; R.me.want = R.Painter(); }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { began |= T > .4f || preview; if (began) Pilot(dt); } else Thumbs(); if (began && dt > 0) { R.Step(dt); if (R.events.Count > 0) Heard(); } Lively(dt); SetScore(R.score); level = 1 + (int)(R.t / 30); if (!R.over) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
