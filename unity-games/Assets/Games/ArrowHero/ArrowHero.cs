using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A tapestry come alive: a golden archer walks through woven rooms. Drag to walk, let go to shoot; a room cleared gives one of three skills. The rules are the old game's (ArrowRules) and stay so:
    /// a run in the app is the first five rooms of chapter 1, its score the enemies beaten. This file is the thumb, the choice of skills and the end; how it looks is in ArrowHero.Look.cs.
    /// </summary>
    public sealed partial class ArrowHero : Game
    {
        const float STICK = 56, DEAD = .12f, TAP = .26f, TAPPX = 12;
        ArrowRules R; Vector2 hub, knob, tapAt; bool stick, tapped, walking; double goalX, goalZ, goalT; float downT, pickT, slowT, overT; int press, level; string how = "";
        /// <summary>For the harness: `set.chapter=2` shows another cloth, `set.from=5` starts in that room.</summary>
        public static float chapter = 1, from;

        protected override bool AnyThumb => true; protected override float OverDelay => 2.2f; public override string Hand => "drag";

        protected override void Begin()
        {
            R = new ArrowRules(Mathf.Clamp((int)chapter - 1, 0, 2)) { rooms = ArrowRules.FEEDROOMS }; hub = knob = tapAt = default; stick = tapped = walking = false; goalX = goalZ = goalT = 0; downT = pickT = slowT = overT = 0; press = -1; level = 0; how = ""; LookBegin(); if (from > 1) R.Jump((int)from); React();
        }

        // ------------------------------------------------------------------ the thumb: a stick wherever it lands, a short tap walks there
        protected override void Halted() { stick = false; press = -1; }
        /// <summary>The touch that ends a pause holds the stick from there on; it is no tap.</summary>
        protected override void TouchedBack() { if (finger.held && R.state != ArrowRules.State.Pick) { Land(finger.start); downT = -9; Aim(finger.pos); } }
        void Land(Vector2 p) { hub = new Vector2(Mathf.Clamp(p.x, STICK + 8, 404 - STICK), Mathf.Clamp(p.y, STICK + 8, Hud.H - STICK - 8)); stick = true; downT = Real; tapAt = p; }
        void Aim(Vector2 p) { var o = p - hub; float d = o.magnitude; if (d > STICK) { hub = p - o / d * STICK; } knob = p; }
        void Thumbs()
        {
            tapped = false; foreach (var e in touches)
            {
                var p = new Vector2(e.x, e.y); if (R.state == ArrowRules.State.Pick) { int c = CardAt(new Vector2(p.x, Hud.H - p.y)); if (e.type == Bridge.Ev.Down) press = c; else if (e.type == Bridge.Ev.Move && c != press) press = -1; else if (e.type == Bridge.Ev.Up && press >= 0 && c == press) Choose(press); if (e.type is Bridge.Ev.Up or Bridge.Ev.Cancel) press = -1; continue; }
                switch (e.type)
                {
                    case Bridge.Ev.Down: Land(p); Aim(p); break;
                    case Bridge.Ev.Move: if (stick) { if ((p - tapAt).magnitude > TAPPX) downT = -9; Aim(p); } break;
                    case Bridge.Ev.Up: if (stick && Real - downT < TAP && (p - tapAt).magnitude <= TAPPX) tapped = true; stick = false; break;
                    case Bridge.Ev.Cancel: stick = false; break;
                }
            }
        }
        /// <summary>The walking direction on the ground: up on the glass is towards the gate.</summary>
        bool Stick(out double x, out double z)
        {
            x = z = 0; if (!stick) return false; var o = Vector2.ClampMagnitude(knob - hub, STICK); float m = o.magnitude / STICK; if (m <= DEAD) return false; float k = (m - DEAD) / (1 - DEAD) / m; x = o.x / STICK * k; z = -o.y / STICK * k; return true;
        }
        void Choose(int i) { var c = R.choices; if (c == null || i >= c.Length) return; R.Choose(i); pickT = 0; Snd.Play((int)Sfx.Take); }

        /// <summary>The preview's archer, and the harness's: as good as clumsy lets it be.</summary>
        void Hero(double dt, out double x, out double z) => R.Demo(dt, out x, out z);

        protected override void Step(float dt)
        {
            if (!Bot) Thumbs(); if (slowT > 0) { slowT -= dt * .3f; dt *= .3f; } Lively(dt);
            if (R.over) { overT += dt; if (preview && overT > 1.6f) Restart(true); return; }
            // while the cards hang there nothing else moves
            if (R.state == ArrowRules.State.Pick) { pickT += dt; if (Bot && pickT > .9f) Choose(R.DemoChoice()); React(); return; }
            double x, z; if (Bot) Hero(dt, out x, out z); else
            {
                bool on = Stick(out x, out z); if (tapped) { var w = OnPlane(new Vector2(tapAt.x, Hud.H - tapAt.y)); double gx = w.x, gz = -w.y; goalX = System.Math.Clamp(gx, -ArrowRules.HW + .4, ArrowRules.HW - .4); goalZ = System.Math.Clamp(gz, ArrowRules.TOP + .4, ArrowRules.BOTTOM - .4); if (R.doorOpen && gz < ArrowRules.TOP + 1.2 && System.Math.Abs(gx) < ArrowRules.DOOR + 1.2) { goalX = 0; goalZ = ArrowRules.TOP - .6; } goalT = 4; walking = true; }
                if (on || stick) walking = false; else if (walking) { goalT -= dt; if (goalT <= 0 || !R.Steer(goalX, goalZ, dt, out x, out z)) { walking = false; x = z = 0; } }
            }
            R.Step(dt, x, z); React(); SetScore(R.kills); level = R.room - 1; if (R.over) { how = R.won ? "won" : "fell in room " + R.room; overT = 0; EndRun(); }
        }
    }
}
