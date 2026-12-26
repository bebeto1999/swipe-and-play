using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Drive Over looks and sounds like: a blueprint come alive. White lines on blue paper, a white truck with a bottle of yellow ink, a draughtsman's tools as machines, and the pencil that draws the way.</summary>
    public sealed partial class DriveOver
    {
        enum Sfx { Pass = 1, Splat, Twang, Thump, Ratchet, Sharpen, Home, Out, Warn, Click, Rub, Draw } const int MOTOR = 20; const float FLOOR = -1.7f, WIDE = 1.15f; static float Short => Mathf.Clamp01((760 - Hud.H) / 200); static float AHEAD => 20 - 4.5f * Short;
        static readonly Color Paper = Gfx.Hex("#0e2f78"), White = Gfx.Hex("#f0f7ff"), Gold = Gfx.Hex("#ffd84a"), Red = Gfx.Hex("#ff5f57"), Green = Gfx.Hex("#4fe39a"), Pale = Gfx.Hex("#7fb0f0");
        Mesh sky, way, sheet; readonly Dictionary<string, Mesh> d3 = new(); Vector3 view, fallAt, fallDir; float motor, wheel, wordT, lp, backT, drawn, late; bool runOn, warned; string word = "", sub_ = ""; Color wordC; Tool near, stopFor; readonly Dictionary<Tool, bool> wasOpen = new(); readonly List<(Vector3 at, float size, float turn, float born)> blots = new();

        protected override void DefineSounds(Synth s)
        {
            float Vibe(float t, float hz, float len) => t < 0 ? 0 : (Synth.Sin(t, hz) + .22f * Synth.Sin(t, hz * 4) * Mathf.Exp(-t * 9)) * Mathf.Exp(-t / len) * (1 - .18f * Mathf.Sin(t * 34)) * Mathf.Min(1, t * 500);
            float Scratch(float t, float k) { lp += (Synth.Noise() - lp) * k; return Synth.Noise() * .35f + lp * .8f; }
            s.Sfx((int)Sfx.Pass, .5f, t => (Vibe(t, 587, .16f) + Vibe(t - .08f, 880, .22f)) * .34f + Scratch(t, .3f) * Mathf.Exp(-t * 60) * .3f);
            s.Sfx((int)Sfx.Splat, .7f, t => { lp += (Synth.Noise() - lp) * (.07f + .4f * Mathf.Exp(-t * 22)); return lp * 1.3f * Mathf.Exp(-t * 10) + Synth.Slide(t, 620, 130, 26) * Mathf.Exp(-t * 14) * .4f + Synth.Slide(Mathf.Max(0, t - .16f), 300, 760, 22) * Mathf.Exp(-Mathf.Max(0, t - .16f) * 20) * (t > .16f ? .25f : 0); });
            // a ruler held at the edge of a desk
            s.Sfx((int)Sfx.Twang, .8f, t => { float hz = 74 + 90 * Mathf.Min(1, t * 1.6f); float b = Synth.Sin(t, hz); return Mathf.Clamp(b * 2.4f, -.8f, .8f) * Mathf.Exp(-t * 5) * .45f; });
            s.Sfx((int)Sfx.Thump, .35f, t => { lp += (Synth.Noise() - lp) * .10f; return (Synth.Slide(t, 130, 48, 26) + lp * .8f) * Mathf.Exp(-t * 16); });
            s.Sfx((int)Sfx.Ratchet, .3f, t => { float g = Mathf.Repeat(t * 26, 1) / 26; return (Synth.Sin(g, 2100) + Synth.Noise() * .4f) * Mathf.Exp(-g * 260) * Mathf.Exp(-t * 5) * .4f; });
            s.Sfx((int)Sfx.Rub, .45f, t => Scratch(t, .12f) * Mathf.Abs(Mathf.Sin(t * 26)) * Synth.Env(t, .03f, .3f) * .45f);
            s.Sfx((int)Sfx.Sharpen, .8f, t => { float g = .55f + .45f * Mathf.Sin(t * 44); return Scratch(t, .5f) * g * Synth.Env(t, .04f, .35f) * .5f + Synth.Sin(t, 180 + 40 * g) * .05f * Mathf.Exp(-t * 4); });
            s.Sfx((int)Sfx.Home, 1.2f, t => { float o = 0; int[] k = { 74, 77, 81, 86 }; for (int i = 0; i < 4; i++) o += Vibe(t - i * .085f, Synth.Hz(k[i]), i == 3 ? .5f : .2f); return o * .26f + Synth.Bell(t - .34f, 2640, 2.76f, .5f, .3f) * .16f; });
            s.Sfx((int)Sfx.Out, 1.4f, t => { float o = 0; int[] k = { 69, 65, 62, 57 }; for (int i = 0; i < 4; i++) o += Vibe(t - i * .2f, Synth.Hz(k[i]), .4f); float p = Mathf.Sin(t * 31) * Mathf.Sin(t * 83); return o * .26f + (p > .3f ? Synth.Noise() * .22f * Mathf.Exp(-t * 4) : 0); });
            s.Sfx((int)Sfx.Warn, .1f, t => (Synth.Sin(t, 1760) * .6f + Synth.Sin(t, 3520) * .2f) * Mathf.Exp(-t * 50));
            s.Sfx((int)Sfx.Click, .08f, t => Scratch(t, .5f) * Mathf.Exp(-t * 80) * .8f);
            s.Sfx((int)Sfx.Draw, .22f, t => Scratch(t, .6f) * Synth.Env(t, .03f, .09f) * .3f);
            // a small two-stroke engine
            s.Sfx(MOTOR, 1f, t => { float p = Mathf.Repeat(t * 32, 1), q = Mathf.Repeat(t * 16, 1); return (Synth.Sin(p / 32, 96) * Mathf.Exp(-p * 3) * .9f + Synth.Sin(q / 16, 64) * Mathf.Exp(-q * 4) * .6f) * .6f; });
            // brushes, a walking bass and a vibraphone: a small band behind the drawing board, in D minor with a swing
            Song.Voice vibe = (t, hz, len) => (Synth.Sin(t, hz) + .2f * Synth.Sin(t, hz * 4) * Mathf.Exp(-t * 9)) * Mathf.Exp(-t * 2.6f) * (1 - .2f * Mathf.Sin(t * 33)) * Mathf.Min(1, t * 400), brush = (t, hz, len) => Synth.Noise() * Mathf.Min(1, t * 40) * Mathf.Exp(-t * 15) * .3f, wood = (t, hz, len) => (Synth.Sin(t, hz) + .4f * Synth.Sin(t, hz * 2.01f) * Mathf.Exp(-t * 12)) * Mathf.Exp(-t * 3.4f) * Mathf.Min(1, t * 200);
            var m = new Song { bpm = 138, bars = 8, gain = .40f }; const float SW = .64f; int[][] walk = { new[] { 38, 41, 45, 44 }, new[] { 43, 41, 40, 37 }, new[] { 38, 45, 41, 38 }, new[] { 36, 38, 40, 41 }, new[] { 43, 46, 50, 46 }, new[] { 41, 45, 48, 45 }, new[] { 40, 43, 46, 43 }, new[] { 45, 43, 40, 37 } }; int[][] ch = { new[] { 65, 69, 72 }, new[] { 65, 70, 74 }, new[] { 65, 69, 72 }, new[] { 64, 67, 72 }, new[] { 65, 70, 74 }, new[] { 64, 69, 72 }, new[] { 64, 67, 70 }, new[] { 61, 67, 70 } };
            float[][] tune = { new[] { 0, 74, 1 + SW, 77, 2.5f, 81 }, new[] { 0, 79, SW, 77, 1.5f, 74 }, new[] { 1, 69, 1 + SW, 72, 2, 74, 3 + SW, 77 }, new[] { 1, 76, 2 + SW, 72 }, new[] { 0, 82, 1 + SW, 81, 2 + SW, 79 }, new[] { 0, 81, SW, 77, 2, 72 }, new[] { 0, 79, 1, 76, 1 + SW, 73, 3, 70 }, new[] { 0, 69, 1 + SW, 73, 2 + SW, 76 } };
            for (int b = 0; b < 8; b++) { for (int i = 0; i < 4; i++) { float o = b * 4 + i; m.Add(wood, o, .7f, walk[b][i], .46f, .15f); m.Add(brush, o, .2f, 60, i % 2 == 0 ? .16f : .30f, .1f); m.Add(brush, o + SW, .1f, 60, .10f, .05f); if (i % 2 == 1) m.Add(Song.Snap, o, .1f, 60, .12f, .05f); } foreach (var k in ch[b]) { m.Add(vibe, b * 4 + SW, .4f, k, .06f, .3f); m.Add(vibe, b * 4 + 3, .3f, k, .05f, .2f); } for (int i = 0; i < tune[b].Length; i += 2) m.Add(vibe, b * 4 + tune[b][i], .9f, tune[b][i + 1], .22f, .5f); }
            s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ the drawings
        static Vector3 V(float x, float y, float z) => new(x, y, z); static readonly Vector3 X = Vector3.right, Y = Vector3.up, Z = Vector3.forward;
        protected override void Build()
        {
            sky = Shapes.Sphere(24, 16); const int W = Draft.WHITE, L = Draft.LIGHT, A = Draft.YELLOW, T = Draft.TINT, I = Draft.INK, F = Draft.FAINT; void Put(string n, Draft d) => d3[n] = d.Done(); var q = new Draft(); q.Face(Draft.SHEET, V(-75, 0, -75), V(75, 0, -75), V(75, 0, 75), V(-75, 0, 75)); Put("sheet", q);
            // the truck: white paper, dark ink
            q = new Draft { thick = 1.05f }; q.Box(V(0, .40f, 0), V(.46f, .09f, .84f), Draft.PAPER, Draft.PAPERSIDE, I); q.Box(V(0, .82f, .50f), V(.48f, .36f, .31f), Draft.PAPER, Draft.PAPERSIDE, I); q.Box(V(0, .60f, -.32f), V(.50f, .11f, .50f), Draft.PAPER, Draft.PAPERSIDE, I); foreach (float x in new[] { -.485f, .485f }) q.Face(Draft.DARK, V(x, .84f, .30f), V(x, .84f, .68f), V(x, 1.10f, .64f), V(x, 1.10f, .30f)); q.Face(Draft.DARK, V(-.36f, .86f, .185f), V(.36f, .86f, .185f), V(.36f, 1.08f, .185f), V(-.36f, 1.08f, .185f)); q.Face(Draft.DARK, V(-.40f, .84f, .815f), V(.40f, .84f, .815f), V(.40f, 1.1f, .815f), V(-.40f, 1.1f, .815f)); Put("truck", q);
            q = new Draft(); q.Drum(V(-.10f, 0, 0), X, Y, .27f, .27f, .20f, Draft.PAPER, Draft.DARK, I, 1.8f); foreach (float x in new[] { -.11f, .11f }) { q.Line(V(x, -.24f, 0), V(x, .24f, 0), I, 1.8f); q.Line(V(x, 0, -.24f), V(x, 0, .24f), I, 1.8f); } Put("wheel", q);
            q = new Draft(); q.Box(V(0, .36f, 0), V(.40f, .36f, .40f), Draft.GOLD, Draft.GOLD, I, 2.2f); q.Face(Draft.PAPER, V(-.41f, .20f, -.28f), V(-.41f, .20f, .28f), V(-.41f, .52f, .28f), V(-.41f, .52f, -.28f)); q.Face(Draft.PAPER, V(-.28f, .20f, -.41f), V(.28f, .20f, -.41f), V(.28f, .52f, -.41f), V(-.28f, .52f, -.41f)); q.Drum(V(0, .72f, 0), Y, X, .20f, .20f, .20f, Draft.GOLD, Draft.GOLD, I, 1.8f); q.Drum(V(0, .92f, 0), Y, X, .25f, .25f, .20f, Draft.PAPER, Draft.PAPERSIDE, I, 2); Put("bottle", q);
            // a blot of ink with drops around it
            q = new Draft(); { var p = new Vector3[26]; for (int i = 0; i < 26; i++) { float a = i * Mathf.PI * 2 / 26, r = .62f + .10f * Mathf.Sin(a * 3 + 1) + (i % 3 == 0 ? .20f + .14f * Mathf.Sin(i * 2.3f) : 0); p[i] = V(Mathf.Cos(a) * r, 0, Mathf.Sin(a) * r); } for (int i = 0; i < 26; i++) q.Face(Draft.GOLD, Vector3.zero, p[i], p[(i + 1) % 26]); foreach (var (a, r, k) in new[] { (.4f, 1.15f, .11f), (1.7f, 1.05f, .08f), (2.6f, 1.30f, .13f), (3.9f, 1.12f, .07f), (4.6f, 1.35f, .10f), (5.6f, 1.08f, .12f) }) q.Disc(V(Mathf.Cos(a) * r, 0, Mathf.Sin(a) * r), X, Z, k, Draft.GOLD); } Put("blot", q);
            // the drawbridge: one leaf, its hinge at the start, 2.2 long; the arcs show how far it swings
            q = new Draft(); q.Box(V(0, -.12f, 1.1f), V(WIDE, .12f, 1.1f)); for (int i = 1; i < 4; i++) q.Line(V(-WIDE, .01f, i * .55f), V(WIDE, .01f, i * .55f), L, 1.4f); Put("leaf", q);
            q = new Draft(); foreach (float x in new[] { -WIDE - .12f, WIDE + .12f }) { q.Arc(V(x, 0, 0), Z, Y, 2.2f, 0, 64, A, 1.6f, true); q.Line(V(x, 0, 0), V(x, 2.1f, 1.02f), F, 1.4f, true); q.Drum(V(x - .1f, -.12f, 0), X, Y, .20f, .20f, .2f, Draft.TOP, Draft.SIDE, W, 1.6f); } Put("swing", q);
            // the protractor: the way lies across it
            q = new Draft(); q.Drum(V(0, -.42f, 0), Y, X, 2.48f, 2.48f, .42f, Draft.TOP, Draft.SIDE, W, 2.2f); q.Arc(V(0, .01f, 0), X, Z, 1.95f, 0, 360, L, 1.4f); for (int i = 0; i < 36; i++) { float a = i * 10 * Mathf.Deg2Rad, r = i % 3 == 0 ? 2.08f : 2.28f; q.Line(V(Mathf.Cos(a) * r, .01f, Mathf.Sin(a) * r), V(Mathf.Cos(a) * 2.45f, .01f, Mathf.Sin(a) * 2.45f), W, 1.4f); } foreach (float x in new[] { -WIDE, WIDE }) q.Line(V(x, .02f, -2.18f), V(x, .02f, 2.18f), A, 2.6f); q.Line(V(-.35f, .02f, .5f), V(0, .02f, 1.0f), A, 2.4f); q.Line(V(.35f, .02f, .5f), V(0, .02f, 1.0f), A, 2.4f); q.Line(V(0, .02f, -1.2f), V(0, .02f, 1.0f), A, 2.4f); Put("dial", q);
            q = new Draft(); q.Arc(V(0, -.2f, 0), X, Z, 2.72f, 0, 360, L, 1.4f, true); Put("dialring", q);
            // the ruler, its front at 0, lies along -Z
            q = new Draft(); q.Box(V(0, .62f, -2.6f), V(.86f, .30f, 2.6f), Draft.TOP, Draft.SIDE); q.Face(Draft.SOLID, V(-.86f, .32f, .01f), V(.86f, .32f, .01f), V(.86f, .92f, .01f), V(-.86f, .92f, .01f)); for (int i = 1; i < 21; i++) q.Line(V(-.86f, .93f, -i * .25f), V(-.86f + (i % 4 == 0 ? .62f : .32f), .93f, -i * .25f), i % 4 == 0 ? W : L, 1.5f); Put("ruler", q);
            q = new Draft(); q.Box(V(0, -.70f, 0), V(1.15f, 1.0f, .55f)); foreach (float x in new[] { -1.02f, 1.02f }) q.Box(V(x, .75f, 0), V(.12f, .46f, .55f)); q.Line(V(-1.02f, 1.22f, 0), V(1.02f, 1.22f, 0), W, 2); Put("rail", q);
            // the stamp and its gate
            q = new Draft(); q.Box(V(0, .22f, 0), V(1.02f, .22f, 1.02f)); q.Face(Draft.SOLID, V(-1.03f, 0, -1.03f), V(-1.03f, 0, 1.03f), V(-1.03f, .16f, 1.03f), V(-1.03f, .16f, -1.03f)); q.Face(Draft.SOLID, V(-1.03f, 0, -1.03f), V(1.03f, 0, -1.03f), V(1.03f, .16f, -1.03f), V(-1.03f, .16f, -1.03f)); q.Drum(V(0, .44f, 0), Y, X, .34f, .20f, .62f, Draft.TOP, Draft.SIDE, W, 2, 5); q.Drum(V(0, 1.06f, 0), Y, X, .42f, .34f, .40f, Draft.TOP, Draft.SIDE, W, 2, 6); Put("stamp", q);
            q = new Draft(); foreach (float x in new[] { -1.55f, 1.55f }) { q.Box(V(x, 1.35f, 0), V(.13f, 3.05f, .13f)); } q.Box(V(0, 4.52f, 0), V(1.72f, .15f, .18f)); foreach (float x in new[] { -.16f, .16f }) q.Line(V(x, 4.4f, 0), V(x, 3.6f, 0), L, 1.6f, true); Put("gate", q);
            q = new Draft(); foreach (int k in new[] { -1, 1 }) q.Line(V(-.62f, 0, -.62f * k), V(.62f, 0, .62f * k), Draft.RED, 4.5f); q.Arc(Vector3.zero, X, Z, .95f, 0, 360, Draft.RED, 3.4f); Put("mark", q);
            // the eraser: half of it coloured
            q = new Draft(); q.Box(V(0, .62f, -.36f), V(.82f, .56f, .62f), Draft.PAPER, Draft.PAPERSIDE, I, 2.2f); q.Box(V(0, .62f, .60f), V(.80f, .54f, .34f), Draft.SOLID, Draft.SOLID, I, 2.2f); Put("eraser", q);
            q = new Draft(); foreach (float x in new[] { -1.0f, 1.0f }) q.Line(V(x, 0, -3.9f), V(x, 0, 3.9f), A, 1.6f, true); foreach (float z in new[] { -3.6f, 3.6f }) q.Box(V(0, -.85f, z), V(1.0f, .82f, .72f)); Put("lane", q);
            q = new Draft(); q.Box(V(0, -.08f, 0), V(WIDE - .06f, .08f, .47f), Draft.SOLID, Draft.SIDE, A, 1.8f); Put("tile", q);
            // the gauge before a machine, its tags, the danger mark
            q = new Draft(); q.Face(Draft.DARK, V(-WIDE, 0, -.32f), V(WIDE, 0, -.32f), V(WIDE, 0, .32f), V(-WIDE, 0, .32f)); q.Line(V(-WIDE, 0, -.32f), V(WIDE, 0, -.32f)); q.Line(V(-WIDE, 0, .32f), V(WIDE, 0, .32f)); q.Line(V(-WIDE, 0, -.32f), V(-WIDE, 0, .32f)); q.Line(V(WIDE, 0, -.32f), V(WIDE, 0, .32f)); Put("gauge", q);
            q = new Draft(); q.Face(Draft.SOLID, V(-1, 0, -1), V(1, 0, -1), V(1, 0, 1), V(-1, 0, 1)); Put("bar", q); q = new Draft(); q.Face(Draft.HATCH, V(-1, 0, -1), V(1, 0, -1), V(1, 0, 1), V(-1, 0, 1)); Put("hatch", q);
            q = new Draft(); q.Line(V(0, -.4f, 0), V(0, .35f, 0), W, 2.4f); q.Drum(V(0, .35f, 0), Y, X, .30f, .30f, .16f, Draft.SOLID, Draft.SOLID, W, 2.4f); Put("tag", q); q = new Draft(); q.Line(V(0, -.4f, 0), V(0, .35f, 0), W, 2.4f); { var lo = new Vector3[3]; var hi = new Vector3[3]; for (int i = 0; i < 3; i++) { float a = (90 + 120 * i) * Mathf.Deg2Rad; lo[i] = V(.46f * Mathf.Cos(a), .35f, .46f * Mathf.Sin(a)); hi[i] = lo[i] + Y * .16f; } for (int i = 0; i < 3; i++) { int j = (i + 1) % 3; q.Face(Draft.SOLID, lo[i], lo[j], hi[j], hi[i]); q.Line(lo[i], lo[j], W, 2.4f); q.Line(hi[i], hi[j], W, 2.4f); q.Line(lo[i], hi[i], W, 2.4f); } q.Face(Draft.SOLID, hi); } Put("late", q);
            q = new Draft(); foreach (float x in new[] { -1.5f, 1.5f }) q.Box(V(x, .8f, 0), V(.10f, 2.5f, .10f)); q.Box(V(0, 2.75f, 0), V(1.62f, .52f, .06f), Draft.PAPER, Draft.PAPER, I, 2.4f); for (int i = 0; i < 8; i++) for (int k = 0; k < 2; k++) if ((i + k) % 2 == 0) q.Face(Draft.SOLID, V(-WIDE + i * .2875f, .03f, -.3f + k * .3f), V(-WIDE + (i + 1) * .2875f, .03f, -.3f + k * .3f), V(-WIDE + (i + 1) * .2875f, .03f, k * .3f), V(-WIDE + i * .2875f, .03f, k * .3f)); Put("arch", q);
            // the pencil, its point at 0
            q = new Draft(); q.at = Matrix4x4.Rotate(Quaternion.Euler(28, 0, -20)); q.Drum(Vector3.zero, Y, X, .02f, .10f, .22f, Draft.DARK, Draft.DARK, I, 1.6f); q.Drum(V(0, .22f, 0), Y, X, .10f, .30f, .55f, Draft.PAPER, Draft.PAPER, I, 1.8f); Put("point", q); q = new Draft(); q.at = Matrix4x4.Rotate(Quaternion.Euler(28, 0, -20)); q.Drum(V(0, 0, 0), Y, X, .30f, .30f, 1, Draft.GOLD, Draft.GOLD, I, 2, 6); Put("shaft", q); q = new Draft(); q.at = Matrix4x4.Rotate(Quaternion.Euler(28, 0, -20)); q.Drum(V(0, 0, 0), Y, X, .31f, .31f, .18f, Draft.PAPER, Draft.PAPERSIDE, I, 1.8f); q.Drum(V(0, .18f, 0), Y, X, .28f, .28f, .30f, Draft.SOLID, Draft.SOLID, I, 1.8f); Put("rubber", q);
            // studies on the sheet, thin and pale
            q = new Draft(); { const int N = 12; for (int i = 0; i < N; i++) { float a = i * 30, w = 9; q.Arc(Vector3.zero, X, Z, 2.3f, a - w, a + w, L, 1.6f); q.Arc(Vector3.zero, X, Z, 1.85f, a + w + 3, a + 30 - w - 3, L, 1.6f); foreach (float k in new[] { -1f, 1f }) { float u = (a + k * w) * Mathf.Deg2Rad, o = (a + k * (w + 3)) * Mathf.Deg2Rad; q.Line(V(Mathf.Cos(u) * 2.3f, 0, Mathf.Sin(u) * 2.3f), V(Mathf.Cos(o) * 1.85f, 0, Mathf.Sin(o) * 1.85f), L, 1.6f); } } q.Arc(Vector3.zero, X, Z, .6f, 0, 360, L, 1.6f); q.Arc(Vector3.zero, X, Z, 1.3f, 0, 360, F, 1.4f, true); q.Line(V(-2.9f, 0, 0), V(2.9f, 0, 0), F, 1.4f, true); q.Line(V(0, 0, -2.9f), V(0, 0, 2.9f), F, 1.4f, true); } Put("gear", q);
            q = new Draft(); q.Line(V(-2, 0, -.6f), V(2, 0, -.6f), L, 1.6f); q.Line(V(2, 0, -.6f), V(2, 0, .1f), L, 1.6f); q.Line(V(2, 0, .1f), V(1.7f, 0, .9f), L, 1.6f); q.Line(V(1.7f, 0, .9f), V(.7f, 0, .9f), L, 1.6f); q.Line(V(.7f, 0, .9f), V(.7f, 0, -.6f), L, 1.6f); q.Line(V(.7f, 0, 0), V(-2, 0, 0), L, 1.6f); q.Line(V(-2, 0, 0), V(-2, 0, -.6f), L, 1.6f); foreach (float x in new[] { -1.25f, 1.25f }) { q.Arc(V(x, 0, -.65f), X, Z, .45f, 0, 360, L, 1.6f); q.Arc(V(x, 0, -.65f), X, Z, .15f, 0, 360, L, 1.4f); } q.Line(V(-2, 0, -1.6f), V(2, 0, -1.6f), F, 1.4f); foreach (float x in new[] { -2f, 2f }) { q.Line(V(x, 0, -1.8f), V(x, 0, -1.0f), F, 1.4f); } Put("side", q);
            q = new Draft(); q.Line(V(-1.6f, 0, -1.4f), V(1.9f, 0, -1.4f), L, 1.6f); q.Line(V(1.9f, 0, -1.4f), V(-1.6f, 0, 2.1f), L, 1.6f); q.Line(V(-1.6f, 0, 2.1f), V(-1.6f, 0, -1.4f), L, 1.6f); q.Arc(V(-.65f, 0, -.45f), X, Z, .55f, 0, 360, L, 1.6f); q.Arc(V(1.9f, 0, -1.4f), X, Z, 1.2f, 135, 180, F, 1.4f); q.Arc(V(-1.6f, 0, -1.4f), X, Z, 3.4f, 5, 85, F, 1.4f, true); Put("square", q);
        }
        void Mesh_(string n, Vector3 p, Quaternion q, Vector3 s, Color c, float done = 1) => Gfx.Mesh(d3[n], Matrix4x4.TRS(p, q, s), c, new Vector4(done, 0, 0, 0), art.extra, false);
        /// <summary>The way itself, drawn once for the sheets that are laid out; the shader shows it up to where the pencil is.</summary>
        void PaveLook()
        {
            var q = new Draft(); float x = tools.Count > 0 ? Mathf.Max(tools[0].a - 26, -13.5f) : -13.5f; foreach (var t in tools) { if (t.kind is Kind.Ruler or Kind.Stamp or Kind.Eraser) continue; Road(q, x, t.a); x = t.b; } Road(q, x, made + 6); way = q.Done(way);
        }
        void Road(Draft q, float a, float b)
        {
            int many = Mathf.Max(1, Mathf.CeilToInt((b - a) / .8f)); var low = Vector3.down * .42f; Vector3 p0 = Way(a, out var d0), r0 = new(d0.z, 0, -d0.x); void End(Vector3 p, Vector3 r) { q.Face(Draft.SIDE, p - r * WIDE, p + r * WIDE, p + r * WIDE + low, p - r * WIDE + low); q.Line(p - r * WIDE, p + r * WIDE, Draft.WAY, 2.4f); q.Line(p - r * WIDE + low, p + r * WIDE + low, Draft.WHITE, 1.6f); foreach (int k in new[] { -1, 1 }) q.Line(p + r * WIDE * k, p + r * WIDE * k + low, Draft.WHITE, 1.8f); } q.place = a; End(p0, r0);
            for (int i = 1; i <= many; i++)
            {
                float x0 = Mathf.Lerp(a, b, (i - 1f) / many), x1 = Mathf.Lerp(a, b, i / (float)many); q.place = x0; var p1 = Way(x1, out var d1); var r1 = new Vector3(d1.z, 0, -d1.x); q.Face(Draft.TOP, p0 - r0 * WIDE, p0 + r0 * WIDE, p1 + r1 * WIDE, p1 - r1 * WIDE);
                foreach (int k in new[] { -1, 1 }) { Vector3 e0 = p0 + r0 * WIDE * k, e1 = p1 + r1 * WIDE * k; q.Face(Draft.SIDE, e0, e1, e1 + low, e0 + low); q.Line(e0, e1, Draft.WAY, 2.8f); q.Line(e0 + low, e1 + low, Draft.WHITE, 1.6f); q.Line(e0 * 1, e1 + low, Draft.WAY, 1.3f); }
                q.Line(p0 - r0 * WIDE * .94f, p0 + r0 * WIDE * .94f, Draft.FAINT, 1.4f); if (i % 2 == 0) q.Line(Vector3.Lerp(p0, p1, .1f) + Vector3.up * .01f, Vector3.Lerp(p0, p1, .9f) + Vector3.up * .01f, Draft.LIGHT, 2);
                // its shade on the sheet, and every fourth step a trestle
                var f = new Vector3(.5f, FLOOR + .02f, .5f); q.Face(Draft.SHADE, p0 - r0 * WIDE + f, p0 + r0 * WIDE + f, p1 + r1 * WIDE + f, p1 - r1 * WIDE + f);
                if (i % 4 == 2) { Vector3 l = p0 - r0 * WIDE * .8f + low, r = p0 + r0 * WIDE * .8f + low, dn = Vector3.up * (FLOOR + .42f); q.Line(l, l + dn - r0 * .25f, Draft.WHITE, 1.8f); q.Line(r, r + dn + r0 * .25f, Draft.WHITE, 1.8f); q.Line(l, r + dn + r0 * .25f, Draft.LIGHT, 1.3f); q.Line(r, l + dn - r0 * .25f, Draft.LIGHT, 1.3f); q.Line(l + dn - r0 * .5f, r + dn + r0 * .5f, Draft.LIGHT, 1.6f); }
                p0 = p1; r0 = r1;
            }
            q.place = b; End(p0, r0);
        }

        // ------------------------------------------------------------------ what happens
        void LookBegin() { motor = wheel = wordT = backT = late = 0; warned = false; near = tools[0]; stopFor = null; word = sub_ = ""; wasOpen.Clear(); blots.Clear(); drawn = s + 4; PaveLook(); Eye(1); }
        void Eye(float k)
        {
            var to = Vector3.zero; for (int i = 0; i < 5; i++) to += Way(s + 1 + i * 3.2f, out _) * .2f; view = Vector3.Lerp(view, to, k);
            // from so far away that parallel lines stay parallel, as on a drawing
            Rig.hfov = 9; Rig.Look(view + new Vector3(-15.5f, 21, -15.5f).normalized * 98 + new Vector3(.49f, .72f, .49f) * (1.7f * Short), view + new Vector3(.49f, .72f, .49f) * (1.7f * Short), Vector3.up);
        }
        void Lively(float dt)
        {
            if (dt <= 0) return; Eye(Ease.K(4, dt)); wordT -= dt; backT -= dt; wheel += v / .27f * dt; motor = Mathf.Lerp(motor, phase == Phase.Drive && on ? 1 : v > .3f ? .5f : phase == Phase.Drive ? .22f : 0, Ease.K(12, dt)); float to = s + AHEAD; if (drawn < to && phase != Phase.Out) { float was = drawn; drawn = Mathf.Min(to, drawn + 22 * dt); if (Mathf.Floor(was / 3) != Mathf.Floor(drawn / 3)) Snd.Play((int)Sfx.Draw, .30f, .9f + .3f * Random.value); if (Random.value < dt * 26) Dust(Way(drawn, out _), 1); }
            if (!runOn && Snd.ready && !Snd.muted) { runOn = true; Snd.StartLoop(MOTOR); } if (runOn) Snd.Loop(MOTOR, .20f * motor, .75f + .7f * v / FAST);
            // the machines near the truck can be heard
            foreach (var t in tools)
            {
                if (t.kind == Kind.Dashes || t.a > s + 13 || t.b < s - 3) continue; bool o = Open(t, clock); if (wasOpen.TryGetValue(t, out bool b) && b != o)
                {
                    float loud = Mathf.Clamp01(1.1f - Mathf.Abs(t.a - s) / 14) * .55f; if (!o) Snd.Play((int)(t.kind == Kind.Ruler ? Sfx.Twang : t.kind == Kind.Stamp ? Sfx.Thump : t.kind == Kind.Eraser ? Sfx.Rub : Sfx.Ratchet), loud); else Snd.Play((int)Sfx.Click, loud); if (!o && t.kind == Kind.Stamp) { Dust(Way((t.a + t.b) / 2, out _), 12); if (phase == Phase.Drive && t.a - s < 6) Rig.Shake(.08f); }
                }
                wasOpen[t] = o; if (!o && t.kind == Kind.Eraser && Random.value < dt * 22) Crumb(EraserAt(t));
            }
            near = null; foreach (var t in tools) if (!t.passed) { near = t; break; } bool w = near != null && phase == Phase.Drive && near.kind != Kind.Dashes && near.a - s < 5 && near.a > s + HALF && Open(near, clock) && !Go(near); if (w && !warned) Snd.Play((int)Sfx.Warn, .4f); warned = w;
        }
        /// <summary>Pencil dust, and crumbs of rubber.</summary>
        void Dust(Vector3 at, int many) { for (int i = 0; i < many; i++) Fx.Add(new Fx.P { pos = at + new Vector3(Random.Range(-1f, 1f), .1f, Random.Range(-1f, 1f)), vel = new Vector3(Random.Range(-1.6f, 1.6f), Random.Range(.5f, 2.2f), Random.Range(-1.6f, 1.6f)), grav = 5, drag = 1.5f, life = Random.Range(.35f, .8f), s0 = Random.Range(.04f, .09f), s1 = .03f, col = White, kind = 1, floor = -9999 }); }
        void Crumb(Vector3 at) => Fx.Add(new Fx.P { pos = at + new Vector3(Random.Range(-.6f, .6f), .1f, Random.Range(-.6f, .6f)), vel = new Vector3(Random.Range(-2f, 2f), Random.Range(1f, 3f), Random.Range(-2f, 2f)), grav = 9, drag = .8f, life = .7f, s0 = .10f, s1 = .07f, rot = Random.value * 6, spin = 6, col = Red, kind = 6, floor = -9999 });
        void Scraps(int many) { for (int i = 0; i < many; i++) Fx.Add(new Fx.P { pos = Me(1), vel = new Vector3(Random.Range(-4f, 4f), Random.Range(4f, 9f), Random.Range(-4f, 4f)), grav = 7, drag = 1.3f, life = Random.Range(.8f, 1.6f), s0 = Random.Range(.12f, .22f), s1 = .12f, rot = Random.value * 6, spin = Random.Range(-7f, 7f), col = i % 3 == 0 ? Gold : i % 3 == 1 ? White : Pale, kind = 6, floor = -9999 }); }
        void Say(string x, Color c, string under = "") { word = x; wordC = c; sub_ = under; wordT = 1.2f; }
        Vector3 Me(float up = .6f) => Way(s, out _) + Vector3.up * up;
        void Passed(Tool t, int pay) { Snd.Play((int)Sfx.Pass, .7f, 1 + .06f * Mathf.Min(8, chain - 1)); Hud.PopWorld("+" + pay, Me(2.6f), .72f, chain > 1 ? Gold : White, Paper); Dust(Me(.1f), 6); if (chain is 3 or 5 || chain > 5 && chain % 3 == 0) { Say(chain + " IN A ROW!", Gold); Scraps(10); } }
        void Broken() { if (chain > 2) Hud.PopWorld("STOPPED", Me(2.6f), .5f, White, Paper); chain = 0; }
        void Bump(Tool t)
        {
            Snd.Play((int)Sfx.Splat, 1); if (t.kind is Kind.Ruler) Snd.Play((int)Sfx.Twang, .9f); if (t.kind == Kind.Eraser) Snd.Play((int)Sfx.Rub, 1); if (t.kind == Kind.Stamp) Snd.Play((int)Sfx.Thump, 1); Rig.Shake(.32f); fallAt = Way(s, out var d); var r = new Vector3(d.z, 0, -d.x); fallDir = t.kind switch { Kind.Ruler => r * 3.4f, Kind.Dial => r * (Side(t, clock) * 3.6f), Kind.Eraser => r * (Side(t, clock) > 0 ? -3 : 3), _ => d * 1.1f };
            Say(t.kind switch { Kind.Ruler => "PUSHED OFF!", Kind.Stamp => "REJECTED!", Kind.Eraser => "RUBBED OUT!", Kind.Dial => "SPUN OFF!", Kind.Dashes => "TOO SLOW!", _ => "INTO THE GAP!" }, Red);
            for (int i = 0; i < 24; i++) Fx.Add(new Fx.P { pos = Me(1), vel = new Vector3(Random.Range(-3.5f, 3.5f), Random.Range(2f, 7f), Random.Range(-3.5f, 3.5f)), grav = 13, drag = .5f, life = Random.Range(.5f, 1.1f), s0 = Random.Range(.08f, .24f), s1 = .06f, col = Gold, kind = 1, floor = -9999 });
        }
        void Back() { foreach (var t in tools) if (!t.passed) t.fell = null; backT = .5f; Snd.Play((int)Sfx.Draw, .8f); Eye(1); }
        void Finished(int pay) { Snd.Play((int)Sfx.Home, .9f); Snd.Play((int)Sfx.Sharpen, .6f); Say("SHEET " + level + " DONE!", Gold, "+" + pay); Scraps(30); PaveLook(); }
        void Lost() { Snd.Play((int)Sfx.Out, .9f); }

        // ------------------------------------------------------------------ the picture
        /// <summary>How far shut it looks, 0 to 1. It counts as shut as soon as it starts to move.</summary>
        float Shut(Tool t) { float p = Beat(t, clock); return p < t.open ? 0 : Mathf.SmoothStep(0, 1, Mathf.Min((p - t.open) / .16f, (t.beat - p) / .30f)); }
        float Side(Tool t, float at) => t == waits ? 1 : Mathf.FloorToInt((at + t.shift) / t.beat) % 2 == 0 ? 1 : -1;
        Vector3 EraserAt(Tool t)
        {
            // waits at the side, slides on the way, rubs over it, slides off
            float b = Beat(t, clock) - t.open, all = t.beat - t.open, x = b < 0 ? -3.5f : b < .16f ? Mathf.Lerp(-3.5f, -1.3f, b / .16f) : b > all - .22f ? Mathf.Lerp(1.3f, 3.5f, (b - all + .22f) / .22f) : Mathf.Lerp(-1.3f, 1.3f, (b - .16f) / (all - .38f)); var p = Way((t.a + t.b) / 2, out var d); return p + new Vector3(d.z, 0, -d.x) * (x * Side(t, clock));
        }
        static readonly string[] NAMES = { "DRAWBRIDGE", "PROTRACTOR", "RULER", "STAMP", "ERASER", "DASHES" };
        void Machines()
        {
            foreach (var t in tools)
            {
                if (t.b < s - 26 || t.a > s + AHEAD + 4) continue; float done = Mathf.Clamp01((drawn - t.a) / 3); if (done <= 0) continue; var p = Way((t.a + t.b) / 2, out var d); var r = new Vector3(d.z, 0, -d.x); var q = Quaternion.LookRotation(d); bool open = Open(t, clock), go = Go(t), dash = t.kind == Kind.Dashes, tooLate = !dash && open && !go && !t.passed; float still = Still(t, clock), len = t.b - t.a;
                // the gauge: green while there is time to cross, as long as that time; red counts down to the next opening. Open but too late is orange and has a shape of its own: three small squares and a triangle, for eyes that do not tell the colours apart
                var lamp = dash ? Gold : !open ? Red : go || t.passed ? Green : Gfx.Hex("#ffb020"); float left = dash ? 1 : !open ? Mathf.Clamp01((t.beat - Beat(t, clock)) / (t.beat - t.open)) : go ? Mathf.Clamp01(Spare(t) / Mathf.Max(.3f, t.open - In(len + HALF + NOSE + .7f, 0, FAST))) : 1; var g = Way(t.a - .55f, out _); Mesh_("gauge", g + Vector3.up * .03f, q, Vector3.one, White, done); if (done > .7f) { if (tooLate) for (int k = -1; k <= 1; k++) Mesh_("bar", g + r * (k * WIDE * .62f) + Vector3.up * .06f, q * Quaternion.Euler(0, 45, 0), new Vector3(.17f, 1, .17f), lamp); else Mesh_("bar", g + Vector3.up * .06f, q, new Vector3(Mathf.Max(.06f, (WIDE - .1f) * left), 1, .23f), lamp); }
                for (int k = -1; k <= 1; k += 2) Mesh_(tooLate ? "late" : "tag", g + r * (1.5f * k), q, Vector3.one, lamp, done);
                float c = dash ? 0 : Shut(t), shake = !dash && open && still < WARN ? Mathf.Sin(clock * 70) : 0; bool flat = t.kind is Kind.Ruler or Kind.Stamp or Kind.Eraser; if (flat && !open && done >= 1) Mesh_("hatch", p + Vector3.up * .03f, q, new Vector3(WIDE, 1, len / 2), Red);
                if (done >= 1 && t.a > s + 5 && t.a < s + 15) Hud.On(NAMES[(int)t.kind], p + r * (t.kind == Kind.Dial ? 3.5f : t.kind == Kind.Eraser ? 5.1f : 2.6f) + Vector3.up * FLOOR, d.x > .5f ? X : -Z, d.x > .5f ? Z : X, .42f, Pale, Color.clear);
                switch (t.kind)
                {
                    case Kind.Bridge: for (int k = -1; k <= 1; k += 2) { var h = p - d * (k * len / 2); var turn = q * Quaternion.Euler(0, k > 0 ? 0 : 180, 0); Mesh_("swing", h, turn, Vector3.one, White, done); Mesh_("leaf", h, turn * Quaternion.Euler(-64 * c - 1.6f * Mathf.Max(0, shake), 0, 0), Vector3.one, White, done); } break;
                    case Kind.Dial: Mesh_("dialring", p, q, Vector3.one, White, done); Mesh_("dial", p + Vector3.down * .02f, q * Quaternion.Euler(0, 90 * c * Side(t, clock) + shake * 1.6f, 0), Vector3.one, White, done); break;
                    case Kind.Ruler: { float x = Mathf.Lerp(-2.2f, 1.0f, c) + (c >= 1 ? .18f * Mathf.Sin(clock * 16) : 0) - (shake != 0 ? .25f : 0) + shake * .05f; var side = Quaternion.LookRotation(r); Mesh_("rail", p - r * 2.9f, side, Vector3.one, White, done); Mesh_("ruler", p + r * x, side, Vector3.one, Red, done); break; }
                    case Kind.Stamp: { float y = Mathf.Lerp(2.7f, .03f, c * c) + shake * .05f; Mesh_("gate", p, q, Vector3.one, White, done); if (t.beat - Beat(t, clock) < .3f || open && Beat(t, clock) < .8f && clock > 1) Mesh_("mark", p + Vector3.up * .05f, q, Vector3.one, White); Mesh_("stamp", p + Vector3.up * y, q, Vector3.one, Red, done); break; }
                    case Kind.Eraser: { var at = EraserAt(t); var turn = Quaternion.LookRotation(r * Side(t, clock)); Mesh_("lane", p + Vector3.up * .04f, Quaternion.LookRotation(r), Vector3.one, White, done); Mesh_("eraser", at + (open ? r * (.06f * shake) : d * (.10f * Mathf.Sin(clock * 40))), turn * Quaternion.Euler(open ? 0 : 8, open ? 0 : 7 * Mathf.Sin(clock * 40), 0), Vector3.one, Gfx.Hex("#ff8d86"), done); break; }
                    default:
                    {
                        const int N = 6; float w = len / N; if (t.touched < 0) t.fell = null; else t.fell ??= new float[N]; for (int i = 0; i < N; i++) { float at = t.a + (i + .5f) * w; if (t.fell != null && t.fell[i] == 0 && (s - HALF > at + w / 2 || !open)) t.fell[i] = clock; float u = t.fell != null && t.fell[i] > 0 ? clock - t.fell[i] : 0; if (u > .8f) continue; float jig = t.touched >= 0 ? .035f * Mathf.Sin(clock * 60 + i * 2) : 0; Mesh_("tile", p + d * (at - (t.a + t.b) / 2) + Vector3.up * (jig - 9 * u * u), q * Quaternion.Euler(u * 130 * (i % 2 == 0 ? 1 : -1), 0, jig * 40 + u * 60), Vector3.one, t.touched >= 0 ? Gfx.Hex("#b8802a") : Gfx.Hex("#2f5fb8"), done); } break;
                    }
                }
            }
        }
        protected override void Draw()
        {
            Shader.SetGlobalVector("_DoP", new Vector4(Real, Gfx.cam.aspect, drawn, 0)); var me = Me(0); Shader.SetGlobalVector("_DoC", new Vector4(me.x, me.y, me.z, phase == Phase.Drive ? 1 : 0)); Gfx.Sun(new Vector3(.75f, -.95f, .12f), Color.white, 1, 0); Gfx.One(sky, Matrix4x4.identity, art.sky, false, false); Mesh_("sheet", new Vector3(Mathf.Round(view.x / 5) * 5, FLOOR, Mathf.Round(view.z / 5) * 5), Quaternion.identity, Vector3.one, White);
            for (int i = 1; i < legs.Count; i++)
            {
                var l = legs[i]; if (l.s < s - 28 || l.s > s + 50) continue; var o = Dir(legs[i - 1].side); var n = Dir(l.side); int k = (int)((uint)(i * 2654435761u) >> 9) % 3; string[] name = { "gear", "side", "square" }; for (int e = 0; e < 1; e++) { var p = l.at + (o - n) * 6.2f; p.y = FLOOR + .03f; string w = name[(k + e) % 3]; Mesh_(w, p, w == "gear" ? Quaternion.Euler(0, Real * 14 * (i % 2 == 0 ? 1 : -1), 0) : Quaternion.Euler(0, i % 2 * 90, 0), Vector3.one, White); }
            }
            Gfx.One(way, Matrix4x4.identity, art.extra, false, false, Color.white, new Vector4(1, 0, 0, 0)); foreach (var b in blots) { float k = Ease.Back((T - b.born) * 5); Mesh_("blot", b.at, Quaternion.Euler(0, b.turn, 0), Vector3.one * (b.size * k), Gold); }
            for (int i = 0; i < ends.Count; i++) { float e = ends[i]; if (e < s - 26 || e > drawn) continue; var p = Way(e, out var d); Mesh_("arch", p, Quaternion.LookRotation(d), Vector3.one, Paper, Mathf.Clamp01((drawn - e) / 3)); var r = new Vector3(d.z, 0, -d.x); bool x = d.x > .5f; if (drawn > e + 3) Hud.On("SHEET " + (firstEnd + i + 1), p + Vector3.up * 2.75f - d * .08f, x ? -Z : X, Vector3.up, .46f, Paper, Color.clear); }
            Machines(); Truck(); Pencil(); HudDraw();
        }
        /// <summary>The pencil that draws the way: as long as the time that is left.</summary>
        void Pencil()
        {
            if (Bot && phase == Phase.Out) return; var p = Way(drawn, out var d); var r = new Vector3(d.z, 0, -d.x); bool busy = v > .5f && phase == Phase.Drive; p += r * (Mathf.Sin(Real * 21) * (busy ? .8f : .05f)) + d * .3f + Vector3.up * (busy ? .06f : .25f); var up = Quaternion.Euler(28, 0, -20) * Vector3.up; float l = 3.4f * spring; Mesh_("point", p, Quaternion.identity, Vector3.one, White); if (l > .02f) Mesh_("shaft", p + up * .77f, Quaternion.identity, Vector3.one, White); _ = l;
            // the shaft is scaled along itself: turned upright, stretched, turned back
            Gfx.Mesh(d3["rubber"], Matrix4x4.TRS(p + up * (.77f + Mathf.Max(1, l)), Quaternion.identity, Vector3.one), Red, new Vector4(1, 0, 0, 0), art.extra, false); if (l > 1) for (float k = 1; k < l; k += 1) Mesh_("shaft", p + up * (.77f + Mathf.Min(k, l - 1)), Quaternion.identity, Vector3.one, White);
        }
        void Truck()
        {
            var p = Way(s, out var d); var q = Quaternion.LookRotation(d); var size = Vector3.one * 1.16f; float u = phase == Phase.Lost || phase == Phase.Out && lives == 0 ? phase == Phase.Out ? 1.25f + phaseT : phaseT : 0; bool lost = u > 0; float lean_ = lean;
            if (lost) { p = fallAt; if (how is "Bridge" or "Dashes") { p += fallDir * Mathf.Min(u, 1) + Vector3.up * Mathf.Max(FLOOR, -7 * u * u); q *= Quaternion.Euler(Mathf.Min(38, u * 110), 0, Mathf.Min(16, u * 40)); } else if (how == "Stamp") size = new Vector3(1.25f, Mathf.Lerp(1, .16f, u * 9), 1.25f); else { float f = Mathf.Min(1, u * 1.6f); p += fallDir * (1 - (1 - f) * (1 - f)) + Vector3.up * Mathf.Max(FLOOR, 5 * u - 11 * u * u); q *= Quaternion.Euler(0, Mathf.Min(u, .8f) * 300, Mathf.Min(u, .8f) * 225); } }
            else if (backT > 0 && Mathf.Repeat(backT * 8, 1) > .6f) return;
            p.y += motor * .012f * Mathf.Sin(T * 60); Vector3 On(Vector3 o) => p + q * Vector3.Scale(o, size); Mesh_("truck", p, q, size, White); for (int i = -1; i <= 1; i += 2) for (int k = -1; k <= 1; k += 2) Mesh_("wheel", On(new Vector3(i * .48f, .27f, k * .52f)), q * Quaternion.Euler(wheel * Mathf.Rad2Deg, 0, 0), size, White);
            if (lost)
            {
                float f = Mathf.Min(1, u * 1.3f), y = 1.1f + 5 * u - 10 * u * u; var at = fallAt + fallDir * (f * 1.3f) + new Vector3(-1.5f, 0, -1.5f) * f; if (y > FLOOR) { at.y = y; Mesh_("bottle", at, Quaternion.Euler(u * 300, 0, u * 90), size, White); } else if (blots.Count == 0 || T - blots[^1].born > u - .3f) { at.y = FLOOR + .05f + .004f * blots.Count; blots.Add((at, Random.Range(2.0f, 2.5f), Random.Range(0, 360f), T)); if (blots.Count > 6) blots.RemoveAt(0); Snd.Play((int)Sfx.Splat, .7f, .8f); } return;
            }
            Mesh_("bottle", On(new Vector3(0, .71f, -.32f)) + d * (lean_ * .12f), q * Quaternion.Euler(lean_ * 48, 0, 0), size, White);
        }
        /// <summary>What to do now, in the first sheet and at the first dashes. A player who does just this loses nothing.</summary>
        string Tip()
        {
            if (phase != Phase.Drive || near == null) return ""; if (waits != null) return finger.held ? "LIFT, THEN HOLD AGAIN" : "HOLD TO DRIVE"; float gap = near.a - HALF - s; if (near.kind == Kind.Dashes) return level < 6 && gap < 7 && (on || v > .3f || gap < 0) ? "DON'T STOP HERE!" : v < .3f && level < 6 ? "HOLD TO DRIVE" : ""; if (!begun) return "HOLD TO DRIVE"; if (passed >= PER || gap < -.02f) return "";
            // standing, or rolling to a stop: green must last long enough for a slow thumb too
            if (v < 1.2f && !on) return Go(near, .48f) ? gap > 2.5f ? "HOLD TO DRIVE" : "GO ON GREEN!" : Go(near) ? "WAIT FOR THE NEXT" : "WAIT FOR GREEN"; if (v < .3f) stopFor = null; else if (stopFor != near && gap < v * v / (2 * BRAKE) + v * .55f + .3f && gap > .3f && !(on && v < 2.5f && Go(near, 0)) && !Fits(near, .15f)) stopFor = near; return stopFor == near ? "LET GO TO STOP" : "";
        }
        void HudDraw()
        {
            float hy = Hud.Top + 14; Hud.Text(Score.ToString(), 206, hy, Mathf.Min(32, 150 / Hud.Width(Score.ToString(), 1)), White, Paper); for (int i = 0; i < LIVES; i++) Hud.Text("&", 26 + i * 25, hy, 23, i < lives ? Gold : Pale.A(.35f), Paper.A(i < lives ? 1 : 0)); Hud.Text("SHEET " + Mathf.Min(SHEETS, level + 1), 392, hy, 15, White, Paper, 1); if (Hud.quiet) return;
            if (phase == Phase.Out) { float mid = Hud.H * .27f; if (phaseT > .3f) { float k = Ease.Back((phaseT - .3f) * 3); string end = how == "PENCIL" ? "PENCIL USED UP" : how == "SET DONE" ? "ALL SHEETS DONE!" : "OUT OF INK"; Hud.Text(end, 206, mid, Mathf.Min(42, 360 / Hud.Width(end, 1)) * k, Gold, Paper); Hud.Text(passed + " CROSSED  BEST ROW " + best, 206, mid + 42, 17 * k, White, Paper); } return; }
            // the pencil: what is left of it is the time for this sheet
            float by = Hud.Top + 50; const float L = 206 - 100; bool low = spring < .25f; float w = Mathf.Max(3, 176 * spring); var body = low ? Color.Lerp(Red, White, .3f + .3f * Mathf.Sin(Real * 12)) : Gold; Hud.Box(L + 92, by, 188, 2, 1, Pale.A(.5f), Color.clear); Hud.Box(L - 4, by, 11, 13, 3, Red, Paper); Hud.Box(L + 3 + w / 2, by, w, 13, 1, body, Paper); Hud.Text("#", L + 2 + w, by, 12, White, Paper, 0); if (chain > 1) Hud.Text("ROW ×" + chain, 392, by, 13, Gold, Paper, 1);
            float y0 = Mathf.Max(Hud.H * .22f, by + 56); if (wordT > 0) { float k = Ease.Back((1.2f - wordT) * 6) * Mathf.Clamp01(wordT * 5); Hud.Text(word, 206, y0, Mathf.Min(38, 360 / Hud.Width(word, 1)) * k, wordC, Paper); if (sub_ != "") Hud.Text(sub_, 206, y0 + 34, 20 * k, White, Paper); if (Tip() == "" || wordT > .6f) return; y0 += sub_ != "" ? 68 : 44; } if (Bot || phase != Phase.Drive) return;
            string tip = Tip(); if (tip != "") Hud.Text(tip, 206, y0, Mathf.Min(27, 350 / Hud.Width(tip, 1)), tip is "LET GO TO STOP" or "WAIT FOR GREEN" or "WAIT FOR THE NEXT" or "LIFT, THEN HOLD AGAIN" ? Gfx.Hex("#ff9a92") : White, Paper);
        }
    }
}
