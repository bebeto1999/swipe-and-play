using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Flick the ball at the hoop: the way of the swipe aims, the speed of its end is the strength. A full frame round the board moves the hoop on and gives seconds; the last balls are gold and count three times. The rules are in HoopRules, what it looks and sounds like in HoopFlick.Look.</summary>
    public sealed partial class HoopFlick : Game
    {
        HoopRules R; double rest; bool began; float botT, nudge; int level;
        /// <summary>For the harness: a run begins at this place, with this much on the clock.</summary>
        public static float at = 0, left = 0;
        public override string Hand => "swipe"; protected override bool AnyThumb => true; protected override float OverDelay => 2.2f;
        // ------------------------------------------------------------------ the thumb, exactly as in the first version
        bool drag; Vector2 from, now; double clock; readonly List<(double t, Vector2 p)> way = new(); Vector2 off;
        protected override void Halted() { drag = false; way.Clear(); }
        protected override void TouchedBack() { if (finger.held) Land(finger.start, Now); }
        void Land(Vector2 p, double t) { if (p.y > Hud.H * .55f) return; drag = true; from = now = p; way.Clear(); way.Add((t, p)); }
        /// <summary>The time of the thumb is the real one: the game's own runs slower in slow motion and is cut short on a slow phone, and a flick would count as a faster one.</summary>
#if UNITY_EDITOR
        double Now => ticks; double ticks; /* counted anew in each run, or the same run played twice would differ in the last digit */
#else
        double Now => Time.realtimeSinceStartupAsDouble;
#endif
        void Thumb(float dt)
        {
            
#if UNITY_EDITOR
            ticks += 1 / 60.0;
#endif
            clock = Now; foreach (var e in touches)
            {
                var p = new Vector2(e.x, e.y); double t = clock - e.age; switch (e.type)
                {
                    case Bridge.Ev.Down: Land(p, t); break; case Bridge.Ev.Move: if (drag) { now = p; way.Add((t, p)); if (way.Count > 24) way.RemoveAt(0); } break;
                    case Bridge.Ev.Up: if (drag) { way.Add((t, p)); drag = false; Let(p); } break; default: drag = false; break;
                }
            }
            var o = drag ? (now - from) / Hud.H * 1.2f : Vector2.zero; o = new Vector2(Mathf.Clamp(o.x, -.25f, .25f), Mathf.Clamp(o.y, -.10f, .25f)); off = Vector2.Lerp(off, o, drag ? 1 : Ease.K(14, dt));
        }
        /// <summary>Speed from the last moments of the swipe, direction from the whole of it.</summary>
        void Let(Vector2 p)
        {
            var last = way[^1]; var first = way[0]; foreach (var s in way) if (last.t - s.t <= .12) { first = s; break; } double dt = System.Math.Max(1 / 60.0, last.t - first.t); float speed = (last.p - first.p).magnitude / (float)dt / Hud.H; var d = p - from; if (d.magnitude < Hud.H * .04f) return;
            if (R.Throw(d.x, -d.y, speed) != null) began = true; else if (R.reload <= 0 && !R.over && R.timeLeft > 0 && d.y / d.magnitude < .35f) { if (began) Hud.PopHud("FLICK UP", 206, Hud.H * .54f, 34, White, Ink, .9f); else nudge = 1; /* the standing hint jumps once */ }
        }

        protected override void Begin()
        {
            
#if UNITY_EDITOR
            ticks = 0;
#endif
            R = new HoopRules(); rest = nudge = 0; clock = Now; began = drag = false; off = Vector2.zero; botT = .5f; level = 1; way.Clear(); int k = (int)at; if (k > 0) { R.place = k; R.S = HoopRules.At(k); } if (left > 0) R.timeLeft = left; LookBegin();
            if (preview) { R.place = 2; R.S = HoopRules.At(2); R.timeLeft = 30; for (int i = 0; i < 240 * 3; i++) { if (i % 260 == 20) Bots(); R.Step(); } R.events.Clear(); began = true; LookBegin(); }
        }
        void Bots() { double e = (rng.F() - .5) * .03; if (R.Flick(e) is { } f) { R.Throw(f.dx, f.dy, f.speed); began = true; } }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if ((botT -= dt) <= 0 && R.timeLeft > 0) { botT = .95f + .35f * rng.F(); Bots(); } } else Thumb(dt);
            if (began) { rest += dt; int n = 0; while (rest >= HoopRules.DT && n++ < 60) { rest -= HoopRules.DT; R.Step(); } } if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.place + 1; if (R.over) { if (preview) Restart(true); else { Ended(); EndRun(); } }
        }
    }
}
