using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Zesty Loop looks and sounds like: the ribbon first of all, then the fruit, the pile and a sunny balcony.</summary>
    public sealed partial class ZestyLoop
    {
        static readonly Color Ink = Gfx.Hex("#173a2a");
        // the fork stands a little left; the pile is under the blade and its top never leaves this height: the world sinks instead
        static readonly Vector3 FORK = new(-.42f, 1.75f, 0), PILE = new(.62f, -2.55f, -.25f); const float COIL = .33f, PITCH = .50f, LAYER = .150f, PER = 4.0f, WIDE = .30f;

        // ------------------------------------------------------------------ the ribbon: a curl round a line that sways, its colour fixed to the skin it came from
        struct Dye { public float from; public Color skin, flesh; }
        readonly List<Dye> dyes = new(); const int NODES = 14; readonly Vector2[] sway = new Vector2[NODES], swayV = new Vector2[NODES]; float stretch, stretchV, tip; Vector3 blade; Mesh band; float born;
        struct Fallen { public float len, m, t; public Vector3 top; public float drop; }
        readonly List<Fallen> fallen = new(); struct Layer { public Color c; public float yaw, r, born; public Vector2 o; } readonly List<Layer> pile = new(); float toPile, sink, sinkV;

        static readonly Color Gold = Gfx.Hex("#ffe14a"), Red = Gfx.Hex("#ff5a4a");
        void Dress() { blade = default; glad = 0; cut = 0; missed = -9; dyes.Clear(); fallen.Clear(); pile.Clear(); toPile = 0; stretch = 1; stretchV = 0; tip = 0; sink = sinkV = crumbs = 0; for (int i = 0; i < NODES; i++) sway[i] = swayV[i] = Vector2.zero; }
        void Dressed() { landed = time; dyes.Add(new Dye { from = whole, skin = Gfx.Hex(Now.skin), flesh = Gfx.Hex(Now.flesh) }); }
        Vector3 BladeAt() { float s = change > CHANGE * .5f ? TURNS : at, u = Down(Mathf.Min(s, TURNS)), r = Along(Now.r, u) + .02f, a = BLADE * 6.28318f; return FORK + new Vector3(Mathf.Sin(a) * r, Now.h * (.5f - u), -Mathf.Cos(a) * r); }
        float glad, cut, missed, crumbs;
        void Began() { tip = 0; stretchV -= 2; }
        void Pulling(float add, float dt)
        {
            tip += add; cut = Mathf.Lerp(cut, add > 0 ? 1 : 0, Ease.K(18, dt)); if (add <= 0) return; crumbs += dt * 34; while (crumbs > 1) { crumbs--; var c = DyeAt(whole).skin; Fx.Add(new Fx.P { pos = blade + new Vector3(0, .1f, -.05f), vel = new Vector3(Random.Range(-.3f, 1.5f), Random.Range(.2f, 1.7f), Random.Range(-1.4f, -.2f)), grav = 3.5f, drag = 1.4f, life = Random.Range(.25f, .6f), s0 = Random.Range(.018f, .045f), s1 = .01f, col = Color.Lerp(c, Color.white, .45f), kind = 4, add = .4f, floor = -9999 }); }
        }
        void Cleared(Bump b) { Snd.Play((int)Sfx.Good, .5f, Snd.Step5(mult)); Fx.Ring(blade, Color.white.A(.7f), .15f, .7f, .3f); }
        void Golden(int pay) { glad = .8f; Snd.Play((int)Sfx.Gold, .6f, 1 + .05f * mult); Hud.PopWorld("+" + pay, blade + new Vector3(.95f, -.75f, -.4f), .40f, Gold, Ink, .9f, .7f); Fx.Burst(blade + Vector3.back * .3f, 14, Gold, 3.4f, .15f, .6f, 3, 3); }
        void Snapped(string what, bool had)
        {
            missed = T; if (had) { fallen.Add(new Fallen { len = Mathf.Min(tip, Hang()), m = whole, top = blade }); toPile += Mathf.Min(tip, Hang()); } tip = 0; Snd.Play((int)Sfx.Snap, .8f, had ? 1 : 1.3f); if (had) Rig.Shake(.12f); Fx.Burst(blade, 9, DyeAt(whole).skin, 3.2f, .10f, .5f, 4, 9, .2f);
            Hud.PopHud(what == "bump" ? "BONK!" : had ? "SNAP!" : "PEEL IT!", 206, SayY, 40, snaps > 1 ? Red : Color.white, Ink, 1.0f, 18); if (snaps == 1 && had) Hud.PopHud("THE FIRST ONE IS FREE", 206, SayY + 38, 19, Color.white, Ink, 1.3f, 14);
        }
        static float SayY => Mathf.Max(Hud.H * .20f, Hud.Top + 128);
        void Cleaned(bool ok) { if (!ok) return; glad = 1.3f; Snd.Play((int)Sfx.Clean, .6f, 1 + .04f * mult); if (fruit % 3 == 2) Snd.Play((int)Sfx.Cheer, .5f); Hud.PopHud("CLEAN! x" + mult, 206, SayY, 38, Gold, Ink, 1.1f, 18); Fx.Burst(FORK, 22, Gfx.Hex(Now.skin2), 5, .15f, .7f, 3, 3); }

        void Ribbon(float dt)
        {
            var to = BladeAt() + (on && change <= 0 ? Vector3.zero : new Vector3(.20f, .03f, -.18f)); glad = Mathf.Max(0, glad - dt); Sounds(dt); var was = blade; blade = blade == default ? to : Vector3.Lerp(blade, to, Ease.K(change > 0 ? 9 : 24, dt)); Vector2 jerk = new(blade.x - was.x, blade.z - was.z);
            int n = Mathf.Max(1, Mathf.CeilToInt(dt / .010f)); float h = dt / n; for (int k = 0; k < n; k++)
            {
                // a row of soft weights: each follows the one above it, and is pulled back under the blade
                for (int i = 1; i < NODES; i++) { var up = sway[i - 1]; var down = i < NODES - 1 ? sway[i + 1] : sway[i]; var f = (up - sway[i]) * 130 + (down - sway[i]) * 95 - sway[i] * (14 + 1.2f * i) - swayV[i] * 2.6f; swayV[i] += f * h; } for (int i = 1; i < NODES; i++) sway[i] += swayV[i] * h;
                stretchV += ((attached && on ? 1 : 1.10f) - stretch) * 160 * h - stretchV * 5 * h; stretch += stretchV * h;
            }
            for (int i = 1; i < NODES; i++) sway[i] -= jerk * Mathf.Clamp01(i / 5f); if (on && attached) { float a = time * spin * 6.2832f; swayV[2] += new Vector2(Mathf.Cos(a * 1.0f), Mathf.Sin(a * 1.7f)) * dt * 2.4f; swayV[NODES - 2] += new Vector2(Mathf.Sin(time * 5.1f), Mathf.Cos(time * 4.3f)) * dt * 2.2f; }
            // what does not hang any more lies on the pile
            if (attached) { float hang = Hang(); if (tip > hang) { toPile += tip - hang; tip = hang; } } for (int i = fallen.Count - 1; i >= 0; i--) { var f = fallen[i]; f.t += dt; f.drop += (9 * f.t) * dt; if (f.top.y - f.drop < PILE.y - .1f || f.t > 2) { fallen.RemoveAt(i); continue; } fallen[i] = f; }
            while (toPile > PER) { toPile -= PER; pile.Add(new Layer { c = DyeAt(whole - tip - toPile).skin, yaw = rng.R(0, 360), r = rng.R(.86f, 1.10f), born = T, o = new Vector2(rng.R(-.06f, .06f), rng.R(-.06f, .06f)) }); }
            float want = pile.Count * LAYER; sinkV += ((want - sink) * 30 - sinkV * 9) * dt; sink += sinkV * dt;
        }
        /// <summary>How much ribbon fits between the blade and the pile.</summary>
        float Hang() { float drop = Mathf.Max(.3f, blade.y - PILE.y - .1f); return drop / (PITCH * stretch) * Turn; }
        static readonly float Turn = Mathf.Sqrt(COIL * 6.2832f * COIL * 6.2832f + PITCH * PITCH);
        Dye DyeAt(float m) { for (int i = dyes.Count - 1; i >= 0; i--) if (m >= dyes[i].from) return dyes[i]; return dyes[0]; }

        readonly List<Vector3> v3 = new(), nn = new(); readonly List<Color> cc = new(); readonly List<Vector4> uv = new(); readonly List<int> tri = new();
        /// <summary>One stretch of curl from its top: len of it, whose first centimetre is skin number m.</summary>
        void Curl(Vector3 top, float len, float m, float thin, float y0, float loose)
        {
            const float STEP = .085f; int n = Mathf.Clamp(Mathf.CeilToInt(len / STEP), 2, 260); float step = len / n; int start = v3.Count; Vector3 P(float a) { float t = a / Turn, ph = (m - a) / Turn * 6.28318f, grow = loose > 0 ? 1 : Mathf.SmoothStep(0, 1, a / 1.5f), rad = COIL * grow * (1 + .10f * Mathf.Sin(t * 1.9f + time)); float f = Mathf.Clamp(t * PITCH * stretch / 5.2f * (NODES - 1), 0, NODES - 1.01f); int j = (int)f; var s = Vector2.Lerp(sway[j], sway[j + 1], f - j); float toward = Mathf.SmoothStep(0, 1, t * PITCH / 1.3f); var o = top + new Vector3(Mathf.Sin(ph) * rad + s.x + (PILE.x + .36f - top.x) * toward, -t * PITCH * stretch + y0, -Mathf.Cos(ph) * rad + s.y + (PILE.z - top.z) * toward); if (loose > 0) o.y = Mathf.Max(o.y, PILE.y + .02f + .04f * Mathf.Sin(ph * .5f)); return o; }
            for (int i = 0; i <= n; i++)
            {
                float a = i * step; var p = P(a); var d = (P(a + .03f) - P(a - .03f)).normalized; float ph = (m - a) / Turn * 6.28318f; var outw = new Vector3(Mathf.Sin(ph), .18f, -Mathf.Cos(ph)); if (a < 1.5f && loose <= 0) outw = Vector3.Slerp(new Vector3(.7f, .1f, -.7f), outw, a / 1.5f); outw = (outw - d * Vector3.Dot(outw, d)).normalized; var side = Vector3.Cross(d, outw).normalized; if (side.y < 0) side = -side;
                float w = WIDE * .5f * (1 + .10f * Mathf.Sin((m - a) * 5.3f)); if (a < .55f) w *= Mathf.Lerp(thin, 1, Mathf.SmoothStep(0, 1, a / .55f)); float left = len - a; if (left < .35f && tip < Hang() - .01f || left < .35f && loose > 0) w *= Mathf.Sqrt(Mathf.Clamp01(left / .35f)) * .9f + .1f; var dye = DyeAt(m - a); for (int k = -1; k <= 1; k++) { v3.Add(p + side * (w * k) - outw * (.030f * k * k)); nn.Add((outw + side * (k * .35f)).normalized); cc.Add(dye.skin); uv.Add(new Vector4(k * .5f + .5f, m - a, 0, 0)); }
                if (i > 0) for (int k = 0; k < 2; k++) { int o = start + (i - 1) * 3 + k; tri.Add(o); tri.Add(o + 1); tri.Add(o + 3); tri.Add(o + 1); tri.Add(o + 4); tri.Add(o + 3); }
            }
        }

        // ------------------------------------------------------------------ sound
        bool loop;
        void Sounds(float dt) { if (!loop && Snd.ready && !Snd.muted) { loop = true; Snd.StartLoop(PEEL); } if (loop) Snd.Loop(PEEL, ended ? 0 : .34f * cut, .82f + .085f * mult + .10f * at / TURNS); }
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0, c = 0;
            s.Sfx((int)Sfx.Lift, .12f, t => { a += (Synth.Noise() - a) * .5f; return a * Synth.Env(t, .008f, .025f) * .4f + Synth.Slide(t, 500, 900, 30) * Synth.Env(t, .008f, .03f) * .18f; });
            s.Sfx((int)Sfx.Good, .4f, t => (Synth.Bell(t, 659.3f, 2.0f, .9f, .10f) + .35f * Synth.Sin(t, 1318.5f) * Mathf.Exp(-t * 26)) * .45f);
            s.Sfx((int)Sfx.Gold, 1.0f, t => (Synth.Bell(t, 1174.7f, 2.76f, 1.4f, .30f) + .7f * Synth.Bell(t - .06f, 1760, 2.76f, 1.2f, .28f) + .4f * Synth.Bell(t - .12f, 2349, 2.76f, .8f, .26f)) * .30f);
            // a rubber band that lets go
            s.Sfx((int)Sfx.Snap, .6f, t => { float f = 170 + 330 * Mathf.Exp(-t * 9) + 16 * Mathf.Sin(t * 75); b += f / Synth.RATE; float p = b - Mathf.Floor(b); return (Mathf.Sin(p * 6.2832f) + .5f * Mathf.Sin(p * 12.566f) + .25f * Mathf.Sin(p * 25.13f)) * Mathf.Exp(-t * 8.5f) * .5f + Synth.Noise() * Mathf.Exp(-t * 160) * .7f; });
            s.Sfx((int)Sfx.Bump, .35f, t => (Synth.Slide(t, 420, 190, 30) + .5f * Synth.Sin(t, 811)) * Mathf.Exp(-t * 20) * .7f + Synth.Noise() * Mathf.Exp(-t * 90) * .4f);
            s.Sfx((int)Sfx.Clean, 1.3f, t => { float o = 0; for (int i = 0; i < 4; i++) { float u = t - i * .055f; if (u > 0) o += Song.Pluck(u * .7f, Synth.Hz(67 + new[] { 0, 4, 7, 12 }[i]), 1) + .5f * Synth.Bell(u, Synth.Hz(79 + new[] { 0, 4, 7, 12 }[i]), 2, .8f, .3f); } return o * .24f; });
            s.Sfx((int)Sfx.Land, .3f, t => { a += (Synth.Noise() - a) * .12f; return Synth.Slide(t, 230, 90, 26) * Mathf.Exp(-t * 17) * .8f + a * Mathf.Exp(-t * 40) * 1.2f; });
            s.Sfx((int)Sfx.Out, 1.5f, t => { float o = 0; int[] n = { 67, 64, 60, 55 }; for (int i = 0; i < 4; i++) { float u = t - i * .17f; if (u > 0) o += Song.Pluck(u * .6f, Synth.Hz(n[i]), 1); } return o * .42f; });
            s.Sfx((int)Sfx.Warn, .09f, t => Synth.Sin(t, 1250) * Synth.Env(t, .004f, .02f) * .4f);
            s.Sfx((int)Sfx.Cheer, .7f, t => { float o = 0; for (int i = 0; i < 3; i++) { float u = t - i * .15f; if (u > 0) o += Synth.Slide(u, 700 + i * 130, 1150 + i * 160, 18) * Synth.Env(u, .015f, .05f); } return o * .4f; });
            // the blade in the skin: crisp noise that crackles, without a seam
            var peel = new Song { bpm = 120, bars = 1, gain = 1f }; peel.Add((t, hz, len) => { float n = Synth.Noise(); a += (n - a) * .62f; c += (a - c) * .16f; float crack = Synth.Noise() > .986f ? 1.6f : 0; b = b * .55f + crack; return ((a - c) * (.75f + .25f * Synth.Sin(t, 24)) + b * .30f) * Mathf.Min(1, t / .4f); }, 0, 4, 60, .8f, .4f); s.Music(PEEL, peel);
            // a morning tune for a small guitar, brushes and a whistle, in G
            var m = new Song { bpm = 116, bars = 8, gain = .46f }; int[][] ch = { new[] { 55, 62, 67, 71 }, new[] { 52, 59, 64, 67 }, new[] { 48, 55, 64, 67 }, new[] { 50, 57, 62, 66 } }; int[][] tune = { new[] { 83, -1, 79, -1, 81, 83, -1, 86 }, new[] { 83, -1, 79, 76, -1, -1, 74, 76 }, new[] { 79, -1, 76, -1, 79, 81, -1, 84 }, new[] { 81, -1, -1, 78, -1, -1, -1, -1 }, new[] { 83, -1, 86, -1, 88, 86, -1, 83 }, new[] { 79, -1, 83, 81, -1, 79, 76, -1 }, new[] { 84, -1, 83, -1, 81, 79, -1, 76 }, new[] { 78, -1, 81, 79, -1, -1, -1, -1 } };
            for (int q = 0; q < 8; q++)
            {
                var k = ch[q % 4]; m.Add(Song.Bass, q * 4, .8f, k[0] - 12, .40f); m.Add(Song.Bass, q * 4 + 2, .8f, k[1] - 12, .32f); foreach (float o in new[] { .5f, 1, 1.5f, 2.5f, 3, 3.5f }) for (int i = 0; i < 4; i++) m.Add(Song.Pluck, q * 4 + o + i * .02f, .16f, k[i] + 12 * (i < 2 ? 1 : 0), (o % 1 == 0 ? .14f : .09f), .10f); for (int i = 0; i < 8; i++) { if (tune[q][i] > 0) { m.Add(Song.Lead, q * 4 + i * .5f, .42f, tune[q][i], .075f, .1f); m.Add(Song.Marimba, q * 4 + i * .5f, .3f, tune[q][i], .16f, .2f); } m.Add(Song.Shaker, q * 4 + i * .5f, .1f, 60, i % 2 == 0 ? .10f : .20f); } m.Add(Song.Kick, q * 4, .2f, 40, .32f); m.Add(Song.Kick, q * 4 + 2, .2f, 40, .26f); m.Add(Song.Snap, q * 4 + 1, .1f, 60, .22f); m.Add(Song.Snap, q * 4 + 3, .1f, 60, .22f);
            }
            s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ drawing
        readonly Dictionary<int, Mesh> bodies = new(); Material skinMat, bandMat, tileMat; Mesh quad, sphere;
        protected override void Build()
        {
            row = new Texture2D(CELLS, 1, TextureFormat.RGBA32, false, true) { filterMode = FilterMode.Bilinear, wrapMode = TextureWrapMode.Clamp }; band = new Mesh { name = "band" }; band.MarkDynamic(); art.extra.SetFloat("_Mode", 0); skinMat = new Material(art.extra); skinMat.SetTexture("_Row", row); bandMat = new Material(art.extra); bandMat.SetFloat("_Mode", 1); tileMat = new Material(art.extra); tileMat.SetFloat("_Mode", 2);
            sphere = Shapes.Sphere(24, 16); quad = new Mesh { name = "quad", vertices = new Vector3[] { new(-.5f, -.5f, 0), new(-.5f, .5f, 0), new(.5f, .5f, 0), new(.5f, -.5f, 0) }, normals = new[] { Vector3.back, Vector3.back, Vector3.back, Vector3.back }, triangles = new[] { 0, 1, 2, 0, 2, 3 } }; quad.colors = new[] { Color.white, Color.white, Color.white, Color.white }; quad.SetUVs(0, new List<Vector4> { default, default, default, default });
        }
        Mesh Body(int k)
        {
            if (bodies.TryGetValue(k, out var m)) return m; const int A = 72, U = 44; var v = new List<Vector3>(); var n = new List<Vector3>(); var c = new List<Color>(); var u4 = new List<Vector4>(); var t = new List<int>(); var kd = KINDS[k];
            for (int y = 0; y <= U; y++) for (int x = 0; x <= A; x++) { float u = .5f - .5f * Mathf.Cos(y * Mathf.PI / U), f = x / (float)A, th = -f * 6.28318f, r = Along(kd.r, u), e = .012f, sl = (Along(kd.r, u + e) - Along(kd.r, u - e)) / (2 * e * kd.h), rib = kd.look == 5 ? .96f + .06f * Mathf.Abs(Mathf.Sin(f * 6.28318f * 5)) : 1, dent = kd.look is 1 or 5 && u < .5f ? .22f * Mathf.Exp(-r * r * 9) : 0; v.Add(new Vector3(Mathf.Sin(th) * r * rib, kd.h * (.5f - u) - dent, -Mathf.Cos(th) * r * rib)); var no = new Vector3(Mathf.Sin(th), sl, -Mathf.Cos(th)); if (y == 0) no = Vector3.up; if (y == U) no = Vector3.down; n.Add(no.normalized); c.Add(Color.white); u4.Add(new Vector4(f, u, 0, 0)); }
            for (int y = 0; y < U; y++) for (int x = 0; x < A; x++) { int o = y * (A + 1) + x; t.Add(o); t.Add(o + A + 1); t.Add(o + 1); t.Add(o + 1); t.Add(o + A + 1); t.Add(o + A + 2); } m = new Mesh { name = "fruit" + k }; m.SetVertices(v); m.SetNormals(n); m.SetColors(c); m.SetUVs(0, u4); m.SetTriangles(t, 0); return bodies[k] = m;
        }
        void SetCamera(float dt) { Rig.hfov = 27; if (preview) { Rig.Look(new Vector3(.1f, 1.3f, -9.4f), new Vector3(.1f, .75f, 0), Vector3.up); return; } float asp = Mathf.Min(cam.aspect, .72f), hud = (Hud.Top + 92) / Hud.H, near = Mathf.Max(10.6f, 6.5f / (1 - hud) * asp / .48f), tall = .48f * near / asp, y = Mathf.Max(.45f, 3.45f - tall * (.5f - hud)); Rig.Look(new Vector3(0, y + .85f, -near), new Vector3(0, y, 0), Vector3.up); }

        protected override void Draw()
        {
            Gfx.World(Gfx.Hex("#86b4d0"), Gfx.Hex("#6c8a62"), Gfx.Hex("#fff6d8"), Gfx.Hex("#3a5a6a"), Gfx.Hex("#a8d8ea"), Gfx.Hex("#8fcdea"), 20, 66); Gfx.Sun(new Vector3(-.48f, -.62f, .34f), Gfx.Hex("#fff0cc"), 1.12f, .85f); Gfx.Lamp(Vector3.up * 99, 1, Color.black, 0); cam.backgroundColor = Gfx.Hex("#a8dff0"); Gfx.One(sphere, Matrix4x4.identity, art.sky, false, false); float ground = PILE.y - .22f - sink; Balcony(ground);
            // the fruit comes down on the fork, and hops off when it is done
            if (rowDirty) { rowDirty = false; row.LoadRawTextureData(peeled); row.Apply(false); } var k = Now; int body = Mathf.Min(fruit != level && change > 0 ? level : fruit, FRUITS - 1); k = KINDS[body]; skinMat.SetColor("_Skin", Gfx.Hex(k.skin)); skinMat.SetColor("_Skin2", Gfx.Hex(k.skin2)); skinMat.SetColor("_Flesh", Gfx.Hex(k.flesh)); skinMat.SetFloat("_Look", k.look);
            float c1 = change > 0 ? 1 - change / CHANGE : 1, turn = BLADE + at; var off = Vector3.zero; float sq = 1; if (c1 < .5f) { float u = c1 * 2; turn += u * u * 2.2f; off = new Vector3(-u * u * 4.2f, 2.6f * u * (1.15f - u) + 1.2f * u * u, 0); } else if (c1 < 1) { float u = (c1 - .5f) * 2; off = Vector3.up * (4.6f * (1 - u * u)); } var pos = FORK + off; float a0 = sinceLand; if (a0 < .5f && c1 >= 1) sq = 1 - .13f * Mathf.Exp(-a0 * 9) * Mathf.Cos(a0 * 30);
            var q = Quaternion.Euler(0, -turn * 360, 0); var m = Matrix4x4.TRS(pos, q, new Vector3(1 / Mathf.Sqrt(sq), sq, 1 / Mathf.Sqrt(sq))); Gfx.One(Body(body), m, skinMat); Stem(k, body, m);
            foreach (var b in bumps) { if (level != body) continue; float s = (b.a + b.b) / 2, u = Down(s), th = (turn - s) * 6.28318f, r = Along(k.r, u), sl = (Along(k.r, u + .01f) - Along(k.r, u - .01f)) / (.02f * k.h), len = (b.b - b.a) * 6.2832f * r * 1.12f; var o = new Vector3(Mathf.Sin(th), sl, -Mathf.Cos(th)).normalized; var at0 = pos + new Vector3(Mathf.Sin(th) * r, k.h * (.5f - u), -Mathf.Cos(th) * r) + o * .01f; string n = b.kind == 0 ? "leaf" : b.kind == 1 ? "knot" : "worm"; float hit = b.hit ? Mathf.Exp(-(T - missed) * 5) * Mathf.Sin((T - missed) * 40) * 12 : 0, tall = Mathf.Clamp(len * .8f, .55f, .9f); Gfx.Mesh(n, at0, Quaternion.LookRotation(o, Vector3.up) * Quaternion.Euler(0, 180, 0) * Quaternion.Euler(0, 180, hit + Mathf.Sin(T * 2 + b.a * 9) * 2), new Vector3(len, tall, tall), Color.white); if (b.kind == 2 && !b.hit && Mathf.Cos(th) > .1f) { float z = Mathf.Repeat(T * .7f + b.a, 1); Hud.World("z", at0 + new Vector3(.15f + z * .15f, .22f + z * .35f, -.25f), .10f + .08f * z, Color.white.A(Mathf.Sin(z * 3.1416f)), Ink.A(.6f * Mathf.Sin(z * 3.1416f))); } }
            Gfx.Mesh("crown", FORK + Vector3.down * 1.10f, q, Vector3.one, Color.white); Gfx.Mesh("pole", FORK + Vector3.down * 1.36f, Quaternion.identity, new Vector3(1, Mathf.Max(.1f, FORK.y - 1.36f - ground), 1), Color.white); Gfx.Mesh("foot", new Vector3(FORK.x, ground, FORK.z), Quaternion.identity, Vector3.one, Color.white);

            v3.Clear(); nn.Clear(); cc.Clear(); uv.Clear(); tri.Clear(); float hang = Hang(), warn = attached && !on && change <= 0 ? lifted / Thread : 0; if (attached) Curl(blade, Mathf.Min(tip, hang), whole, 1 - .93f * Mathf.Sqrt(Mathf.Clamp01(warn)), 0, 0); foreach (var f in fallen) Curl(f.top, f.len, f.m, .1f, -f.drop, 1);
            band.Clear(); if (v3.Count > 0) { band.SetVertices(v3); band.SetNormals(nn); band.SetColors(cc); band.SetUVs(0, uv); band.SetTriangles(tri, 0); band.bounds = new Bounds(Vector3.zero, Vector3.one * 999); Gfx.One(band, Matrix4x4.identity, bandMat); }
            // the peeler, with a ring that closes while the thread gets thin
            float shake = on ? .012f * Mathf.Sin(T * 60) : 0, slope = (Along(k.r, Down(at) + .02f) - Along(k.r, Down(at) - .02f)) / (.04f * k.h); Gfx.Mesh("peeler", blade + new Vector3(shake, shake, 0), Quaternion.Euler(0, 0, Mathf.Clamp(Mathf.Atan(slope) * 57.3f * .7f, -40, 40)) * Quaternion.Euler(0, bounce > 0 ? -30 * Mathf.Clamp01((bounce - BOUNCE + .32f) / .32f) : on ? 0 : -12, 0), Vector3.one * .92f, Color.white, new Vector4(0, warn > .5f ? .3f : 0, 0, 0)); if (warn > .05f) Fx.Quad(blade + new Vector3(.05f, 0, -.7f), .22f + .55f * (1 - warn), Color.Lerp(Color.white, Red, warn).A(.9f), 2, .3f);
            Pile(ground); HudDraw();
        }
        float landed; float sinceLand => change > 0 ? 9 : Mathf.Max(0, time - landed - CHANGE * .5f);
        void Stem(Kind k, int body, Matrix4x4 m)
        {
            float top = k.h * .5f - (k.look is 1 or 5 ? .20f : .01f); Vector3 p = m.MultiplyPoint3x4(new Vector3(0, top, 0)); var q = m.rotation; if (k.look == 5) { Gfx.Mesh("cap", p, q, Vector3.one * 1.1f, Color.white); return; } if (k.name == "AUBERGINE") { Gfx.Mesh("cap", p - Vector3.up * .06f, q, Vector3.one * 1.35f, Color.white); return; } Gfx.Mesh("stem", p, q, Vector3.one * (body is 2 or 4 ? 1.25f : .6f), Color.white); if (body is not 3) Gfx.Mesh("sprig", p, q * Quaternion.Euler(0, 40, 0), Vector3.one * (body is 2 or 4 ? 1.1f : .85f), Color.white);
        }

        /// <summary>The bowl, the striped tower that grows out of it, and the hedgehog on top who never gets lower on the glass.</summary>
        void Pile(float ground)
        {
            float bx = PILE.x + .06f; Gfx.Mesh("bowl", new Vector3(bx, ground, PILE.z), Quaternion.identity, Vector3.one, Color.white); for (int i = Mathf.Max(0, pile.Count - 27); i < pile.Count; i++) { var l = pile[i]; float y = PILE.y + i * LAYER - sink, grow = Ease.Back(Mathf.Clamp01((T - l.born) * 5)), wob = Mathf.Sin(T * 2.2f + i * .16f) * .010f * Mathf.Max(0, 14 - (pile.Count - i)) * .3f; Gfx.Mesh("coil", new Vector3(bx + l.o.x + wob, y, PILE.z + l.o.y), Quaternion.Euler(0, l.yaw, 0), new Vector3(l.r, 1.1f, l.r) * grow, l.c, default, i > pile.Count - 9); }
            float ytop = PILE.y + pile.Count * LAYER - sink - (pile.Count == 0 ? .06f : .10f), hop = glad > 0 ? Mathf.Abs(Mathf.Sin(T * 13)) * .20f * Mathf.Min(1, glad * 2) : 0, sad = T - missed < .8f && snaps > 1 ? 1 : 0; Vector3 p = new(bx - .10f, ytop + hop, PILE.z - .18f); float yaw = 168 + Mathf.Sin(T * .8f) * 10, roll = Mathf.Sin(T * 2.2f) * 3;
            if (ended && why == "all" && !preview) { float u = Mathf.Clamp01(endT / 1.7f); float a = u * 26; p += new Vector3(Mathf.Sin(a) * 1.0f, Mathf.Abs(Mathf.Sin(endT * 6)) * .15f, -Mathf.Abs(Mathf.Cos(a)) * .5f - .4f); yaw += a * 20; roll = 18; } var q = Quaternion.Euler(0, yaw, roll); const float S0 = .82f; Gfx.Mesh("hog", p, q, new Vector3(S0, S0 * (1 - .06f * sad + .03f * Mathf.Sin(T * 4)), S0), Color.white); bool up = glad > 0 || ended && why == "all"; Gfx.Mesh(up ? "glad" : "eyes", p + q * new Vector3(0, .735f, .455f) * S0, q * Quaternion.Euler(-14, 0, 0), new Vector3(S0, S0 * (Mathf.Repeat(T * .29f, 1) < .03f ? .15f : 1), S0), Color.white);
            for (int s = -1; s <= 1; s += 2) Gfx.Mesh("arm", p + q * new Vector3(s * .30f, .42f, .22f) * S0, q * Quaternion.Euler(sad > 0 ? -40 : 0, 0, -s * (up ? 24 + 16 * Mathf.Sin(T * 24 + s) : sad > 0 ? -8 : 120)), Vector3.one * S0, Color.white);
        }

        void Balcony(float ground)
        {
            Gfx.Mesh("table", new Vector3(0, ground, .55f), Quaternion.identity, Vector3.one, Color.white); float g = ground - 1.2f; tileMat.SetFloat("_Y", g); Gfx.One(quad, Matrix4x4.TRS(new Vector3(0, g - 1.2f, 4.6f), Quaternion.identity, new Vector3(24, 10, 1)), tileMat, false); string[] pots = { "tomato", "basil", "flower", "rosemary", "basil", "flower", "tomato" }; for (int i = 0; i < 7; i++) Gfx.Mesh(pots[i], new Vector3((i - 3) * 1.32f + .35f, g + 3.88f, 4.2f), Quaternion.Euler(0, i * 50, Mathf.Sin(T * 1.4f + i) * 1.2f), Vector3.one * (1.15f + .12f * (i % 3)), Color.white);
            Gfx.Mesh("flower", new Vector3(-2.05f, ground, .9f), Quaternion.identity, Vector3.one * .95f, Color.white); Gfx.Mesh("basil", new Vector3(2.35f, ground, 1.35f), Quaternion.identity, Vector3.one * .9f, Color.white);
            string[] wall = { "#ffe2b8", "#ffd0c0", "#fff4dc", "#d8ecd8", "#ffe9a8" }; for (int i = 0; i < 11; i++) { float x = (i - 5) * 3.1f + Mathf.Sin(i * 4.1f) * .8f, z = 22 + 5 * (i % 3), y = 1.0f - sink * .62f - 1.6f * ((i * 7) % 3) + z * .05f; Gfx.Mesh("house", new Vector3(x, y - 1.8f, z), Quaternion.Euler(0, (i * 37 % 40) - 20, 0), Vector3.one * 1.45f, Gfx.Hex(wall[i % 5]), default, false); } for (int i = 0; i < 5; i++) Gfx.Mesh("hill", new Vector3((i - 2) * 13, 1.5f - sink * .40f + (i % 2) * 1.6f, 46), Quaternion.identity, new Vector3(4, 4.4f, 3), Gfx.Hex(i % 2 == 0 ? "#7fc48a" : "#a0d488"), default, false);
            for (int i = 0; i < 4; i++) { float x = Mathf.Repeat(T * (.8f + .2f * i) + i * 7, 26) - 13; var p = new Vector3(x, 8.5f - sink * .25f + i * 1.3f + Mathf.Sin(T + i) * .4f, 24); float f = Mathf.Sin(T * 9 + i * 2); Gfx.Mesh("bird", p, Quaternion.Euler(-20, 20, 0), new Vector3(1.2f, 1.2f + f, 1.2f), Color.white, default, false); }
        }

        void HudDraw()
        {
            float top = Hud.Top + 26; Hud.Text(Score.ToString(), 206, top, 40, Color.white, Ink); if (mult > 1) Hud.Text("x" + mult, 394, top, 26 + 5 * Mathf.Clamp01(glad), Gold, Ink, 1);
            // three slices of lemon, close to the glass
            if (!preview) { float z = 3, w = 2 * z * Mathf.Tan(cam.fieldOfView * .5f * Mathf.Deg2Rad) * cam.aspect / 412; for (int i = 0; i < SLICES; i++) { bool left = i < slices; float hurt = !left && i == slices && T - missed < .7f ? (T - missed) / .7f : left ? 0 : 1; if (hurt >= 1) hurt = 1; var o = cam.transform.position + cam.transform.forward * z + cam.transform.right * ((206 - 206 + (i - 1) * 40) * w) + cam.transform.up * ((Hud.H / 2 - top - 42 - (hurt < 1 ? hurt * hurt * 60 : 0)) * w); if (left || hurt < 1) Gfx.Mesh("slice", o, cam.transform.rotation * Quaternion.Euler(0, 180, i * 30 + hurt * 200), Vector3.one * 32 * w, Color.white, new Vector4(0, .25f, 0, 0), false); else Hud.Box(206 + (i - 1) * 40, top + 42, 16, 16, 8, Ink.A(.25f), Color.white.A(.35f)); } }
            if (!preview && !ended && fruit == 0) Hud.Text("HOLD TO PEEL", 206, Hud.H - (Hud.H < 700 ? 26 : 60), 25, Color.white, Ink); else if (!preview && !ended && fruit == 1 && at < 2.7f) Hud.Text("LIFT OVER THE BUMPS", 206, Hud.H - (Hud.H < 700 ? 26 : 60), 23, Color.white, Ink);
            if (Over && !preview) { float k = Ease.Back(Mathf.Clamp01((endT - .3f) * 3)), y = Mathf.Max(Hud.H * .22f, Hud.Top + 110); if (k > 0) { Hud.Text(why == "all" ? "ALL TEN PEELED!" : "OUT OF SLICES!", 206, y, 34 * k, Color.white, Ink); Hud.Text("LONGEST RIBBON " + (longest / 100f).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + " m", 206, y + 42, 22 * k, Gold, Ink); } }
        }
    }
}
