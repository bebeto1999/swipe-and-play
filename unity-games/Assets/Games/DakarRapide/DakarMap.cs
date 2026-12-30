using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>The toy town: streets between crossings, how far every place is from the kerb (minus: on the road), the coast, and the shortest way from anywhere to anywhere. Metres; x to the east, y to the north. The same town in every run, so that one can learn it.</summary>
    public sealed class DakarMap
    {
        public static readonly Vector2[] N =
        {
            new(0, 0), new(-6, 42), new(4, 84), new(-7, 128), new(8, 172), // the Corniche, along the sea
            new(44, -2), new(46, 42), new(46, 84), new(42, 128), new(48, 174),
            new(90, 0), new(88, 42), new(90, 84), new(90, 128), new(90, 174), // 13 is the round place with the baobab
            new(132, 6), new(134, 44), new(136, 86), new(136, 128), new(128, 168),
        };
        /// <summary>A street: the crossings it runs through, half its width, whether it bends softly.</summary>
        static readonly (int[] at, float half, bool soft)[] STREETS =
        {
            (new[] { 0, 1, 2, 3, 4 }, 8.6f, true), (new[] { 5, 6, 7, 8, 9 }, 7.2f, false), (new[] { 10, 11, 12, 13, 14 }, 7.6f, false), (new[] { 15, 16, 17, 18, 19 }, 7.6f, true),
            (new[] { 0, 5, 10, 15 }, 7.4f, true), (new[] { 1, 6, 11 }, 7.0f, false), (new[] { 2, 7, 12, 17 }, 7.6f, false), (new[] { 3, 8, 13, 18 }, 7.6f, false), (new[] { 4, 9, 14, 19 }, 7.4f, true), (new[] { 12, 16 }, 6.8f, false),
        };
        public const int COUNT = 20, ROUND = 13; public const float ISLAND = 8.5f, ROUNDOUT = 20.5f;
        public sealed class Edge { public int a, b, street; public float half, len; public Vector2[] pts; public float[] at; }
        public readonly List<Edge> edges = new(); readonly float[,] far = new float[COUNT, COUNT]; readonly int[,] via = new int[COUNT, COUNT]; readonly List<(int to, int edge)>[] next = new List<(int, int)>[COUNT];

        // the grid of distances
        public const int X0 = -64, Y0 = -56, W = 256, H = 288; public readonly float[] d = new float[W * H];

        public DakarMap()
        {
            for (int i = 0; i < COUNT; i++) next[i] = new();
            for (int s = 0; s < STREETS.Length; s++)
            {
                var (at, half, soft) = STREETS[s]; for (int i = 0; i + 1 < at.Length; i++)
                {
                    Vector2 a = N[at[i]], b = N[at[i + 1]]; var before = i > 0 ? N[at[i - 1]] : a * 2 - b; var after = i + 2 < at.Length ? N[at[i + 2]] : b * 2 - a; int n = soft ? 7 : 1; var e = new Edge { a = at[i], b = at[i + 1], street = s, half = half, pts = new Vector2[n + 1], at = new float[n + 1] };
                    for (int k = 0; k <= n; k++) { float t = k / (float)n; e.pts[k] = soft ? .5f * (2 * a + (b - before) * t + (2 * before - 5 * a + 4 * b - after) * t * t + (3 * a - before - 3 * b + after) * t * t * t) : Vector2.Lerp(a, b, t); if (k > 0) e.at[k] = e.len = e.at[k - 1] + (e.pts[k] - e.pts[k - 1]).magnitude; }
                    next[e.a].Add((e.b, edges.Count)); next[e.b].Add((e.a, edges.Count)); edges.Add(e);
                }
            }
            for (int i = 0; i < COUNT; i++) for (int j = 0; j < COUNT; j++) { far[i, j] = i == j ? 0 : 1e6f; via[i, j] = -1; } foreach (var e in edges) { far[e.a, e.b] = far[e.b, e.a] = e.len; via[e.a, e.b] = e.b; via[e.b, e.a] = e.a; }
            for (int k = 0; k < COUNT; k++) for (int i = 0; i < COUNT; i++) for (int j = 0; j < COUNT; j++) if (far[i, k] + far[k, j] < far[i, j] - .001f) { far[i, j] = far[i, k] + far[k, j]; via[i, j] = via[i, k]; }
            for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) d[y * W + x] = Exact(new Vector2(X0 + x, Y0 + y));
        }
        static float Seg(Vector2 p, Vector2 a, Vector2 b) { var ab = b - a; return (p - a - ab * Mathf.Clamp01(Vector2.Dot(p - a, ab) / ab.sqrMagnitude)).magnitude; }
        /// <summary>Streets melt into one another where they cross: that rounds the corners.</summary>
        float Exact(Vector2 p)
        {
            const float K = 9; float all = 1e6f; int s = -1; float one = 1e6f; void Join() { if (s < 0 || one > 90 && all < 1e5f) return; float h = Mathf.Max(K - Mathf.Abs(all - one), 0) / K; all = Mathf.Min(all, one) - h * h * K / 4; }
            foreach (var e in edges) { if (e.street != s) { Join(); s = e.street; one = 1e6f; } for (int k = 1; k < e.pts.Length; k++) one = Mathf.Min(one, Seg(p, e.pts[k - 1], e.pts[k]) - e.half); } Join();
            float r = (p - N[ROUND]).magnitude; { float o = r - ROUNDOUT, h = Mathf.Max(K - Mathf.Abs(all - o), 0) / K; all = Mathf.Min(all, o) - h * h * K / 4; } return Mathf.Max(all, ISLAND - r);
        }
        public float D(Vector2 p)
        {
            float x = Mathf.Clamp(p.x - X0, 0, W - 1.01f), y = Mathf.Clamp(p.y - Y0, 0, H - 1.01f); int i = (int)x, j = (int)y; x -= i; y -= j; int o = j * W + i; return Mathf.Lerp(Mathf.Lerp(d[o], d[o + 1], x), Mathf.Lerp(d[o + W], d[o + W + 1], x), y);
        }
        public Vector2 Grad(Vector2 p) { var g = new Vector2(D(p + new Vector2(.7f, 0)) - D(p - new Vector2(.7f, 0)), D(p + new Vector2(0, .7f)) - D(p - new Vector2(0, .7f))); return g.sqrMagnitude < 1e-6f ? Vector2.up : g.normalized; }
        /// <summary>Where the water begins: x of the coast at this y; west of it is the sea. North of the last street the coast turns round the lighthouse's hill.</summary>
        public static float Coast(float y) => -30 + 5 * Mathf.Sin(y * .035f) + 3 * Mathf.Sin(y * .083f + 1) + (y > 186 ? (y - 186) * .9f : 0) + (y < -14 ? (-14 - y) * .7f : 0);

        // ------------------------------------------------------------------ places on streets
        public struct Spot { public int e; public float s; /** <summary>To which side of the middle, in metres (right of the way from a to b).</summary> */ public float side; }
        public Vector2 On(int e, float s, out Vector2 dir) { var g = edges[e]; s = Mathf.Clamp(s, 0, g.len); int k = 1; while (k < g.pts.Length - 1 && g.at[k] < s) k++; dir = (g.pts[k] - g.pts[k - 1]).normalized; return g.pts[k - 1] + dir * (s - g.at[k - 1]); }
        public Vector2 At(Spot q) { var p = On(q.e, q.s, out var dir); return p + new Vector2(dir.y, -dir.x) * q.side; }
        /// <summary>The street under a place, preferring one that runs the way we look.</summary>
        public int Near(Vector2 p, Vector2 look, out float s, out Vector2 dir)
        {
            int best = 0; s = 0; dir = Vector2.up; float bd = 1e9f; for (int i = 0; i < edges.Count; i++)
            {
                var e = edges[i]; for (int k = 1; k < e.pts.Length; k++) { var a = e.pts[k - 1]; var ab = e.pts[k] - a; float l = ab.magnitude; ab /= l; float t = Mathf.Clamp(Vector2.Dot(p - a, ab), 0, l), q = (p - a - ab * t).magnitude + 7 * (1 - Mathf.Abs(Vector2.Dot(ab, look))); if (q < bd) { bd = q; best = i; s = e.at[k - 1] + t; dir = ab; } }
            }
            return best;
        }
        /// <summary>The street whose line is nearest to where we look, among those that pass close to this place: how far to turn for it (radians, right is plus). 9 when there is none.</summary>
        public float Line(Vector2 p, float h, float reach)
        {
            float best = 9; foreach (var e in edges) for (int k = 1; k < e.pts.Length; k++) { var a = e.pts[k - 1]; var ab = e.pts[k] - a; float l = ab.magnitude; ab /= l; if ((p - a - ab * Mathf.Clamp(Vector2.Dot(p - a, ab), 0, l)).sqrMagnitude > reach * reach) continue; float off = Mathf.Repeat(Mathf.Atan2(ab.x, ab.y) - h + Mathf.PI * .5f, Mathf.PI) - Mathf.PI * .5f; if (Mathf.Abs(off) < Mathf.Abs(best)) best = off; } return best;
        }
        /// <summary>How far it is by road, and the way: the middle of the streets as points a few metres apart. A turn on the spot at the start costs extra.</summary>
        public float Way(Vector2 from, Vector2 look, Spot to, List<Vector2> way)
        {
            int e = Near(from, look, out float s, out var dir); var g = edges[e]; bool ahead = Vector2.Dot(dir, look) >= 0; float best = 1e9f; int go = 0, end = 0; var t = edges[to.e]; const float TURN = 75;
            if (e == to.e) { best = Mathf.Abs(to.s - s) + (to.s > s == ahead || Mathf.Abs(to.s - s) < 6 ? 0 : TURN); go = -1; }
            for (int i = 0; i < 2; i++) for (int j = 0; j < 2; j++) { float l = (i == 0 ? s : g.len - s) + (i == 1 == ahead ? 0 : TURN) + far[i == 0 ? g.a : g.b, j == 0 ? t.a : t.b] + (j == 0 ? to.s : t.len - to.s); if (l < best - .01f) { best = l; go = i; end = j; } }
            if (way == null) return best; way.Clear(); way.Add(from); if (go < 0) { Run(way, e, s, to.s); way.Add(At(to)); return best; }
            Run(way, e, s, go == 0 ? 0 : g.len); int n = go == 0 ? g.a : g.b, goal = end == 0 ? t.a : t.b; while (n != goal) { int m = via[n, goal]; foreach (var (q, i) in next[n]) if (q == m) { Run(way, i, edges[i].a == n ? 0 : edges[i].len, edges[i].a == n ? edges[i].len : 0); break; } n = m; } Run(way, to.e, end == 0 ? 0 : t.len, to.s); way.Add(At(to)); return best;
        }
        void Run(List<Vector2> way, int e, float s0, float s1)
        {
            int n = Mathf.Max(1, Mathf.RoundToInt(Mathf.Abs(s1 - s0) / 3)); for (int i = 1; i <= n; i++) { var p = On(e, Mathf.Lerp(s0, s1, i / (float)n), out _); if ((p - way[^1]).sqrMagnitude > 1) way.Add(Round(p, way[^1])); }
        }
        /// <summary>Through the round place the way goes round the tree, not through it.</summary>
        static Vector2 Round(Vector2 p, Vector2 last) { var c = N[ROUND]; var o = p - c; float r = o.magnitude; if (r > 14.5f) return p; var l = last - c; if (r < .5f || Vector2.Dot(o, l) < 0 && Mathf.Abs(o.x * l.y - o.y * l.x) < .3f * r * l.magnitude) { float a = Mathf.Atan2(l.y, l.x) + .5f; return c + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * 14.5f; } return c + o / r * 14.5f; }
        public float Far(Spot a, Spot b) { var p = On(a.e, a.s, out var dir); return Mathf.Min(Way(p, dir, b, null), Way(p, -dir, b, null)); }
    }
}
