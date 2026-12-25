using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A knife that flips: every tap throws it up and forward for one turn. The blade goes through food and sticks in wood, the
    /// handle bounces back, pink spikes and the gaps end it. At the end of a counter the target it hits multiplies what it cut.
    /// </summary>
    public sealed class ChopHop : Game
    {
        enum Sfx { Flip = 1, Slice, Stick, Bonk, Over, Win, Pop, Juicy }
        const float G = 21, VX = 3.25f, VY = 8.7f, HS = 1f / 120;
        /// <summary>No tap lifts the knife above this: the last metres get heavier. It clears the numbers' wall, so whoever only climbs flies past it.</summary>
        const float CEIL = 12.3f, HEAVY = 3;
        /// <summary>How far down a counter's side a touch still counts as catching its edge, and how far the knife's middle may be under the top.</summary>
        const float CATCH = .45f, EDGE = .6f;
        /// <summary>A gap narrower than this does not swallow the knife: its edge is caught however deep the tip went in.</summary>
        const float NARROW = .7f;
        struct Knife { public Vector2 p, v; public float a, since; public bool stuck; }
        struct Food { public float x, y, vy, h, w, s; public int kind; public bool cut; public float squash; }
        struct Half { public Vector3 p, v; public Quaternion q; public Vector3 ax; public float w, t, s; public int kind, side; public float floor; }
        struct Slab { public float x0, x1, top; public Color c, t; public int deco; }
        struct Spike { public float x, y; }
        struct Target { public float x, y0, y1; public int mult; public Color c; public float hit; }

        protected override bool DragMode => false;
        public override string Hand => "tap";
        protected override float OverDelay => 1.0f;
        Knife k; readonly List<Food> foods = new(); readonly List<Half> halves = new(); readonly List<Slab> slabs = new(); readonly List<Spike> spikes = new(); readonly List<Target> targets = new();
        int level, cuts, earned, combo; float endX, wallX, wobble, camX, camY, winT, slowT, builtTo, tapT, thud, blinkEnd; bool winning, dead, made; Mesh wall, sky; int hitMult; float swish; Vector3 deadV;
        static readonly string[] kinds = { "melon", "orange", "kiwi", "egg", "burger", "cheese", "donut", "jelly", "carrot", "baguette", "cake", "avocado", "log" };
        static readonly float[] height = { 1.24f, .92f, .76f, .86f, 1.04f, .6f, .48f, .84f, .4f, .48f, .94f, 1.06f, .56f }; static readonly float[] half = { .8f, .46f, .46f, .36f, .66f, .58f, .58f, .56f, .8f, .95f, .52f, .42f, .95f };
        static readonly string[] juice = { "#ff4a5e", "#ffb02e", "#a5e04a", "#ffc53d", "#ffb45e", "#ffd95e", "#ff8fc4", "#6ff0e0", "#ff9a45", "#ffe9b8", "#ffb0c8", "#d5ea7a", "#d9b3ff" };
        static readonly string[][] themes = { new[] { "#35b8b0", "#4accc0", "#fff0d8", "#ffb84d", "#ff7d6b" }, new[] { "#5a78e0", "#7090f0", "#fff0e0", "#ffcf5a", "#ff8fb0" }, new[] { "#e0688a", "#f08098", "#fff2dc", "#ffd23a", "#6fd3c8" }, new[] { "#7a5ac8", "#9474e0", "#fff0f0", "#ff9f5a", "#7fe0a0" } };

        protected override void DefineSounds(Synth s)
        {
            float lp = 0; s.Sfx((int)Sfx.Flip, .3f, t => { lp += (Synth.Noise() - lp) * (.12f + .3f * Mathf.Sin(Mathf.Clamp01(t / .3f) * 3.14f)); return lp * Synth.Env(t, .05f, .07f) * 1.5f; });
            s.Sfx((int)Sfx.Slice, .28f, t => Synth.Noise() * Synth.Env(t, .003f, .03f) * .45f + Synth.Slide(t, 2400, 900, 30) * Mathf.Exp(-t * 34) * .2f + Synth.Bell(t, 740, 2, 1.2f, .09f) * .4f);
            s.Sfx((int)Sfx.Juicy, .3f, t => Synth.Noise() * Mathf.Exp(-t * 30) * .35f * (1 + Synth.Sin(t, 38)) + Synth.Slide(t, 500, 140, 24) * Mathf.Exp(-t * 17) * .5f);
            s.Sfx((int)Sfx.Stick, .4f, t => Synth.Slide(t, 300, 95, 60) * Mathf.Exp(-t * 26) * .9f + Synth.Sin(t, 212 + 30 * Synth.Sin(t, 27)) * Mathf.Exp(-t * 11) * .35f + Synth.Noise() * Mathf.Exp(-t * 90) * .5f);
            s.Sfx((int)Sfx.Bonk, .3f, t => (Synth.Sin(t, 330) + .6f * Synth.Sin(t, 512)) * Mathf.Exp(-t * 24) * .6f);
            s.Sfx((int)Sfx.Over, 1f, t => Synth.Slide(t, 380, 70, 5) * Mathf.Exp(-t * 4) * .7f + Synth.Noise() * Mathf.Exp(-t * 26) * .5f);
            s.Sfx((int)Sfx.Win, 1.6f, t => { int[] n = { 67, 71, 74, 79, 83, 86 }; float o = 0; for (int i = 0; i < 6; i++) o += Synth.Bell(t - i * .07f, Synth.Hz(n[i]), 2, 1.5f, .4f) * .28f; return o; });
            s.Sfx((int)Sfx.Pop, .16f, t => Synth.Slide(t, 420, 980, 30) * Mathf.Exp(-t * 28) * .5f);
            // A swinging kitchen groove: rim, brushes, upright bass, vibraphone.
            var m = new Song { bpm = 116, bars = 8, gain = .44f }; int[][] ch = { new[] { 55, 59, 62, 66 }, new[] { 52, 55, 59, 62 }, new[] { 57, 60, 64, 67 }, new[] { 50, 54, 57, 60 } }; int[] bass = { 0, 4, 7, 9 }; int[] mel = { 74, 0, 78, 79, 0, 78, 74, 71, 0, 74, 71, 67, 0, 0, 69, 0, 72, 0, 76, 79, 0, 76, 72, 69, 0, 78, 0, 74, 72, 69, 66, 0 };
            for (int b = 0; b < 8; b++)
            {
                var c = ch[b % 4]; for (int i = 0; i < 4; i++) { m.Add(Song.Bass, b * 4 + i, .85f, c[0] - 12 + (i == 3 ? 5 : bass[i]), .5f); m.Add(Song.Shaker, b * 4 + i, .1f, 60, .24f); m.Add(Song.Shaker, b * 4 + i + .66f, .1f, 60, .16f); if (i % 2 == 1) m.Add(Song.Snap, b * 4 + i, .1f, 60, .5f); else m.Add(Song.Kick, b * 4 + i, .2f, 40, .42f); }
                foreach (var n in c) { m.Add(Song.Glass, b * 4 + .66f, .5f, n + 12, .07f, .5f); m.Add(Song.Glass, b * 4 + 2.66f, .5f, n + 12, .06f, .5f); } for (int i = 0; i < 8; i++) { int n = mel[(b * 8 + i) % 32]; if (n > 0) m.Add(Song.Marimba, b * 4 + i * .5f + (i % 2 == 1 ? .16f : 0), .4f, n, .3f, .25f); }
            }
            s.Music(Snd.MUSIC, m);
        }

        protected override void Build()
        {
            sky = Shapes.Sphere(24, 16); wall = new Mesh { name = "wall" }; wall.vertices = new[] { new Vector3(-30, -22, 0), new Vector3(-30, 26, 0), new Vector3(30, 26, 0), new Vector3(30, -22, 0) }; wall.triangles = new[] { 0, 1, 2, 0, 2, 3 }; wall.bounds = new Bounds(Vector3.zero, Vector3.one * 9999);
        }

        protected override void Begin()
        {
            foods.Clear(); halves.Clear(); slabs.Clear(); spikes.Clear(); targets.Clear(); level = 0; cuts = earned = combo = 0; winning = dead = lost = false; winT = 0; builtTo = -9; thud = 0; tapT = .5f; hitMult = 0;
            k = new Knife { p = new Vector2(0, .92f), a = -72, stuck = true }; wobble = 0; Theme(); MakeLevel(-9); camX = 1.2f; camY = 1.6f;
        }
        string[] Th => themes[level % themes.Length];
        void Theme()
        {
            var e = art.extra; e.SetColor("_WallA", Gfx.Hex(Th[0])); e.SetColor("_WallB", Gfx.Hex(Th[1])); e.SetColor("_Grout", Gfx.Hex(Th[2])); e.SetColor("_Trim", Gfx.Hex(Th[4]));
            Gfx.World(Gfx.Hex("#ffdcc0").Mul(.62f), Gfx.Hex("#a86a9c").Mul(.55f), Gfx.Hex("#fff0d0").Mul(.55f), Gfx.Hex("#6a3a8a").Mul(.34f), Gfx.Hex("#ffd0a0"), Gfx.Hex("#ffb890"), 22, 70); Gfx.Lamp(Vector3.zero, 1, Color.black, 0);
        }

        // ------------------------------------------------------------------ a counter full of food
        void Board(float x0, float x1, float top) { int i = slabs.Count; string[] w = { "#ffb66e", "#ffc98a", "#f79f6a", "#ffd79a" }; slabs.Add(new Slab { x0 = x0, x1 = x1, top = top, c = Gfx.Hex(Th[i % 2 == 0 ? 3 : 4]), t = Gfx.Hex(w[i % 4]), deco = rng.I(6) }); }
        void Stack(float x, float top, int count, int kind = -1)
        {
            float y = top; for (int i = 0; i < count; i++) { int n = kind >= 0 ? kind : rng.I(kinds.Length); float s = count > 2 ? .92f : 1.06f; foods.Add(new Food { x = x + rng.R(-.05f, .05f), y = y, h = height[n] * s, w = half[n] * s, s = s, kind = n }); y += height[n] * s * .97f; }
        }
        void MakeLevel(float x)
        {
            float hard = Mathf.Min(1, level * .13f), top = 0; float w = level == 0 ? 13.6f : 8; Board(x, x + w, 0); float at = x + (level == 0 ? 11.6f : 5.5f); Stack(at, 0, 2, level == 0 ? 0 : -1); x += w; int parts = 5 + Mathf.Min(level, 5);
            for (int i = 0; i < parts; i++)
            {
                float gap = level == 0 ? rng.R(.35f, i < 3 ? .6f : 1.1f) : level == 1 ? rng.R(.45f, 1.4f) : rng.R(.6f, 1.6f + hard * 2.2f); if (i == 0) gap = .4f; top = Mathf.Clamp(top + rng.R(-1.5f, 1.6f), -1.6f, 3.2f); float r = rng.F(); x += gap;
                if (r < .34f) { int n = 2 + rng.I(2); float bw = n * 2.1f + .5f; Board(x, x + bw, top); int kind = rng.Chance(.35f) ? rng.I(kinds.Length) : -1; for (int j = 0; j < n; j++) Stack(x + 1.25f + j * 2.1f, top, 1 + rng.I(3), kind); x += bw; }
                else if (r < .60f) { Board(x, x + 2.5f, top); Stack(x + 1.25f, top, 4 + rng.I(3), rng.Chance(.4f) ? rng.I(kinds.Length) : -1); x += 2.5f; }
                else if (r < .60f + .10f + .22f * hard + (level > 0 ? .08f : 0) && i > 0) { float bw = 5.4f; Board(x, x + bw, top); Stack(x + 1f, top, 2 + rng.I(2)); int sp = 1 + (rng.Chance(hard) ? 1 : 0); for (int j = 0; j < sp; j++) spikes.Add(new Spike { x = x + 2.75f + j * .95f, y = top }); Stack(x + 4.55f, top, 1 + rng.I(3)); x += bw; }
                else { for (int j = 0; j < 3; j++) { float t2 = top + j * rng.R(.7f, 1.05f); Board(x, x + 2.0f, t2); Stack(x + 1.0f, t2, 1 + rng.I(2 + (j == 2 ? 2 : 0))); x += 2.0f + rng.R(.05f, .5f + hard); top = t2; } }
            }
            x += .8f; Board(x, x + 6.4f, -.4f); Stack(x + 1.5f, -.4f, 2, 6); wallX = x + 5.2f; int[] m = { 1, 3, 2, 5, 2, 10, 3, 1 }; if (level > 1) m = new[] { 1, 2, 5, 1, 3, 10, 2, 25 }; if (level > 4) m = new[] { 1, 5, 1, 10, 2, 3, 50, 2 };
            string[] cs = { "#8fa3c8", "#5fd0c0", "#ffd23a", "#ff9a3d", "#ff5d73", "#a86bff" }; float y0 = -.4f; targets.Clear(); for (int i = 0; i < m.Length; i++) { float hgt = m[i] >= 10 ? .85f : 1.25f; targets.Add(new Target { x = wallX, y0 = y0, y1 = y0 + hgt, mult = m[i], c = Gfx.Hex(cs[m[i] == 1 ? 0 : m[i] == 2 ? 1 : m[i] == 3 ? 2 : m[i] == 5 ? 3 : m[i] == 10 ? 4 : 5]) }); y0 += hgt; }
            spikes.Add(new Spike { x = wallX + .5f, y = y0 }); spikes.Add(new Spike { x = wallX + 1.12f, y = y0 }); // the wall's upper edge: nothing lands on top of it
            endX = x + 6.4f;
        }

        // ------------------------------------------------------------------ the knife
        static Vector2 Rot(Vector2 v, float deg) { float c = Mathf.Cos(deg * Mathf.Deg2Rad), s = Mathf.Sin(deg * Mathf.Deg2Rad); return new Vector2(v.x * c - v.y * s, v.x * s + v.y * c); }
        static readonly Vector2[] bladeP = { new(1.3f, .0f), new(1.05f, -.16f), new(.7f, -.22f), new(.35f, -.24f), new(.12f, -.2f), new(.95f, .15f), new(.4f, .18f) }, handP = { new(-.9f, 0), new(-.62f, .13f), new(-.62f, -.13f), new(-.3f, .11f) };
        enum Hit { None, Food, Stick, Bounce, Spike, Target, Fall, Wall, Gap, Past }
        void Fly(ref Knife q, float h)
        {
            q.v.y -= G * h; if (q.v.y < -15) q.v.y = -15; q.p += q.v * h; q.since += h; float m = Mathf.Repeat(q.a, 360); // 270..360 is edge down, tip going down: the knife takes its time there
            float w = m > 262 && m < 352 && q.since > .1f ? 135 : 790; if (q.since < .1f) w = 640; q.a -= w * h;
        }
        Hit Touch(in Knife q, out int idx, bool mark, HashSet<int> done)
        {
            idx = -1; float reach = 1.5f;
            for (int i = 0; i < foods.Count; i++)
            {
                var f = foods[i]; if (f.cut || done != null && done.Contains(i) || Mathf.Abs(f.x - q.p.x) > f.w + reach || f.y > q.p.y + reach || f.y + f.h < q.p.y - reach) continue;
                foreach (var b in bladeP) { var p = q.p + Rot(b, q.a); if (Mathf.Abs(p.x - f.x) < f.w && p.y > f.y && p.y < f.y + f.h) { idx = i; return Hit.Food; } }
            }
            bool rising = q.since < .16f;
            if (!winning && q.p.x < wallX + .3f) for (int i = 0; i < targets.Count; i++)
            {
                var t = targets[i]; if (t.x - q.p.x > reach) break; foreach (var b in bladeP) { var p = q.p + Rot(b, q.a); if (p.x > t.x && p.x < t.x + .7f && p.y >= t.y0 && p.y < t.y1) { idx = i; return Hit.Target; } } foreach (var b in handP) { var p = q.p + Rot(b, q.a); if (p.x > t.x && p.x < t.x + .7f && p.y >= t.y0 && p.y < t.y1) { idx = i; return Hit.Bounce; } }
            }
            for (int i = 0; i < spikes.Count; i++) { var s = spikes[i]; if (Mathf.Abs(s.x - q.p.x) > reach + .5f) continue; for (int j = 0; j < bladeP.Length + handP.Length; j++) { var p = q.p + Rot(j < bladeP.Length ? bladeP[j] : handP[j - bladeP.Length], q.a); if (Mathf.Abs(p.x - s.x) < .42f && p.y > s.y - .5f && p.y < s.y + .5f) { idx = i; return Hit.Spike; } } }
            if (!winning && q.p.x > wallX + 2.2f) return Hit.Past;
            for (int i = 0; i < slabs.Count; i++)
            {
                var s = slabs[i]; if (s.x0 > q.p.x + reach || s.x1 < q.p.x - reach || s.top < q.p.y - reach) continue; float bd = 0, hd = 0, bx = 0, hx = 0;
                foreach (var b in bladeP) { var p = q.p + Rot(b, q.a); if (p.x > s.x0 && p.x < s.x1 && p.y < s.top && s.top - p.y > bd) { bd = s.top - p.y; bx = p.x; } } foreach (var b in handP) { var p = q.p + Rot(b, q.a); if (p.x > s.x0 && p.x < s.x1 && p.y < s.top && s.top - p.y > hd) { hd = s.top - p.y; hx = p.x; } }
                if (bd == 0 && hd == 0) continue; bool low = q.p.y < s.top - EDGE; if (rising && !low) continue; idx = i;
                float d = Mathf.Max(bd, hd), px = bd >= hd ? bx : hx; if (!low && (d < CATCH || Width(i, q.p.x) < NARROW || Mathf.Min(px - s.x0, s.x1 - px) > d)) return bd >= hd ? Hit.Stick : Hit.Bounce;
                // It touches the counter's side: that pushes it away, and once its middle is down in a gap it is lost.
                return q.p.y < Mathf.Min(s.top, Beside(i, q.p.x)) - EDGE ? Hit.Gap : Hit.Wall;
            }
            return q.p.y < -7.5f ? Hit.Fall : Hit.None;
        }
        float Beside(int i, float x) { int o = x < (slabs[i].x0 + slabs[i].x1) / 2 ? i - 1 : i + 1; return o >= 0 && o < slabs.Count ? slabs[o].top : 99; }
        float Width(int i, float x) { bool l = x < (slabs[i].x0 + slabs[i].x1) / 2; int o = l ? i - 1 : i + 1; return o < 0 || o >= slabs.Count ? 99 : l ? slabs[i].x0 - slabs[o].x1 : slabs[o].x0 - slabs[i].x1; }
        void Throw(ref Knife q) { q.stuck = false; q.v = new Vector2(VX, VY * Mathf.Clamp01((CEIL - q.p.y) / HEAVY)); q.since = 0; }

        protected override void Step(float dt)
        {
            wobble += dt; thud = Mathf.Max(0, thud - dt * 5); tapT -= dt; slowT -= dt; swish = Mathf.Max(0, swish - dt * 4);
            bool tap = Bot ? BotTap() : finger.down;
            if (tap && !dead && !lost && !winning && !Over) { Throw(ref k); combo = 0; swish = 1; Snd.Play((int)Sfx.Flip, .55f, rng.R(.9f, 1.12f)); if (k.p.y > -.5f) for (int i = 0; i < 5; i++) Fx.Add(new Fx.P { pos = new Vector3(k.p.x, k.p.y - .3f, 0) + Random.insideUnitSphere * .3f, vel = new Vector3(-1.5f, -.5f, 0) + Random.insideUnitSphere, life = .35f, s0 = .22f, s1 = .5f, col = Color.white.A(.35f), kind = 7, add = 0, floor = -99 }); }
            if (lost && !dead)
            {
                // Down the gap: the knife slips between the counters, point first, and no tap brings it back.
                lostT += dt; k.v.y = Mathf.Max(k.v.y - G * dt, -15); k.p.y += k.v.y * dt; k.p.x = Mathf.Lerp(k.p.x, lostX, Ease.K(12, dt)); k.a = Mathf.MoveTowardsAngle(k.a, -90, 620 * dt); if (lostT > .4f) Die(false);
            }
            else if (dead) { k.v.y -= G * dt; k.p += k.v * dt; k.a += 500 * dt; }
            else if (!k.stuck && dt > 0)
            {
                int steps = Mathf.CeilToInt(dt / HS); float h = dt / steps;
                for (int i = 0; i < steps && !k.stuck && !dead && !lost; i++)
                {
                    Fly(ref k, h); var hit = Touch(k, out int at, true, null);
                    if (hit == Hit.Food) Slice(at);
                    else if (hit == Hit.Stick) { k.stuck = true; wobble = 0; thud = 1; combo = 0; Snd.Play((int)Sfx.Stick, .7f, rng.R(.94f, 1.08f)); var tip = Tip(); Fx.Burst(tip, 7, Gfx.Hex("#ffe2b0"), 3.2f, .1f, .45f, 1, 9, 0, Vector3.up, .8f); Rig.Kick(Vector3.down * 1.1f); tapT = .16f; }
                    else if (hit == Hit.Bounce) { k.v = new Vector2(-2.3f, 6.4f); k.since = .11f; Snd.Play((int)Sfx.Bonk, .7f); Fx.Burst(new Vector3(k.p.x, k.p.y, -.3f), 6, Color.white, 4, .16f, .3f, 3); Rig.Shake(.2f); }
                    else if (hit == Hit.Wall) Push(at);
                    else if (hit == Hit.Gap) Slip(at);
                    else if (hit == Hit.Target) Win(at);
                    else if (hit == Hit.Past) { Hud.PopHud("TOO HIGH!", 206, 250, 40, Color.white, Gfx.Hex("#5a2550"), 1.4f); Die(false); }
                    else if (hit == Hit.Spike || hit == Hit.Fall) Die(hit == Hit.Spike);
                }
            }
            for (int i = 0; i < foods.Count; i++)
            {
                var f = foods[i]; if (f.cut) continue; f.squash = Mathf.Lerp(f.squash, 0, Ease.K(9, dt)); float floor = -99; foreach (var s in slabs) if (f.x > s.x0 && f.x < s.x1) floor = s.top; foreach (var o in foods) if (!o.cut && Mathf.Abs(o.x - f.x) < .3f && o.y < f.y - .05f) floor = Mathf.Max(floor, o.y + o.h * .97f);
                if (f.y > floor + .01f) { f.vy -= G * dt; f.y += f.vy * dt; if (f.y < floor) { f.y = floor; f.squash = Mathf.Clamp01(-f.vy * .04f); f.vy = 0; } } foods[i] = f;
            }
            for (int i = halves.Count - 1; i >= 0; i--) { var h = halves[i]; h.t += dt; h.v.y -= 19 * dt; h.p += h.v * dt; h.q = Quaternion.AngleAxis(h.w * dt, h.ax) * h.q; if (h.t > 2.2f || h.p.y < -13) { halves.RemoveAt(i); continue; } halves[i] = h; }
            if (winning) Winning(dt);
            float back = k.p.x - 16; foods.RemoveAll(f => f.x < back); slabs.RemoveAll(s => s.x1 < back); spikes.RemoveAll(s => s.x < back);
            // The camera leads a little and never snaps.
            float cx = k.p.x + 1.45f, cy = Mathf.Clamp(k.p.y * .55f, -1.5f, 6f) + 1.15f; cy = Mathf.Max(cy, k.p.y + 1.5f - 3.8f / Mathf.Min(cam.aspect, .72f)); /* a wide screen shows less height: keep the whole knife in it */ if (dead || lost) { cx = camX; cy = camY; } if (winning) { cx = wallX - 1.2f; } camX = Mathf.Lerp(camX, cx, Ease.K(5, dt)); camY = Mathf.Lerp(camY, cy, Ease.K(3.4f, dt)); Rig.hfov = 38; Rig.Look(new Vector3(camX - 2.7f, camY + 2.2f, -11.6f), new Vector3(camX + .1f, camY - .1f, 0), Vector3.up);
        }
        Vector3 Tip() { var t = k.p + Rot(new Vector2(1.1f, -.1f), k.a); return new Vector3(t.x, t.y + .1f, 0); }

        void Slice(int at)
        {
            var f = foods[at]; f.cut = true; foods[at] = f; cuts++; combo++; var c = Gfx.Hex(juice[f.kind]); float push = k.v.x * .4f;
            for (int s = 0; s < 2; s++) { int d = s == 0 ? 1 : -1; halves.Add(new Half { p = new Vector3(f.x, f.y, 0), v = new Vector3(push * rng.R(.3f, 1), rng.R(2.4f, 4.2f), d * rng.R(2.2f, 3.4f)), q = Quaternion.identity, ax = new Vector3(d, rng.R(-.4f, .4f), rng.R(-.3f, .3f)).normalized, w = rng.R(110, 230), kind = f.kind, side = s, s = f.s }); }
            var m = new Vector3(f.x, f.y + f.h * .5f, -.2f); Fx.Burst(m, 13, c, 6.5f, .17f, .75f, 4, 15, 0, Vector3.up * .6f, 1, .5f); Fx.Burst(m, 4, Color.Lerp(c, Color.white, .5f), 4, .3f, .3f, 3); Fx.Add(new Fx.P { pos = m, life = .22f, s0 = .9f, s1 = 2.2f, col = Color.Lerp(c, Color.white, .4f).A(.45f), kind = 2, add = 1, floor = -99 });
            int pts = 10 + (combo - 1) * 5; earned += pts; AddScore(pts); Snd.Play((int)Sfx.Slice, .6f, Snd.Step5(Mathf.Min(combo - 1, 12)), .015f); Snd.Play((int)Sfx.Juicy, .4f, rng.R(.85f, 1.2f), .04f);
            Hud.PopWorld(combo > 1 ? "+" + pts : "+10", m + new Vector3(.2f, .5f, -1), .30f + Mathf.Min(combo, 8) * .035f, combo > 3 ? Gfx.Hex("#ffe14a") : Color.white, Gfx.Hex("#5a2550"), .7f, 1.1f);
            if (combo == 5) Hud.PopHud("CHOP CHOP!", 206, 250, 34, Gfx.Hex("#ffe14a"), Gfx.Hex("#5a2550"), 1); if (combo == 9) Hud.PopHud("MASTER CHEF!", 206, 250, 36, Gfx.Hex("#ffe14a"), Gfx.Hex("#5a2550"), 1.1f);
            Freeze(.018f); k.v.y = Mathf.Max(k.v.y, -9.5f); Rig.Shake(.05f);
        }
        void Win(int at)
        {
            var t = targets[at]; t.hit = 1; targets[at] = t; k.stuck = true; wobble = 0; winning = true; made = false; winT = 0; hitMult = t.mult; int extra = earned * (t.mult - 1) + 20; AddScore(extra); Snd.Play((int)Sfx.Stick, .9f); Snd.Play((int)Sfx.Win, .8f, 1 + Mathf.Min(t.mult, 10) * .015f); Slow(.25f, 1.6f); Rig.Shake(.45f); var p = Tip(); Fx.Glow(p, t.c, 3, .5f);
            Hud.PopHud("x" + t.mult, 206, 240, 76, t.c, Color.white, 1.6f); Hud.PopHud("+" + extra, 206, 300, 34, Color.white, Gfx.Hex("#5a2550"), 1.5f); string[] cs = { "#ffd23a", "#ff5d73", "#5fd0c0", "#a86bff", "#ffffff" }; for (int i = 0; i < 60; i++) Fx.Add(new Fx.P { pos = p + new Vector3(-.4f, 0, -.3f), vel = new Vector3(Random.Range(-7f, 1.5f), Random.Range(2f, 11f), Random.Range(-3f, 1f)), grav = 11, drag = 1.2f, life = Random.Range(1.2f, 2.2f), s0 = Random.Range(.09f, .17f), s1 = .08f, rot = Random.value * 6, spin = Random.Range(-9f, 9f), col = Gfx.Hex(cs[i % 5]), kind = 6, add = 0, floor = -99 });
        }
        void Winning(float dt)
        {
            winT += dt; if (winT < 1.0f) return;
            if (!made) { made = true; level++; earned = 0; float w = wallX; var keep = new List<Target>(targets); float x = endX + .5f; Theme(); MakeLevel(x); next = targets.ToArray(); targets.Clear(); targets.AddRange(keep); nextWall = wallX; wallX = w; }
            if (winT > 1.35f) { spikes.RemoveAll(s => s.x > wallX && s.x < wallX + 1.5f); targets.Clear(); targets.AddRange(next); wallX = nextWall; winning = false; k.stuck = false; Throw(ref k); k.v = new Vector2(4.4f, 9.4f); swish = 1; Snd.Play((int)Sfx.Flip, .6f); tapT = .3f; Hud.PopHud("COUNTER " + (level + 1), 206, 250, 34, Color.white, Gfx.Hex("#5a2550"), 1.1f); }
        }
        Target[] next; float nextWall;
        bool lost; float lostT, lostX, pushT; string how;
        /// <summary>Off a counter's side: a taller counter's front throws the knife back onto the one before it, the side of a gap only pushes it off.</summary>
        void Push(int at)
        {
            bool front = k.p.x < (slabs[at].x0 + slabs[at].x1) / 2, tall = Beside(at, k.p.x) < slabs[at].top - .8f; k.v = new Vector2((front ? -1 : 1) * (tall ? 2.3f : 1.2f), tall ? Mathf.Max(k.v.y, 4.5f) : k.v.y); if (tall) k.since = .11f;
            if (T - pushT is > 0 and < .15f) return; pushT = T; Snd.Play((int)Sfx.Bonk, .5f); Fx.Burst(new Vector3(k.p.x + (front ? .7f : -.7f), k.p.y, -.3f), 5, Color.white, 4, .15f, .3f, 3); Rig.Shake(.1f);
        }
        void Slip(int at)
        {
            var s = slabs[at]; bool left = k.p.x < (s.x0 + s.x1) / 2; float a = left ? at > 0 ? slabs[at - 1].x1 : s.x0 - 2 : s.x1, b = left ? s.x0 : at + 1 < slabs.Count ? slabs[at + 1].x0 : s.x1 + 2;
            lost = true; lostT = 0; lostX = (a + b) / 2; k.v = new Vector2(0, Mathf.Min(k.v.y, -2)); Snd.Play((int)Sfx.Bonk, .7f, .8f); Rig.Shake(.15f);
        }
        void Die(bool spike)
        {
            dead = true; how = spike ? "spike" : lost ? "gap" : k.p.x > wallX ? "past" : "fall"; k.v = spike ? new Vector2(-2.6f, 8.5f) : k.v; Snd.Play((int)Sfx.Over, .9f); if (spike) { Fx.Burst(new Vector3(k.p.x, k.p.y, -.3f), 20, Gfx.Hex("#ff2f8a"), 7, .22f, .6f, 3); Freeze(.1f); Rig.Shake(.8f); } Snd.Duck(.25f, .75f, .5f); EndRun(); if (preview) deadAt = T;
        }
        float deadAt;

        // ------------------------------------------------------------------ the demo player: looks ahead and taps when it helps
        bool BotTap()
        {
            if (dead) { if (preview && T - deadAt > 1) Restart(true); return false; }
            if (winning || lost || tapT > 0) return false; if (k.stuck) { tapT = .12f; return true; } if (k.since < .3f) return false;
            float stay = Look(k); var q = k; Throw(ref q); float go = Look(q); if (go > stay + 1.5f) { if (clumsy > 0 && rng.Chance(clumsy * .5f)) { tapT = rng.R(.04f, .2f); return false; } tapT = .1f; return true; } return clumsy > 0 && rng.Chance(clumsy * .006f);
        }
        readonly HashSet<int> seen = new();
        float Look(Knife q)
        {
            seen.Clear(); float v = 0; for (int i = 0; i < 170; i++)
            {
                Fly(ref q, 1 / 90f); var h = Touch(q, out int at, false, seen);
                if (h == Hit.Food) { seen.Add(at); v += 1; q.v.y = Mathf.Max(q.v.y, -9.5f); } else if (h == Hit.Stick) return v + 6 + q.p.x * .02f; else if (h is Hit.Bounce or Hit.Wall) return v - 3; else if (h == Hit.Target) return v + 8 + Mathf.Min(targets[at].mult, 12); else if (h == Hit.Spike) return v - 60; else if (h is Hit.Fall or Hit.Gap or Hit.Past) return v - 50;
            }
            return v;
        }

        // ------------------------------------------------------------------ the picture
        /// <summary>Drawers and doors on a counter's front, so a tall counter is a piece of furniture and not a wall of colour.</summary>
        void Fronts(in Slab s, float x, float w)
        {
            int n = Mathf.Max(1, Mathf.RoundToInt((w - .3f) / 1.75f)); float cw = (w - .46f) / n, y = s.top - .52f; var lit = Color.Lerp(s.c, Color.white, .13f); var id = Quaternion.identity; int row = s.deco % 2;
            while (y > camY - 9.5f && y > s.top - 13)
            {
                bool door = row++ % 2 == 1; float h = door ? 2.5f : .92f;
                for (int i = 0; i < n; i++)
                {
                    float cx = x - w / 2 + .23f + cw * (i + .5f), cy = y - h / 2; if (Mathf.Abs(cx - camX) > 9) continue;
                    Gfx.Mesh("door", new Vector3(cx, cy, -1.17f), id, new Vector3(cw - .13f, h - .13f, 1), lit);
                    Gfx.Mesh("knob", new Vector3(door ? cx + (i % 2 == 0 && n > 1 ? 1 : -1) * (cw * .5f - .3f) : cx, door ? cy + h * .5f - .5f : cy, -1.25f), id, Vector3.one, Color.white);
                }
                y -= h;
            }
        }
        protected override void Draw()
        {
            Gfx.Sun(new Vector3(.42f, -.8f, .62f), Gfx.Hex("#ffe6c0"), .98f, .72f); var cp = cam.transform.position; var white = Color.white; var id = Quaternion.identity;
            Gfx.One(wall, Matrix4x4.Translate(new Vector3(camX, 0, 5.2f)), art.extra, false);
            // shelves and things that hang, a little slower than the counter
            for (int i = Mathf.FloorToInt((camX - 9) / 5.2f); i <= (camX + 10) / 5.2f; i++)
            {
                float x = i * 5.2f; var r = new Rng(i * 31 + 7); float y = 4.6f + r.I(2) * 1.3f; Gfx.Mesh("top", new Vector3(x, y, 4.4f), id, new Vector3(4.2f, 1.2f, 1.4f), Gfx.Hex("#c98a5a")); int n = 3; for (int j = 0; j < n; j++) { float q = x - 1.3f + j * 1.3f; int what = r.I(3); var jar = Gfx.Hex(juice[r.I(juice.Length)]); if (what < 2) Gfx.Mesh("jar", new Vector3(q, y, 4.3f), id, Vector3.one * r.R(.8f, 1.15f), jar); else Gfx.Mesh("pot", new Vector3(q, y, 4.3f), id, Vector3.one * .85f, white); }
                Gfx.Mesh("lamp", new Vector3(x + 2.6f, 8.0f + r.R(-.5f, .5f), 2.6f), Quaternion.Euler(0, 0, Mathf.Sin(T * .9f + i) * 2.5f), Vector3.one * 1.1f, white); Gfx.Mesh("pan", new Vector3(x + 2.4f, 2.7f, 4.9f), Quaternion.Euler(-90, 0, 0) * Quaternion.Euler(0, 80 + r.R(-9, 9), 0), Vector3.one * .95f, white);
            }
            foreach (var s in slabs)
            {
                if (s.x1 < camX - 9 || s.x0 > camX + 11) continue; float w = s.x1 - s.x0, x = (s.x0 + s.x1) / 2; Gfx.Mesh("board", new Vector3(x, s.top - .16f, 0), id, new Vector3(w - .16f, 14, 2.3f), s.c); Gfx.Mesh("top", new Vector3(x, s.top, 0), id, new Vector3(w, 1.5f, 2.7f), s.t); Fronts(s, x, w);
            }
            float shut = winning && winT > 1.05f ? 1 - Mathf.Clamp01((winT - 1.05f) * 5) : 1;
            foreach (var s in spikes) { float b = 1 + .05f * Mathf.Sin(T * 6 + s.x), w = s.x > wallX && s.x < wallX + 1.5f ? shut : 1; if (w < .02f) continue; Gfx.Mesh("spike", new Vector3(s.x, s.y, 0), id, new Vector3(w, b * w, 1.35f * w), white, new Vector4(0, .25f + .25f * Mathf.Sin(T * 6 + s.x), 0, 0)); }
            foreach (var f in foods) { if (f.cut || Mathf.Abs(f.x - camX) > 11) continue; var sc = new Vector3(1 + f.squash * .4f, 1 - f.squash * .5f, 1 + f.squash * .4f) * f.s; float br = f.kind == 7 ? .03f * Mathf.Sin(T * 5 + f.x) : 0; sc.y += br; sc.x -= br; var p = new Vector3(f.x, f.y, 0); Gfx.Mesh(kinds[f.kind] + "_a", p, id, sc, white); Gfx.Mesh(kinds[f.kind] + "_b", p, id, sc, white); }
            foreach (var h in halves) { float s = h.s * Mathf.Clamp01((2.2f - h.t) * 4); float off = height[h.kind] * .5f * s; Gfx.Mesh(kinds[h.kind] + (h.side == 0 ? "_a" : "_b"), h.p + Vector3.up * off - h.q * Vector3.up * off, h.q, Vector3.one * s, white, new Vector4(Mathf.Clamp01(.12f - h.t) * 5, .06f, 0, 0)); }
            for (int i = 0; i < targets.Count; i++) { var t = targets[i]; float gone = winning && winT > 1.05f ? Mathf.Clamp01((winT - 1.05f) * 4 - i * .04f) : 0; float s = (1 - gone) * (t.hit > 0 ? 1 + .12f * Mathf.Exp(-wobble * 5) * Mathf.Cos(wobble * 40) : 1); if (s < .02f || t.x > camX + 11) continue; float my = (t.y0 + t.y1) / 2; Gfx.Mesh("board", new Vector3(t.x + .75f, my + .5f * (t.y1 - t.y0) * s, 0), id, new Vector3(1.5f * s, (t.y1 - t.y0) * .985f * s, 2.5f * s), t.c, new Vector4(0, t.hit > 0 ? .5f : .05f, 0, 0)); if (Mathf.Abs(t.x - camX) < 9) Hud.On("x" + t.mult, new Vector3(t.x - .04f, my, 0), new Vector3(0, 0, -1), Vector3.up, .5f * s, white, Gfx.Hex("#5a2550").A(.55f)); }

            var kp = new Vector3(k.p.x, k.p.y, 0); float wob = k.stuck ? Mathf.Sin(wobble * 46) * 9 * Mathf.Exp(-wobble * 8) : 0; var kq = Quaternion.Euler(0, 0, k.a + wob) * Quaternion.Euler(-6, 0, 0); 
            if (!k.stuck && !dead) for (int i = 5; i >= 1; i--) { var g = k; g.p -= g.v * (i * .017f); float fast = Mathf.Repeat(k.a, 360) is > 262 and < 352 ? 2.4f : 13; var t = g.p + Rot(new Vector2(.95f, -.05f), k.a + i * fast); var t2 = g.p + Rot(new Vector2(.95f, -.05f), k.a + (i - 1) * fast) + k.v * .017f; Fx.Line(new Vector3(t.x, t.y, .05f), new Vector3(t2.x, t2.y, .05f), .30f - i * .04f, Color.white.A(.20f - i * .03f), 0, .6f); }
            Gfx.Mesh("knife", kp, kq, Vector3.one * 1.08f, white, new Vector4(0, .05f + swish * .15f, 0, 0));
            if (!preview) { if (Score == 0 && T < 6) Hud.Text("TAP TO FLIP", 206, Hud.H * .8f, 30, white, Gfx.Hex("#5a2550"), .5f, 0, .05f); float y = Hud.Top + 18, pr = Mathf.Clamp01(Mathf.InverseLerp(endX - 60, wallX, k.p.x)); Hud.Text("COUNTER " + (level + 1), 18, y, 18, white, Gfx.Hex("#5a2550"), 0); }
        }
    }
}
