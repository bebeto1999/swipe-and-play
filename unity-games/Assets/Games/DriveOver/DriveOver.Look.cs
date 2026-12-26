using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Drive Over looks and sounds like: a child's room, wooden tracks, a wind-up car with a pudding.</summary>
    public sealed partial class DriveOver
    {
        enum Sfx { Pass = 1, Splat, Boing, Thump, Creak, Wind, Home, Out, Warn, Click } const int MOTOR = 20; const float FLOOR = -1.7f, WIDE = 1.15f;
        static readonly Color Ink = Gfx.Hex("#3a2a4a"), Gold = Gfx.Hex("#ffd23c"), Red = Gfx.Hex("#ff4d5e"), Green = Gfx.Hex("#3fd07a"), Cream = Gfx.Hex("#fff6e4");
        Mesh ground, sky; readonly List<Vector3> vv = new(), nn = new(); readonly List<Color> cc = new(); readonly List<int> tri = new(); Vector3 view, fallAt, fallDir; float motor, wheel, wordT, lp, key, backT; bool runOn, warned; string word = "", sub_ = ""; Color wordC; Toy near; readonly Dictionary<Toy, bool> wasOpen = new();

        protected override void DefineSounds(Synth s)
        {
            s.Sfx((int)Sfx.Pass, .5f, t => (Synth.Bell(t, 659, 3, .8f, .16f) + Synth.Bell(t - .07f, 988, 3, .8f, .22f)) * .34f);
            s.Sfx((int)Sfx.Splat, .6f, t => { lp += (Synth.Noise() - lp) * (.10f + .3f * Mathf.Exp(-t * 14)); return (lp * 1.1f * Mathf.Exp(-t * 9) + Synth.Slide(t, 260, 70, 16) * Mathf.Exp(-t * 11) * .7f) * (1 + .4f * Mathf.Sin(t * 90) * Mathf.Exp(-t * 5)); });
            s.Sfx((int)Sfx.Boing, .7f, t => Synth.Sin(t, 170 + 70 * Mathf.Sin(t * 42) * Mathf.Exp(-t * 4)) * Mathf.Exp(-t * 5.5f) * .6f);
            s.Sfx((int)Sfx.Thump, .35f, t => { lp += (Synth.Noise() - lp) * .12f; return (Synth.Slide(t, 150, 55, 24) * .9f + lp * .5f) * Mathf.Exp(-t * 15); });
            s.Sfx((int)Sfx.Creak, .3f, t => { float g = Mathf.Repeat(t * (46 + 60 * t), 1); return Synth.Sin(t, 520) * Mathf.Exp(-g * 7) * Synth.Env(t, .03f, .15f) * .28f; });
            s.Sfx((int)Sfx.Wind, .8f, t => { float g = Mathf.Repeat(t * 15, 1) / 15; lp += (Synth.Noise() - lp) * .5f; return (lp * .5f + Synth.Sin(g, 1250) * .5f) * Mathf.Exp(-g * 90) * Synth.Env(t, .02f, .25f) * .6f; });
            s.Sfx((int)Sfx.Home, 1.1f, t => { float o = 0; int[] k = { 72, 76, 79, 76, 84 }; for (int i = 0; i < 5; i++) o += Synth.Bell(t - i * .09f, Synth.Hz(k[i]), 3, 1.0f, i == 4 ? .5f : .2f); return o * .22f; });
            s.Sfx((int)Sfx.Out, 1.5f, t => { float o = 0; int[] k = { 67, 64, 60, 55 }; for (int i = 0; i < 4; i++) o += Synth.Bell(t - i * (.16f + .05f * i), Synth.Hz(k[i]), 3, .9f, .4f); return o * .28f; });
            s.Sfx((int)Sfx.Warn, .12f, t => Synth.Bell(t, 1319, 2, .5f, .05f) * .4f);
            s.Sfx((int)Sfx.Click, .1f, t => { lp += (Synth.Noise() - lp) * .5f; return (lp * .5f + Synth.Sin(t, 880) * .5f) * Mathf.Exp(-t * 70); });
            s.Sfx(MOTOR, 1f, t => { float g = Mathf.Repeat(t * 24, 1); return (Synth.Sin(t, 264) * .22f + Synth.Sin(t, 528) * .12f + Synth.Sin(t, 120) * .25f) * (.3f + .7f * Mathf.Exp(-g * 6)); });
            // a toy-box polka in F: bass and wood on the beats, a music box on top
            var m = new Song { bpm = 116, bars = 8, gain = .36f }; int[][] ch = { new[] { 53, 57, 60 }, new[] { 53, 57, 60 }, new[] { 58, 62, 65 }, new[] { 53, 57, 60 }, new[] { 55, 58, 62 }, new[] { 48, 52, 55 }, new[] { 58, 62, 65 }, new[] { 48, 52, 58 } };
            int[][] tune = { new[] { 77, 0, 81, 84, 0, 81, 77, 0 }, new[] { 79, 81, 79, 77, 72, 0, 0, 74 }, new[] { 74, 0, 77, 82, 0, 81, 79, 77 }, new[] { 81, 0, 77, 0, 72, 0, 0, 0 }, new[] { 79, 0, 82, 86, 0, 84, 82, 79 }, new[] { 84, 82, 79, 76, 72, 0, 76, 79 }, new[] { 82, 0, 81, 79, 77, 0, 74, 77 }, new[] { 76, 79, 82, 79, 76, 74, 72, 0 } };
            for (int b = 0; b < 8; b++) { var c = ch[b]; for (int i = 0; i < 4; i++) { if (i % 2 == 0) m.Add(Song.Bass, b * 4 + i, .4f, c[i == 0 ? 0 : 2] - 12, .42f); else foreach (var k in c) m.Add(Song.Pluck, b * 4 + i, .14f, k + 12, .10f, .1f); m.Add(i % 2 == 0 ? Song.Kick : Song.Hat, b * 4 + i, .15f, 40, i % 2 == 0 ? .34f : .22f); m.Add(Song.Hat, b * 4 + i + .5f, .08f, 60, .10f); } for (int i = 0; i < 8; i++) if (tune[b][i] > 0) m.Add(Song.Pluck, b * 4 + i * .5f, .45f, tune[b][i], .24f, .2f); }
            s.Music(Snd.MUSIC, m);
        }

        protected override void Build() { sky = Shapes.Sphere(24, 16); ground = new Mesh { name = "track" }; ground.MarkDynamic(); }
        void LookBegin() { motor = wheel = wordT = key = backT = 0; warned = false; near = null; word = sub_ = ""; wasOpen.Clear(); Eye(1); }
        void Eye(float k)
        {
            var to = Vector3.zero; for (int i = 0; i < 5; i++) to += Way(s + 1 + i * 3.2f, out _) * .2f; view = Vector3.Lerp(view, to, k);
            Rig.hfov = 28.5f; Rig.Look(view + new Vector3(-15.5f, 21, -15.5f), view, Vector3.up);
        }
        void Lively(float dt)
        {
            if (dt <= 0) return; Eye(Ease.K(4, dt)); wordT -= dt; backT -= dt; wheel += v / .34f * dt; key += (on && phase == Phase.Drive ? 5 : .6f) * dt; motor = Mathf.Lerp(motor, phase == Phase.Drive && on ? 1 : v > .3f ? .4f : 0, Ease.K(12, dt));
            if (!runOn && Snd.ready && !Snd.muted) { runOn = true; Snd.StartLoop(MOTOR); } if (runOn) Snd.Loop(MOTOR, .13f * motor, .7f + .5f * v / FAST);
            // the contraptions near the car can be heard
            foreach (var t in toys) { if (t.kind == Kind.Tiles || t.a > s + 13 || t.b < s - 3) continue; bool o = Open(t, clock); if (wasOpen.TryGetValue(t, out bool b) && b != o) { float loud = Mathf.Clamp01(1.1f - Mathf.Abs(t.a - s) / 14) * .55f; if (!o) Snd.Play((int)(t.kind == Kind.Glove ? Sfx.Boing : t.kind == Kind.Stamp ? Sfx.Thump : Sfx.Creak), loud); else Snd.Play((int)Sfx.Click, loud); if (!o && t.kind == Kind.Stamp) { Fx.Ring(Way((t.a + t.b) / 2, out _) + Vector3.up * .1f, Cream.A(.7f), .6f, 2.6f, .3f); if (phase == Phase.Drive && t.a - s < 6) Rig.Shake(.12f); } } wasOpen[t] = o; }
            near = null; foreach (var t in toys) if (!t.passed) { near = t; break; } bool w = near != null && phase == Phase.Drive && near.kind != Kind.Tiles && near.a - s < 5 && Open(near, clock) && Still(near, clock) < WARN; if (w && !warned) Snd.Play((int)Sfx.Warn, .5f); warned = w;
        }
        void Say(string x, Color c, string under = "") { word = x; wordC = c; sub_ = under; wordT = 1.2f; }
        Vector3 Me(float up = .6f) => Way(s, out _) + Vector3.up * up;
        void Confetti(int many) { for (int i = 0; i < many; i++) Fx.Add(new Fx.P { pos = Me(1), vel = new Vector3(Random.Range(-4f, 4f), Random.Range(4f, 9f), Random.Range(-4f, 4f)), grav = 9, drag = 1.1f, life = Random.Range(.8f, 1.6f), s0 = .17f, s1 = .12f, rot = Random.value * 6, spin = Random.Range(-8f, 8f), col = i % 4 == 0 ? Gold : i % 4 == 1 ? Red : i % 4 == 2 ? Green : Gfx.Hex("#5fc8f0"), kind = 6, floor = -9999 }); }
        void Passed(Toy t, int pay) { Snd.Play((int)Sfx.Pass, .7f, 1 + .06f * Mathf.Min(8, chain - 1)); Hud.PopWorld("+" + pay, Me(2.4f), .8f, chain > 1 ? Gold : Cream, Ink); Fx.Ring(Me(.1f), chain > 1 ? Gold : Cream, .4f, 2.2f, .35f); if (chain is 3 or 5 || chain > 5 && chain % 3 == 0) { Say(chain + " IN A ROW!", Gold); Confetti(12); } }
        void Broken() { if (chain > 2) Hud.PopWorld("STOPPED", Me(2.4f), .55f, Cream, Ink); chain = 0; }
        void Bump(Toy t)
        {
            Snd.Play((int)Sfx.Splat, 1); if (t.kind is Kind.Glove or Kind.Ball) Snd.Play((int)Sfx.Boing, .8f); if (t.kind == Kind.Stamp) Snd.Play((int)Sfx.Thump, 1); Rig.Shake(.5f); fallAt = Way(s, out var d); var r = new Vector3(d.z, 0, -d.x); fallDir = t.kind switch { Kind.Glove => r * 3.4f, Kind.Table => r * (BallSide(t, clock) * 3.6f), Kind.Ball => r * (BallSide(t, clock) > 0 ? -3 : 3), _ => d * 1.1f };
            Say(t.kind switch { Kind.Glove => "PUNCHED!", Kind.Stamp => "SQUASHED!", Kind.Ball => "BOWLED OVER!", Kind.Table => "SPUN OFF!", Kind.Tiles => "TOO SLOW!", _ => "SPLAT!" }, Red); for (int i = 0; i < 22; i++) Fx.Add(new Fx.P { pos = Me(1), vel = new Vector3(Random.Range(-3.5f, 3.5f), Random.Range(2f, 7f), Random.Range(-3.5f, 3.5f)), grav = 12, drag = .6f, life = Random.Range(.6f, 1.2f), s0 = .26f, s1 = .12f, col = Gfx.Hex(i % 3 == 0 ? "#a8501e" : "#ffcf5a"), kind = 1, floor = -9999 });
        }
        void Back() { foreach (var t in toys) if (!t.passed) t.fell = null; backT = .5f; Snd.Play((int)Sfx.Wind, .6f); Eye(1); }
        void Finished(int pay) { Snd.Play((int)Sfx.Home, .9f); Snd.Play((int)Sfx.Wind, .6f); Say("TRACK " + level + " DONE!", Gold, "+" + pay); Confetti(36); }
        void Lost() { Snd.Play((int)Sfx.Out, .9f); }

        // ------------------------------------------------------------------ the track
        void Vert(Vector3 p, Vector3 n, float part, float g, float b, float a = 0) { vv.Add(p); nn.Add(n); cc.Add(new Color(part, g, b, a)); }
        void Quad() { int o = vv.Count - 4; tri.Add(o); tri.Add(o + 1); tri.Add(o + 2); tri.Add(o + 1); tri.Add(o + 3); tri.Add(o + 2); }
        void Road(float a, float b)
        {
            int many = Mathf.Max(1, Mathf.CeilToInt((b - a) / .4f)); Vector3 p0 = Way(a, out var d0), r0 = new Vector3(d0.z, 0, -d0.x); var low = Vector3.down * .42f; End(p0, -d0, r0); for (int i = 1; i <= many; i++)
            {
                float x0 = Mathf.Lerp(a, b, (i - 1f) / many), x1 = Mathf.Lerp(a, b, i / (float)many); var p1 = Way(x1, out var d1); var r1 = new Vector3(d1.z, 0, -d1.x); Vert(p0 - r0 * WIDE, Vector3.up, 1, -1, x0); Vert(p0 + r0 * WIDE, Vector3.up, 1, 1, x0); Vert(p1 - r1 * WIDE, Vector3.up, 1, -1, x1); Vert(p1 + r1 * WIDE, Vector3.up, 1, 1, x1); Quad();
                for (int k = -1; k <= 1; k += 2) { Vert(p0 + r0 * WIDE * k, r0 * k, 2, 0, x0); Vert(p0 + r0 * WIDE * k + low, r0 * k, 2, 1, x0); Vert(p1 + r1 * WIDE * k, r1 * k, 2, 0, x1); Vert(p1 + r1 * WIDE * k + low, r1 * k, 2, 1, x1); Quad(); } p0 = p1; r0 = r1; d0 = d1;
            }
            End(p0, d0, r0); void End(Vector3 p, Vector3 n, Vector3 r) { Vert(p - r * WIDE, n, 2, 0, 0); Vert(p + r * WIDE, n, 2, 0, 1); Vert(p - r * WIDE + low, n, 2, 1, 0); Vert(p + r * WIDE + low, n, 2, 1, 1); Quad(); }
        }
        /// <summary>The strip before a contraption: green and shrinking while it is open, red when it is closed.</summary>
        void Lamp(Toy t)
        {
            var p = Way(t.a - .55f, out var d) + Vector3.up * .03f; var r = new Vector3(d.z, 0, -d.x); bool open = Open(t, clock); float left = t.kind == Kind.Tiles ? 1 : open ? Still(t, clock) / t.open : 1, state = t.kind == Kind.Tiles ? 3 : !open ? 2 : Still(t, clock) < WARN ? 1 : 0; void Bar(float w, float st, float up) { Vert(p - r * w - d * .3f + Vector3.up * up, Vector3.up, 3, st, 0); Vert(p + r * w - d * .3f + Vector3.up * up, Vector3.up, 3, st, 1); Vert(p - r * w + d * .3f + Vector3.up * up, Vector3.up, 3, st, 0); Vert(p + r * w + d * .3f + Vector3.up * up, Vector3.up, 3, st, 1); Quad(); }
            Bar(WIDE, 4, 0); Bar(Mathf.Max(.05f, (WIDE - .1f) * left), state, .02f);
        }
        void Room()
        {
            vv.Clear(); nn.Clear(); cc.Clear(); tri.Clear(); const float R = 75; var c = view; Vert(new Vector3(c.x - R, FLOOR, c.z - R), Vector3.up, 0, 0, 0); Vert(new Vector3(c.x + R, FLOOR, c.z - R), Vector3.up, 0, 0, 0); Vert(new Vector3(c.x - R, FLOOR, c.z + R), Vector3.up, 0, 0, 0); Vert(new Vector3(c.x + R, FLOOR, c.z + R), Vector3.up, 0, 0, 0); Quad();
            float x = Mathf.Max(s - 26, -13.5f), end = s + 42; foreach (var t in toys) { if (t.b < x) continue; if (t.a > end) break; Lamp(t); if (t.kind is Kind.Glove or Kind.Stamp or Kind.Ball) continue; if (t.a > x) Road(x, t.a); x = t.b; } if (x < end) Road(x, end);
            ground.Clear(); ground.SetVertices(vv); ground.SetNormals(nn); ground.SetColors(cc); ground.SetTriangles(tri, 0); ground.bounds = new Bounds(Vector3.zero, Vector3.one * 99999); Gfx.One(ground, Matrix4x4.identity, art.extra, true);
            for (int i = 1; i < legs.Count; i++)
            {
                var l = legs[i]; if (l.s < s - 28 || l.s > s + 44) continue; var o = Dir(legs[i - 1].side); var n = Dir(l.side); uint h = (uint)(i * 2654435761u); int k = (int)(h >> 9) % 5; float turn = (h >> 4) % 90; Gfx.Mesh("leg", l.at + Vector3.up * -.42f, Quaternion.identity, Vector3.one, Color.white);
                var p = l.at + (o - n) * 3.5f; p.y = FLOOR; string[] name = { "block", "bear", "books", "crayon", "block" }; Gfx.Mesh(name[k], p, Quaternion.Euler(0, k == 1 ? 225 : turn, 0), Vector3.one, Color.white); if (k is 0 or 4) Gfx.Mesh("block", p + new Vector3(.1f, 1.7f, .1f), Quaternion.Euler(0, turn + 34, 0), Vector3.one * .8f, Color.white); var q = l.at - (o - n) * 4.6f; q.y = FLOOR; Gfx.Mesh(name[(k + 2) % 5], q, Quaternion.Euler(0, name[(k + 2) % 5] == "bear" ? 225 : turn * 1.7f, 0), Vector3.one * .9f, Color.white);
            }
            foreach (float e in ends) if (e > s - 26 && e < s + 42) { var p = Way(e, out var d); Gfx.Mesh("arch", p, Quaternion.LookRotation(d), Vector3.one, Color.white); }
        }
        /// <summary>How far shut it looks, 0 to 1. It counts as shut as soon as it starts to move.</summary>
        float Shut(Toy t) { float p = Beat(t, clock); return p < t.open ? 0 : Mathf.SmoothStep(0, 1, Mathf.Min((p - t.open) / .16f, (t.beat - p) / .30f)); }
        float BallSide(Toy t, float at) => Mathf.FloorToInt((at + t.shift) / t.beat) % 2 == 0 ? 1 : -1;
        void Toys()
        {
            foreach (var t in toys)
            {
                if (t.b < s - 26 || t.a > s + 42) continue; var p = Way((t.a + t.b) / 2, out var d); var r = new Vector3(d.z, 0, -d.x); var q = Quaternion.LookRotation(d);
                // a lamp on each side: the car hides the strip when it stands on it, never both lamps
                bool go = Open(t, clock); var lamp = t.kind == Kind.Tiles ? Gfx.Hex("#ff9a2a") : !go ? Red : Still(t, clock) < WARN ? Gfx.Hex("#ffc022") : Green; var at0 = Way(t.a - .55f, out _); for (int k = -1; k <= 1; k += 2) { var l = at0 + r * (1.42f * k); Gfx.Mesh("post", l, q, Vector3.one, Color.white); Gfx.Mesh("bulb", l + Vector3.up * .42f, q, Vector3.one, lamp); Fx.Quad(l + Vector3.up * .42f, 1.5f, lamp.A(.35f), 0); }
                float c = t.kind == Kind.Tiles ? 0 : Shut(t), left = Still(t, clock), shake = t.kind != Kind.Tiles && Open(t, clock) && left < WARN ? Mathf.Sin(clock * 70) : 0;
                switch (t.kind)
                {
                    case Kind.Bridge: for (int k = -1; k <= 1; k += 2) Gfx.Mesh("plank", p - d * (k * (t.b - t.a) / 2), q * Quaternion.Euler(0, k > 0 ? 0 : 180, 0) * Quaternion.Euler(-64 * c - 1.6f * Mathf.Max(0, shake), 0, 0), Vector3.one, Color.white); break;
                    case Kind.Table: Gfx.Mesh("disc", p + Vector3.down * .02f, q * Quaternion.Euler(0, 90 * c * BallSide(t, clock) + shake * 1.6f, 0), Vector3.one, Color.white); break;
                    case Kind.Glove: { float x = Mathf.Lerp(-3.1f, .1f, c) + (c >= 1 ? .22f * Mathf.Sin(clock * 16) : 0) - (shake != 0 ? .25f : 0) + shake * .05f; var side = Quaternion.LookRotation(r); Gfx.Mesh("box", p - r * 4.4f, side, Vector3.one, Color.white); Gfx.Mesh("spring", p - r * 4.2f + Vector3.up * .75f, side, new Vector3(1, 1, Mathf.Max(.2f, x + 3.7f)), Color.white); Gfx.Mesh("glove", p + r * x + Vector3.up * .75f, side, Vector3.one, Color.white); break; }
                    case Kind.Stamp: { float y = Mathf.Lerp(3.0f, .02f, c * c) + shake * .05f; Gfx.Mesh("gantry", p, q, Vector3.one, Color.white); Gfx.Mesh("stamp", p + Vector3.up * y, q, Vector3.one, Color.white); Fx.Flat(p + Vector3.up * .05f, Vector3.up, 2.3f, Ink.A(.35f), 0, 0); break; }
                    case Kind.Ball:
                    {
                        // waits at the side, jumps on the way, rolls over it, jumps off
                        float b = Beat(t, clock) - t.open, all = t.beat - t.open, x = b < 0 ? -3.5f + .1f * shake : b < .16f ? Mathf.Lerp(-3.5f, -1.4f, b / .16f) : b > all - .22f ? Mathf.Lerp(1.4f, 3.5f, (b - all + .22f) / .22f) : Mathf.Lerp(-1.4f, 1.4f, (b - .16f) / (all - .38f)); x *= BallSide(t, clock); foreach (float k in new[] { -1f, 1f }) Gfx.Mesh("chute", p + r * (k * 3.3f), Quaternion.LookRotation(r * -k), Vector3.one, Color.white);
                        Gfx.Mesh("ball", p + r * x + Vector3.up * .95f, Quaternion.AngleAxis(-x / .95f * Mathf.Rad2Deg, d), Vector3.one, Color.white); break;
                    }
                    default:
                    {
                        const int N = 6; float w = (t.b - t.a) / N; if (t.touched < 0) t.fell = null; else t.fell ??= new float[N]; for (int i = 0; i < N; i++) { float at = t.a + (i + .5f) * w; if (t.fell != null && t.fell[i] == 0 && (s - HALF > at + w / 2 || !Open(t, clock))) t.fell[i] = clock; float u = t.fell != null && t.fell[i] > 0 ? clock - t.fell[i] : 0; if (u > .8f) continue; float jig = t.touched >= 0 ? .035f * Mathf.Sin(clock * 60 + i * 2) : 0; Gfx.Mesh("tile", p + d * (at - (t.a + t.b) / 2) + Vector3.up * (jig - 9 * u * u), q * Quaternion.Euler(u * 130 * (i % 2 == 0 ? 1 : -1), 0, jig * 40 + u * 60), Vector3.one, i % 2 == 0 ? Color.white : Gfx.Hex("#ffd9d0")); } break;
                    }
                }
            }
        }
        protected override void Draw()
        {
            Shader.SetGlobalVector("_DoP", new Vector4(T, Real, 0, 0)); Gfx.World(Gfx.Hex("#d8f4f0"), Gfx.Hex("#7fb8b0"), Gfx.Hex("#fff0c8"), Gfx.Hex("#4a6a90"), Gfx.Hex("#a8e0d8"), Gfx.Hex("#8fd4cc"), 45, 95); Gfx.Sun(new Vector3(.75f, -.95f, .12f), Gfx.Hex("#fff2d8"), 1.25f, .75f); Gfx.Lamp(Me(4), 9, Gfx.Hex("#ffe9b0"), .25f); Gfx.One(sky, Matrix4x4.identity, art.sky, false, false); Room(); Toys(); Car(); HudDraw();
        }
        void Car()
        {
            var p = Way(s, out var d); var q = Quaternion.LookRotation(d); var size = Vector3.one; float u = phase == Phase.Lost || phase == Phase.Out && lives == 0 ? phase == Phase.Out ? 1.25f + phaseT : phaseT : 0; bool lost = u > 0; float lean_ = lean;
            if (lost) { p = fallAt; if (how is "Bridge" or "Tiles") { p += fallDir * Mathf.Min(u, 1) + Vector3.up * Mathf.Max(FLOOR, -7 * u * u); q *= Quaternion.Euler(Mathf.Min(38, u * 110), 0, Mathf.Min(16, u * 40)); } else if (how == "Stamp") size = new Vector3(1.25f, Mathf.Lerp(1, .25f, u * 9), 1.25f); else { float f = Mathf.Min(1, u * 1.6f); p += fallDir * (1 - (1 - f) * (1 - f)) + Vector3.up * Mathf.Max(FLOOR, 5 * u - 11 * u * u); q *= Quaternion.Euler(0, Mathf.Min(u, .8f) * 300, Mathf.Min(u, .8f) * 225); } }
            else if (backT > 0 && Mathf.Repeat(backT * 8, 1) > .6f) return;
            float jig = motor * .012f * Mathf.Sin(T * 60); p.y += jig; Fx.Flat(p + Vector3.up * .04f, Vector3.up, 2.2f, Ink.A(lost ? 0 : .28f), 0, 0); Vector3 On(Vector3 o) => p + q * Vector3.Scale(o, size); Gfx.Mesh("car", p, q, size, Color.white); for (int i = -1; i <= 1; i += 2) for (int k = -1; k <= 1; k += 2) Gfx.Mesh("wheel", On(new Vector3(i * .50f, .30f, k * .52f)), q * Quaternion.Euler(wheel * Mathf.Rad2Deg, 0, 0), size, Color.white); Gfx.Mesh("key", On(new Vector3(0, .62f, -.88f)), q * Quaternion.Euler(0, 0, key * Mathf.Rad2Deg), size, Color.white);
            if (lost) { float f = Mathf.Min(1, u * 1.3f); float y = 1.1f + 5 * u - 10 * u * u; var at = fallAt + fallDir * (f * 1.3f) + new Vector3(-1.5f, 0, -1.5f) * f; bool flat = y < FLOOR + .1f; at.y = Mathf.Max(FLOOR + .02f, y); Gfx.Mesh("pudding", at, Quaternion.Euler(flat ? 0 : u * 300, 0, 0), flat ? new Vector3(1.7f, .3f, 1.7f) : Vector3.one, Color.white); return; }
            // the pudding bends: three slices, each leaning a little more than the one below
            float bob = 1 + .05f * Mathf.Sin(T * 9) * (.3f + v / FAST) - Mathf.Abs(lean_) * .12f; Gfx.Mesh("pudding", On(new Vector3(0, .98f, -.08f)) + d * (lean_ * .25f), q * Quaternion.Euler(lean_ * 62, 0, 0), new Vector3(2 - bob, bob, 2 - bob), Color.white);
        }
        void HudDraw()
        {
            float hy = Hud.Top + 14; Hud.Text(Score.ToString(), 206, hy, Mathf.Min(33, 150 / Hud.Width(Score.ToString(), 1)), Color.white, Ink); for (int i = 0; i < LIVES; i++) { bool have = i < lives; Hud.Box(26 + i * 27, hy + 2, 22, 16, 6, have ? Gfx.Hex("#ffcf5a") : Ink.A(.45f), Ink); if (have) Hud.Box(26 + i * 27, hy - 5, 16, 6, 3, Gfx.Hex("#a8501e"), Color.clear); } Hud.Text("TRACK " + (level + 1), 345, hy, 16, Color.white, Ink); if (Hud.quiet) return;
            if (phase == Phase.Out) { float mid = Hud.H * .27f; if (phaseT > .3f) { float k = Ease.Back((phaseT - .3f) * 3); string end = how == "RUN DOWN" ? "ALL RUN DOWN" : "NO MORE PUDDING"; Hud.Text(end, 206, mid, Mathf.Min(42, 370 / Hud.Width(end, 1)) * k, Gold, Ink); Hud.Text(passed + " CROSSED  BEST ROW " + best, 206, mid + 42, 19 * k, Color.white, Ink); } return; }
            // the spring: how much is left before the car stands still
            float by = Hud.Top + 54; const float W = 210; bool low = spring < .25f; Hud.Box(206, by, W + 8, 20, 10, Ink.A(.75f), Color.white); if (spring > .02f) Hud.Box(206 - W / 2 + W * spring / 2, by, Mathf.Max(12, W * spring), 12, 6, low ? Color.Lerp(Red, Color.white, .3f + .3f * Mathf.Sin(Real * 12)) : Gold, Color.clear); Hud.Text("SPRING", 206, by + 21, 12, Color.white, Ink); if (chain > 1) Hud.Text("ROW x" + chain, 354, by, 14, Gold, Ink);
            float y0 = Mathf.Max(Hud.H * .22f, by + 60); if (wordT > 0) { float k = Ease.Back((1.2f - wordT) * 6) * Mathf.Clamp01(wordT * 5); Hud.Text(word, 206, y0, Mathf.Min(40, 370 / Hud.Width(word, 1)) * k, wordC, wordC == Red ? Color.white : Ink); if (sub_ != "") Hud.Text(sub_, 206, y0 + 34, 20 * k, Green, Ink); return; } if (Bot || phase != Phase.Drive) return;
            string tip = ""; if (!begun || passed < 2 && v < .3f && near != null && near.a - HALF - s > 1.6f) tip = "HOLD TO DRIVE"; else if (near != null) { float gap = near.a - HALF - s; if (near.kind == Kind.Tiles) tip = level < 6 && gap < 7 ? "DON'T STOP HERE!" : ""; else if (passed < 3 && gap < 4.2f && gap > -.3f) tip = !Open(near, clock) || Still(near, clock) < 1 ? "LET GO TO STOP" : v < 1 ? "GO ON GREEN!" : ""; } if (tip != "") Hud.Text(tip, 206, y0, Mathf.Min(30, 360 / Hud.Width(tip, 1)), Color.white, Ink);
        }
    }
}
