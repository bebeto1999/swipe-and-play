using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>What Clean and Shine looks and sounds like: a product photo. One dirty thing on seamless yellow under two light tubes; at the end it shines.</summary>
    public sealed partial class CleanShine
    {
        // ------------------------------------------------------------------ sounds
        /// <summary>1 to 4 the tools rubbing: hose, sponge, brush, cloth. 5 a part's dirt is off. 6 a part shines: a glass bell. 7 a thing is done. 8 another tool. 9 the wrong tool. 10 the bucket gurgles. 11 the bucket is empty. 12 the next thing comes. 13 all in a row.</summary>
        enum Sfx { Hose = 1, Sponge, Brush, Cloth, Off, Bell, Done, Tool, Wrong, Gurgle, Dry, Come, End }
        static IEnumerable<float[]> Round(float secs, System.Func<float, float> f)
        {
            const int R = Synth.RATE; int n = (int)(secs * R), m = R / 5; var d = new float[n + m]; for (int i = 0; i < d.Length; i++) { d[i] = f(i / (float)R); if ((i & 1023) == 1023 && Synth.Late) yield return null; } var o = new float[n]; System.Array.Copy(d, o, n); for (int i = 0; i < m; i++) { float k = i / (float)m; o[i] = d[i] * Mathf.Sqrt(k) + d[n + i] * Mathf.Sqrt(1 - k); } yield return o;
        }
        protected override void DefineSounds(Synth s)
        {
            float Glass(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .42f * Synth.Sin(t, hz * 2.76f) * Mathf.Exp(-t * 7) + .22f * Synth.Sin(t, hz * 5.4f) * Mathf.Exp(-t * 17)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 700); float Blub(float t, float hz) => t < 0 ? 0 : Synth.Slide(t, hz, hz * 1.9f, 20) * Mathf.Exp(-t * 24) * Mathf.Min(1, t * 200);
            { float a = 0, b = 0; s.Loop((int)Sfx.Hose, Round(2.2f, t => { a += (Synth.Noise() - a) * .55f; b += (a - b) * .14f; return (a - b) * .5f * (.9f + .1f * Mathf.Sin(t * 31)); })); } { float a = 0, b = 0; s.Loop((int)Sfx.Sponge, Round(2, t => { a += (Synth.Noise() - a) * .16f; b += (a - b) * .03f; float w = Mathf.Max(0, Mathf.Sin(t * 19)) * (.6f + .4f * Mathf.Sin(t * 7.3f)); return (a - b) * (.4f + w) * .9f; })); }
            { float a = 0; s.Loop((int)Sfx.Brush, Round(2, t => { float n = Synth.Noise(), h = n - a; a = n; float w = Mathf.Pow(Mathf.Abs(Mathf.Sin(t * 23)), .6f); return h * w * .30f; })); } { float a = 0; s.Loop((int)Sfx.Cloth, Round(2, t => { a += (Synth.Noise() - a) * .10f; float q = 940 + 130 * Mathf.Sin(t * 12.6f); return a * .55f + Synth.Sin(t, q) * .035f * Mathf.Max(0, Mathf.Sin(t * 12.6f + 1)); })); }
            s.Sfx((int)Sfx.Off, .6f, t => (Glass(t, Synth.Hz(67), .16f) + Glass(t - .06f, Synth.Hz(71), .2f)) * .34f + Blub(t, 320) * .3f); s.Sfx((int)Sfx.Bell, 1.3f, t => Glass(t, Synth.Hz(79), .5f) * .42f); s.Sfx((int)Sfx.Done, 2.4f, t => { float o = 0; int[] k = { 67, 71, 74, 79, 83, 86 }; for (int i = 0; i < 6; i++) o += Glass(t - i * .035f, Synth.Hz(k[i]), .9f); return o * .20f; });
            s.Sfx((int)Sfx.Tool, .16f, t => (Synth.Sin(t, 520) * Mathf.Exp(-t * 60) + Synth.Noise() * Mathf.Exp(-t * 170) * .3f) * .6f); s.Sfx((int)Sfx.Wrong, .22f, t => Synth.Slide(t, 190, 140, 14) * Mathf.Exp(-t * 17) * .55f); s.Sfx((int)Sfx.Gurgle, .5f, t => (Blub(t, 170) + Blub(t - .13f, 220) + Blub(t - .23f, 150) + Blub(t - .37f, 250)) * .55f); { float a = 0; s.Sfx((int)Sfx.Dry, 1.5f, t => { a += (Synth.Noise() - a) * .3f; return a * .8f * Mathf.Min(1, t * 9) * Mathf.Exp(-t * 2.6f) + (Blub(t - .2f, 130) + Blub(t - .45f, 110)) * .4f; }); }
            { float a = 0; s.Sfx((int)Sfx.Come, .5f, t => { a += (Synth.Noise() - a) * .1f; return a * .9f * Mathf.Sin(Mathf.Clamp01(t / .45f) * Mathf.PI) + (t > .36f ? Synth.Sin(t - .36f, 120) * Mathf.Exp(-(t - .36f) * 40) * .4f : 0); }); } s.Sfx((int)Sfx.End, 3, t => { float o = 0; int[] k = { 67, 74, 79, 83, 86, 91 }; for (int i = 0; i < 6; i++) o += Glass(t - i * .13f, Synth.Hz(k[i]), 1); return o * .22f; });
            // 84 beats, G major: a soft electric piano, a bass, brushes
            Song.Voice ep = (t, hz, len) => (Synth.Sin(t, hz) + .30f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 5) + .10f * Synth.Sin(t, hz * 7) * Mathf.Exp(-t * 22)) * Mathf.Exp(-t * 1.7f) * Mathf.Min(1, t * 300); var m = new Song { bpm = 84, bars = 8, gain = .42f }; int[] root = { 43, 40, 36, 38, 43, 47, 36, 38 }; int[][] ch = { new[] { 59, 62, 66, 69 }, new[] { 59, 62, 67, 71 }, new[] { 60, 64, 67, 71 }, new[] { 60, 62, 66, 69 } };
            for (int q = 0; q < 8; q++) { float o = q * 4; m.Add(Song.Bass, o, 1.6f, root[q], .24f, .5f); m.Add(Song.Bass, o + 2.5f, 1, root[q] + 7, .15f, .5f); var c = ch[q == 5 ? 1 : q % 4]; foreach (int k in c) { m.Add(ep, o, 1.8f, k, .085f, 1); m.Add(ep, o + 2.5f, 1.2f, k, .06f, .8f); } for (int e = 0; e < 8; e++) m.Add(Song.Shaker, o + e * .5f + (e % 2 == 1 ? .08f : 0), .3f, 60, e % 2 == 1 ? .055f : .035f); m.Add(Song.Snap, o + 1, .2f, 60, .045f); m.Add(Song.Snap, o + 3, .2f, 60, .045f); }
            foreach (var (w, l, n) in new (float, float, int)[] { (1, .5f, 74), (1.5f, .5f, 76), (2, 1.5f, 78), (5, 1, 79), (6, 1.5f, 74), (9, .5f, 76), (9.5f, .5f, 78), (10, 2, 79), (17, .5f, 81), (17.5f, .5f, 79), (18, 1.5f, 78), (21, 1, 74), (22, 1.5f, 71), (25, 1, 76), (26, 2, 74) }) m.Add(ep, w, l, n, .10f, 1); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours and places
        static Color C(string h) => Gfx.Hex(h); static readonly Color Ink = C("#12343B"), Paper = C("#FFE9AE"), None = new(0, 0, 0, 0); static readonly Color[] MUDS = { C("#5B3A20"), C("#9A6018"), C("#4E8B3A"), C("#C0561C") };
        /// <summary>Two paints for each thing; the third finish is silver.</summary>
        static readonly Color[,] PAINT = { { C("#D6332E"), C("#15929A") }, { C("#2B6CB8"), C("#1F6B4C") }, { C("#D4574E"), C("#2D4F78") }, { C("#2F6FD0"), C("#E0533F") } };
        float Tools0 => Hud.H - Mathf.Lerp(178, 196, Mathf.InverseLerp(700, 900, Hud.H)); const float TW = 88, TH = 101; Vector2 Slot(int k) => new(206 + (k - 1.5f) * 95, Tools0 + 10 + TH / 2); int Tile(Vector2 p) { for (int k = 0; k < 4; k++) { var c = Slot(k); if (Mathf.Abs(p.x - c.x) < 47 && p.y > Tools0 + 5 && p.y < Tools0 + 10 + TH + 6) return k; } return -1; }
        float K => 1.143f * Mathf.Clamp((Tools0 - Hud.Top - 134) / 229, .5f, 1.05f); Vector2 Mid => new(206, Hud.Top + 64 + 100 * K + Mathf.Max(0, Tools0 - Hud.Top - 134 - 200 * K) * .32f); Vector2 Pail => new(50, Tools0 - 47); float PailSize => Mathf.Clamp((Tools0 - Mid.y - 96 * K) / 96, .72f, 1);
        /// <summary>From the glass to the rules' picture of 300 by 200 and back: the thing's front stands a little nearer than the plane the Hud is made for.</summary>
        static float Near => 15.374f / Mathf.Min(1, .72f * Hud.H / 412); static float Mag(float z) => Near / (Near - z); static Vector2 Lie(Vector2 p, float z) { var c = new Vector2(206, Hud.H / 2); return c + (p - c) / Mag(z); }
        Vector2 Tip(Vector2 p) => p - new Vector2(0, ABOVE); Vector2 ToThing(Vector2 p) => (Lie(p, .8f * K) - Mid) / K + new Vector2(150, 100); Vector2 FromThing(Vector2 f) { var c = new Vector2(206, Hud.H / 2); return c + (Mid + (f - new Vector2(150, 100)) * K - c) * Mag(.8f * K); }

        // ------------------------------------------------------------------ which cell belongs to which part: read from the models themselves, seen from the front
        static readonly sbyte[][] maps = new sbyte[ShineRules.THINGS][]; static readonly int[] PARTS = { 6, 6, 5, 5 };
        static sbyte[] Map(int thing)
        {
            if (maps[thing] != null) return maps[thing]; const int W = ShineRules.CW, H = ShineRules.CH; var m = new sbyte[W * H]; var z = new float[W * H]; for (int i = 0; i < m.Length; i++) { m[i] = -1; z[i] = 99; }
            for (int part = 0; part < PARTS[thing]; part++)
            {
                var mesh = Gfx.art[$"thing{thing}.{part}"]; var v = mesh.vertices; var t = mesh.triangles; for (int i = 0; i < t.Length; i += 3)
                {
                    Vector3 a = v[t[i]], b = v[t[i + 1]], c = v[t[i + 2]]; float ax = (a.x + 3) * 12.5f - .5f, bx = (b.x + 3) * 12.5f - .5f, cx = (c.x + 3) * 12.5f - .5f, ay = (2 - a.y) * 12.5f - .5f, by = (2 - b.y) * 12.5f - .5f, cy = (2 - c.y) * 12.5f - .5f; float area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Mathf.Abs(area) < 1e-6f) continue;
                    int x0 = Mathf.Max(0, Mathf.CeilToInt(Mathf.Min(ax, Mathf.Min(bx, cx)))), x1 = Mathf.Min(W - 1, Mathf.FloorToInt(Mathf.Max(ax, Mathf.Max(bx, cx)))), y0 = Mathf.Max(0, Mathf.CeilToInt(Mathf.Min(ay, Mathf.Min(by, cy)))), y1 = Mathf.Min(H - 1, Mathf.FloorToInt(Mathf.Max(ay, Mathf.Max(by, cy))));
                    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) { float u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area; if (u < -.001f || w < -.001f || u + w > 1.001f) continue; float d = a.z + (b.z - a.z) * u + (c.z - a.z) * w; int o = y * W + x; if (d < z[o]) { z[o] = d; m[o] = (sbyte)part; } }
                }
            }
            return maps[thing] = m;
        }

        // ------------------------------------------------------------------ what moves
        Texture2D mask, noise; readonly byte[] bytes = new byte[ShineRules.CW * ShineRules.CH]; readonly float[] taughtOff = new float[ShineRules.CW * ShineRules.CH]; Material ground, body, low, mid, top, held; float sceneT, comeT, turnT, doneT, shown, toolT, wrongT, bobT, endT, idle, gurgle, loud, wet; readonly float[] flash = new float[8]; readonly Vector3[] pop = new Vector3[8]; bool loops; float need; int needs = -1; Vector2 tipAt, restAt; float hint;
        struct Bit { public Vector2 p, v; public float t, life, r, spin; public int kind; public Color c; } readonly List<Bit> bits = new();
        protected override void Build()
        {
            const int W = ShineRules.CW, H = ShineRules.CH; mask = new Texture2D(W, H, TextureFormat.R8, false, true) { filterMode = FilterMode.Bilinear, wrapMode = TextureWrapMode.Clamp }; noise = Noise(); Shader.SetGlobalTexture("_CsMask", mask); Shader.SetGlobalTexture("_CsNoise", noise); Material M(int q, string w, bool z) { var m = Page.Mat(q, w); m.SetFloat("_ZW", z ? 1 : 0); m.SetFloat("_ZT", z ? 4 : 8); return m; }
            ground = M(2900, "GROUND", false); low = M(2905, "FLAT", false); body = M(2910, null, true); mid = M(2920, "FLAT", false); held = M(2930, null, true); top = M(2940, "FLAT", false);
        }
        /// <summary>A sheet that repeats: r lumps, g how far to the next crack, b grain, a long soft clouds.</summary>
        static Texture2D Noise()
        {
            const int N = 128; var r = new Rng(77); float[] Cells(int n) { var g = new float[n * n]; for (int i = 0; i < g.Length; i++) g[i] = r.F(); return g; } float At(float[] g, int n, float x, float y) { x *= n; y *= n; int i = (int)x, j = (int)y; float u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); int i1 = (i + 1) % n, j1 = (j + 1) % n; i %= n; j %= n; return Mathf.Lerp(Mathf.Lerp(g[j * n + i], g[j * n + i1], u), Mathf.Lerp(g[j1 * n + i], g[j1 * n + i1], u), v); }
            var a = Cells(7); var b = Cells(15); var c = Cells(31); var d = Cells(4); var e = Cells(9); var px = new Color32[N * N]; const int Q = 7; var pts = new Vector2[Q * Q]; for (int i = 0; i < pts.Length; i++) pts[i] = new Vector2(i % Q + r.F(), i / Q + r.F()) / Q;
            for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) { float u = x / (float)N, v = y / (float)N; float f1 = 9, f2 = 9; int ci = (int)(u * Q), cj = (int)(v * Q); for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { int xi = ci + i, yj = cj + j; var p = pts[(yj + Q) % Q * Q + (xi + Q) % Q] + new Vector2(xi < 0 ? -1 : xi >= Q ? 1 : 0, yj < 0 ? -1 : yj >= Q ? 1 : 0); float l = ((p - new Vector2(u, v)) * Q).magnitude; if (l < f1) { f2 = f1; f1 = l; } else if (l < f2) f2 = l; }
                byte B(float f) => (byte)(Mathf.Clamp01(f) * 255); px[y * N + x] = new Color32(B(At(a, 7, u, v) * .5f + At(b, 15, u, v) * .32f + At(c, 31, u, v) * .18f), B((f2 - f1) * 1.4f), B(r.F() * .5f + At(c, 31, v, u) * .5f), B(At(d, 4, u, v) * .6f + At(e, 9, v, u) * .4f)); }
            var t = new Texture2D(N, N, TextureFormat.RGBA32, true, true) { filterMode = FilterMode.Bilinear, wrapMode = TextureWrapMode.Repeat }; t.SetPixels32(px); t.Apply(true, false); return t;
        }
        void LookBegin()
        {
            sceneT = endT = turnT = wrongT = bobT = idle = gurgle = loud = need = wet = hint = 0; lesson = 0; lastGone = 0; restAt = Vector2.zero; toolT = doneT = 9; comeT = preview ? 9 : 0; needs = -1; shown = R.score; level = 1; seen = 0; loops = false; System.Array.Clear(bytes, 0, bytes.Length); tipAt = Tip(at); bits.Clear(); System.Array.Clear(flash, 0, 8); System.Array.Clear(taughtOff, 0, taughtOff.Length); R.events.Clear(); Page.Eye();
        }
        void Heard()
        {
            foreach (var e in R.events) switch (e.e)
            {
                case ShineRules.Ev.Part: { flash[e.a] = 1; var at = Heart(e.a); if (!Bot && e.b == 2) knows[3] = true; if (e.b == 1) { Snd.Play((int)Sfx.Off, .5f, 1 + .03f * (R.bells % 4)); for (int i = 0; i < 7; i++) Spark(at + Any(46), 9 + 9 * rng.F()); } else { Snd.Play((int)Sfx.Bell, .55f, Snd.Step5(e.a)); for (int i = 0; i < 12; i++) Spark(at + Any(56), 12 + 16 * rng.F()); } break; }
                case ShineRules.Ev.Done: doneT = 0; Snd.Play((int)Sfx.Done, .7f); Hud.PopHud("+" + e.n, 206, Mid.y - 100 * K - 6, 40, Ink, Paper, 1.4f, 10); for (int i = 0; i < 18; i++) Spark(Mid + Any(150 * K), 14 + 20 * rng.F()); break;
                case ShineRules.Ev.Thing: comeT = 0; if (e.b > 1) Snd.Play((int)Sfx.Come, .5f); break; case ShineRules.Ev.Tool: toolT = 0; wrongT = need = 0; Snd.Play((int)Sfx.Tool, .5f, 1 + .1f * e.a); break; case ShineRules.Ev.Dry: Snd.Play((int)Sfx.Dry, .7f); break;
            }
            R.events.Clear();
        }
        Vector2 Any(float r) { var d = rng.Disc(); return d * r; } void Spark(Vector2 p, float r) { if (bits.Count < 120) bits.Add(new Bit { p = p, r = r, life = .5f + .4f * rng.F(), kind = 6, c = Color.white, t = -.12f * rng.F() }); }
        /// <summary>The middle of a part on the glass.</summary>
        Vector2 Heart(int p) { float x = 0, y = 0; int n = 0; for (int i = 0; i < R.part.Length; i++) if (R.part[i] == p) { x += i % ShineRules.CW; y += i / ShineRules.CW; n++; } return n == 0 ? Mid : FromThing(new Vector2(x / n * 4 + 2, y / n * 4 + 2)); }
        void Lively(float dt)
        {
            sceneT += dt; comeT += dt; doneT += dt; toolT += dt; if (Over) endT += dt; shown = Mathf.MoveTowards(shown, R.score, Mathf.Max(40, (R.score - shown) * 9) * dt); for (int i = 0; i < 8; i++) flash[i] = Mathf.MoveTowards(flash[i], 0, dt / .42f); wrongT = Mathf.MoveTowards(wrongT, 0, dt * 2.5f);
            hint = Mathf.MoveTowards(hint, lesson == 3 ? 1 : 0, dt * 3); bool rub = R.rubbing && R.wait <= 0 && !Over; tipAt = Tip(at); wet = Mathf.MoveTowards(wet, rub ? 1 : 0, dt * 9); idle = rub || Over || R.wait > 0 || comeT < .6f ? 0 : idle + dt; loud = Mathf.Lerp(loud, rub ? R.took > 0 ? 1 : .3f : 0, Ease.K(14, dt));
            if (!loops && Snd.ready && !Snd.muted) { loops = true; for (int k = 1; k < 5; k++) Snd.StartLoop(k); } if (loops) for (int k = 0; k < 4; k++) Snd.Loop(k + 1, k == R.tool ? loud * .34f : 0, .92f + .16f * loud);
            if (rub && dt > 0)
            {
                bool right = R.took > 0; if (rng.F() < dt * 60 * (right ? .8f : .3f) && bits.Count < 110) { int d = Under(out int pt) ? R.dirt[pt] : 0; var v = Any(70); int k = R.tool == 0 ? 3 : R.tool == 1 ? 4 : R.tool == 2 ? 5 : 6; if (right && R.tool < 3 && rng.F() < .4f) k = 5; bits.Add(new Bit { p = tipAt + Any(20), v = v + new Vector2(0, k == 4 ? -30 : -60), r = k == 4 ? 4 + 6 * rng.F() : k == 6 ? 7 + 6 * rng.F() : 2.5f + 3 * rng.F(), life = k == 4 ? .8f : .5f, kind = k, c = k == 3 ? C("#8fd6f2") : k == 6 ? Color.white : MUDS[d], spin = 6 * rng.F() }); }
                if (R.wrong > 0 && !right) { int pt = Under(out int q) ? q : -1; if (pt >= 0) { need += dt; needs = R.Need(pt); if (need > .55f) { need = 0; wrongT = 1; Snd.Play((int)Sfx.Wrong, .45f); } } }
            }
            if (R.water < 10 && !R.over && rub && (gurgle -= dt) < 0) { gurgle = .9f + .1f * (float)R.water; Snd.Play((int)Sfx.Gurgle, .4f); }
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.t += dt; if (b.t > b.life) { bits.RemoveAt(i); continue; } if (b.t > 0) { if (b.kind is 3 or 5) b.v.y += 520 * dt; b.v *= 1 - 1.5f * dt; b.p += b.v * dt; } bits[i] = b; }
        }
        /// <summary>The part under the tool that still wants something.</summary>
        bool Under(out int part) { var f = ToThing(tipAt); part = -1; float best = 1e9f; for (int i = 0; i < R.part.Length; i++) { int p = R.part[i]; if (p < 0 || R.state[p] > 1) continue; float dx = i % ShineRules.CW * 4 + 2 - f.x, dy = i / ShineRules.CW * 4 + 2 - f.y, d = dx * dx + dy * dy; if (d < best && d < 900) { best = d; part = p; } } return part >= 0; }
        void Ended() { for (int k = 1; k < 5; k++) if (loops) Snd.Loop(k, 0, 1); Snd.Duck(.4f, 1, .6f); Snd.Play((int)Sfx.End, .6f); bits.Clear(); }

        // ------------------------------------------------------------------ the picture
        void Paint()
        {
            const int W = ShineRules.CW, H = ShineRules.CH; for (int i = 0; i < bytes.Length; i++) { float c = R.coat[i] * (1 - taughtOff[i]); if (R.part[i] < 0) { /* beyond the edge the dirt goes on, or every rim would look clean */ int x = i % W, y = i / W; for (int q = 0; q < 8; q++) { int a = x + "01222100"[q] - '1', b = y + "00012221"[q] - '1'; if (a < 0 || b < 0 || a >= W || b >= H) continue; int o = b * W + a; if (R.part[o] >= 0) c = Mathf.Max(c, R.coat[o] * (1 - taughtOff[o])); } } bytes[i] = (byte)(Mathf.Clamp01(c) * 255); } mask.SetPixelData(bytes, 0); mask.Apply(false);
        }
        /// <summary>How strongly a part glows while the hand points at the rest: only one that the tool in the hand can help, and weakly while it has dirt, whose kind must stay plain.</summary>
        float Glow(int p) => R.state[p] > 1 || R.Need(p) != R.tool ? 0 : hint * (.55f + .45f * Mathf.Sin(sceneT * 5)) * (R.state[p] == 0 ? .18f : 1);
        void Thing(int thing, int finish, Vector2 mid, float k, float yaw, bool live, Material m)
        {
            var q = Quaternion.Euler(3, yaw, 0); var tr = Matrix4x4.TRS(Page.W(mid), q, Vector3.one * k); var c = finish == 2 ? C("#C4D2DE") : PAINT[thing, finish]; for (int p = 0; p < PARTS[thing]; p++) { int st = live ? R.state[p] : 2; float f = live ? flash[p] : 0; Gfx.Mesh(Gfx.art[$"thing{thing}.{p}"], tr, c, new Vector4(thing * 10 + (live ? R.dirt[p] : 0), st, f * f * .55f, (finish == 2 ? 1 : 0) + (live ? .9f * Glow(p) : 0)), m, false); }
        }
        protected override void Draw()
        {
            Page.Eye(); float k = K, fl = Mid.y + (R.thing is 1 or 2 ? 88 : 83) * k; float going = R.wait > 0 ? Mathf.Clamp01((float)(.42f - R.wait) / .42f) : 0, x = Mathf.Lerp(0, -430, going * going) + (comeT < .5f ? 430 * (1 - Ease.Out(comeT / .5f)) : 0); Shader.SetGlobalVector("_CsView", new Vector4(Hud.H, sceneT, Over ? Mathf.Lerp(fl, Hud.H * .60f, Ease.S(endT / .5f)) : fl, 1)); Shader.SetGlobalVector("_CsThing", new Vector4(206 + x, 0, 128 * k, Over ? 1 - Ease.S(endT / .3f) : 1)); Page.Ground(ground, Color.white);
            if (Over) { Row(); return; } Teaching(); Paint(); float turn = R.wait > 0 && doneT < 1.25f ? 27 * Mathf.Sin(doneT / 1.25f * Mathf.PI * 2) : 0; Thing(R.thing, R.finish, Mid + new Vector2(x, 0), k, turn + 1.5f * Mathf.Sin(sceneT * .5f), true, body);
            /* the bucket and the tools */
            { float s = PailSize, wob = R.water < 10 && R.rubbing ? Mathf.Sin(sceneT * 30) * 2 : 0; Page.Put(low, Pail.x + 2, Pail.y + 40 * s, 92 * s, 26 * s, Color.white, 9); Page.Put(mid, Pail.x, Pail.y, 80 * s, 104 * s, Color.white, 2, (float)(R.water / ShineRules.BUCKET), wob); }
            int shake = wrongT > 0 ? needs : -1; for (int i = 0; i < 4; i++)
            {
                bool on = R.tool == i; var p = Slot(i); float up = on ? 11 * Ease.Back(toolT / .18f) : 0; if (i == shake) p.x += 5 * Mathf.Sin(wrongT * 40); p.y -= up; Page.Put(mid, p.x, p.y, TW + 18, TH + 18, Color.white, 1, on ? 1 : i == shake ? wrongT : 0); /* what it is good for, in front of the tool */ Page.Put(top, p.x + 25, p.y + 31, 34, 34, Color.white, 8, i == 0 ? 0 : i == 1 ? 1 : i == 2 ? 3 : 4); if (i == 1) Page.Put(top, p.x - 6, p.y + 33, 31, 31, Color.white, 8, 2);
                var off = i switch { 0 => new Vector2(-10, -36), 1 => new Vector2(0, -32), 2 => new Vector2(-10, -22), _ => new Vector2(0, -32) }; Tool(i, p + off, i == 0 ? .92f : i == 2 ? .88f : 1, i == 1 ? -8 : 0, held, 0);
            }
            /* the tool in the hand: a ghost of itself waits in the middle until a thumb takes it */
            foreach (var b in bits) if (b.t > 0) { float u = b.t / b.life; float g = b.kind == 6 ? Mathf.Sin(u * Mathf.PI) : 1 - u * u; Page.Put(top, b.p.x, b.p.y, b.r * 2 * (b.kind == 6 ? g : 1), b.r * 2 * (b.kind == 6 ? g : 1), b.c.A(g), b.kind, b.spin); }
            bool teach = Teach.Seen > 0 && lesson == 1; if ((owner != 0 || teach) && R.wait <= 0) { var p = teach ? Teach.At - new Vector2(0, ABOVE) : tipAt; float a = teach ? Teach.Down ? 1 : 0 : wet; if (R.tool == 0 && a > 0) Page.Put(mid, p.x, p.y, 92 * k, 92 * k, Color.white.A(a), 7); Tool(R.tool, p + new Vector2(0, R.tool == 0 ? 4 : 0), 1.25f, R.tool > 0 && a > 0 ? 4 * Mathf.Sin(sceneT * 26) : 0, held, 1.9f); }
            Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, Hud.Top + 30, 41, Ink, Paper);
        }
        void Tool(int i, Vector2 p, float s, float turn, Material m, float z) { var w = Page.W(Lie(p, z + .4f)); w.z = -z - .4f; Gfx.Mesh(Gfx.art["tool" + i], Matrix4x4.TRS(w, Quaternion.Euler(8, -14, turn), Vector3.one * s), Color.white, new Vector4(-1, 0, 0, 0), m, false); }
        /// <summary>At the end everything that was cleaned stands together, and one gleam runs along the row.</summary>
        void Row()
        {
            int n = R.row.Count, all = n + 1; float room = Hud.H - Hud.Top - 100; int across = all < 3 ? all : room / ((all + 1) / 2) > 104 ? 2 : 3, down = (all + across - 1) / across; float w = 372f / across, h = Mathf.Min(w * .74f, room / down), s = all == 1 ? .8f : Mathf.Min(across == 2 ? .52f : .36f, h / 205); float y0 = Hud.Top + 78 + room / 2 - (down - 1) * h / 2; for (int i = 0; i < all; i++) { int r = i / across, inRow = Mathf.Min(across, all - r * across); float come = Ease.Back((endT - .12f - .09f * i) / .35f); if (come <= 0) continue; var p = new Vector2(206 + (i % across - (inRow - 1) / 2f) * w, y0 + r * h); float turn = 24 * Mathf.Sin(Mathf.Clamp01((endT - .9f - .12f * i) / 1.2f) * Mathf.PI * 2); Page.Put(low, p.x, p.y + 88 * s, 290 * s, 40 * s, Color.white, 9); if (i < n) Thing(R.row[i].thing, R.row[i].finish, p, s * come, turn, false, body); else { Paint(); Thing(R.thing, R.finish, p, s * come, 0, true, body); } }
            Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, Hud.Top + 56, 60, Ink, Paper);
        }

        // ------------------------------------------------------------------ the hand
        /// <summary>Where most is left for the tool in the hand, in the rules' picture.</summary>
        Vector2 Rest()
        {
            const int W = ShineRules.CW, H = ShineRules.CH, S = 3; float best = 0; var at_ = new Vector2(150, 100); bool Mine(int i) => R.part[i] >= 0 && R.state[R.part[i]] < 2 && R.Need(R.part[i]) == R.tool; for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { if (!Mine(y * W + x)) continue; float sum = 0; for (int b = Mathf.Max(0, y - S); b <= Mathf.Min(H - 1, y + S); b++) for (int a = Mathf.Max(0, x - S); a <= Mathf.Min(W - 1, x + S); a++) if (Mine(b * W + a)) sum += R.coat[b * W + a]; if (sum > best) { best = sum; at_ = new Vector2(x * 4 + 2, y * 4 + 2); } } return at_;
        }
        /// <summary>1 the hand rubs, 2 it taps a tool, 3 it shows where something is left, and the rest itself glows.</summary>
        int lesson; float lastGone;
        void Teaching()
        {
            int was = lesson; lesson = 0; if (Bot || Over || Hud.quiet || R.wait > 0 || comeT < .6f) { if (was == 1) System.Array.Clear(taughtOff, 0, taughtOff.Length); return; }
            int want = -1, spot = -1; for (int p = 0; p < R.parts; p++) if (R.state[p] < 2) { if (R.Need(p) == R.tool) spot = p; else if (want < 0) want = R.Need(p); }
            if (!rubbed && owner == 0 && spot >= 0) { lesson = 1; Vector2 A = FromThing(new Vector2(40, 100)) + new Vector2(0, ABOVE), B = FromThing(new Vector2(250, 100)) + new Vector2(0, ABOVE), D = FromThing(new Vector2(250, 124)) + new Vector2(0, ABOVE), E = FromThing(new Vector2(120, 124)) + new Vector2(0, ABOVE); Teach.Drag(1.5f, 1, A, B, D, E); if (Teach.Gone < lastGone) System.Array.Clear(taughtOff, 0, taughtOff.Length); lastGone = Teach.Gone; if (Teach.Down) { var f = ToThing(Tip(Teach.At)); for (int i = 0; i < taughtOff.Length; i++) { float dx = i % ShineRules.CW * 4 + 2 - f.x, dy = i / ShineRules.CW * 4 + 2 - f.y, d = Mathf.Sqrt(dx * dx + dy * dy); taughtOff[i] = Mathf.Max(taughtOff[i], Mathf.Clamp01((24 - d) / 9)); } } return; }
            if (was == 1) System.Array.Clear(taughtOff, 0, taughtOff.Length); if (spot >= 0 ? idle < 3.5f : want < 0) return; if (spot < 0 && !knows[want] && (idle > .7f || need > .3f || wrongT > 0) || spot < 0 && idle > 2.5f) { lesson = 2; Teach.Tap(Slot(want) + new Vector2(4, 8)); } else if (spot >= 0) { lesson = 3; if (was != 3) restAt = Rest(); var h = FromThing(restAt) + new Vector2(0, ABOVE); h.x = Mathf.Clamp(h.x, 50, 340); Teach.Drag(.9f, 1, h - new Vector2(36, 0), h + new Vector2(36, 0), h - new Vector2(36, 0)); }
        }
    }
}
