using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A wind-up car carries a pudding over wooden tracks in a child's room. Hold to go, let go to stop. Bridges, turntables, gloves, stamps and balls move in their own beat:
    /// be off them when they close. Not stopping in between makes a chain that pays more. The spring runs down with time, a finish line winds it up. Three puddings.
    /// </summary>
    public sealed partial class DriveOver : Game
    {
        enum Phase { Drive, Lost, Out } enum Kind { Bridge, Table, Glove, Stamp, Ball, Tiles }
        /// <summary>A contraption lies on the way from a to b. It is open for `open` seconds of every `beat`; Tiles have no beat, they fall `open` seconds after the car touches them.</summary>
        sealed class Toy { public Kind kind; public float a, b, beat, open, shift, touched; public bool passed; public int track; public float[] fell; }
        /// <summary>A straight piece of the way; every other one turns off to the side.</summary>
        struct Leg { public float s, len; public Vector3 at; public bool side; }
        const float GAS = 11, BRAKE = 26, HALF = .85f, NOSE = .6f, BEND = 1.6f, STEP = 1 / 240f, WARN = .45f; const int LIVES = 3, PER = 4;

        readonly List<Toy> toys = new(); readonly List<Leg> legs = new(); readonly List<float> ends = new(); Phase phase; float phaseT, clock, s, v, spring, acc, lean, leanV, stopT, made; int level, lives, chain, passed, best, firstEnd; bool on1, on2, on, tapped, begun; string how = "";
        /// <summary>For the harness: `set.from=4` starts on that track.</summary>
        public static float from;
        /// <summary>For the harness: `set.only=3` lays only stamps, and the demo drives blindly: pictures of the crashes. -1 is the game.</summary>
        public static float only = -1;
        protected override float OverDelay => 2f; public override string Hand => "hold"; protected override bool DragMode => false;
        /// <summary>The first track is slow, the ninth is as fast as it gets.</summary>
        static float Speed(int n) => Mathf.Lerp(5.4f, 7.6f, n / 8f);
        float FAST => Speed(level); bool taught;
        float Tank => Mathf.Max(11, 24 - 1.4f * level);

        protected override void Begin()
        {
            level = preview ? 2 : Mathf.Max(0, (int)from - 1); lives = LIVES; chain = passed = best = 0; toys.Clear(); legs.Clear(); ends.Clear(); made = 0; firstEnd = level; legs.Add(new Leg { s = -14, len = 0, at = new Vector3(0, 0, -14) }); Track(level); Track(level + 1);
            s = 0; v = lean = leanV = stopT = acc = clock = 0; spring = 1; phase = Phase.Drive; phaseT = 0; begun = on = on2 = false; on1 = finger.held; how = ""; botGas = false; taught = level > 0; LookBegin();
        }

        // ------------------------------------------------------------------ the way
        /// <summary>One track: four contraptions with room to stand before each, then the finish line. New kinds come one by one.</summary>
        void Track(int n)
        {
            float x = made + (n == firstEnd ? 9 : 6); int kinds = Mathf.Min(6, 2 + n), last = -1; float hard = Mathf.Min(1, n / 9f), fast = Speed(n); for (int i = 0; i < PER; i++)
            {
                int k = n > 0 && i == 1 && n < 5 ? kinds - 1 : rng.I(kinds); if (k == last) k = (k + 1) % kinds; last = k; var kind = only < 0 ? ORDER[k] : (Kind)(int)only; float len = kind switch { Kind.Bridge => 4.4f, Kind.Table => 5, Kind.Tiles => 6.4f, _ => 2.4f }, cross = (len + 2 * HALF) / fast + fast / GAS * .5f;
                var t = new Toy { kind = kind, a = x, b = x + len, track = n, open = cross + Mathf.Lerp(.95f, .42f, hard) * rng.R(.9f, 1.15f), touched = -1 }; t.beat = t.open + Mathf.Lerp(1.6f, 1.75f, hard) * rng.R(.85f, 1.1f); t.shift = rng.R(0, t.beat); if (kind == Kind.Tiles) t.open = Mathf.Lerp(2.1f, 1.6f, hard); toys.Add(t); x = t.b + rng.R(5.2f, 6.6f);
            }
            x += 1; ends.Add(x); x += 3; Pave(made, x, n); made = x;
        }
        static readonly Kind[] ORDER = { Kind.Bridge, Kind.Glove, Kind.Table, Kind.Stamp, Kind.Tiles, Kind.Ball };
        /// <summary>Lays the legs: a corner in the middle of the room between two contraptions.</summary>
        void Pave(float a, float b, int n)
        {
            void Corner(float at) { var l = legs[^1]; float len = at - l.s; l.len = len; legs[^1] = l; legs.Add(new Leg { s = at, at = l.at + (l.side ? Vector3.right : Vector3.forward) * len, side = !l.side }); }
            Toy was = null; foreach (var t in toys) { if (t.track != n) continue; if (was != null) Corner((was.b + t.a) / 2); was = t; } Corner(b - .2f); var e = legs[^1]; e.len = 40; legs[^1] = e;
        }
        int LegAt(float x) { int i = legs.Count - 1; while (i > 0 && legs[i].s > x) i--; return i; }
        static Vector3 Dir(bool side) => side ? Vector3.right : Vector3.forward;
        /// <summary>The place at x on the way; corners are round.</summary>
        Vector3 Way(float x, out Vector3 dir)
        {
            int i = LegAt(x); var l = legs[i]; float d = x - l.s; dir = Dir(l.side); var p = l.at + dir * d; if (i > 0 && d < BEND) { var o = Dir(legs[i - 1].side); float u = .5f + d / BEND * .5f; return Round(l.at, o, Dir(l.side), u, out dir); } if (i + 1 < legs.Count && legs[i + 1].s - x < BEND) { float u = .5f - (legs[i + 1].s - x) / BEND * .5f; return Round(legs[i + 1].at, Dir(l.side), Dir(legs[i + 1].side), u, out dir); } return p;
        }
        static Vector3 Round(Vector3 c, Vector3 o, Vector3 n, float u, out Vector3 dir) { var a = c - o * BEND; var b = c + n * BEND; dir = Vector3.Lerp(o, n, u).normalized; return Vector3.Lerp(Vector3.Lerp(a, c, u), Vector3.Lerp(c, b, u), u); }

        // ------------------------------------------------------------------ the beat of the contraptions
        /// <summary>The very first contraption waits, open, and shuts as the car comes near or stops before it: that is how the player learns to let go.</summary>
        float Beat(Toy t, float at) => !taught && t == toys[0] ? 0 : Mathf.Repeat(at + t.shift, t.beat);
        bool Open(Toy t, float at) => t.kind == Kind.Tiles ? t.touched < 0 || at - t.touched < t.open : Beat(t, at) < t.open;
        /// <summary>Seconds until it closes; 0 when it is closed.</summary>
        float Still(Toy t, float at) => t.kind == Kind.Tiles ? 99 : Mathf.Max(0, t.open - Beat(t, at));

        // ------------------------------------------------------------------ the thumb: either one holds
        protected override void Halted() => on1 = on2 = false;
        protected override void TouchedBack() => on1 = finger.held;
        void Taps() { foreach (var e in touches) switch (e.type) { case Bridge.Ev.Down: on1 = tapped = true; break; case Bridge.Ev.Down2: on2 = tapped = true; break; case Bridge.Ev.Up: case Bridge.Ev.Cancel: on1 = false; break; case Bridge.Ev.Up2: case Bridge.Ev.Cancel2: on2 = false; break; } }

        protected override void Step(float dt)
        {
            tapped = false; if (!Bot) Taps(); phaseT += dt; Lively(dt); if (phase == Phase.Out) { if (preview && phaseT > 2.4f) Restart(true); return; } if (dt <= 0) return; if (Bot) botGas = only < 0 ? Want(0, .06f) : only != 5 || !toys.Exists(q => !q.passed && q.touched >= 0); on = Bot ? botGas : on1 || on2 || tapped; if (on) begun = true;
            acc = Mathf.Min(acc + dt, .1f); while (acc >= STEP) { acc -= STEP; Small(); if (phase == Phase.Out) return; }
        }
        void Small()
        {
            const float h = STEP; clock += h; float was = v; if (phase == Phase.Lost) { v = Mathf.MoveTowards(v, 0, 9 * h); if (phaseT > 1.25f) { if (lives > 0) Again(); else { Finish(); return; } } }
            else
            {
                v = on && spring > 0 ? Mathf.MoveTowards(v, FAST, GAS * h) : Mathf.MoveTowards(v, 0, BRAKE * h); s += v * h; stopT = v < .4f ? stopT + h : 0; if (!taught && (s + HALF > toys[0].a - 4 || s > 2.5f && stopT > .3f)) { taught = true; toys[0].shift = toys[0].open - clock; } if (stopT > .12f && passed > 0 && chain > 0) Broken();
                foreach (var t in toys)
                {
                    if (s + NOSE < t.a || t.passed) continue; if (s - NOSE > t.b) { Pass(t); continue; } if (t.kind == Kind.Tiles && t.touched < 0) t.touched = clock; if (!Open(t, clock)) { Hit(t); break; }
                }
                if (phase == Phase.Drive && s > ends[level - firstEnd]) Home();
            }
            // the pudding on the roof: it leans against every push
            leanV += (-lean * 130 - leanV * 5.5f - (v - was) / h * 1.5f) * h; lean = Mathf.Clamp(lean + leanV * h, -.5f, .5f); if (begun || clock > 5) spring = Mathf.Max(0, spring - h / Tank); if (spring <= 0 && phase == Phase.Drive && v <= 0) { how = "RUN DOWN"; Finish(); }
        }
        void Pass(Toy t) { t.passed = true; passed++; chain++; best = Mathf.Max(best, chain); int pay = 40 + 10 * level + 15 * Mathf.Min(chain - 1, 8); AddScore(pay); Passed(t, pay); }
        void Hit(Toy t) { lives--; chain = 0; how = t.kind.ToString(); phase = Phase.Lost; phaseT = 0; Bump(t); }
        void Again() { Toy at = null; foreach (var t in toys) if (!t.passed) { at = t; break; } if (at != null) { s = Mathf.Min(s, at.a - HALF - 1.2f); at.touched = -1; } v = 0; phase = Phase.Drive; phaseT = 0; lean = leanV = 0; spring = Mathf.Max(spring, .25f); Back(); }
        void Home() { int pay = 100 * (level + 1) + Mathf.RoundToInt(spring * 100); level++; AddScore(pay); spring = 1; Track(level + 1); while (toys.Count > 0 && toys[0].track < level - 2) toys.RemoveAt(0); Finished(pay); }
        void Finish() { phase = Phase.Out; phaseT = 0; Lost(); EndRun(); }

        // ------------------------------------------------------------------ the demo, and what a simulated player goes by
        bool botGas;
        /// <summary>Go? Yes unless the next contraption would close on the car. `slow` is how much later the thumb acts, `spare` the seconds a player wants to have left.</summary>
        bool Want(float slow, float spare)
        {
            Toy t = null; foreach (var q in toys) if (!q.passed) { t = q; break; } if (t == null || t.kind == Kind.Tiles) return true; float gap = t.a - HALF - s; if (gap < -.05f) return true; float stop = v * v / (2 * BRAKE) + v * slow; if (gap > stop + .55f) return true;
            float In(float d) { float vv = v, x = 0, q = 0; while (x < d && q < 5) { vv = Mathf.Min(FAST, vv + GAS * .01f); x += vv * .01f; q += .01f; } return q; }
            float enter = clock + slow + In(gap), leave = clock + slow + In(gap + t.b - t.a + 2 * HALF); return Still(t, enter) > leave - enter + spare;
        }
    }
}
