using System; using System.Collections.Generic; using UnityEngine; using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Four things for a product photo, each in five or six parts, and four tools. A thing's field is 6 by 4 units (300 by 200 of the rules' pixels); it is seen from in front (z below 0).</summary>
    public static class CleanShineArt
    {
        static Vector2 P(float x, float y) => new(x, y); static Vector3 V(float x, float y, float z = 0) => new(x, y, z);
        static Func<Vector2, float> Poly(float round, params Vector2[] v) => p =>
        {
            float d = (p - v[0]).sqrMagnitude; float s = 1; for (int i = 0, j = v.Length - 1; i < v.Length; j = i, i++) { var e = v[j] - v[i]; var w = p - v[i]; var b = w - e * Mathf.Clamp01(Vector2.Dot(w, e) / e.sqrMagnitude); d = Mathf.Min(d, b.sqrMagnitude); bool c1 = p.y >= v[i].y, c2 = p.y < v[j].y, c3 = e.x * w.y > e.y * w.x; if (c1 && c2 && c3 || !c1 && !c2 && !c3) s = -s; } return s * Mathf.Sqrt(d) - round;
        };
        static Func<Vector2, float> Disc(float x, float y, float r) => p => (p - P(x, y)).magnitude - r; static Func<Vector2, float> Rect(float x, float y, float hx, float hy, float r) => p => { var q = new Vector2(Mathf.Abs(p.x - x) - hx + r, Mathf.Abs(p.y - y) - hy + r); return Vector2.Max(q, Vector2.zero).magnitude + Mathf.Min(Mathf.Max(q.x, q.y), 0) - r; };
        /// <summary>A round thing lying on its side, its axis along z.</summary>
        static Field Wheel(float x, float y, float z, float r, float hh, float round, string c, float g) => S.Cyl(Vector3.zero, r, r, hh, round, c, g).Turn(90, 0, 0).Move(V(x, y, z));
        /// <summary>A slice from x0 to x1 (and y0 to y1) with a fine groove at the cuts; nothing of the far side, which is never seen.</summary>
        static Field Slice(this Field a, float x0, float x1, float y0 = -9, float y1 = 9) => p => { var h = a(p); float d = Mathf.Max(Mathf.Max(x0 + .012f - p.x, p.x - x1 + .012f), Mathf.Max(y0 + .012f - p.y, p.y - y1 + .012f)); d = Mathf.Max(d, p.z - .35f); h.d = Mathf.Max(h.d, d); return h; };
        /// <summary>Paints the front where the flat shape is; k 1 keeps the colour whatever the finish.</summary>
        static Field Front(this Field a, Func<Vector2, float> f, string c, float g = .9f, float k = 1) { var q = Gfx.Hex(c); return p => { var h = a(p); if (f(P(p.x, p.y)) < 0 && p.z < .05f) { h.c = q; h.g = g; h.k = k; } return h; }; }
        /// <summary>A groove along the edge of a flat shape.</summary>
        static Field Line(this Field a, Func<Vector2, float> f, float w = .022f, float deep = .035f) => p => { var h = a(p); float l = Mathf.Abs(f(P(p.x, p.y))); if (l < w * 2 && p.z < 0) h.d += deep * Mathf.Clamp01(1 - l / w / 1.6f); return h; };
        /// <summary>A pipe along a bent line, its thickness from ra to rb.</summary>
        static Field Pipe(float ra, float rb, string c, float g, float k, params Vector3[] w) { Vector3 At(float t) { var q = (Vector3[])w.Clone(); for (int n = q.Length - 1; n > 0; n--) for (int i = 0; i < n; i++) q[i] = Vector3.Lerp(q[i], q[i + 1], t); return q[0]; } Field f = null; const int N = 12; for (int i = 0; i < N; i++) { float a = i / (float)N, b = (i + 1f) / N; var s = S.Cap(At(a), At(b), Mathf.Lerp(ra, rb, a), Mathf.Lerp(ra, rb, b), c, g); f = f == null ? s : f.SU(s, k); } return f; }
        const string PAINT = "#ffffff", CHROME = "#cfd8da", RUBBER = "#23282b", GLASS = "#27505c"; const float CELL = .048f;
        static Field Kept(Field f) => f.Keep(_ => true, null, true); static Field Keep(this Field a, Func<Vector3, bool> f, string c, bool own) => p => { var h = a(p); if (f(p)) h.k = 1; return h; };

        static IEnumerable<Model> Car()
        {
            var hull = S.Extrude(Poly(.16f, P(-2.72f, -.72f), P(-2.76f, -.05f), P(-2.45f, .26f), P(1.05f, .30f), P(2.35f, .10f), P(2.74f, -.22f), P(2.74f, -.72f)), .92f, .26f, PAINT, .9f);
            foreach (float x in new[] { -1.66f, 1.70f }) hull = hull.SU(S.Extrude(Disc(x, -1.02f, .92f), .99f, .12f, PAINT, .9f), .10f); foreach (float x in new[] { -1.66f, 1.70f }) hull = hull.Cut(Wheel(x, -1.02f, 0, .74f, 2, .05f, "#15191b", .1f), .03f); hull = hull.Cut(S.Box(V(0, -2.02f), V(4, 1.05f, 3), .02f, "#15191b"), .04f);
            
            var bump = S.Box(V(2.70f, -.68f), V(.24f, .10f, .98f), .09f, CHROME, 1).U(S.Box(V(-2.70f, -.68f), V(.24f, .10f, .98f), .09f, CHROME, 1)); var grip = S.Cap(V(.36f, -.10f, -.95f), V(.62f, -.10f, -.95f), .05f, .05f, CHROME, 1); var all = hull.U(Kept(bump)).U(Kept(grip));
            var cab = S.Extrude(Poly(.20f, P(-1.98f, .18f), P(-1.62f, 1.36f), P(-.05f, 1.40f), P(.78f, .18f)), .70f, .24f, PAINT, .9f);
            cab = cab.U(Kept(S.Cap(V(-1.62f, 1.68f, -.35f), V(-.05f, 1.70f, -.35f), .045f, .045f, CHROME, 1).U(S.Cap(V(-1.4f, 1.5f, -.35f), V(-1.4f, 1.68f, -.35f), .04f, .04f, CHROME, 1)).U(S.Cap(V(-.3f, 1.5f, -.35f), V(-.3f, 1.7f, -.35f), .04f, .04f, CHROME, 1))));
            yield return new Model("thing0.0").Add(cab.Slice(-9, 9, .30f, 9), CELL); yield return new Model("thing0.1").Add(all.Slice(-9, -1.0f), CELL); yield return new Model("thing0.2").Add(all.Slice(-1.0f, .74f), CELL); yield return new Model("thing0.3").Add(all.Slice(.74f, 9), CELL);
            Field W(float x) { var t = Wheel(x, -1.02f, -.52f, .66f, .36f, .17f, RUBBER, .35f).Paint((p, h) => { float r = P(p.x - x, p.y + 1.02f).magnitude; return h; }); var hub = S.Ell(V(x, -1.02f, -.84f), V(.30f, .30f, .14f), CHROME, 1).U(Wheel(x, -1.02f, -.80f, .33f, .10f, .05f, CHROME, 1)); return Kept(t.U(hub)); }
            yield return new Model("thing0.4").Add(W(-1.66f), CELL); yield return new Model("thing0.5").Add(W(1.70f), CELL);
        }
        static IEnumerable<Model> Teapot()
        {
            const float X = -.2f; var pot = S.Ell(V(X, -.02f), V(1.56f, 1.27f, 1.5f), PAINT, .95f);
            var lid = S.Ell(V(X, 1.12f), V(.92f, .34f, .9f), PAINT, .95f).SU(S.Cyl(V(X, 1.14f), .93f, .90f, .06f, .05f, PAINT, .95f), .03f).SU(S.Cyl(V(X, 1.50f), .11f, .10f, .12f, .03f, PAINT, .95f), .08f).U(Kept(S.Ball(V(X, 1.74f), .20f, "#f6f1e2", .95f)));
            var spout = Pipe(.46f, .19f, PAINT, .95f, .05f, V(.95f, -.55f), V(1.95f, -.25f), V(1.70f, .75f), V(2.60f, 1.08f)).Cut(S.Ell(V(2.70f, 1.20f), V(.24f, .13f, .16f), "#4a2f22", .3f), .04f);
            var grip = Pipe(.15f, .16f, PAINT, .95f, .04f, V(-1.40f, .70f), V(-2.75f, 1.55f), V(-3.25f, -.55f), V(-1.50f, -.60f));
            var foot = S.Cyl(V(X, -1.38f), 1.0f, .82f, .16f, .07f, PAINT, .95f).SU(S.Cyl(V(X, -1.60f), 1.12f, 1.08f, .09f, .06f, PAINT, .95f), .042f); foot = foot.Paint((p, h) => { if (p.y < -1.52f) { h.c = Gfx.Hex("#f6f1e2"); h.k = 1; } return h; });
            yield return new Model("thing1.0").Add(lid.Slice(-9, 9, 1.05f, 9), CELL); yield return new Model("thing1.1").Add(pot.Slice(-9, 9, 0, 1.05f), CELL); yield return new Model("thing1.2").Add(pot.Slice(-9, 9, -1.24f, 0), CELL); yield return new Model("thing1.3").Add(spout.Slice(1.2f, 9), CELL); yield return new Model("thing1.4").Add(grip.Slice(-9, -1.5f), CELL); yield return new Model("thing1.5").Add(foot.Slice(-9, 9, -9, -1.2f), CELL);
        }
        static IEnumerable<Model> Window()
        {
            // a baker's window: wood, four panes, bread and cake behind them painted on the glass
            Field Pane(float x, float y, int what)
            {
                var wood = S.Extrude(p => Mathf.Max(Rect(x, y, .97f, .79f, .042f)(p), -Rect(x, y, .76f, .58f, .06f)(p)), .34f, .06f, PAINT, .85f); var glass = S.Box(V(x, y, -.08f), V(.80f, .62f, .10f), .05f, "#bfe3ea", 1); glass = Kept(glass); return wood.U(glass);
            }
            yield return new Model("thing2.0").Add(Pane(-1.02f, 1.20f, 0), .042f); yield return new Model("thing2.1").Add(Pane(1.02f, 1.20f, 1), .042f); yield return new Model("thing2.2").Add(Pane(-1.02f, -.44f, 2), .042f); yield return new Model("thing2.3").Add(Pane(1.02f, -.44f, 3), .042f);
            var sill = S.Box(V(0, -1.52f, -.12f), V(2.9f, .19f, .62f), .07f, PAINT, .85f).SU(S.Box(V(0, -1.28f, 0), V(2.2f, .06f, .34f), .03f, PAINT, .85f), .04f); yield return new Model("thing2.4").Add(sill.Slice(-9, 9), CELL);
        }
        static IEnumerable<Model> Sneaker()
        {
            var up = S.Extrude(Poly(.16f, P(-2.30f, -.62f), P(-2.40f, -.05f), P(-2.26f, .55f), P(-2.34f, 1.02f), P(-2.08f, 1.10f), P(-1.66f, .74f), P(-1.22f, .98f), P(-.86f, 1.12f), P(.62f, .34f), P(1.50f, .06f), P(2.10f, -.10f), P(2.44f, -.40f), P(2.46f, -.66f)), .84f, .46f, PAINT, .75f);
            Field lace = null; for (int i = 0; i < 5; i++) { var o = V(-.74f + i * .29f, 1.06f - i * .155f); var one = S.Cap(o + V(.10f, .19f, -.26f), o + V(.0f, -.02f, -.70f), .085f, .085f, "#f6f3ea", .3f).U(S.Cap(o + V(.0f, -.02f, -.70f), o + V(-.14f, -.30f, -.90f), .085f, .075f, "#f6f3ea", .3f)); lace = lace == null ? one : lace.U(one); } var tab = S.Extrude(Poly(.12f, P(-1.26f, .90f), P(-1.24f, 1.62f), P(-.96f, 1.68f), P(-.66f, 1.10f), P(-.80f, .90f)), .46f, .14f, PAINT, .6f);
            var sole = S.Extrude(Poly(.12f, P(-2.52f, -.66f), P(-2.60f, -1.00f), P(-2.42f, -1.16f), P(1.70f, -1.16f), P(2.44f, -1.00f), P(2.70f, -.66f), P(2.56f, -.58f)), .94f, .16f, "#f4f1e8", .8f).Paint((p, h) => { h.k = 1; if (p.y < -1.14f) h.c = Gfx.Hex("#8a5a34"); return h; }).Cut(S.Box(V(0, -.60f), V(5, .02f, 3), .01f, "#d9d3c2"), .02f); var all = up.U(Kept(lace));
            yield return new Model("thing3.0").Add(up.Slice(-9, -1.0f, -.62f, 9), CELL); yield return new Model("thing3.1").Add(all.Slice(-1.0f, .60f, -.62f, 9), CELL); yield return new Model("thing3.2").Add(up.Slice(.60f, 9, -.62f, 9), CELL); yield return new Model("thing3.3").Add(sole.Slice(-9, 9), CELL); yield return new Model("thing3.4").Add(tab.Slice(-9, 9, 1.0f, 9), CELL);
        }
        /// <summary>Tools: the place that works is the origin, the hand's end lies below it.</summary>
        static IEnumerable<Model> Tools()
        {
            var hose = S.Cyl(V(0, -.13f), .15f, .10f, .12f, .03f, "#1c2a30", .8f).SU(S.Cyl(V(0, -.36f), .22f, .20f, .14f, .05f, "#f2b21c", .9f), .02f).SU(S.Cyl(V(0, -.78f), .19f, .24f, .30f, .08f, "#1f7fd0", .9f), .03f).U(S.Torus(V(0, -.52f), .22f, .045f, "#e8f0f2", 1)).U(Pipe(.135f, .135f, "#2f9e58", .6f, .03f, V(0, -1.05f), V(0, -1.50f), V(.46f, -1.30f), V(.50f, -1.66f)));
            var sponge = S.Box(V(0, -.40f), V(.62f, .34f, .34f), .13f, "#f0739a", .15f).Paint((p, h) => { float n = S.N(p * 7); h.d += Mathf.Clamp01(n - .56f) * .35f; if (p.y < -.44f) h.c = Gfx.Hex("#2f8f6a"); return h; });
            var brush = S.Box(V(0, -.42f), V(.58f, .13f, .28f), .09f, "#b8713a", .7f).SU(S.Cap(V(.40f, -.50f), V(.92f, -1.12f), .17f, .14f, "#b8713a", .7f), .10f); for (int i = 0; i < 6; i++) for (int j = 0; j < 3; j++) brush = brush.U(S.Cap(V(-.44f + i * .176f, -.36f, -.17f + j * .17f), V(-.46f + i * .184f, .02f, -.17f + j * .17f), .062f, .07f, "#8f9ba0", .6f));
            Field Fold(float x, float y, float z, float hx, float hy, float t) => S.Box(Vector3.zero, V(hx, hy, .10f), .08f, "#ffffff", .1f).Paint((p, h) => { h.d += .035f * Mathf.Sin(p.x * 6 + 1) * Mathf.Cos(p.y * 5); bool a = Mathf.Repeat(p.x + .02f, .30f) < .15f, b = Mathf.Repeat(p.y + .05f, .30f) < .15f; h.c = Gfx.Hex(a && b ? "#1e78b8" : a || b ? "#7fc0e6" : "#ffffff"); return h; }).Turn(0, 0, t).Move(V(x, y, z)); var cloth = Fold(.06f, -.52f, .08f, .60f, .46f, -7).U(Fold(-.04f, -.36f, -.12f, .58f, .38f, 9));
            yield return new Model("tool0").Add(hose, .036f); yield return new Model("tool1").Add(sponge, .04f); yield return new Model("tool2").Add(brush, .036f); yield return new Model("tool3").Add(cloth, .056f);
        }
        public static IEnumerable<Model> Models() { foreach (var g in new[] { Car(), Teapot(), Window(), Sneaker(), Tools() }) foreach (var m in g) yield return m.name == "tool3" ? m.Front() : m.name.StartsWith("tool") ? m.Front().Thin(.016f) : m.Front().Thin(m.name.StartsWith("thing1") ? .008f : .012f); }
        /// <summary>A clean, slightly wide sans in one weight, as on a camera.</summary>
        public static Pen Letters() => new() { weight = .165f, wide = 1.02f, gap = .13f, only = "0123456789+" };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.25f); b.threshold.Override(1.1f); v.intensity.Override(0); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, Gfx.Hex("#FFC93C")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
