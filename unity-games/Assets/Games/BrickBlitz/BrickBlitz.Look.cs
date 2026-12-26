using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Brick Blitz looks and sounds like: heavy glass in a dark gallery, lit by the ball. Every sound is glass: rubbed, struck, broken.</summary>
    public sealed partial class BrickBlitz
    {
        enum Sfx { Bar = 1, Wall, Crack, Break, Prism, Let, Serve, Lost, Clear, End, All }
        static readonly Color[] GLASS = { C("#ff2f2a"), C("#ffae1a"), C("#1f9bff"), C("#28d070"), C("#b04cff"), C("#ff5a9c"), C("#eaf6ff") }; static readonly Color Pale = C("#f2e9d8"), Dim = C("#8f8a84"), Night = new(0, 0, 0, .75f), Lamp = C("#ffe0a8"); static Color C(string h) => Gfx.Hex(h);
        Mesh pane, heavy, bar, shard, wall, patch; Material light; struct Bit { public Vector3 p, v, s; public Quaternion q; public Vector3 spin; public float life; public Color c; public bool clear; } readonly List<Bit> bits = new(); readonly Vector4[] lamps = new Vector4[4]; readonly float[] glow = new float[4]; bool warned; float wordT, missT, winT; string word = "", sub_ = ""; readonly List<(Vector2 p, float t)> trail = new();

        protected override void DefineSounds(Synth s)
        {
            float lp = 0; float Ting(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) * Mathf.Exp(-t / d) + .5f * Synth.Sin(t, hz * 2.76f) * Mathf.Exp(-t / d * 2.2f) + .28f * Synth.Sin(t, hz * 5.4f) * Mathf.Exp(-t / d * 5)) * Mathf.Min(1, t * 900);
            s.Sfx((int)Sfx.Bar, .9f, t => Ting(t, 587, .30f) * .42f); s.Sfx((int)Sfx.Wall, .25f, t => Synth.Slide(t, 260, 150, 30) * Mathf.Exp(-t * 26) * .35f);
            s.Sfx((int)Sfx.Crack, .4f, t => { float n = Synth.Noise(); lp += (n - lp) * .5f; return (n - lp) * Mathf.Exp(-t * 55) * .9f + Ting(t, 1244, .09f) * .35f + (t > .05f ? (n - lp) * Mathf.Exp(-(t - .05f) * 90) * .4f : 0); });
            var chips = new (float at, float hz, float v)[16]; var r = new Rng(77); for (int i = 0; i < 16; i++) chips[i] = (.02f + r.F() * r.F() * .55f, r.R(2200, 6200), r.R(.10f, .34f));
            s.Sfx((int)Sfx.Break, 1.2f, t => { float n = Synth.Noise(); lp += (n - lp) * .35f; float o = (n - lp) * (Mathf.Exp(-t * 28) * .85f + Mathf.Exp(-t * 7) * .10f) + Synth.Slide(t, 190, 80, 25) * Mathf.Exp(-t * 22) * .5f; foreach (var (at, hz, v) in chips) { float u = t - at; if (u > 0 && u < .25f) o += Synth.Sin(u, hz) * Mathf.Exp(-u * 34) * v * .55f; } return o * .8f; });
            s.Sfx((int)Sfx.Prism, 1.4f, t => { float o = 0; int[] k = { 74, 81, 86, 90, 93 }; for (int i = 0; i < 5; i++) o += Ting(t - i * .045f, Synth.Hz(k[i]), .4f); return o * .16f; });
            s.Sfx((int)Sfx.Let, .35f, t => Synth.Sin(t, 1480 + 60 * Mathf.Sin(t * 190)) * Mathf.Exp(-t * 11) * .16f); s.Sfx((int)Sfx.Serve, .6f, t => Synth.Sin(t, 293 + 300 * t) * Mathf.Min(1, t * 9) * Mathf.Exp(-t * 7) * .5f);
            s.Sfx((int)Sfx.Lost, 1.5f, t => (Synth.Slide(t, 392, 98, 2.4f) + .4f * Synth.Slide(t, 588, 147, 2.4f)) * Mathf.Exp(-t * 2.6f) * Mathf.Min(1, t * 40) * .45f);
            s.Sfx((int)Sfx.Clear, 2.2f, t => { float o = 0; int[] k = { 62, 69, 74, 78, 81, 86 }; for (int i = 0; i < 6; i++) o += Ting(t - i * .08f, Synth.Hz(k[i]), .7f); return o * .16f; }); s.Sfx((int)Sfx.All, 3.0f, t => { float o = 0; int[] k = { 50, 57, 62, 66, 69, 74, 78, 81, 86, 90 }; for (int i = 0; i < 10; i++) o += Ting(t - i * .10f, Synth.Hz(k[i]), 1.1f); return o * .13f; });
            s.Sfx((int)Sfx.End, 2.0f, t => (Ting(t, 293, .8f) + Ting(t - .25f, 233, .9f) + Ting(t - .5f, 196, 1.1f)) * .3f);
            // rubbed glasses in a big room, and one low string now and then; the player's own strokes are the tune
            Song.Voice rub = (t, hz, len) => { float a = Mathf.Min(1, t * .9f), w = 1 + .0016f * Mathf.Sin(t * 27); return a * (Synth.Sin(t, hz * w) + .22f * Synth.Sin(t, hz * 2 * w) + .10f * Synth.Sin(t, hz * 3.01f)) * (.85f + .15f * Mathf.Sin(t * 5.1f)); }, low = (t, hz, len) => (Synth.Sin(t, hz) + .4f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 3)) * Mathf.Exp(-t * 1.5f) * Mathf.Min(1, t * 60);
            var m = new Song { bpm = 76, bars = 8, gain = .5f }; int[][] ch = { new[] { 50, 69, 74, 78 }, new[] { 47, 66, 74, 78 }, new[] { 43, 67, 71, 78 }, new[] { 45, 64, 71, 76 } }; for (int b = 0; b < 8; b++) { var k = ch[b / 2]; if (b % 2 == 0) for (int i = 1; i < 4; i++) m.Add(rub, b * 4 + (i - 1) * .5f, 7.4f, k[i], .10f, 1.2f); m.Add(low, b * 4, 2, k[0], .42f, .8f); m.Add(low, b * 4 + 2.5f, 1.4f, k[0] + (b % 2 == 0 ? 7 : 12), .22f, .6f); }
            s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ cutting glass
        static Mesh Slab(float w, float h, float deep, float cut)
        {
            var v = new List<Vector3>(); var n = new List<Vector3>(); var t = new List<int>(); void Q(Vector3 a, Vector3 b, Vector3 c, Vector3 d) { var m = Vector3.Cross(b - a, d - a).normalized; var mid = (a + b + c + d) / 4; if (Vector3.Dot(m, mid) < 0) m = -m; int o = v.Count; v.Add(a); v.Add(b); v.Add(c); v.Add(d); for (int i = 0; i < 4; i++) n.Add(m); t.AddRange(new[] { o, o + 1, o + 2, o, o + 2, o + 3 }); }
            float x = w / 2, y = h / 2, z = deep / 2, i0 = x - cut, j0 = y - cut, f = -z, g = -z + cut * .75f; Q(new(-i0, -j0, f), new(i0, -j0, f), new(i0, j0, f), new(-i0, j0, f)); Vector3[] a0 = { new(-i0, -j0, f), new(i0, -j0, f), new(i0, j0, f), new(-i0, j0, f) }, a1 = { new(-x, -y, g), new(x, -y, g), new(x, y, g), new(-x, y, g) }, a2 = { new(-x, -y, z), new(x, -y, z), new(x, y, z), new(-x, y, z) }; for (int k = 0; k < 4; k++) { int l = (k + 1) % 4; Q(a0[k], a0[l], a1[l], a1[k]); Q(a1[k], a1[l], a2[l], a2[k]); }
            var mesh = new Mesh { name = "glass" }; mesh.SetVertices(v); mesh.SetNormals(n); mesh.SetTriangles(t, 0); mesh.RecalculateBounds(); return mesh;
        }
        static Mesh Splinter() { var p = new Vector3[] { new(-.5f, -.45f, 0), new(.55f, -.3f, 0), new(-.05f, .6f, 0) }; var v = new List<Vector3>(); var n = new List<Vector3>(); var t = new List<int>(); void T(Vector3 a, Vector3 b, Vector3 c) { var m = Vector3.Cross(b - a, c - a).normalized; int o = v.Count; v.Add(a); v.Add(b); v.Add(c); for (int i = 0; i < 3; i++) n.Add(m); t.Add(o); t.Add(o + 1); t.Add(o + 2); } var d = new Vector3(0, 0, .16f); T(p[0] - d, p[1] - d, p[2] - d); T(p[0] + d, p[2] + d, p[1] + d); for (int i = 0; i < 3; i++) { var a = p[i]; var b = p[(i + 1) % 3]; T(a - d, a + d, b + d); T(a - d, b + d, b - d); } var mesh = new Mesh { name = "splinter" }; mesh.SetVertices(v); mesh.SetNormals(n); mesh.SetTriangles(t, 0); mesh.RecalculateBounds(); return mesh; }
        protected override void Build() { pane = Slab(PW, PH, .62f, .13f); heavy = Slab(PW, PH, 1.05f, .20f); bar = Slab(1, .40f, .5f, .10f); shard = Splinter(); wall = Slab(40, 50, .1f, .01f); patch = Slab(1, 1, .01f, .001f); light = new Material(art.extra) { renderQueue = 2900 }; light.SetFloat("_Src", 1); light.SetFloat("_Dst", 1); light.SetFloat("_Zw", 0); }
        void Eye() { Rig.hfov = 24; Rig.Look(new Vector3(0, -1.2f, -5 / Mathf.Tan(12 * Mathf.Deg2Rad)), Vector3.zero, Vector3.up); }
        void LookBegin() { Eye(); letWas = -9; System.Array.Clear(lamps, 0, 4); bits.Clear(); trail.Clear(); warned = false; wordT = missT = winT = barHot = 0; word = sub_ = ""; for (int i = 0; i < 4; i++) glow[i] = 0; }

        // ------------------------------------------------------------------ what happens
        static readonly int[] TUNE = { 0, 2, 4, 7, 9, 12, 14, 16, 19, 21 }; static float Up(int n) => Mathf.Pow(2, TUNE[Mathf.Clamp(n, 0, 9)] / 12f);
        void Say(string a, string b, float t) { word = a; sub_ = b; wordT = t; }
        void NewWindow() { winT = 1; if (stage > 0 || !Bot) Say("WINDOW " + (stage + 1), stage == 0 ? "" : "", 1.5f); }
        void Served() => Snd.Play((int)Sfx.Serve, .5f); void OnBar(Ball b) => Snd.Play((int)Sfx.Bar, .55f, 1, .03f, b.p.x / 10); void Wall(Ball b) => Snd.Play((int)Sfx.Wall, .4f, 1, .05f, b.p.x / 10); void Missed() { Snd.Play((int)Sfx.Lost, .8f); missT = 1; Say(spare == 0 ? "LAST LIGHT" : "", "", 1.2f); }
        void Cracked(Pane p, Vector2 at) { Snd.Play((int)Sfx.Crack, .8f, 1 + .06f * p.colour, .02f, p.x / 10); Splinters(at, 5, p, .5f); }
        float letWas; void Let(Pane p) { if (Real - letWas < .08f) return; letWas = Real; Snd.Play((int)Sfx.Let, .5f, 1 + .05f * p.col); }
        void Splinters(Vector2 at, int n, Pane p, float size) { for (int i = 0; i < n && bits.Count < 170; i++) { bool whole = size > .9f; var o = whole ? new Vector3(p.x + Random.Range(-.5f, .5f) * PW, p.y + Random.Range(-.5f, .5f) * ph, Random.Range(-.2f, .2f)) : new Vector3(at.x, at.y, -.2f); var d = (Vector2)o - at; float s = Random.Range(.16f, .52f) * size; bits.Add(new Bit { p = o, v = new Vector3(d.x * 4 + Random.Range(-1.5f, 1.5f), d.y * 3 + Random.Range(-.5f, 3.2f), Random.Range(-3.5f, .5f)), s = new Vector3(s, s * Random.Range(.6f, 1.6f), Random.Range(.4f, .9f)), q = Random.rotation, spin = Random.insideUnitSphere * 420, life = Random.Range(.9f, 1.7f), c = GLASS[p.colour], clear = p.prism }); } }
        void Shattered(Pane p, Vector2 at, int pay) { Splinters(at, 13, p, 1); var w = new Vector3(p.x, p.y, -.6f); Fx.Glow(w, (p.prism ? Pale : GLASS[p.colour]).A(.55f), 1.2f, .22f, 1.9f); Snd.Play((int)Sfx.Break, .8f, .82f + .05f * Mathf.Min(chain, 9), .03f, p.x / 10); Snd.Play((int)Sfx.Bar, .34f, Up(chain - 1) * 2, .02f); if (p.prism) { Snd.Play((int)Sfx.Prism, .7f); for (int i = 0; i < 6; i++) Fx.Glow(w + new Vector3((i - 2.5f) * .3f, 0, 0), GLASS[i].A(.5f), .6f, .5f, 2.4f); } if (!preview || chain > 2) Hud.PopWorld("+" + pay, w + new Vector3(0, 0, -.3f), .42f + .025f * Mathf.Min(chain, 10), Pale, Night, .8f, .7f); if (chain > 3) Rig.Shake(.05f + .02f * Mathf.Min(chain, 8)); }
        void Cleared(int pay) { Snd.Play((int)Sfx.Clear, .8f); Hud.PopHud("+" + pay, 206, Hud.H * .42f, 34, Pale, Night, 1.3f); }
        void Hurt() { Snd.Play((int)Sfx.Wall, .9f, .6f); Rig.Shake(.25f); if (!warned && !Bot) { warned = true; Say("MIND THE GLASS", "", 1.2f); } }
        void Lost() { Snd.Duck(.3f, 1, .5f); Snd.Play((int)(all ? Sfx.All : Sfx.End), .8f); }
        void Lively(float dt)
        {
            if (dt <= 0) return; wordT -= dt; missT = Mathf.MoveTowards(missT, 0, dt * 1.5f); winT = Mathf.MoveTowards(winT, 0, dt * 1.4f); barHot = Mathf.MoveTowards(barHot, 0, dt * 4); for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.life -= dt; b.v.y -= 17 * dt; b.p += b.v * dt; b.q = (Quaternion.Euler(b.spin * dt) * b.q).normalized; if (b.p.y < Floor - .5f && b.v.y < 0) { b.v.y *= -.28f; b.v.x *= .6f; b.spin *= .5f; } bits[i] = b; if (b.life <= 0) bits.RemoveAt(i); }
            for (int i = 0; i < 4; i++) { bool on = i < balls.Count && !over; glow[i] = Mathf.Lerp(glow[i], on ? .85f + .5f * balls[i].hot : all && i == 0 ? 1 : 0, Ease.K(9, dt)); if (i < balls.Count) lamps[i] = new Vector4(balls[i].p.x, balls[i].p.y, 0, 0); }
            if (!over) foreach (var b in balls) if (!b.held) trail.Add((b.p, .22f)); for (int i = trail.Count - 1; i >= 0; i--) { var q = trail[i]; q.t -= dt; trail[i] = q; if (q.t <= 0) trail.RemoveAt(i); }
        }
        void Put(Mesh m, Vector3 p, Quaternion q, Vector3 s, Color c, float kind, float crack = 0, float from_ = 0, float lit = 0) => Gfx.Mesh(m, Matrix4x4.TRS(p, q, s), c, new Vector4(crack, from_, kind, lit), art.extra, false);
        protected override void Draw()
        {
            Eye(); cam.backgroundColor = Color.black; for (int i = 0; i < 4; i++) lamps[i].w = glow[i]; Shader.SetGlobalVectorArray("_BbBall", lamps); Shader.SetGlobalVector("_BbRoom", new Vector4(High / 2, Floor, Real, 0));
            Put(wall, new Vector3(0, 0, 2.4f), Quaternion.identity, Vector3.one, Color.white, 1); float slide = Ease.S(Mathf.Clamp01(entering)) * 9;
            foreach (var p in panes)
            {
                if (p.gone) continue; float sh = p.shake > 0 ? Mathf.Sin(Real * 90 + p.col) * .035f : 0; var at = new Vector3(p.x + sh, p.y + slide * (1 + .1f * p.row), 0); float near = 0; for (int i = 0; i < 4; i++) near += glow[i] / (1 + ((Vector2)at - (Vector2)lamps[i]).sqrMagnitude * .35f); var c = GLASS[p.colour]; 
                // each ball throws the colour of the pane on the wall, on the side away from it
                for (int i = 0; i < 4; i++) { if (glow[i] < .05f) continue; Vector2 away = (Vector2)at - (Vector2)lamps[i]; float m = away.magnitude, w = glow[i] / (1 + m * m * .045f); if (w < .06f) continue; var q = (Vector2)at + away * .38f + away / (m + .01f) * .5f; float a = Mathf.Atan2(away.y, away.x) * Mathf.Rad2Deg; Gfx.Mesh(patch, Matrix4x4.TRS(new Vector3(q.x, q.y, 2.25f), Quaternion.Euler(0, 0, a - 90), new Vector3(PW * 1.35f, 1.5f + m * .42f, 1)), c, new Vector4(0, 0, 4, .36f * w), light, false); }
                float pack = Mathf.Floor((p.crackAt + 1) * 64) + Mathf.Clamp(p.crackBy + .5f, 0, .99f) / 1.25f; Put(p.most > 1 ? heavy : pane, at, Quaternion.Euler(0, 0, sh * 30), new Vector3(1, ph / PH, 1), c, p.prism ? 2 : p.most > 1 ? .3f : 0, p.hits < p.most || p.loose && p.shake <= 0 ? 1 : 0, pack);
                if (p.prism) for (int i = 0; i < 6; i++) Fx.Quad(at + new Vector3(-.5f + i * .2f, -.02f, -.45f), .20f, GLASS[i].A(.30f + .4f * near), 0);
            }
            foreach (var b in bits) Put(shard, b.p, b.q, b.s * Mathf.Clamp01(b.life * 3), b.c, b.clear ? 2 : 0, 0, 0, .02f); var bp = new Vector3(barX, BarY, 0); Put(bar, bp, Quaternion.Euler(0, 0, Mathf.Clamp((barX - barWas) * -2.5f, -4, 4)), new Vector3(BarW, 1, 1), Color.Lerp(C("#fff1d6"), C("#ff5a4a"), short_ > 0 ? .7f : 0), 2, 0, 0, .62f + .4f * barHot);
            for (int i = 0; i < 3; i++) Fx.Quad(bp + new Vector3((i - 1) * BarW * .3f, -.02f, -.3f), .55f, (short_ > 0 ? GLASS[0] : Lamp).A(.30f + .3f * barHot), 0); foreach (var (p, t) in trail) Fx.Quad(new Vector3(p.x, p.y, 0), .34f * t / .22f, Lamp.A(.16f * t / .22f), 0); if (!over) foreach (var b in balls) { var p = new Vector3(b.p.x, b.p.y, -.1f); Fx.Quad(p, .25f, Color.white, 1); Fx.Quad(p, .95f + .3f * b.hot, Lamp.A(.75f), 0); Fx.Quad(p, 2.6f, Lamp.A(.10f), 0); } HudDraw();
        }
        void HudDraw()
        {
            float hy = Hud.Top + 12; string sc = Score.ToString(); Hud.Text(sc, 206, hy, Mathf.Min(36, 180 / Hud.Width(sc, 1)), Pale, Night); for (int i = 0; i < MOST; i++) { float x = 26 + i * 22; bool on = i < spare; Hud.Box(x, hy, on ? 13 : 5, on ? 13 : 5, on ? 6.5f : 2.5f, on ? Color.white : Dim.A(.6f), on ? Lamp.A(.5f) : Night); } Hud.Text((stage + 1) + "/" + STAGES, 392, hy, 19, Dim, Night, 1); if (Hud.quiet) return; float y0 = Mathf.Max(Mathf.Lerp(Hud.H / 2 + 20, Hud.H * .62f, .5f), Seen(new Vector3(0, lowest, -.4f)).y + 30);
            if (over) { if (lone > .4f) { float k = Mathf.Clamp01((lone - .4f) * 2.5f); string end = all ? "ALL CLEAR" : "LIGHT OUT"; Hud.Text(end, 206, Hud.H * .47f, Mathf.Min(50, 350 / Hud.Width(end, 1)), Pale.A(k), Night.A(k * .8f)); Hud.Text(broken + " PANES   BEST ROW " + best, 206, Hud.H * .47f + 44, 17, Dim.A(k), Night.A(k * .8f)); } return; }
            if (chain > 2) Hud.Text("ROW " + chain, 206, hy + 34, 17, Lamp, Night); if (Bot) return; if (!begun) { Hud.Text("SLIDE THE BAR", 206, y0, 30, Pale, Night); Hud.Text("KEEP THE LIGHT IN THE AIR", 206, y0 + 32, 15, Dim, Night); } else if (wordT > 0 && word != "") { float k = Mathf.Clamp01(wordT * 3); Hud.Text(word, 206, y0, word[0] == 'M' ? 20 : 32, Pale.A(k), Night.A(k * .8f)); }
        }
    }
}
