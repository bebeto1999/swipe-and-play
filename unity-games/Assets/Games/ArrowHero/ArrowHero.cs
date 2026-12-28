using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A tapestry come alive: a golden archer walks through woven rooms. Drag to walk, let go to shoot; a room cleared gives one of three skills. The rules are the old game's (ArrowRules) and stay so:
    /// inside a chapter. A run goes through all three chapters: a chapter's last boss beaten, its cloth is rolled up and the next one unrolls; the score is every enemy beaten on the way. This file is the thumb, the choice of skills and the end; how it looks is in ArrowHero.Look.cs.
    /// </summary>
    public sealed partial class ArrowHero : Game
    {
        const float TURN = 1.9f, STICK = 56, DEAD = .12f, TAP = .26f, TAPPX = 12;
        ArrowRules R; Vector2 hub, knob, tapAt; bool stick, tapped, walking; double goalX, goalZ, goalT; float downT, pickT, slowT, overT; int press, level, before, roomsBefore, helpers; float turnT; string how = "";
        /// <summary>For the harness: `set.chapter=2` shows another cloth, `set.from=5` starts in that room.</summary>
        public static float chapter = 1, from;
        /// <summary>Rooms of chapters 1, 2 and 3 (only chapter 3 goes on to its king, so he is the last of a run; about four minutes in all), and whether skills go along to the next chapter (the old rules start each anew). Static so that the harness can compare.</summary>
        public static float rooms1 = 5, rooms2 = 5, rooms3 = 10, keep = 0;
        static ArrowRules Chapter(int ci) => new(ci) { rooms = (int)(ci == 0 ? rooms1 : ci == 1 ? rooms2 : rooms3) };

        protected override bool AnyThumb => true; /** <summary>While the cards hang there nothing moves: the first touch after a pause takes one.</summary> */ protected override bool WaitsBack => R.state != ArrowRules.State.Pick; protected override float OverDelay => 2.2f; public override string Hand => "drag";

        protected override void Begin()
        {
            R = Chapter(Mathf.Clamp((int)chapter - 1, 0, 2)); before = roomsBefore = helpers = 0; turnT = 0; hub = knob = tapAt = default; stick = tapped = walking = false; goalX = goalZ = goalT = 0; downT = pickT = slowT = overT = 0; press = -1; level = 0; how = ""; LookBegin(); if (from > 1) R.Jump((int)from); React();
        }

        // ------------------------------------------------------------------ the thumb: a stick wherever it lands, a short tap walks there
        protected override void Halted() { stick = false; press = -1; }
        /// <summary>The touch that ends a pause holds the stick from there on; it is no tap.</summary>
        protected override void TouchedBack() { if (finger.held && turnT <= 0 && R.state != ArrowRules.State.Pick) { Land(finger.start); downT = -9; Aim(finger.pos); } }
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

        /// <summary>The score. The slimes the king calls up do not count: he calls as long as he lives, and whoever spared him could collect them without end.</summary>
        int Beaten => before + R.kills - helpers;
        /// <summary>The cloth of the finished chapter is rolled up, the next one unrolls. Nobody can touch anything meanwhile; a thumb that lies on the glass at the end holds the stick from there, at rest.</summary>
        void Turn(float dt)
        {
            float was = turnT; turnT -= dt; if (was > TURN / 2 && turnT <= TURN / 2)
            {
                var old = R; before += old.kills; roomsBefore += old.rooms; R = Chapter(old.ci + 1); if (keep > 0) { for (int k = 0; k < 8; k++) R.skills[k] = old.skills[k]; R.hero.hp = R.hero.maxHp = old.hero.maxHp; } LookTurn(); React();
            }
            if (turnT <= 0) { turnT = 0; if (!Bot && finger.held) { Land(finger.pos); downT = -9; Aim(finger.pos); } }
        }

        /// <summary>The preview's archer, and the harness's: as good as clumsy lets it be.</summary>
        void Hero(double dt, out double x, out double z) => R.Demo(dt, out x, out z);

        protected override void Step(float dt)
        {
            if (!Bot && turnT <= 0) Thumbs(); if (slowT > 0) { slowT -= dt * .3f; dt *= .3f; } Lively(dt); if (turnT > 0) { Turn(dt); return; }
            if (R.over) { overT += dt; if (preview && overT > 1.6f) Restart(true); return; }
            // while the cards hang there nothing else moves
            if (R.state == ArrowRules.State.Pick) { pickT += dt; if (Bot && pickT > .9f) Choose(R.DemoChoice()); React(); return; }
            double x, z; if (Bot) Hero(dt, out x, out z); else
            {
                bool on = Stick(out x, out z); if (tapped) { var w = OnPlane(new Vector2(tapAt.x, Hud.H - tapAt.y)); double gx = w.x, gz = -w.y; goalX = System.Math.Clamp(gx, -ArrowRules.HW + .4, ArrowRules.HW - .4); goalZ = System.Math.Clamp(gz, ArrowRules.TOP + .4, ArrowRules.BOTTOM - .4); if (R.doorOpen && gz < ArrowRules.TOP + 1.2 && System.Math.Abs(gx) < ArrowRules.DOOR + 1.2) { goalX = 0; goalZ = ArrowRules.TOP - .6; } goalT = 4; walking = true; }
                if (on || stick) walking = false; else if (walking) { goalT -= dt; if (goalT <= 0 || !R.Steer(goalX, goalZ, dt, out x, out z)) { walking = false; x = z = 0; } }
            }
            R.Step(dt, x, z); React(); SetScore(Beaten); level = roomsBefore + R.room - 1; if (!R.over) return; if (R.won && R.ci < 2) { turnT = TURN; stick = walking = tapped = false; press = -1; slowT = 0; return; } how = R.won ? "won" : "fell in " + (R.ci + 1) + "-" + R.room; overT = 0; EndRun();
        }
    }
}
