using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Snug Pot looks and sounds like: a workshop at sunset, wet clay, one bright glaze for every pot.</summary>
    public sealed partial class SnugPot
    {
        static readonly Color Ink = Gfx.Hex("#4a1712"), Honey = Gfx.Hex("#ffd35c"), Mint = Gfx.Hex("#5cffa6"), Line = Gfx.Hex("#fff3c9"), Cream = Gfx.Hex("#fff6e6");
        static readonly string[] GLAZE = { "#1fa7a0", "#2c62d8", "#f2a51e", "#e8557c", "#7bb23a", "#8a5fd0" }, COAT = { "#f08a34", "#ffc95a", "#e8628e", "#f4eff7", "#ffb52e", "#a4683c" };
        // where each animal's eyes sit, how big they are, and how far it stands up behind the table
        static readonly Vector3[] EYE = { new(0, .56f, .535f), new(0, .86f, .415f), new(0, .60f, .665f), new(0, .54f, .515f), new(0, .62f, .425f), new(0, .60f, .555f) }; static readonly float[] BIG = { 1.15f, .92f, 1.25f, 1.05f, .95f, 1.0f }, UP = { .55f, 1.25f, .45f, .55f, .60f, .55f };

        struct Done { public Mesh m; public int kind, look; public bool good; public float born, high, rim, tilt; public Color glaze; }
        static readonly float[] HEAD = { 1.05f, 1.50f, 1.10f, 1.40f, 1.00f, 1.05f }; readonly List<Done> shelf = new(); readonly Stack<Mesh> spare = new(); Mesh pot, quad; Material wall, wood; const int SIDES = 44; float spin, spinV = 1, dropT, popT, glad, camK; int wasLevel;

        protected override void DefineSounds(Synth s)
        {
            float lp = 0, lp2 = 0;
            s.Sfx((int)Sfx.Touch, .12f, t => { lp += (Synth.Noise() - lp) * .25f; return lp * Synth.Env(t, .006f, .03f) * .9f + Synth.Slide(t, 240, 120, 40) * Mathf.Exp(-t * 45) * .3f; });
            s.Sfx((int)Sfx.Match, .7f, t => (Synth.Bell(t, 523.25f, 2.76f, 1.1f, .22f) + .3f * Synth.Bell(t, 1046.5f, 3.9f, .6f, .10f)) * .42f);
            s.Sfx((int)Sfx.Ting, 1.6f, t => (Synth.Bell(t, 1318.5f, 2.41f, 1.6f, .55f) + .6f * Synth.Bell(t - .07f, 1975.5f, 2.41f, 1.2f, .45f) + .35f * Synth.Bell(t - .14f, 2637f, 3.1f, .8f, .4f)) * .28f);
            s.Sfx((int)Sfx.Glaze, .8f, t => { float f = 500 + 1300 * Mathf.Exp(-t * 3.5f), n = Synth.Noise(); lp += (n - lp) * (f / 6000); lp2 += (lp - lp2) * .5f; return (lp2 * 1.5f + Synth.Sin(t, 300 + 60 * Mathf.Sin(t * 40)) * .10f) * Synth.Env(t, .05f, .22f); });
            s.Sfx((int)Sfx.Hop, .32f, t => Synth.Slide(t, 260, 620, 9) * Synth.Env(t, .02f, .09f) * .5f);
            // a purr that breathes out into a small sigh
            s.Sfx((int)Sfx.Snore, 1.1f, t => { float e = Mathf.Sin(Mathf.Clamp01(t / 1.05f) * Mathf.PI), p = t * (27 + 5 * t); p -= Mathf.Floor(p); lp += (Synth.Noise() - lp) * .10f; return (lp * 1.4f * Mathf.Exp(-p * 5) + Synth.Sin(t, 118) * .22f * Mathf.Exp(-p * 3) + Synth.Sin(t, 640 - 170 * t) * .06f * Mathf.Clamp01(t * 3 - 1.4f)) * e; });
            s.Sfx((int)Sfx.Giggle, .62f, t => { float o = 0; for (int i = 0; i < 5; i++) { float u = t - i * .105f; if (u > 0) o += Synth.Slide(u, 900 + 60 * (i % 2) - i * 45, 640 - i * 30, 16) * Synth.Env(u, .012f, .035f); } return o * .5f; });
            s.Sfx((int)Sfx.Drop, .35f, t => { lp += (Synth.Noise() - lp) * .08f; return Synth.Slide(t, 150, 58, 22) * Mathf.Exp(-t * 14) * .9f + lp * 1.6f * Mathf.Exp(-t * 22); });
            s.Sfx((int)Sfx.Out, 1.8f, t => { lp += (Synth.Noise() - lp) * .12f; return lp * Synth.Env(t, .06f, .22f) * 1.4f + (Synth.Bell(t - .30f, 392, 2, .8f, .5f) + Synth.Bell(t - .62f, 329.6f, 2, .8f, .5f) + Synth.Bell(t - .94f, 261.6f, 2, .8f, .7f)) * .26f; });
            s.Sfx((int)Sfx.Warn, .16f, t => Synth.Bell(t, 880, 2.4f, 1.0f, .05f) * .55f);
            s.Sfx((int)Sfx.Wobble, .5f, t => Synth.Sin(t, 150 + 45 * Mathf.Sin(t * 52)) * Synth.Env(t, .02f, .16f) * .55f);
            // loops: the wheel's hum, and wet hands on clay (each fades into its own beginning)
            float d = 1f; var hum = new Song { bpm = 120, bars = 1, gain = .6f }; hum.Add((t, hz, len) => (Synth.Sin(t, 55) * .5f + Synth.Sin(t, 110) * .22f + Synth.Sin(t, 165) * .08f) * (1 + .25f * Synth.Sin(t, 3)), 0, 4, 60, .5f, .001f); s.Music(WHEEL, hum);
            var wet = new Song { bpm = 120, bars = 1, gain = 1f }; wet.Add((t, hz, len) => { float n = Synth.Noise(); lp += (n - lp) * .22f; lp2 += (lp - lp2) * .10f; return (lp - lp2) * (1 + .5f * Synth.Sin(t, 6)) * Mathf.Min(1, t / .4f) * d; }, 0, 4, 60, 1.3f, .4f); s.Music(WET, wet);
            // An evening tune for a thumb piano over long warm notes, in F.
            var m = new Song { bpm = 88, bars = 8, gain = .5f }; int[][] ch = { new[] { 53, 60, 64, 69 }, new[] { 50, 57, 65, 69 }, new[] { 58, 62, 65, 69 }, new[] { 48, 55, 64, 67 } }; int[][] tune = { new[] { 77, -1, 81, 84, -1, 81, 79, -1 }, new[] { 77, -1, 74, 77, -1, 81, -1, -1 }, new[] { 82, -1, 81, 77, -1, 74, 77, -1 }, new[] { 79, -1, 76, 72, -1, 76, -1, -1 }, new[] { 84, -1, 81, 77, 81, -1, 86, -1 }, new[] { 84, -1, 81, -1, 77, 74, -1, -1 }, new[] { 74, 77, -1, 82, -1, 81, 77, -1 }, new[] { 79, -1, -1, 76, -1, 79, -1, -1 } };
            for (int b = 0; b < 8; b++)
            {
                var c = ch[b % 4]; foreach (var k in c) m.Add(Song.Pad, b * 4, 3.8f, k, .085f, .9f); m.Add(Song.Bass, b * 4, 1.4f, c[0] - 12, .34f); m.Add(Song.Bass, b * 4 + 2.5f, .8f, c[0] - 5, .22f); for (int i = 0; i < 8; i++) { if (tune[b][i] > 0) m.Add(Song.Marimba, b * 4 + i * .5f, .4f, tune[b][i], .34f, .5f); m.Add(Song.Pluck, b * 4 + i * .5f, .3f, c[new[] { 0, 2, 1, 3, 2, 1, 3, 2 }[i]] + 12, .075f, .2f); m.Add(Song.Shaker, b * 4 + i * .5f, .1f, 60, i % 2 == 0 ? .10f : .18f); } m.Add(Song.Click, b * 4 + 1, .1f, 60, .10f); m.Add(Song.Click, b * 4 + 3, .1f, 60, .10f);
            }
            s.Music(Snd.MUSIC, m);
        }
        bool loops;
        void Sounds(float dt, float wet)
        {
            if (!loops && Snd.ready && !Snd.muted) { loops = true; Snd.StartLoop(WHEEL); Snd.StartLoop(WET); }
            if (loops) { Snd.Loop(WHEEL, ended ? .02f : .10f + .10f * spinV, .55f + .45f * spinV + .12f * wetness); Snd.Loop(WET, wet * .55f, .8f + .5f * touchU + .2f * wet); }
            spinV = Mathf.MoveTowards(spinV, ended || showT > .12f ? .06f : 1, dt * 3.2f); spin += spinV * 6.2f * dt; dropT += dt; popT += dt; glad = Mathf.Max(0, glad - dt);
            if (wet > .25f && Random.value < dt * 26 * wet) { float a = Random.value * 6.28f, rad = Along(r, touchU) + .05f; Fx.Add(new Fx.P { pos = new Vector3(Mathf.Cos(a) * rad, touchU * h, Mathf.Sin(a) * rad), vel = new Vector3(-Mathf.Sin(a), .5f, Mathf.Cos(a)) * 2.6f + Vector3.up * Random.value, grav = 9, drag = .5f, life = .6f, s0 = .055f, s1 = .03f, col = Gfx.Hex("#c46a3e"), kind = 4, floor = -.02f }); }
            if (showT > 0) Show(dt);
        }

        protected override void Build()
        {
            pot = NewMesh(); quad = new Mesh { name = "quad" }; const int M = 12; var a = new List<Vector3>(); var n = new List<Vector3>(); var t = new List<int>(); for (int y = 0; y <= M; y++) for (int x = 0; x <= M; x++) { a.Add(new Vector3(x / (float)M - .5f, 0, y / (float)M - .5f)); n.Add(Vector3.up); if (x < M && y < M) { int o = y * (M + 1) + x; t.AddRange(new[] { o, o + M + 1, o + 1, o + 1, o + M + 1, o + M + 2 }); } } quad.SetVertices(a); quad.SetNormals(n); quad.SetTriangles(t, 0);
            art.extra.SetFloat("_Mode", 0); wall = new Material(art.extra); wall.SetFloat("_Mode", 1); wood = new Material(art.extra); wood.SetFloat("_Mode", 2);
        }
        static Mesh NewMesh() { var m = new Mesh(); m.MarkDynamic(); return m; }

        // ------------------------------------------------------------------ what happens around a pot
        void Arrive() { dropT = 0; popT = 0; glad = 0; landed = false; if (level == 1 || preview && made == 0) { popT = 9; dropT = 9; landed = true; camK = 0; foreach (var d in shelf) spare.Push(d.m); shelf.Clear(); } }
        bool landed, inside, rung; Color Glaze => Gfx.Hex(GLAZE[(kind + (level > 6 ? level : 0)) % 6]);
        void Moved(int pay, float times)
        {
            inside = rung = false; float py = Mathf.Max(Hud.H * .245f, Hud.Top + 92); Color c = good ? Honey : Cream; Hud.PopHud(good ? "SNUG!" : half ? "ALMOST!" : "STUCK!", 206, py, good ? 46 : 36, c, Ink, 1.0f, 20); Hud.PopHud("+" + pay + (times > 1 ? "  x" + times.ToString("0.#", System.Globalization.CultureInfo.InvariantCulture) : ""), 206, py + 42, 26, Color.white, Ink, 1.0f, 20);
            if (good) { Snd.Play((int)Sfx.Ting, .55f); Snd.Play((int)Sfx.Glaze, .5f); Rig.Kick(Vector3.forward * .5f); Fx.Ring(new Vector3(0, h * .5f, 0), Honey.A(.8f), .4f, 3.4f, .5f); }
        }
        void Show(float dt)
        {
            Settle(dt * (good ? 2 : 0)); if (!inside && showT > .42f) { inside = true; glad = 1.2f; Snd.Play((int)(good ? Sfx.Snore : Sfx.Giggle), good ? .8f : .6f, 1.12f - .06f * kind); Snd.Play((int)Sfx.Drop, .35f, 1.5f); if (good) Fx.Burst(new Vector3(0, h + .3f, 0), 16, Honey, 3.2f, .16f, .7f, 3, 2); } else if (!rung && showT > .14f) { rung = true; Snd.Play((int)Sfx.Hop, .5f, 1.1f - .04f * kind); }
        }
        /// <summary>The finished pot goes up to the shelf with its sleeper.</summary>
        void Store() { if (preview && shelf.Count >= 12) { spare.Push(shelf[0].m); shelf.RemoveAt(0); } var m = spare.Count > 0 ? spare.Pop() : NewMesh(); Lathe(m, 26, 2); shelf.Add(new Done { m = m, kind = kind, good = good, born = T, high = h, rim = r[N - 1], glaze = Glaze, look = made % 4, tilt = good ? 0 : rng.R(-1, 1) > 0 ? 22 : -22 }); }
        void Farewell() { if (preview) return; for (int i = 0; i < 26; i++) Fx.Add(new Fx.P { pos = Candle + Vector3.up * .4f, vel = new Vector3(Random.Range(-.3f, .3f), Random.Range(.5f, 1.8f), 0), drag = .7f, life = Random.Range(.8f, 1.8f), s0 = .10f, s1 = .5f, col = new Color(.9f, .8f, .75f, .35f), kind = 7, floor = -999 }); }

        // ------------------------------------------------------------------ the camera: on the wheel, and at the end on the shelf
        static readonly Vector3 Candle = new(2.02f, 0, 1.55f); const float SHELF = 4.55f, ROW = 1.90f, EACH = .40f; const int PER = 6;
        void SetCamera(float dt)
        {
            Rig.hfov = HF; float asp = Mathf.Min(cam.aspect, .72f), shortK = Mathf.InverseLerp(.50f, .68f, asp); if (dt >= 1) camK = 0; bool go = Over && !preview && shelf.Count > 0; camK = Mathf.MoveTowards(camK, go ? 1 : 0, dt * .75f); float k = Ease.S(camK);
            int rows = (Mathf.Max(1, shelf.Count) - 1) / PER + 1; // at the end the shelf fills the glass below the two lines of text
            float th = Mathf.Tan(HF * .5f * Mathf.Deg2Rad) / asp, up = 1 - 2 * (TitleY + 64) / Hud.H, down = -.84f, tall = rows * ROW + .4f, away = Mathf.Max(12.6f, tall / ((up - down) * th)), mid = SHELF - .25f + tall / 2 - (up + down) / 2 * th * away; Vector3 a = new(0, 3.35f, -9.4f), at = new(0, 1.95f - .15f * shortK, 0), b = new(0, mid + .45f, 3.6f - away), bt = new(0, mid, 3.6f);
            if (preview) { a = new(Mathf.Sin(T * .5f) * .35f, 3.0f, -7.9f); at = new(0, 1.65f, 0); } Rig.Look(Vector3.Lerp(a, b, k), Vector3.Lerp(at, bt, k), Vector3.up);
        }

        // ------------------------------------------------------------------ drawing
        readonly List<Vector3> v3 = new(), nn = new(); readonly List<Vector4> uv = new(); readonly List<int> tri = new();
        /// <summary>The clay as a turned shape: outside, a round lip, and the hollow inside.</summary>
        void Lathe(Mesh m, int sides, int step)
        {
            v3.Clear(); nn.Clear(); uv.Clear(); tri.Clear(); int rings = 0; float R(int i) => Mathf.Max(.2f, r[i] + bulge[i]);
            void Ring(float rad, float y, float nx, float ny, float v, float inner) { float l = 1 / Mathf.Sqrt(nx * nx + ny * ny); nx *= l; ny *= l; for (int i = 0; i <= sides; i++) { float a = i * 6.28318f / sides, x = Mathf.Cos(a), z = Mathf.Sin(a); v3.Add(new Vector3(x * rad, y, z * rad)); nn.Add(new Vector3(x * nx, ny, z * nx)); uv.Add(new Vector4(i / (float)sides, v, inner, 0)); } rings++; }
            Ring(R(0) - .06f, 0, .3f, -1, 0, 0); for (int i = 0; i < N; i += step) { float s = (R(Mathf.Min(N - 1, i + 1)) - R(Mathf.Max(0, i - 1))) / (h * (i == 0 || i == N - 1 ? 1 : 2) / (N - 1)); float y = h * i / (N - 1); if (i == 0) y = .05f; Ring(R(i), y, 1, -s, i / (N - 1f), 0); }
            float top = R(N - 1); Ring(top - .015f, h + .045f, .7f, .7f, 1, 0); Ring(top - .07f, h + .068f, 0, 1, 1, .05f); Ring(top - .125f, h + .04f, -.7f, .7f, 1, .3f); for (int i = N - 3; i > 8; i -= 5) Ring(Mathf.Max(.06f, R(i) - .15f), h * i / (N - 1), -1, .25f, i / (N - 1f), Mathf.Clamp01(.4f + (N - i) / 14f)); Ring(.01f, h * 8 / (N - 1), 0, 1, 0, 1);
            for (int k = 0; k < rings - 1; k++) for (int i = 0; i < sides; i++) { int a = k * (sides + 1) + i, b = a + sides + 1; tri.Add(a); tri.Add(b); tri.Add(a + 1); tri.Add(a + 1); tri.Add(b); tri.Add(b + 1); }
            m.Clear(); m.SetVertices(v3); m.SetNormals(nn); m.SetUVs(0, uv); m.SetTriangles(tri, 0); m.bounds = new Bounds(Vector3.zero, Vector3.one * 999);
        }

        /// <summary>The outline lies on the glass side of the clay, so that it is seen whether the pot is too wide or too narrow.</summary>
        void Outline()
        {
            if (showT > 0 || ended) return; var eye = cam.transform.position; Vector3 Near(float x, float y) => Vector3.Lerp(eye, new Vector3(x, y, 0), .70f); float a = Mathf.Clamp01(dropT * 4), beat = .9f + .1f * Mathf.Sin(T * 5);
            Vector3 lt = Near(-want[N - 1], wantH), rt = Near(want[N - 1], wantH); void Seg(Vector3 p, Vector3 q, bool ok) { Fx.Line(p, q, .13f, (ok ? Mint : Honey).A(.16f * a), 0, 1); Fx.Line(p, q, .040f, (ok ? Mint : Line).A(a * (ok ? .95f : beat)), 1, 0); }
            for (int s = -1; s <= 1; s += 2) { Vector3 q = default; for (int i = 0; i < N; i++) { var p = Near(s * want[i], LineH * i / (N - 1)); if (i > 0) Seg(q, p, fits[i]); q = p; } } if (!tall) for (int s = -1; s <= 1; s += 2) for (float y = h + .10f; y < wantH - .05f; y += .22f) Fx.Line(Near(s * want[N - 1], y), Near(s * want[N - 1], Mathf.Min(wantH, y + .10f)), .032f, Line.A(a * .55f), 1, 0); Vector3 lift = Vector3.up * .05f; Vector3 w = lt; for (int i = 1; i <= 10; i++) { float u = i / 10f; var p = Vector3.Lerp(lt, rt, u) + lift * Mathf.Sin(u * Mathf.PI); Seg(w, p, tall); w = p; }
            Hint(Near);
        }
        /// <summary>What there is most left to do: a ring to move, or the height. The arrows and the words both go by it.</summary>
        void Worst(out int at, out bool up) { at = -1; float worst = .12f; for (int i = 2; i < N - 1; i++) if (!fits[i] && Mathf.Abs(want[i] - r[i]) > worst) { worst = Mathf.Abs(want[i] - r[i]); at = i; } up = !tall && Mathf.Abs(wantH - h) > worst * .8f; }
        delegate Vector3 Place(float x, float y);
        /// <summary>Arrows where the clay is furthest from the line: always for the first pots, later only when nothing happens for a while.</summary>
        void Hint(Place near)
        {
            float a = level <= 2 || preview && false ? 1 : Mathf.Clamp01((hintT - 2.4f) * 2); if (Bot) a = 0; if (a <= 0 || dropT < .3f) return; Worst(out int at, out bool upj); if (at < 0 && !upj) return;
            float run = Mathf.Repeat(T * 1.6f, 1); for (int k = 0; k < 3; k++) { float u = (k + run) / 3, fade = Mathf.Sin(u * Mathf.PI) * a; if (upj) { float s = Mathf.Sign(wantH - h), y = h + .25f + (s > 0 ? u : 1 - u) * .8f; Chevron(near, new Vector2(0, y), new Vector2(0, s), fade); } else { float s = Mathf.Sign(want[at] - r[at]), y = h * at / (N - 1); for (int e = -1; e <= 1; e += 2) Chevron(near, new Vector2(e * (Mathf.Max(want[at], r[at]) + .18f + (s > 0 ? u : 1 - u) * .55f), y), new Vector2(e * s, 0), fade); } }
        }
        void Chevron(Place near, Vector2 p, Vector2 d, float a) { var n = new Vector2(-d.y, d.x) * .13f; var tip = near(p.x + d.x * .07f, p.y + d.y * .07f); for (int s = -1; s <= 1; s += 2) { var e = near(p.x - d.x * .07f + n.x * s, p.y - d.y * .07f + n.y * s); Fx.Line(e, tip, .062f, Ink.A(a * .7f), 1, 0); Fx.Line(e, tip, .040f, Color.white.A(a), 1, 0); } }

        void Pal(int k, Vector3 p, Quaternion q, float size, string eyes, float blink, float squash = 1) { var s = new Vector3(1 / Mathf.Sqrt(squash), squash, 1 / Mathf.Sqrt(squash)) * size; Gfx.Mesh("pal" + k, p, q, s, Color.white); Gfx.Mesh(eyes, p + q * Vector3.Scale(EYE[k] + new Vector3(0, 0, eyes is "sleep" or "glad" ? .035f : 0), s), q, Vector3.Scale(s, new Vector3(BIG[k], BIG[k] * blink, BIG[k])), Color.white); }
        void Paws(int k, Vector3 l, Vector3 r2, Quaternion q, float size) { if (k == 2) return; Gfx.Mesh("paw", l, q, Vector3.one * size, Gfx.Hex(COAT[k])); Gfx.Mesh("paw", r2, q, Vector3.one * size, Gfx.Hex(COAT[k])); }
        static readonly Quaternion Face = Quaternion.Euler(0, 180, 0);

        protected override void Draw()
        {
            float low = preview ? 1 : Mathf.Clamp01(time / 9), fl = 1 + .08f * Mathf.Sin(T * 13) + .05f * Mathf.Sin(T * 29); Gfx.World(Gfx.Hex("#9a86b4"), Gfx.Hex("#7a4a3a"), Gfx.Hex("#ffc27a"), Gfx.Hex("#4a1e30"), Gfx.Hex("#5a2420"), Gfx.Hex("#5a2420"), 30, 60); Gfx.Sun(new Vector3(.62f, -.62f, .55f), Gfx.Hex("#ffbe78"), Mathf.Lerp(.95f, 1.35f, low), .85f); var flame = Candle + Vector3.up * (.24f + CandleH + .22f); Gfx.Lamp(flame, 6.5f, Gfx.Hex("#ffa040"), ended ? 0 : .9f * fl); cam.backgroundColor = Gfx.Hex("#4a1c18");
            Gfx.One(quad, Matrix4x4.TRS(new Vector3(0, 7, 4.9f), Quaternion.Euler(-90, 0, 0), new Vector3(30, 1, 30)), wall, false); Gfx.One(quad, Matrix4x4.TRS(new Vector3(0, -.44f, -2.3f), Quaternion.identity, new Vector3(20, 1, 10.4f)), wood, false); Gfx.One(quad, Matrix4x4.TRS(new Vector3(0, -2.45f, 2.9f), Quaternion.Euler(90, 0, 0), new Vector3(20, 1, 4)), wood, false); Room(); Shelf();

            // the pot, the wheel under it, and whoever waits for it
            float rock = showT > .42f && showT > 0 ? Mathf.Sin((showT - .42f) * 26) * 5 * Mathf.Exp(-(showT - .42f) * 6) : 0, fall = Mathf.Clamp01(dropT / .22f), away = showT > .86f ? Ease.In((showT - .86f) / .30f) : 0; if (!landed && fall >= 1) { landed = true; Snd.Play((int)Sfx.Drop, .6f); Rig.Shake(.10f); for (int i = 0; i < 10; i++) { float a = i * .63f; Fx.Add(new Fx.P { pos = new Vector3(Mathf.Cos(a), .1f, Mathf.Sin(a)), vel = new Vector3(Mathf.Cos(a) * 2.6f, 2, Mathf.Sin(a) * 2.6f), grav = 10, life = .5f, s0 = .07f, s1 = .03f, col = Gfx.Hex("#b85a32"), kind = 4, floor = -.02f }); } }
            Gfx.Mesh("pan", Vector3.zero, Quaternion.identity, Vector3.one, Color.white); Gfx.Mesh("wheel", Vector3.zero, Quaternion.Euler(0, -spin * 57.3f, 0), Vector3.one, Color.white);
            if (!ended || shelf.Count < made + 1)
            {
                float sq = dropT < .7f && dropT > .22f ? 1 - .22f * Mathf.Exp(-(dropT - .22f) * 8) * Mathf.Cos((dropT - .22f) * 24) : 1, sway = wobble > 0 ? Mathf.Sin(T * 34) * .10f * wobble * 2 : 0; Lathe(pot, SIDES, 1); var at = Vector3.up * ((1 - fall) * (1 - fall) * 0 + (1 - Ease.In(fall)) * 5.5f + away * 7); var q = Quaternion.Euler(0, 0, rock) * Quaternion.Euler(0, -spin * 57.3f, 0); float glaze = showT > 0 && good ? Mathf.Clamp01(showT / .50f) : 0, flash = showT > 0 && good ? .55f * Mathf.Exp(-showT * 9) : 0;
                var mx = Matrix4x4.TRS(at, q, new Vector3(1 / Mathf.Sqrt(sq), sq, 1 / Mathf.Sqrt(sq))); if (sway != 0) { mx.m01 = sway; } Gfx.One(pot, mx, art.extra, true, true, Glaze.linear, new Vector4(glaze, flash, 1, (level + 1) % 4)); Waiting(at, Quaternion.Euler(0, 0, rock));
            }
            CandleDraw(flame, fl); Outline(); Hand(); HudDraw();
        }
        float CandleH => Mathf.Max(.06f, 1.25f * (preview ? .8f : Mathf.Clamp01(time / CANDLE)));
        void CandleDraw(Vector3 flame, float fl)
        {
            Gfx.Mesh("holder", Candle + Vector3.down * .44f, Quaternion.Euler(0, 30, 0), Vector3.one, Color.white); Gfx.Mesh("stick", Candle + Vector3.down * .25f, Quaternion.identity, new Vector3(1, CandleH + .25f, 1), Color.white); if (ended) return; flame.y = Candle.y + CandleH + .20f; bool hot = !preview && time < 5, fast = still > 4; float s = (fast ? 1.6f : 1) * fl; Fx.Quad(flame + Vector3.up * .06f, .17f * s, Gfx.Hex("#ff8a2a"), 4, .7f); Fx.Quad(flame + Vector3.up * .02f, .10f * s, Gfx.Hex("#fff0a0"), 4, .5f); Fx.Quad(flame, 1.7f * s, new Color(1, .55f, .2f, .30f));
            if (!preview) Hud.World(Mathf.CeilToInt(Mathf.Max(0, time)).ToString(), flame + Vector3.up * .62f, hot ? .50f + .06f * Mathf.Abs(Mathf.Sin(T * 7)) : .40f, hot ? Gfx.Hex("#ff7a66") : Cream, Ink);
        }

        /// <summary>The animal leans and peeps behind the table while the pot grows, then hops in: a good fit sleeps, a bad one sticks and waves.</summary>
        void Waiting(Vector3 at, Quaternion rock)
        {
            float up = Ease.Back(Mathf.Clamp01(popT / .35f)); var home = new Vector3(-1.95f, -.44f + UP[kind] * up - (1 - up) * 1.6f, 3.1f); float lean = Mathf.Sin(T * 1.7f) * 4 + shown * -6, nod = Mathf.Sin(T * 3.1f) * 3 * shown, blink = Mathf.Repeat(T * .33f, 1) < .04f ? .12f : 1; var q = Quaternion.Euler(0, -14, lean) * Quaternion.Euler(nod, 0, 0);
            if (showT <= .10f || showT <= 0) { float bob = .05f * Mathf.Abs(Mathf.Sin(T * 2.6f)) * (1 + shown * 1.6f); string e = shown > .82f ? "wow" : touching && wetness > .3f || shown > .5f ? "eyes" : Mathf.Repeat(T, 7) > 5.6f ? "sleep" : "eyes"; Pal(kind, home + Vector3.up * bob, q * Face, 1.05f, e, e == "eyes" ? blink : 1); float lift = kind == 1 ? 0 : 1; if (lift > 0) Paws(kind, new Vector3(home.x - .52f, -.40f - (1 - up), 2.72f), new Vector3(home.x + .52f, -.40f - (1 - up), 2.72f), Face, 1); return; }
            float j = Mathf.Clamp01((showT - .10f) / .32f), rim = h + .04f; var top = at + rock * new Vector3(0, rim, 0); float tilt = 0, sit = 0, sq = 1; if (j >= 1) { float u = showT - .42f; sq = 1 - .28f * Mathf.Exp(-u * 9) * Mathf.Cos(u * 26); if (!good) { sit = .30f; tilt = 24 + Mathf.Sin(T * 17) * 6; } } var p = Vector3.Lerp(home, top + Vector3.up * sit, j) + Vector3.up * (2.2f + h * .3f) * 4 * j * (1 - j) * (j < 1 ? 1 : 0); q = j < 1 ? Quaternion.Euler(0, 0, -360 * Ease.S(j) * (good ? 0 : 1)) : rock * Quaternion.Euler(0, 0, tilt);
            Pal(kind, p, q * Face, 1, j < 1 ? "wow" : good ? showT > .62f ? "sleep" : "glad" : "glad", 1, sq); if (j >= 1) { float rr = r[N - 1]; if (good) Paws(kind, top + new Vector3(-rr * .55f, .06f, -rr * .80f), top + new Vector3(rr * .55f, .06f, -rr * .80f), Face, .95f); else { float w = Mathf.Sin(T * 22) * .16f; Paws(kind, p + q * new Vector3(-.78f, .35f + w, -.25f), p + q * new Vector3(.78f, .35f - w, -.25f), Face, 1); } }
        }

        void Shelf()
        {
            int rows = Mathf.Max(2, (shelf.Count - 1) / PER + 1 + (Over ? 1 : 0)); for (int i = 0; i < rows; i++) Gfx.Mesh("board", new Vector3(0, SHELF + i * ROW, 4.2f), Quaternion.identity, Vector3.one, Color.white);
            for (int i = 0; i < shelf.Count; i++)
            {
                var d = shelf[i]; int row = i / PER, col = i % PER; var to = new Vector3((col - (PER - 1) / 2f) * 1.12f, SHELF + row * ROW, 4.0f); float u = Ease.Out(Mathf.Clamp01((T - d.born) / .55f)), k = Mathf.Lerp(.8f, Mathf.Min(EACH, (ROW - .30f) / (d.high + HEAD[d.kind])), u); var p = Vector3.Lerp(new Vector3(0, 7.2f, 1), to, u); if (u >= 1) { float w = T - d.born - .55f; k *= 1 + .12f * Mathf.Exp(-w * 7) * Mathf.Cos(w * 28); }
                Gfx.One(d.m, Matrix4x4.TRS(p, Quaternion.Euler(0, i * 67, 0), Vector3.one * k), art.extra, true, true, d.glaze.linear, new Vector4(d.good ? 1 : 0, 0, 0, d.look)); float br = Mathf.Sin(T * 2.1f + i * 1.3f); Pal(d.kind, p + Vector3.up * (d.high + (d.good ? .04f + br * .03f : .34f)) * k, Quaternion.Euler(0, 0, d.good ? br * 2 : d.tilt + br * 5) * Face, k, d.good ? "sleep" : "glad", 1);
                if (d.good && Over && Mathf.Repeat(T * .45f + i * .37f, 1) is var z && z < .8f) Hud.World("z", p + new Vector3(.30f + z * .22f, (d.high + 1.2f) * k + z * .45f, -.3f), .10f + .10f * z, Cream.A(Mathf.Sin(z / .8f * Mathf.PI) * .9f), Ink.A(0));
            }
        }
        void Room()
        {
            Gfx.Mesh("sponge", new Vector3(2.35f, -.44f, -1.75f), Quaternion.Euler(0, 24, 0), Vector3.one * .95f, Color.white); Gfx.Mesh("water", new Vector3(-2.35f, -.44f, -1.55f), Quaternion.identity, Vector3.one * .95f, Color.white); Gfx.Mesh("tool", new Vector3(-1.15f, -.44f, -3.35f), Quaternion.Euler(0, 24, 0), Vector3.one, Color.white); Gfx.Mesh("tool", new Vector3(-.75f, -.44f, -3.85f), Quaternion.Euler(0, 12, 0), Vector3.one * .9f, Gfx.Hex("#d0b0a0"));
            Gfx.Mesh("jar", new Vector3(3.35f, -.44f, 1.9f), Quaternion.identity, Vector3.one * 1.1f, Gfx.Hex("#3f86a8")); Gfx.Mesh("plant", new Vector3(-3.6f, -.44f, 1.7f), Quaternion.Euler(0, 40, 0), Vector3.one * 1.5f, Color.white); for (int i = 0; i < 9; i++) { float x = (i - 4) * .86f, y = 3.55f - .035f * (16 - (i - 4) * (i - 4)); Gfx.Mesh("bunting", new Vector3(x, y, 4.7f), Quaternion.Euler(0, 0, (i - 4) * 3 + Mathf.Sin(T * 1.3f + i) * 3), Vector3.one * .85f, Gfx.Hex(GLAZE[i % 5])); }
            for (int i = 0; i < 14; i++) { float a = i * 1.7f + T * .11f; var p = new Vector3(Mathf.Sin(a) * 2.6f, 1 + Mathf.Repeat(i * .73f + T * .06f, 1) * 5, 1.5f + Mathf.Cos(a * 1.3f) * 2); Fx.Quad(p, .022f, new Color(1, .75f, .45f, .5f), 0, 1); }
        }
        void Hand() { if (!Bot || !botDown || showT > 0 || ended) return; var g = OnClay(bot); var p = Vector3.Lerp(cam.transform.position, new Vector3(g.x, g.y, 0), .62f); Fx.Quad(p, .16f, Color.white.A(.55f), 1, 0); Fx.Quad(p, .23f, Color.white.A(.6f), 2, .4f); }

        static float TitleY => Mathf.Max(Hud.H * .20f, Hud.Top + 80); string words = "DRAG OUT TO WIDEN";
        void HudDraw()
        {
            float top = Hud.Top + 26; Hud.Text(Score.ToString(), 206, top, Score >= 10000 ? 34 : 40, Color.white, Ink); if (streak > 1 && !Over) Hud.Text("x" + (streak == 2 ? "1.5" : streak == 3 ? "2" : "2.5"), 398, top, 18, Honey, Ink, 1);
            if (!Over && showT <= 0) { float w = 150, y = top + 38; Hud.Box(206, y, w + 8, 17, 8.5f, Ink.A(.6f), Cream.A(.5f)); Hud.Box(206 - w / 2 + w * shown / 2, y, Mathf.Max(9, w * shown), 10, 5, Color.Lerp(Honey, Mint, Mathf.InverseLerp(.6f, .92f, shown)), Color.clear); }
            if (!preview && !Over && showT <= 0 && level <= 2 && dropT > .3f) { Worst(out int at, out bool upj); if (at >= 0 || upj) words = upj ? "DRAG UP TO STRETCH" : want[at] > r[at] ? "DRAG OUT TO WIDEN" : "DRAG IN TO SQUEEZE"; Hud.Text(words, 206, Hud.H - 64, 23, Color.white, Ink); }
            if (Over && !preview) { float k = Ease.Back(Mathf.Clamp01((endT - .2f) * 3)); if (k > 0) { Hud.Text(snug == 0 ? "GOOD NIGHT!" : "ALL TUCKED IN!", 206, TitleY, 34 * k, Color.white, Ink); Hud.Text(snug + (snug == 1 ? " SNUG POT" : " SNUG POTS"), 206, TitleY + 40, 24 * k, Honey, Ink); } }
        }
    }
}
