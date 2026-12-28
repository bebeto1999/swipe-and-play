using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Tick Trot looks and sounds like. The ticking is part of the tune, and the whole tune runs as fast as the spring.</summary>
    public sealed partial class TickTrot
    {
        static readonly Color Ink = Gfx.Hex("#4a1c1c"), Gold = Gfx.Hex("#ffd83a"), Red = Gfx.Hex("#ff4a36"), Cream = Gfx.Hex("#fff4d8");
        Vector3 camP; float keyAng, keyV, squash, squashV, beat, flash, camUp; Material rugMat, floorMat, wallMat; Mesh plane, sphere;
        struct Bit { public string mesh; public Vector3 p, v, e, w; public Color c; public float life, size; }
        readonly List<Bit> bits = new();

        protected override void Build()
        {
            rugMat = new Material(art.extra); rugMat.SetFloat("_Mode", 0); floorMat = new Material(art.extra); floorMat.SetFloat("_Mode", 1); wallMat = new Material(art.extra); wallMat.SetFloat("_Mode", 2); sphere = Shapes.Sphere(24, 16);
            plane = new Mesh { name = "plane", vertices = new Vector3[] { new(-1, 0, -1), new(-1, 0, 1), new(1, 0, 1), new(1, 0, -1) }, normals = new[] { Vector3.up, Vector3.up, Vector3.up, Vector3.up }, triangles = new[] { 0, 1, 2, 0, 2, 3 } };
        }
        void Dress() { camP = m; bits.Clear(); keyAng = keyV = squash = squashV = flash = 0; beat = 0; camUp = 0; }
        void Animate(float dt)
        {
            keyV = Mathf.Lerp(keyV, on.ridden ? 90 + 620 * on.wind + 500 * sprint : 0, Ease.K(8, dt)); keyAng += keyV * dt; squashV += (-squash * 260 - squashV * 13) * dt; squash += squashV * dt; flash = Mathf.Max(0, flash - dt * 2.4f);
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.life -= dt; b.v.y -= 16 * dt * pace; b.p += b.v * dt * pace; b.p.z -= Trot * .55f * dt * pace; b.e += b.w * dt; if (b.p.y < b.size * .4f && b.v.y < 0) { b.p.y = b.size * .4f; b.v.y *= -.45f; b.v.x *= .7f; b.w *= .6f; } if (b.life <= 0) { bits.RemoveAt(i); continue; } bits[i] = b; }
            // the tune runs as the spring does
            beat -= dt; if (beat <= 0 && !ended) { beat = .12f; float wind = rescue > 0 ? .6f : leaping ? .7f : on.wind; Snd.Loop(Snd.MUSIC, Snd.musicVol, Mathf.Lerp(.74f, 1.05f, Mathf.Sqrt(wind)) + .06f * sprint); }
            if (sprint > .2f && !leaping && !ended) Fx.Add(new Fx.P { pos = new Vector3(on.x + Random.Range(-.8f, .8f), .15f, on.z - HL[on.kind]), vel = new Vector3(Random.Range(-1, 1f), Random.Range(.5f, 2), -6), drag = 2, life = .5f, s0 = .16f, s1 = .5f, col = Cream.A(.5f), kind = 7, floor = -9999 });
        }
        void Stutter() { Snd.Play((int)Sfx.Stutter, .6f); }
        void Shove(Toy t) { Snd.Play((int)Sfx.Bump, .4f, 1, .1f); }
        void Leapt() { Snd.Play((int)Sfx.Leap, .55f); squashV -= 5; Fx.Burst(new Vector3(m.x, m.y, m.z), 8, Cream, 3, .18f, .5f, 7, 2, 0); }
        void Landed(Toy t, bool key)
        {
            squashV += 8; Snd.Play((int)Sfx.Land, .6f); Snd.Play((int)Sfx.Honk + t.kind, .38f, .96f + .08f * (leaps % 3)); if (key) { flash = 1; Snd.Play((int)Sfx.Key, .7f, 1 + .05f * chain); Rig.Kick(new Vector3(0, .5f, -1.2f)); Hud.PopHud(chain > 1 ? "KEY! x" + chain : "KEY!", 206, KeyY, 36, Gold, Ink, .9f, 8); var at = new Vector3(m.x, m.y + .5f, m.z); Fx.Burst(at, 26, Gold, 8, .17f, .55f, 3, 5); Fx.Ring(at, Gold, .3f, 2.6f, .4f); Fx.Ring(at, Color.white, .2f, 1.7f, .3f); }
            else { Hud.PopWorld("+10", m + new Vector3(0, 1.3f, 0), .42f, Cream, Ink, .7f, 1); Fx.Burst(m, 10, Cream, 3.4f, .2f, .5f, 7, 2, 0); }
        }
        static float KeyY => Mathf.Max(Hud.H * .20f, Hud.Top + 116);
        void Fell(string what) { Snd.Play((int)Sfx.Tumble, .8f); Rig.Shake(.35f); bool saved = tumbles == 1 && runT < 60 || preview; if (saved) Snd.Play((int)Sfx.Plane, .6f); if (!preview) Hud.PopHud(what == "stopped" ? "THE KEY STOPPED!" : "OOPS!", 206, KeyY, what == "stopped" ? 32 : 42, Color.white, Ink, 1.2f, 14); if (saved && !preview) Hud.PopHud("ONE FREE RESCUE", 206, KeyY + 38, 21, Gold, Ink, 1.4f, 10); Fx.Burst(m, 14, Cream, 4, .3f, .7f, 7, 1, 0); }
        static readonly string[] PAINT = { "#e8402e", "#38b898", "#f2b42e", "#5a7cf0", "#f07ab0", "#8a5ad0" };
        static Color Paint(int i) => Gfx.Hex(PAINT[((i % 6) + 6) % 6]);
        void Scatter(Block b, Toy t)
        {
            Snd.Play((int)Sfx.Blocks, t.ridden ? .75f : .25f, 1, .08f); if (t.ridden) { Hud.PopWorld(t.kind == 0 ? "+5" : "OUCH!", new Vector3(b.x, 2.6f, b.z), .42f, t.kind == 0 ? Gold : Color.white, Ink, .8f, 1); if (t.kind != 0) squashV += 7; } int n = b.kind == 1 ? 4 : 5; for (int i = 0; i < n; i++) bits.Add(new Bit { mesh = b.kind == 1 ? "crayon" : "cube", p = Piece(b, i, out var e, out float s), v = new Vector3(Random.Range(-4f, 4f), Random.Range(4f, 8f), Random.Range(8f, 16f)), e = e, w = Random.insideUnitSphere * 600, c = Paint(i + b.kind + (int)(b.x * 3)), life = 1.6f, size = s });
        }
        static Vector3 Piece(Block b, int i, out Vector3 e, out float s) { if (b.kind == 1) { s = 1; e = new Vector3(0, i * 40, 0); return new Vector3(b.x + (i - 1.5f) * .30f, .62f, b.z + (i % 2) * .22f); } s = .62f; e = new Vector3(0, i * 23, 0); return i < 3 ? new Vector3(b.x + (i - 1) * .64f * (b.kind == 0 ? .5f : 1), .31f + (b.kind == 0 ? i % 2 * .62f : 0), b.z) : new Vector3(b.x + (i - 3.5f) * .5f, .93f + (b.kind == 0 ? .62f * (i - 3) : 0), b.z); }

        void SetCamera(float dt)
        {
            var to = new Vector3(m.x * .72f, 0, m.z); camUp = Mathf.Lerp(camUp, leaping || rescue > 0 ? 1 : 0, Ease.K(5, dt)); camP = dt >= 1 ? to : new Vector3(Mathf.Lerp(camP.x, to.x, Ease.K(6, dt)), 0, Mathf.Lerp(camP.z, to.z, Ease.K(8, dt))); Rig.hfov = 41 + 3 * Mathf.Clamp01(sprint); float s = Mathf.Clamp01((Hud.H - 600) / 290); Rig.Look(camP + new Vector3(0, 6.0f + .5f * camUp, -7.4f), camP + new Vector3(0, .4f + .5f * camUp, Mathf.Lerp(5.6f, 4.4f, s)), Vector3.up);
        }

        // ------------------------------------------------------------------ sound
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0;
            s.Sfx((int)Sfx.Leap, .4f, t => { a += (Synth.Noise() - a) * .25f; return a * Synth.Env(t, .05f, .09f) * .6f + Synth.Slide(t, 380, 900, 9) * Synth.Env(t, .02f, .07f) * .22f; });
            s.Sfx((int)Sfx.Land, .3f, t => { a += (Synth.Noise() - a) * .10f; return Synth.Slide(t, 210, 80, 24) * Mathf.Exp(-t * 17) * .8f + a * Mathf.Exp(-t * 34) * 1.3f; });
            // the ratchet, wound in one go, and a bell at the end
            s.Sfx((int)Sfx.Key, .9f, t => { float o = 0; for (int i = 0; i < 9; i++) { float u = t - i * .026f; if (u > 0) o += (Synth.Sin(u, 1500 + i * 190) * .5f + Synth.Noise() * .5f) * Mathf.Exp(-u * 210); } return o * .5f + (Synth.Bell(t - .23f, 1318.5f, 2.76f, 1.2f, .30f) + .6f * Synth.Bell(t - .23f, 1975.5f, 2.76f, 1, .25f)) * .36f; });
            s.Sfx((int)Sfx.Honk, .5f, t => { float f = 233 + 34 * Mathf.Sin(Mathf.Min(1, t * 6) * 3.1416f); b += f / Synth.RATE; float p = b - Mathf.Floor(b); return ((p < .32f ? 1 : -.47f) * .4f + Mathf.Sin(p * 6.2832f) * .6f) * Synth.Env(t, .03f, .13f) * .45f; });
            s.Sfx((int)Sfx.Quack, .4f, t => { float u = t % .15f, f = 430 - 700 * u; b += f / Synth.RATE; float p = b - Mathf.Floor(b); return (p < .22f ? 1 : -.28f) * Synth.Env(u, .01f, .04f) * (t < .3f ? .42f : 0); });
            s.Sfx((int)Sfx.Croak, .5f, t => { float g = Mathf.Repeat(t * 34, 1); return Synth.Sin(t, 250 + 160 * t) * Mathf.Exp(-g * 4) * Synth.Env(t, .03f, .16f) * .65f + Synth.Sin(t, 510 + 320 * t) * Mathf.Exp(-g * 6) * Synth.Env(t, .03f, .12f) * .25f; });
            s.Sfx((int)Sfx.Bump, .2f, t => (Synth.Sin(t, 620) + .6f * Synth.Sin(t, 1540)) * Mathf.Exp(-t * 40) * .5f + Synth.Noise() * Mathf.Exp(-t * 120) * .3f);
            s.Sfx((int)Sfx.Blocks, .7f, t => { float o = 0; for (int i = 0; i < 7; i++) { float u = t - new[] { 0, .035f, .08f, .15f, .23f, .33f, .46f }[i]; if (u > 0) o += (Synth.Sin(u, 520 + (i * 263 % 500)) + .4f * Synth.Sin(u, 1430 + i * 97)) * Mathf.Exp(-u * 48) * (1 - i * .10f); } return o * .5f; });
            s.Sfx((int)Sfx.Stutter, .6f, t => { float o = 0; for (int i = 0; i < 4; i++) { float u = t - i * .13f; if (u > 0) o += (Synth.Sin(u, 900 - i * 140) * .6f + Synth.Noise() * .5f) * Mathf.Exp(-u * 85); } return o * .55f; });
            s.Sfx((int)Sfx.Tumble, .8f, t => { float o = 0; for (int i = 0; i < 4; i++) { float u = t - i * .15f; if (u > 0) o += Synth.Slide(u, 200 - i * 20, 75, 24) * Mathf.Exp(-u * 18) * (1 - i * .2f); } return o * .7f + Synth.Slide(t, 900, 300, 5) * Synth.Env(t, .02f, .15f) * .2f; });
            s.Sfx((int)Sfx.Plane, 1.3f, t => { a += (Synth.Noise() - a) * (.05f + .12f * Mathf.Sin(Mathf.Min(1, t) * 3.1416f)); float o = 0; for (int i = 0; i < 5; i++) o += Synth.Bell(t - .1f - i * .11f, Synth.Hz(72 + new[] { 0, 4, 7, 12, 16 }[i]), 2, .8f, .25f); return a * Synth.Env(t, .3f, .35f) * 1.2f + o * .15f; });
            s.Sfx((int)Sfx.Out, 1.7f, t => { float o = 0; int[] n = { 76, 72, 67, 64, 60 }; float at = 0; for (int i = 0; i < 5; i++) { float u = t - at; at += .13f + i * .055f; if (u > 0) o += Song.Glass(u, Synth.Hz(n[i]), 1); } return o * .30f; });
            // a music box and a small tin band; the clockwork ticks inside the tune, so it slows down with it
            var m2 = new Song { bpm = 138, bars = 8, gain = .50f }; int[][] ch = { new[] { 48, 60, 64, 67 }, new[] { 45, 57, 60, 64 }, new[] { 41, 57, 60, 65 }, new[] { 43, 55, 59, 65 } }; int[][] tune = { new[] { 84, 79, 76, 79, 84, 86, 88, -1 }, new[] { 86, 84, 81, -1, 84, -1, 81, 79 }, new[] { 81, 77, 81, 84, 89, 88, 86, 84 }, new[] { 86, -1, 83, 86, 91, -1, 89, -1 }, new[] { 88, 84, 79, 84, 88, 91, 88, -1 }, new[] { 84, 81, 88, -1, 86, 84, 81, -1 }, new[] { 81, 84, 89, 88, 86, 84, 81, 77 }, new[] { 79, 83, 86, 83, 84, -1, 79, -1 } };
            for (int q = 0; q < 8; q++) { var k = ch[q % 4]; for (int i = 0; i < 4; i++) { m2.Add(Song.Bass, q * 4 + i, .4f, i % 2 == 0 ? k[0] : k[0] - 5, i % 2 == 0 ? .42f : .32f); foreach (int j in new[] { 1, 2, 3 }) m2.Add(Song.Pluck, q * 4 + i + .5f, .15f, k[j], .13f, .1f); m2.Add(i % 2 == 0 ? (Song.Voice)Song.Kick : Song.Snare, q * 4 + i, .2f, 40, i % 2 == 0 ? .34f : .13f); } for (int i = 0; i < 8; i++) { if (tune[q][i] > 0) { m2.Add(Song.Glass, q * 4 + i * .5f, .4f, tune[q][i], .16f, .25f); m2.Add(Song.Marimba, q * 4 + i * .5f, .2f, tune[q][i] - 12, .13f, .1f); } m2.Add(i % 2 == 0 ? (Song.Voice)Tick : Tock, q * 4 + i * .5f, .1f, 60, .34f); } }
            s.Music(Snd.MUSIC, m2);
        }
        static float Tick(float t, float hz, float len) => (Synth.Sin(t, 2300) * .6f + Synth.Noise() * .5f) * Mathf.Exp(-t * 150);
        static float Tock(float t, float hz, float len) => (Synth.Sin(t, 1550) * .7f + Synth.Noise() * .35f) * Mathf.Exp(-t * 120);

        // ------------------------------------------------------------------ drawing
        static readonly string[] BODY = { "ele", "duck", "frog" }, LEG = { "eleleg", "duckleg", "frogleg" };
        protected override void Draw()
        {
            Gfx.World(Gfx.Hex("#c0a088"), Gfx.Hex("#7a5c4c"), Gfx.Hex("#ffe8b0"), Gfx.Hex("#5a3a50"), Gfx.Hex("#ffdc98"), Gfx.Hex("#ffe2a4"), 24, 60); Gfx.Sun(new Vector3(-.52f, -.72f, .22f), Gfx.Hex("#ffe6b8"), 1.05f, .9f); Gfx.Lamp(Vector3.up * 99, 1, Color.black, 0); cam.backgroundColor = Gfx.Hex("#ffe0a0"); Gfx.One(sphere, Matrix4x4.identity, art.sky, false, false); Room(); foreach (var t in toys) ToyDraw(t);
            foreach (var b in blocks) if (!b.gone) for (int i = 0; i < (b.kind == 1 ? 4 : 5); i++) { var p = Piece(b, i, out var e, out float s); Gfx.Mesh(b.kind == 1 ? "crayon" : "cube", p, Quaternion.Euler(e), Vector3.one * s, Paint(i + b.kind + (int)(b.x * 3))); } foreach (var b in bits) Gfx.Mesh(b.mesh, b.p, Quaternion.Euler(b.e), Vector3.one * b.size * Mathf.Clamp01(b.life * 3), b.c); Mouse(); if (!ended && rescue <= 0) Mark(); HudDraw();
        }

        void ToyDraw(Toy t)
        {
            float x = X(t), y = Hop(t, T) * Halt, run = Halt * (t.off ? Mathf.Max(0, 1 - t.back * .9f) : t.ridden ? (t.wind > 0 ? 1 : .35f * (1 - t.still / STOP)) : 1), low = t.ridden && t.wind * t.full < .9f ? 1 : 0, stut = low > 0 ? Mathf.Sin(T * 55) * 2.2f * (Mathf.Sin(T * 13) > 0 ? 1 : .2f) : 0; float step = T * (t.kind == 0 ? 11 : 14) * (t.ridden ? 1.15f + .2f * sprint : 1) + t.phase, waddle = t.kind == 1 ? Mathf.Sin(step) * 7 * run : t.kind == 0 ? Mathf.Sin(step) * 1.8f * run : 0;
            var q = Quaternion.Euler(t.kind == 2 ? -Mathf.Cos(T * 13 + t.phase * 2) * 7 * run : 0, Mathf.Clamp(t.lean * 3.2f, -22, 22), waddle + stut - Mathf.Clamp(t.lean * .8f, -6, 6)); float sq = t.ridden ? squash * .05f : 0; float born = Ease.Back((T - t.born) * 3); var p = new Vector3(x, y, t.z); int dir = t.phase > 3 ? 1 : -1;
            if (t.fall > 0) { float f = Ease.Back(t.fall); q *= Quaternion.Euler(0, 0, dir * 82 * f); p += new Vector3(-dir * HW[t.kind] * .3f * f, HW[t.kind] * .72f * f, 0); } var size = new Vector3(1 + sq, 1 - sq * 1.4f, 1 + sq) * born; Gfx.Mesh(BODY[t.kind], p, q, size, Color.white, new Vector4(t.ridden ? flash * .18f : 0, 0, 0, 0));
            int legs = t.kind == 0 ? 4 : 2; for (int i = 0; i < legs; i++) { float sx = i % 2 == 0 ? 1 : -1, sz = t.kind == 0 ? (i < 2 ? .62f : -.72f) : t.kind == 1 ? .02f : -.30f, hx = t.kind == 0 ? .56f : t.kind == 1 ? .28f : .62f, hy = t.kind == 0 ? .70f : t.kind == 1 ? .47f : .34f; float sw = (t.kind == 2 ? Mathf.Sin(T * 13 + t.phase * 2) * 30 : Mathf.Sin(step + (i == 0 || i == 3 ? 0 : Mathf.PI)) * 30) * run; if (t.fall >= 1 && i == 0) sw = Mathf.Sin(T * 9) * 34; Gfx.Mesh(LEG[t.kind], p + q * Vector3.Scale(new Vector3(sx * hx, hy, sz), size), q * Quaternion.Euler(sw, sx * (t.kind == 2 ? 12 : 6), 0), Vector3.one * born, Color.white); }
            float ang = t.ridden ? keyAng : t.off ? 300 * t.back / (1 + t.back * t.back * 4) + t.phase * 60 : T * 260 + t.phase * 57; bool aimed = markOn == t; float k = (aimed && markKey ? 1.22f + .08f * Mathf.Sin(T * 22) : 1.05f) * born * (1 + (t.ridden ? flash * .3f : 0)); Gfx.Mesh("key", p + q * new Vector3(0, TOP[t.kind] - .14f, -KEY[t.kind] - .08f), q * Quaternion.Euler(-24, 0, 0) * Quaternion.Euler(0, ang, 0), Vector3.one * k, low > 0 && Mathf.Repeat(T * 6, 1) < .5f ? Red : Color.white, new Vector4(aimed && markKey ? .15f : 0, aimed && markKey ? .5f : t.ridden ? flash : 0, 0, 0));
        }

        void Mouse()
        {
            float u = leaping ? leapT / (AIR * SLOW) : 0, sq = leaping ? -.10f * Mathf.Sin(u * 3.14f) : squash * .09f; var p = m; Quaternion q; if (ended) q = Quaternion.Euler(endT * 520 * Mathf.Clamp01(1.4f - endT), 0, 20); else if (rescue > 0) { q = Quaternion.Euler(8, 0, 12 * Mathf.Sin(T * 5)); Gfx.Mesh("plane", p + Vector3.down * .10f, q, Vector3.one * 1.05f, Color.white); } else if (leaping) q = Quaternion.Euler(Mathf.Lerp(-24, 34, u), Mathf.Clamp((want - m.x) * 20, -30, 30), 0); else { float lean = Mathf.Clamp(on.lean * 1.6f, -14, 14); q = Quaternion.Euler(4 + Mathf.Abs(Mathf.Sin(T * 11)) * 5 + 8 * sprint, 0, -lean); p.y += Mathf.Abs(Mathf.Sin(T * 11)) * .05f; } if (ended) p.y += .1f;
            const float S0 = 1.22f; var size = new Vector3(1 + sq, 1 - sq, 1 + sq) * S0; Gfx.Mesh("mouse", p, q, size, Color.white); for (int s = -1; s <= 1; s += 2) { float up = leaping ? 118 + 14 * Mathf.Sin(T * 26 + s) : flash > 0 ? 150 : 62; Gfx.Mesh("paw", p + q * new Vector3(s * .22f, .46f, .02f) * S0, q * Quaternion.Euler(leaping ? 0 : 42, 0, -s * (180 - up)), Vector3.one * S0, Color.white); }
            // the scarf's end and the tail wave behind
            float wind = leaping ? 1.5f : 1 + sprint * .4f; var at = p + q * new Vector3(.05f, .58f, -.24f) * S0; var r = q; for (int i = 0; i < 4; i++) { r *= Quaternion.Euler(Mathf.Sin(T * 13 * wind - i * 1.1f) * 17 + (i == 0 ? (leaping ? 12 : -18) : 0), Mathf.Sin(T * 8 - i) * 9, 0); Gfx.Mesh("scarf", at, r, Vector3.one * S0, Color.white); at += r * new Vector3(0, 0, -.24f) * S0; }
            at = p + q * new Vector3(0, .12f, -.22f) * S0; r = q * Quaternion.Euler(35, 0, 0); for (int i = 0; i < 6; i++) { r *= Quaternion.Euler(-10, Mathf.Sin(T * 6 - i * .7f) * 20, 0); Gfx.Mesh("tail", at, r, Vector3.one * S0 * (1 - i * .08f), Color.white); at += r * new Vector3(0, 0, -.15f) * S0; }
        }

        /// <summary>The circle where a leap would come down, or comes down now.</summary>
        Toy markOn; bool markKey;
        void Mark()
        {
            float z = leaping ? zEnd : on.z + Reach(on.kind), x = leaping ? m.x : on.x; float kh = leaping ? keyHelp : KeyHelp; var t = Under(x, z, leaping ? help : Help, leaping ? AIR - leapT / SLOW : AIR, out float dx, out float dz); markOn = t; markKey = t != null && Mathf.Abs(dx) < kh * .75f && Mathf.Abs(dz + KEY[t.kind]) < kh * .75f + .1f; float ready = leaping ? 1 : Mathf.Clamp01((sinceLand - .3f) * 5), y = t != null ? TOP[t.kind] + .12f : .10f, beat2 = 1 + .06f * Mathf.Sin(T * 9); var c = markKey ? Gold : t != null ? Gfx.Hex("#fff6c0") : Color.white; if (ready <= 0) return;
            Fx.Flat(new Vector3(x, y, z), Vector3.up, 1.9f * beat2, c.A(.95f * ready), 2, markKey ? .6f : .2f); Fx.Flat(new Vector3(x, y, z), Vector3.up, 1.1f, c.A((t != null ? .55f : .30f) * ready), 1, .25f);
            if (!leaping) for (int i = 1; i < 7; i++) { float u = i / 7f; Fx.Quad(new Vector3(x, Mathf.Lerp(m.y + .5f, y, u) + (on.kind == 2 ? 2.3f : 1.7f) * 4 * u * (1 - u) * .8f, Mathf.Lerp(m.z, z, u)), .13f, c.A(.75f * ready), 1, .2f); }
        }

        void Room()
        {
            float cz = camP.z; rugMat.SetFloat("_Roll", road); floorMat.SetFloat("_Roll", road); wallMat.SetFloat("_Roll", road); Gfx.One(plane, Matrix4x4.TRS(new Vector3(0, 0, cz + 24), Quaternion.identity, new Vector3(4.25f, 1, 34)), rugMat, false); Gfx.One(plane, Matrix4x4.TRS(new Vector3(0, -.08f, cz + 24), Quaternion.identity, new Vector3(16, 1, 34)), floorMat, false);
            for (int s = -1; s <= 1; s += 2) Gfx.One(plane, Matrix4x4.TRS(new Vector3(s * 12.5f, 5, cz + 24), Quaternion.Euler(0, 0, s * 64), new Vector3(9, 1, 34)), wallMat, false, false);
            float from = road + cz - 9; int n0 = Mathf.FloorToInt(from / 5.5f); for (int n = n0; n < n0 + 11; n++) for (int s = -1; s <= 1; s += 2) { uint h = (uint)(n * 73856093 ^ (s + 2) * 19349663); h ^= h >> 13; h *= 1274126177; h ^= h >> 16; float f = (h & 1023) / 1023f; Thing((int)(h >> 10) % 7, new Vector3(s * (5.9f + f * 1.2f), 0, n * 5.5f - road + f * 2), s, (int)(h >> 14 & 1023), f); }
            int b0 = Mathf.FloorToInt(from / 17); for (int n = b0; n < b0 + 4; n++) { float z = n * 17 - road; for (int s = -1; s <= 1; s += 2) Gfx.Mesh("beam", new Vector3(s * 7.4f, 5.2f, z), Quaternion.Euler(0, 0, s * 27), Vector3.one, Color.white, default, false); Gfx.Mesh("beam", new Vector3(0, 9.6f, z), Quaternion.Euler(0, 0, 90), new Vector3(1, 1.1f, 1), Color.white, default, false); var c = Gfx.Hex("#fff0b8"); for (int i = 0; i < 3; i++) Fx.Line(new Vector3(-7.5f, 9.5f, z + 5 + i * 1.7f), new Vector3(2.5f, -.5f, z + 8 + i * 1.7f), 1.0f + .4f * i, c.A(.10f), 0, 1); }
            for (int i = 0; i < 16; i++) { float z = cz + Mathf.Repeat(i * 3.7f - road * .9f, 30) - 2; Fx.Quad(new Vector3(Mathf.Sin(i * 5.1f + T * .3f) * 5, 1.5f + Mathf.Repeat(i * 1.31f + T * .2f, 4.5f), z), .07f, Gfx.Hex("#fff6d0").A(.65f), 0, .8f); }
        }
        void Thing(int kind, Vector3 p, int s, int h, float f)
        {
            switch (kind)
            {
                case 0: case 1: for (int i = 0; i < 5; i++) { float tall = 2.6f + ((h >> i) & 3) * .55f; Gfx.Mesh("book", p + new Vector3(s * .6f, 0, i * .98f - 1.4f), Quaternion.Euler(0, s * -90 + 180, 0) * Quaternion.Euler(0, 0, i == 4 ? 9 : 0), new Vector3(2.7f, tall, 2.6f), Paint(h + i * 5)); } break;
                case 2: for (int i = 0; i < 4; i++) Gfx.Mesh("cushion", p + new Vector3(s * (.7f + .15f * (i % 2)), .50f + i * .72f, .3f * (i % 2)), Quaternion.Euler(i * 3 - 4, i * 27 + h, 4 - i * 3), Vector3.one * (1.55f - .13f * i), Paint(h + i * 2)); break;
                case 3: for (int i = 0; i < 6; i++) { int r = i < 3 ? 0 : i < 5 ? 1 : 2; Gfx.Mesh("cube", p + new Vector3(s * .3f, .6f + r * 1.2f, (i - (r == 0 ? 1 : r == 1 ? 3.5f : 5)) * 1.26f), Quaternion.Euler(0, (h * (i + 3)) % 30 - 15, 0), Vector3.one * 1.2f, Paint(h + i)); } break;
                case 4: Gfx.Mesh("drum", p + new Vector3(s * .5f, 0, 0), Quaternion.Euler(0, h, 0), Vector3.one * 1.6f, Color.white); Gfx.Mesh("ball", p + new Vector3(s * .5f, 2.55f + .0f, 0), Quaternion.Euler(20, h, 10), Vector3.one * 1.2f, Color.white); break;
                case 5: for (int i = 0; i < 5; i++) Gfx.Mesh("crayon", p + new Vector3(s * (.2f + .35f * (i % 2)), 1.75f, i * .85f - 1.7f), Quaternion.Euler(0, i * 40, (i % 3 - 1) * 5), Vector3.one * 2.8f, Paint(h + i)); break;
                default: Gfx.Mesh("ball", p + new Vector3(s * .4f, 1.15f, 0), Quaternion.Euler(h, h * 2, 15), Vector3.one * 1.65f, Color.white); for (int i = 0; i < 3; i++) Gfx.Mesh("book", p + new Vector3(s * 1.0f - .9f, .42f + i * .62f, 3.0f), Quaternion.Euler(0, 90 + i * 9, 0) * Quaternion.Euler(0, 0, -90), new Vector3(1.9f, 2.2f, 2.4f), Paint(h + i * 3)); break;
            }
        }

        /// <summary>A lift at this moment is a leap onto a back.</summary>
        bool LiftNow => (Bot || dragged && finger.held && finger.heldTime > least) && markOn != null && sinceLand > (leaps == 0 ? .25f : .5f);
        void HudDraw()
        {
            float top = Hud.Top + 26; Hud.Text(Score.ToString(), 206, top, 40, Color.white, Ink); if (chain > 1) Hud.Text("x" + chain, 396, top, 27 + 5 * flash, Gold, Ink, 1);
            if (!preview && !ended) { float w = rescue > 0 || leaping ? 0 : on.wind, y = top + 38; bool low = w * on.full < .9f && !leaping && rescue <= 0; if (!leaping && rescue <= 0) { Hud.Box(206, y, 132, 15, 7.5f, Ink.A(.75f), Ink); if (w > .04f) Hud.Box(143 + 63 * w, y, 126 * w, 9, 4.5f, low ? Red : Gold, low ? Red : Gold); } }
            if (!preview && !ended && rescue <= 0 && leaps < 3 && !leaping) { // only what works at this moment
                bool now = LiftNow; Hud.Text(now ? "LIFT NOW!" : Bot || finger.held || !dragged ? "DRAG TO STEER" : "TOUCH AND DRAG", 206, Hud.H - (Hud.H < 700 ? 34 : 64), now ? 31 : 26, now ? Gold : Color.white, Ink); }
            if (Over && !preview) { float k = Ease.Back(Mathf.Clamp01((endT - .3f) * 3)), y = KeyY; if (k > 0) { Hud.Text(leaps + (leaps == 1 ? " LEAP" : " LEAPS"), 206, y + 62, 34 * k, Color.white, Ink); Hud.Text(keys + (keys == 1 ? " KEY WOUND" : " KEYS WOUND"), 206, y + 100, 22 * k, Gold, Ink); } }
        }
    }
}
