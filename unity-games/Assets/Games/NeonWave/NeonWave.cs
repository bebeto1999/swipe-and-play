using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A spark flies up a canyon of light. Hold and it slants to the right, let go and it slants to the left. Light must not be touched: each touch takes a third of the spark's own light.
    /// Where the way forks, the narrow side pays three times as much. Six zones, each faster and with its own colours; every zone gives some light back.
    /// </summary>
    public sealed partial class NeonWave : Game
    {
        /// <summary>A slice across the way, every half unit: its walls, and an island between two ways where it forks (il below ir). `slim` says which way is the narrow one.</summary>
        struct Row { public float l, r, il, ir; public sbyte slim; public byte zone; }
        /// <summary>A ray across the way with a hole in it. Tooth: fixed, from one wall. Shutter: the hole wanders to and fro.</summary>
        sealed class Ray { public float z, at, half, swing, pace, shift; public bool tooth, passed; public int side; }
        struct Mote { public float x, z; public bool got; }
        const float DZ = .5f, R = .20f, STEP = 1 / 240f, HIT = .34f, SLANT = .74f; const int ZONES = 6;

        readonly List<Row> rows = new(); readonly List<Ray> rays = new(); readonly List<Mote> motes = new(); readonly List<float> gates = new(); float first; // z of rows[0]
        float x, z, side, push, light, safe, acc, clock, made, c, bend, far, narrow, lone; int zone, level, laid, chain, best, turns; bool held, tapped, begun, over, bright; string how = "";
        /// <summary>For the harness: `set.from=3` starts in that zone.</summary>
        public static float from;
        protected override float OverDelay => 1.8f; public override string Hand => "hold"; protected override bool DragMode => false;
        static float Ahead(int q) => q == 0 ? 6.6f : Mathf.Lerp(7.4f, 12.4f, q / 5f);
        /// <summary>Until the first touch the spark flies slower and slower and waits, swaying, well before the first light that stands in the way.</summary>
        float Fast => begun || Bot ? Ahead(zone) : 6 * Mathf.Clamp01((30 - z) / 9);
        static float Long(int q) => 13.5f * Ahead(q);

        protected override void Begin()
        {
            level = zone = laid = preview ? 1 : Mathf.Clamp((int)from - 1, 0, ZONES - 1); rows.Clear(); rays.Clear(); motes.Clear(); gates.Clear(); first = -14; made = first; c = bend = far = 0; x = z = side = push = acc = clock = narrow = lone = 0; light = 1; safe = 0; chain = best = turns = 0; how = ""; begun = over = bright = on2 = tapped = false; on1 = held = finger.held; botHold = false; botSlim = true; was = -1; last = 7.2f; start = 0;
            Plain(preview ? 24 : 40, 7.2f, 0); Lay(); LookBegin();
        }

        // ------------------------------------------------------------------ the way
        void Put(float w, float il = 0, float ir = 0, int slim = 0) { rows.Add(new Row { l = c - w / 2, r = c + w / 2, il = il, ir = ir, slim = (sbyte)slim, zone = (byte)Mathf.Min(laid, ZONES - 1) }); made += DZ; }
        static float Wide(int q) => Mathf.Lerp(6.8f, 4.5f, q / 5f);
        float last = 7.2f, start;
        /// <summary>A stretch of the way: it bends towards a new middle and eases to a new width.</summary>
        void Plain(float len, float w, float swing)
        {
            float from_ = c, to = Mathf.Clamp(c + swing, -7, 7), w0 = last; int n = Mathf.RoundToInt(len / DZ); for (int i = 1; i <= n; i++) { float u = i / (float)n; c = Mathf.Lerp(from_, to, Mathf.SmoothStep(0, 1, u)); Put(Mathf.Lerp(w0, w, Mathf.SmoothStep(0, 1, Mathf.Min(1, u * 2)))); } last = w;
        }
        /// <summary>The largest bend that a zigzag can follow with room to spare: a third of its slant.</summary>
        float Swing(float len) => len * SLANT * .36f * (rng.F() < .5f ? -1 : 1) * rng.R(.6f, 1);
        void Lay() { while (made < z + 60 && laid < ZONES) { int q = laid; float end = made + Long(q); int k = 0; while (made < end) Piece(q, k++); gates.Add(made); laid++; Plain(9, Wide(Mathf.Min(laid, ZONES - 1)), 0); } if (laid >= ZONES && made < z + 60) { Plain(60, 9, 0); } }
        int was = -1;
        void Piece(int q, int k)
        {
            float w = Wide(q), room = Ahead(q) * .55f; int[] kinds = q == 0 ? new[] { 0, 1, 2 } : q == 1 ? new[] { 1, 2, 0, 2 } : new[] { 1, 2, 3, 2, 3 }; int kind = q == 0 && k < 3 ? new[] { 0, 1, 2 }[k] : q == 2 && k == 0 ? 3 : kinds[rng.I(kinds.Length)]; if (kind == was && kind != 2) kind = kind == 1 ? 2 : 1; was = kind;
            switch (kind)
            {
                case 0: { float len = rng.R(11, 15); Plain(len, w, Swing(len)); break; }
                case 1:
                {
                    // teeth, one from each side in turn
                    int n = 2 + Mathf.Min(2, q / 2) + (rng.F() < .4f ? 1 : 0), s = rng.F() < .5f ? -1 : 1; Plain(4, w, 0); for (int i = 0; i < n; i++) { float open = q == 0 ? 4 : Mathf.Lerp(3.5f, 2.35f, q / 5f), hole = (w - open) / 2; rays.Add(new Ray { z = made, tooth = true, side = -s, at = c + s * hole, half = open / 2 }); s = -s; float need = (w - open) / SLANT * 1.25f + room; Plain(need, w, rng.R(-1f, 1f)); }
                    break;
                }
                case 2:
                {
                    // a fork: an island of light, a narrow way on one side of it with motes that pay
                    int s = rng.F() < .5f ? -1 : 1; float slim = Mathf.Lerp(2.7f, 1.9f, q / 5f), wide = Mathf.Lerp(3.9f, 3.0f, q / 5f), isle = 1.3f, all = slim + wide + isle, len = rng.R(13, 17) + q; Plain(7, all, rng.R(-1.5f, 1.5f)); int n = Mathf.RoundToInt(len / DZ); float c0 = c, sway = rng.R(-1f, 1f) * Mathf.Min(2.6f, len * SLANT * .16f); for (int i = 0; i <= n; i++) { float u = i / (float)n, tip = Mathf.Min(1, Mathf.Min(u, 1 - u) * 5); tip = Mathf.Sqrt(tip); c = c0 + sway * Mathf.Sin(u * Mathf.PI); float edge = s > 0 ? c + all / 2 - slim : c - all / 2 + slim, mid = edge - s * isle / 2, h = isle / 2 * tip; Put(all, mid - h, mid + h, s); if (i % 3 == 1 && u > .08f && u < .94f) motes.Add(new Mote { z = made - DZ, x = edge + s * (slim / 2 + Mathf.Sin(i * .55f) * (slim / 2 - .75f)) }); }
                    c = c0; last = all; Plain(6, w, 0); break;
                }
                default:
                {
                    int n = q < 4 ? 1 : 2; Plain(5, w, 0); for (int i = 0; i < n; i++) { float open = Mathf.Lerp(3.0f, 2.4f, q / 5f); rays.Add(new Ray { z = made, at = c, half = open / 2, swing = (w - open) / 2 * .9f, pace = Mathf.PI * (q < 4 ? .9f : 1.1f), shift = rng.R(0, 6.28f) }); Plain(room * 1.6f + 3, w, 0); } break;
                }
            }
        }
        Row At(float at) { int i = Mathf.Clamp(Mathf.FloorToInt((at - first) / DZ), 0, rows.Count - 2); float u = Mathf.Clamp01((at - first) / DZ - i); Row a = rows[i], b = rows[i + 1]; return new Row { l = Mathf.Lerp(a.l, b.l, u), r = Mathf.Lerp(a.r, b.r, u), il = Mathf.Lerp(a.il, b.il, a.slim != 0 && b.slim != 0 ? u : a.slim != 0 ? 0 : 1), ir = Mathf.Lerp(a.ir, b.ir, a.slim != 0 && b.slim != 0 ? u : a.slim != 0 ? 0 : 1), slim = a.slim != 0 ? a.slim : b.slim, zone = a.zone }; }
        static float Hole(Ray r, float at) => r.at + r.swing * Mathf.Sin(at * r.pace + r.shift);

        // ------------------------------------------------------------------ the thumb: either one holds
        bool on1, on2;
        protected override void Halted() => on1 = on2 = held = false;
        protected override void TouchedBack() => on1 = held = finger.held;
        void Taps() { foreach (var e in touches) switch (e.type) { case Bridge.Ev.Down: on1 = tapped = true; break; case Bridge.Ev.Down2: on2 = tapped = true; break; case Bridge.Ev.Up: case Bridge.Ev.Cancel: on1 = false; break; case Bridge.Ev.Up2: case Bridge.Ev.Cancel2: on2 = false; break; } held = on1 || on2; }

        protected override void Step(float dt)
        {
            tapped = false; if (!Bot) Taps(); Lively(dt); if (over) { lone += dt; if (preview && lone > 2.4f) Restart(true); return; } if (dt <= 0) return; if (Bot) botHold = Want(0, .8f, botSlim); bool right = Bot ? botHold : held || tapped; if (right && !begun) { begun = true; start = z; }
            if (right != wasRight) { wasRight = right; if (begun) Turned(right); } acc = Mathf.Min(acc + dt, .1f); while (acc >= STEP) { acc -= STEP; Small(right); if (over) return; } Lay();
            int gone = Mathf.FloorToInt((z - 16 - first) / DZ); if (gone > 60) { rows.RemoveRange(0, gone); first += gone * DZ; rays.RemoveAll(q => q.z < first); motes.RemoveAll(q => q.z < first); }
        }
        bool wasRight;
        void Small(bool right)
        {
            const float h = STEP; clock += h; float fast = Fast, want = (right ? 1 : -1) * SLANT * fast; var row = At(z);
            // before the first touch it finds its own way, for nine seconds
            if (!begun && !Bot) { float mid = (row.l + row.r) / 2; want = Mathf.Clamp((mid + 1.1f * Mathf.Sin(clock * 2.4f) - x) * 6, -1, 1) * SLANT * 6; if (clock > 9) { light = 0; End("LIGHTS OUT"); return; } }
            side = Mathf.MoveTowards(side, want, Mathf.Max(6, fast) * 26 * h); push = Mathf.MoveTowards(push, 0, 34 * h); float z0 = z; x += (side + push) * h; z += fast * h; safe -= h; far = Mathf.Max(far, z); row = At(z);
            // the walls, and the island where the way forks
            float lo = row.l, hi = row.r; bool slim = false; if (row.slim != 0 && row.ir > row.il + .05f) { float mid = (row.il + row.ir) / 2; bool rightWay = x > mid; if (rightWay) lo = row.ir; else hi = row.il; slim = rightWay == row.slim > 0; } if (x < lo + R) { x = lo + R; Touch(1); } else if (x > hi - R) { x = hi - R; Touch(-1); } if (over) return;
            narrow = slim ? narrow + h : 0; foreach (var r in rays) { if (r.passed || r.z > z) continue; r.passed = true; if (!begun && !Bot) continue; float off = x - Hole(r, clock); if (Mathf.Abs(off) > r.half - R * .5f) { Touch(-Mathf.Sign(off), r); if (over) return; } else { chain++; best = Mathf.Max(best, chain); int pay = (r.tooth ? 10 : 20) + 5 * Mathf.Min(chain - 1, 8); AddScore(pay); Threaded(r, pay); } }
            for (int i = 0; i < motes.Count; i++) { var m = motes[i]; if (!begun && !Bot || m.got || Mathf.Abs(m.z - z) > .5f || Mathf.Abs(m.x - x) > .75f) continue; m.got = true; motes[i] = m; AddScore(15); light = Mathf.Min(1, light + .012f); Got(m); }
            if (begun || Bot) { metres += (z - z0) * (slim ? 3 : 1); int whole = (int)metres; if (whole > 0) { metres -= whole; AddScore(whole); } } if (gates.Count > 0 && z > gates[0]) { gates.RemoveAt(0); level = ++zone; int pay = 200 * zone; AddScore(pay); light = Mathf.Min(1, light + .34f); if (zone >= ZONES) { zone = ZONES - 1; bright = true; AddScore(Mathf.RoundToInt(light * 1000)); End("ALL LIGHT!"); } else NewZone(pay); }
        }
        float metres;
        /// <summary>Touching light: it throws the spark back and takes some of its own light. In the first stretch it only throws back, in the first zone it takes a quarter.</summary>
        void Touch(float back, Ray ray = null) { push = back * Fast * 1.15f; side = 0; if (safe > 0) return; safe = .9f; chain = 0; bool free = zone == 0 && z < start + 46 && from < 1.5f && !preview; if (!free) light -= zone == 0 ? HIT * .75f : HIT; Hurt(free, ray); if (light <= .001f) { light = 0; End(ray == null ? "WALL" : ray.tooth ? "TOOTH" : "SHUTTER"); } }
        void End(string why) { how = why; over = true; lone = 0; Lost(); EndRun(); }

        // ------------------------------------------------------------------ the demo, and what a simulated player goes by
        bool botHold, botSlim;
        static readonly float[] va = new float[64], vb = new float[64];
        /// <summary>How far a spark at x, passing there then, would be from the nearest light. The way it does not mean to take counts as nearly touching.</summary>
        float Room(in Row r, Ray q, float px, float when, bool slim)
        {
            float d = Mathf.Min(px - r.l, r.r - px); if (r.slim != 0 && r.ir > r.il) { bool right = px > (r.il + r.ir) / 2; d = Mathf.Min(d, right ? px - r.ir : r.il - px); if (right == r.slim > 0 != slim) d = Mathf.Min(d, R + .02f); } if (q != null) d = Mathf.Min(d, q.half - Mathf.Abs(px - Hole(q, when))); return d - R;
        }
        /// <summary>Hold? Looks 1.4 seconds ahead at every zigzag and takes the one that keeps furthest from the light; `slow` is how late the thumb is, `band` the distance that is good enough for it.</summary>
        bool Want(float slow, float band, bool slim)
        {
            bool now = Bot ? botHold : held; float fast = Fast, dt = .064f, d = SLANT * fast * dt, me = x + (now ? 1 : -1) * SLANT * fast * slow; const int N = 22; for (int i = 0; i <= 2 * N + 2; i++) vb[i] = 1;
            for (int k = N; k >= 1; k--)
            {
                float t = slow + k * dt, at = z + fast * t; var row = At(at); Ray q = null; foreach (var r in rays) if (!r.passed && Mathf.Abs(r.z - at) <= fast * dt * .55f) { q = r; break; }
                for (int i = 1; i <= 2 * N + 1; i++) { float c = Mathf.Min(band, Room(row, q, me + (i - N - 1) * d, clock + t, slim)); va[i] = Mathf.Min(c, Mathf.Max(vb[i - 1], vb[i + 1])) + .015f * c; } va[0] = va[2 * N + 2] = -1; for (int i = 0; i <= 2 * N + 2; i++) vb[i] = va[i];
            }
            float right = vb[N + 2], left = vb[N]; return Mathf.Abs(right - left) < .015f ? now : right > left;
        }
    }
}
