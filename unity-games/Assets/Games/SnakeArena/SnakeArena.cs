using UnityEngine;

namespace Sap
{
    /// <summary>Glass snakes on a Roman mosaic: eat the loose cubes to grow, dash, cut rivals off, ride close along them. The first crash costs half the length, the second the run; at the end the floor crumbles away from the edge. The rules are in SnakeRules, what it looks and sounds like in SnakeArena.Look.</summary>
    public sealed partial class SnakeArena : Game
    {
        SnakeRules R; string how = ""; int level; double want; bool steering, dash; float think;
        /// <summary>For the harness: a run begins so many seconds in, played by the demo.</summary>
        public static float from = 0; /** <summary>The run the preview shows, and from when.</summary> */ public static int show = 60; const float SHOW = 40, AHEAD = 1 / 14f;
        public override string Hand => "drag"; protected override float OverDelay => 2.6f;
        // ------------------------------------------------------------------ the thumb
        /// <summary>One thumb steers. Where it lands is where the snake turns to, as in the first version; from there a slide of it turns the snake like a stick that follows the thumb. A second tap at once and hold, a second finger, or the pad in the corner is a dash.</summary>
        enum Does { Nothing, Steers, Dashes } struct Touch { public Does does; public Vector2 hub, at; } readonly Touch[] f = new Touch[2]; float lifted = 9, held; Vector2 liftedAt; bool twice, brief;
        const float STICK = 50, FAR = 88, DEAD = 13, LOW = .30f; Vector2 Pad => new(356, 96); const float PADR = 40;
        protected override void Halted() { f[0] = f[1] = default; twice = false; lifted = 9; }
        protected override void TouchedBack() { if (finger.held) { Land(0, finger.start); Slide(0, finger.pos); } }
        void Aim(Vector2 o) { want = Mathf.Atan2(o.y, o.x); steering = true; }
        void Land(int i, Vector2 p)
        {
            bool other = f[1 - i].does == Does.Steers; if (other || !R.waiting && (p - Pad).magnitude < PADR + 12) { f[i] = new Touch { does = Does.Dashes, hub = p, at = p }; return; }
            /* two short taps on one place, not a thumb that is lifted and set down elsewhere */ twice = lifted < .30f && brief && (p - liftedAt).magnitude < 60 && !R.waiting; held = 0; var m = new Vector2(206, Hud.H / 2); var o = p - m; float d = o.magnitude; if (p.y < Hud.H * LOW) { /* a thumb that rests low is a stick: it lands without turning the snake */ double h = R.me.ang; f[i] = new Touch { does = Does.Steers, hub = p - new Vector2(Mathf.Cos((float)h), Mathf.Sin((float)h)) * 42, at = p }; want = h; steering = true; return; } if (d < 24) { f[i] = new Touch { does = Does.Steers, hub = p, at = p }; steering = true; return; } Aim(o); f[i] = new Touch { does = Does.Steers, hub = p - o / d * Mathf.Min(STICK, d), at = p };
        }
        void Slide(int i, Vector2 p)
        {
            var t = f[i]; if (t.does == Does.Nothing) return; t.at = p; var o = p - t.hub; float d = o.magnitude; if (d > FAR) { t.hub = p - o / d * FAR; } if (t.does == Does.Dashes && f[1 - i].does == Does.Nothing && d > 22) t.does = Does.Steers; /* the only thumb slides away from the pad: it steers */ if (d > DEAD && t.does == Does.Steers) Aim(o); f[i] = t;
        }
        void Lift(int i) { if (f[i].does == Does.Steers) { lifted = 0; liftedAt = f[i].at; brief = held < .25f; twice = false; } f[i] = default; int o = 1 - i; if (f[o].does == Does.Dashes && (f[o].at - Pad).magnitude > PADR + 12) f[o] = new Touch { does = Does.Steers, hub = f[o].at, at = f[o].at }; }
        void Thumbs(float dt)
        {
            lifted += dt; held += dt; foreach (var e in touches) { int i = e.type >= Bridge.Ev.Down2 ? 1 : 0; var p = new Vector2(e.x, e.y); switch (i == 1 ? e.type - 10 : e.type) { case Bridge.Ev.Down: Land(i, p); break; case Bridge.Ev.Move: Slide(i, p); break; default: Lift(i); break; } }
            dash = twice || f[0].does == Does.Dashes || f[1].does == Does.Dashes;
        }

        /// <summary>After the first crash the snake looks another way: it goes straight on there until the thumb moves or lands anew.</summary>
        void Turned() { want = R.me.ang; steering = true; twice = false; think = .4f; for (int i = 0; i < 2; i++) if (f[i].does == Does.Steers) f[i].hub = f[i].at; }
        protected override void Begin()
        {
            int seed = seedOverride > 0 ? seedOverride : preview ? show : rng.I(1 << 30) + 1; R = new SnakeRules(seed); f[0] = f[1] = default; steering = dash = twice = false; lifted = 9; held = 0; think = 0; want = 0; how = ""; level = 1; LookBegin();
            if (preview) steering = true; float t = preview ? SHOW : from; for (float at = 0; at < t && !R.over; at += AHEAD) { /* coarse steps: a phone has to do this before the first picture */ Pilot(AHEAD); R.skins = 1; R.Step(AHEAD, want, dash); R.events.Clear(); } shown = R.Length; LookAt(true);
        }
        void Pilot(float dt) { if ((think -= dt) > 0) return; think = .09f; var d = R.Steer(R.me, 1); want = d.ang; dash = d.boost || R.free > .5; steering = true; }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); LookAt(false, dt); return; } if (Bot) Pilot(dt); else Thumbs(dt); if (dt > 0) { int skins = R.skins; R.Step(dt, steering ? want : null, dash); if (R.skins < skins) Turned(); Heard(); } Lively(dt); LookAt(false, dt); SetScore(R.Length); level = R.t > SnakeRules.CLOSE ? 2 : 1; if (!R.over) return; how = R.how; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
