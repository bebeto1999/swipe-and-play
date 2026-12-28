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
        bool steers, meant; Vector2 hub, at, landed; float rests;
        protected override void Halted() => steers = false;
        protected override void TouchedBack() { if (finger.held) { Land(finger.start); Slide(finger.pos); } }
        void Aim(Vector2 o) { R.me.want = Mathf.Atan2(o.y / Mathf.Sin(TILT * Mathf.Deg2Rad), o.x); began = true; }
        /// <summary>Where the thumb lands is where the painter turns to, as in the first version; a thumb that rests low, out of the picture's way, is a stick. From there both follow a slide.</summary>
        void Land(Vector2 p)
        {
            steers = true; meant = false; rests = 0; at = landed = p; if (p.y < Hud.H * LOW) { Rest(p); began = true; return; } var o = From(p); float d = o.magnitude; if (d < 26) { Rest(p); hub = p; began = true; return; } Aim(o); meant = true; hub = p - o / d * STICK;
        }
        /// <summary>From the painter to a place on the glass.</summary>
        Vector2 From(Vector2 p) { var me = Seen(new Vector3((float)R.me.x, 0, (float)R.me.y)); return p - new Vector2(me.x, Hud.H - me.y); }
        /// <summary>The thumb only lies there: the stick stands the way the painter goes, and nothing turns.</summary>
        void Rest(Vector2 p) { float a = (float)R.me.ang; hub = p - new Vector2(Mathf.Cos(a), Mathf.Sin(a) * Mathf.Sin(TILT * Mathf.Deg2Rad)) * (STICK * .5f); }
        /// <summary>Back after a cut with the thumb still on the glass, or set down meanwhile: he goes where the stick points.</summary>
        void Again() { if (!steers) return; if (!meant) Rest(at); else if ((at - hub).magnitude > DEAD) Aim(at - hub); }
        /// <summary>A short tap low on the glass means the place, as it does higher up.</summary>
        void Tapped() { if (steers && !meant && rests < .25f && R.me.alive && at.y < Hud.H * LOW && (at - landed).magnitude < 12) Aim(From(at)); steers = false; }
        void Slide(Vector2 p) { if (!steers) return; at = p; var o = p - hub; float d = o.magnitude; if (d > FAR) { hub = p - o / d * FAR; } if ((p - landed).magnitude > 6) meant = true; if (meant && d > DEAD) Aim(o); }
        void Thumbs() { foreach (var e in touches) { var p = new Vector2(e.x, e.y); switch (e.type) { case Bridge.Ev.Down: Land(p); break; case Bridge.Ev.Move: Slide(p); break; case Bridge.Ev.Up: Tapped(); break; default: steers = false; break; } } }
        protected override void Begin()
        {
            R = PaintRules.Open(seedOverride != 0 ? seedOverride : preview ? 12 : rng.I(1 << 20) + 1); began = false; steers = false; think = 0; level = 1; float t = preview ? 32 : from; if (t > 0) { began = true; for (float s = 0; s < t && !R.over; s += .05f) { Pilot(.05f); R.Step(.05f); R.events.Clear(); } } LookBegin();
        }
        void Pilot(float dt) { if ((think -= dt) > 0) return; think = .1f; R.me.want = R.Painter(); }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { began |= T > .4f || preview; if (began) Pilot(dt); } else { rests += dt; Thumbs(); } if (began && dt > 0) { R.Step(dt); if (R.events.Count > 0) Heard(); } Lively(dt); SetScore(R.score); level = 1 + (int)(R.t / 30); if (!R.over) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
