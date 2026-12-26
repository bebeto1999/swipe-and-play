using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A small truck carries a bottle of ink over a blueprint. Hold to go, let go to stop. Drawbridges, protractors, rulers, stamps and erasers move in their own beat:
    /// be off them when they close. Not stopping in between makes a chain that pays more. A pencil draws the way ahead and gets shorter; every finished sheet brings a new one. Three bottles, ten sheets.
    /// </summary>
    public sealed partial class DriveOver : Game
    {
        enum Phase { Drive, Lost, Out } enum Kind { Bridge, Dial, Ruler, Stamp, Eraser, Dashes }
        /// <summary>A contraption lies on the way from a to b. It is open for `open` seconds of every `beat`; Dashes have no beat, they fall `open` seconds after the car touches them.</summary>
        sealed class Tool { public Kind kind; public float a, b, beat, open, shift, touched; public bool passed; public int track; public float[] fell; }
        /// <summary>A straight piece of the way; every other one turns off to the side.</summary>
        struct Leg { public float s, len; public Vector3 at; public bool side; }
        const float GAS = 11, BRAKE = 26, HALF = .85f, NOSE = .6f, BEND = 1.6f, STEP = 1 / 240f, WARN = .45f, REST = 3, SPARE = .06f, GREEN = .5f; const int LIVES = 3, PER = 4, SHEETS = 10;

        readonly List<Tool> tools = new(); readonly List<Leg> legs = new(); readonly List<float> ends = new(); Phase phase; float phaseT, clock, s, v, spring, acc, lean, leanV, stopT, stood, made; int level, lives, chain, passed, best, firstEnd; bool on1, on2, on, tapped, begun; string how = "";
        /// <summary>For the harness: `set.from=4` starts on that track.</summary>
        public static float from;
        /// <summary>For the harness: `set.only=3` lays only stamps, and the demo drives blindly: pictures of the crashes. -1 is the game.</summary>
        public static float only = -1;
        protected override float OverDelay => 2f; public override string Hand => "hold"; protected override bool DragMode => false;
        /// <summary>The first track is slow, the ninth is as fast as it gets.</summary>
        static float Speed(int n) => Mathf.Lerp(5.4f, 8.4f, n / 9f);
        float FAST => Speed(level); bool taught;
        /// <summary>Seconds the pencil lasts on this sheet: what a good driver needs for just these machines, and some to spare, less on every sheet; a lucky row of open machines does not make it short.</summary>
        float Tank = 30; void Sharpen() { float end = ends[level - firstEnd]; Tank = Mathf.Max(20.5f - .95f * level, Drive(end, .25f) + (level == 0 ? 15 : Mathf.Max(3, 13 - 1.3f * level))); }
        /// <summary>After a crash the truck stands before the machine, which stays open until a new touch comes; before the dashes too it waits for that touch.</summary>
        Tool waits;

        protected override void Begin()
        {
            level = preview ? 2 : Mathf.Max(0, (int)from - 1); lives = LIVES; chain = passed = best = 0; tools.Clear(); legs.Clear(); ends.Clear(); made = 0; firstEnd = level; legs.Add(new Leg { s = -14, len = 0, at = new Vector3(0, 0, -14) }); Track(level); Track(level + 1);
            s = 0; v = lean = leanV = stopT = stood = acc = clock = 0; waits = null; spring = 1; phase = Phase.Drive; phaseT = 0; begun = on = on2 = false; on1 = finger.held; how = ""; botGas = false; taught = level > 0; Sharpen(); LookBegin();
        }

        // ------------------------------------------------------------------ the way
        /// <summary>One track: four contraptions with room to stand before each, then the finish line. New kinds come one by one.</summary>
        void Track(int n)
        {
            float x = made + (n == firstEnd ? 9 : 6); int kinds = Mathf.Min(6, 2 + n), last = -1; float hard = Mathf.Min(1, n / 8f), fast = Speed(n); for (int i = 0; i < PER; i++)
            {
                int k = n > 0 && i == 1 && n < 5 ? kinds - 1 : rng.I(kinds); if (k == last) k = (k + 1) % kinds; last = k; var kind = only < 0 ? ORDER[k] : (Kind)(int)only; float len = kind switch { Kind.Bridge => 4.4f, Kind.Dial => 5, Kind.Dashes => 6.4f, _ => 2.4f }, cross = In(REST + len + HALF + NOSE, 0, fast) + SPARE;
                var t = new Tool { kind = kind, a = x, b = x + len, track = n, open = cross + (n == 0 ? 1.0f : Mathf.Lerp(.85f, GREEN, hard)) * rng.R(1, 1.15f), touched = -1 }; t.beat = t.open + Mathf.Lerp(1.6f, 1.75f, hard) * rng.R(.85f, 1.1f); t.shift = rng.R(0, t.beat); if (kind == Kind.Dashes) t.open = Mathf.Lerp(2.1f, 1.6f, hard); tools.Add(t); x = t.b + rng.R(5.2f, 6.6f);
            }
            x += 1; ends.Add(x); x += 3; Pave(made, x, n); made = x;
        }
        static readonly Kind[] ORDER = { Kind.Bridge, Kind.Ruler, Kind.Dial, Kind.Stamp, Kind.Dashes, Kind.Eraser };
        /// <summary>Lays the legs: a corner in the middle of the room between two contraptions.</summary>
        void Pave(float a, float b, int n)
        {
            void Corner(float at) { var l = legs[^1]; float len = at - l.s; l.len = len; legs[^1] = l; legs.Add(new Leg { s = at, at = l.at + (l.side ? Vector3.right : Vector3.forward) * len, side = !l.side }); }
            Tool was = null; foreach (var t in tools) { if (t.track != n) continue; if (was != null) Corner((was.b + t.a) / 2); was = t; } Corner(b - .2f); var e = legs[^1]; e.len = 40; legs[^1] = e;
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
        float Beat(Tool t, float at) => !taught && t == tools[0] || t == waits ? 0 : Mathf.Repeat(at + t.shift, t.beat);
        bool Open(Tool t, float at) => t.kind == Kind.Dashes ? t.touched < 0 || at - t.touched < t.open : Beat(t, at) < t.open;
        /// <summary>Seconds until it closes; 0 when it is closed.</summary>
        float Still(Tool t, float at) => t.kind == Kind.Dashes ? 99 : Mathf.Max(0, t.open - Beat(t, at));

        /// <summary>Seconds from now until the truck, driving on, has gone d.</summary>
        float In(float d) => In(d, v, FAST); static float In(float d, float v, float fast) { float x = 0, q = 0; while (x < d && q < 6) { v = Mathf.Min(fast, v + GAS * .01f); x += v * .01f; q += .01f; } return q; }
        /// <summary>Seconds that are left over if the truck goes now, from where it is: below zero it would not get off in time. A truck that stands within REST of a machine gets at least GREEN seconds of green in every beat.</summary>
        float Spare(Tool t) => Still(t, clock) - In(t.b + NOSE - s);
        /// <summary>Rolling on like this, is it open on arrival, and for as long as it takes to cross?</summary>
        bool Fits(Tool t, float spare) { float gap = Mathf.Max(0, t.a - NOSE - s), enter = In(gap), leave = In(t.b + NOSE - s); return Still(t, clock + enter) > leave - enter + spare; }
        bool Go(Tool t, float spare = SPARE) => Open(t, clock) && (t.kind == Kind.Dashes || Spare(t) > spare);
        /// <summary>How long a good driver takes from here to the end of the sheet, starting `late` seconds after a machine opens.</summary>
        float Drive(float end, float late)
        {
            float x = s, w = 0, at = clock, fast = FAST, slow = 0; int i = 0; const float h = .02f; for (float q = 0; q < 60; q += h)
            {
                if (x > end) return q; while (i < tools.Count && x + NOSE > tools[i].a) i++; bool go = true; if (i < tools.Count && tools[i].kind != Kind.Dashes) { var t = tools[i]; float gap = t.a - HALF - x; if (gap < w * w / (2 * BRAKE) + .5f) { float to = at + q + In(gap + t.b - t.a + HALF + NOSE, w, fast); go = Mathf.Repeat(at + q + t.shift, t.beat) + to - at - q + .1f < t.open; if (!go) slow = w < .1f ? late : 0; else if (slow > 0) { slow -= h; go = false; } } }
                w = go ? Mathf.MoveTowards(w, fast, GAS * h) : Mathf.MoveTowards(w, 0, BRAKE * h); x += w * h;
            }
            return 60;
        }

        // ------------------------------------------------------------------ the thumb: either one holds
        protected override void Halted() => on1 = on2 = false;
        protected override void TouchedBack() { on1 = finger.held; if (on1) Press(); }
        /// <summary>A new touch: the machine that waited for it starts its beat with a whole opening.</summary>
        void Press() { if (waits == null) return; waits.shift = -clock; waits = null; }
        void Taps() { foreach (var e in touches) switch (e.type) { case Bridge.Ev.Down: on1 = tapped = true; Press(); break; case Bridge.Ev.Down2: on2 = tapped = true; Press(); break; case Bridge.Ev.Up: case Bridge.Ev.Cancel: on1 = false; break; case Bridge.Ev.Up2: case Bridge.Ev.Cancel2: on2 = false; break; } }

        protected override void Step(float dt)
        {
            tapped = false; if (!Bot) Taps(); phaseT += dt; Lively(dt); if (phase == Phase.Out) { if (dt > 0) { v = Mathf.MoveTowards(v, 0, BRAKE * dt); if (how == "SET DONE") s += v * dt; } if (preview && phaseT > 2.4f) Restart(true); return; } if (dt <= 0) return; if (Bot) botGas = only < 0 ? Want(0, .06f) : only != 5 || !tools.Exists(q => !q.passed && q.touched >= 0); if (Bot && botGas) Press(); on = Bot ? botGas : (on1 || on2 || tapped) && waits == null; if (on) begun = true;
            acc = Mathf.Min(acc + dt, .1f); while (acc >= STEP) { acc -= STEP; Small(); if (phase == Phase.Out) return; }
        }
        void Small()
        {
            const float h = STEP; clock += h; float was = v; if (phase == Phase.Lost) { v = Mathf.MoveTowards(v, 0, 9 * h); if (phaseT > 1.25f) { if (lives > 0) Again(); else { Finish(); return; } } }
            else
            {
                v = on && spring > 0 ? Mathf.MoveTowards(v, FAST, GAS * h) : Mathf.MoveTowards(v, 0, BRAKE * h); s += v * h; stood = v < .4f ? stood + h : 0; stopT = v < .4f ? Mathf.Min(.14f, stopT + h) : Mathf.Max(0, stopT - .25f * h); if (!taught && (s + HALF > tools[0].a - 6.6f || s > 1.5f && stood > .3f)) { taught = true; tools[0].shift = tools[0].open - .5f - clock; } if (stopT > .12f && chain > 0) { Broken(); stopT = 0; }
                foreach (var t in tools)
                {
                    if (s + NOSE < t.a || t.passed) continue; if (s - NOSE > t.b) { Pass(t); continue; } if (t.kind == Kind.Dashes && t.touched < 0) t.touched = clock; if (!Open(t, clock)) { Hit(t); break; }
                }
                if (phase == Phase.Drive && s > ends[level - firstEnd]) Home();
            }
            // the bottle on the truck: it leans against every push
            leanV += (-lean * 130 - leanV * 5.5f - (v - was) / h * 1.5f) * h; lean = Mathf.Clamp(lean + leanV * h, -.5f, .5f); if (begun || clock > 5) spring = Mathf.Max(0, spring - h / Tank); if (spring <= 0 && phase == Phase.Drive && v <= 0) { how = "PENCIL"; Finish(); }
        }
        void Pass(Tool t) { t.passed = true; passed++; chain++; best = Mathf.Max(best, chain); int pay = 40 + 10 * level + 15 * Mathf.Min(chain - 1, 8); AddScore(pay); Passed(t, pay); }
        void Hit(Tool t) { lives--; chain = 0; how = t.kind.ToString(); phase = Phase.Lost; phaseT = 0; Bump(t); }
        void Again() { Tool at = null; foreach (var t in tools) if (!t.passed) { at = t; break; } if (at != null) { s = Mathf.Min(s, at.a - HALF - 1.2f); at.touched = -1; waits = at; if (at == tools[0]) taught = true; } on1 = on2 = false; v = stopT = stood = 0; phase = Phase.Drive; phaseT = 0; lean = leanV = 0; spring = Mathf.Max(spring, .4f); Back(); }
        void Home() { int pay = 100 * (level + 1) + Mathf.RoundToInt(spring * 100); level++; AddScore(pay); if (level >= SHEETS) { AddScore(1000 * lives); how = "SET DONE"; phase = Phase.Out; phaseT = 0; Finished(pay); EndRun(); return; } spring = 1; Track(level + 1); Sharpen(); while (tools.Count > 0 && tools[0].track < level - 2) tools.RemoveAt(0); Finished(pay); }
        void Finish() { phase = Phase.Out; phaseT = 0; Lost(); EndRun(); }

        // ------------------------------------------------------------------ the demo, and what a simulated player goes by
        bool botGas;
        /// <summary>Go? Yes unless the next contraption would close on the car. `slow` is how much later the thumb acts, `spare` the seconds a player wants to have left.</summary>
        bool Want(float slow, float spare)
        {
            Tool t = null; foreach (var q in tools) if (!q.passed) { t = q; break; } if (t == null || t.kind == Kind.Dashes) return true; float gap = t.a - HALF - s; if (gap < -.05f) return true; float stop = v * v / (2 * BRAKE) + v * slow; if (gap > stop + .55f) return true;
            float enter = clock + slow + In(gap), leave = clock + slow + In(gap + t.b - t.a + 2 * HALF); return Still(t, enter) > leave - enter + spare;
        }
    }
}
