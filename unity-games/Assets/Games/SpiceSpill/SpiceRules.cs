using System;
using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Spilled spices on a tray, bowls in its rim, one brush. Every kind moves its own way: peppercorns roll on after a quick stroke, rice stops where the brush stops, star anise is heavy, saffron catches in the bristles and is carried until the brush is lifted.
    /// So the speed of a stroke parts a mixed heap. x to the right, y up, the middle of the tray is 0, 0.
    /// </summary>
    public sealed class SpiceRules
    {
        public enum Kind { Pepper, Rice, Star, Saffron }
        public const float W = 3.7f, H = 5.1f, BOWL = 1.12f, HALF = .85f, TRAY = 30; public const int TRAYS = 7;
        /// <summary>radius, slowing down (units/s²), weight, share of the brush's speed it takes</summary>
        static readonly (float r, float stop, float m, float take)[] K = { (.115f, 4.2f, 1, 1.15f), (.105f, 34, .8f, 1), (.30f, 46, 7, .80f), (.10f, 60, .4f, 1) };
        public struct Grain { public Kind k; public Vector2 p, v; public float a, spin; public bool held, gone; public Vector2 hold; }
        public struct Bowl { public Vector2 p; public Kind k; public int right, wrong; }
        public readonly List<Grain> grains = new(); public Bowl[] bowls; public int tray, right, wrong, left, all, points, trayRight, trayWrong; public float t, rest; public bool over; public Vector2 brush, dir = Vector2.up; public bool down; public float speed;
        public readonly List<(Vector2 p, bool ok, Kind k)> fell = new(); readonly Dictionary<int, List<int>> grid = new(); Rng rng;
        public float Radius(Kind k) => K[(int)k].r;
        public SpiceRules(int seed) { rng = new Rng(seed); Lay(0); }
        static readonly Vector2[] AT = { new(-W, 2.9f), new(W, 2.9f), new(-W, -2.9f), new(W, -2.9f), new(0, H), new(0, -H) };
        void Lay(int n)
        {
            tray = n; t = 0; rest = 0; trayRight = trayWrong = 0; grains.Clear(); down = false; int kinds = n < 2 ? 2 : n < 5 ? 3 : 4; var use = new List<int>(); for (int k = 0; k < kinds; k++) use.Add(k); if (n == 1) { use[1] = 2; } if (n == 3) use[2] = 3;
            var free = new List<int> { 0, 1, 2, 3, 4, 5 }; bowls = new Bowl[kinds]; for (int k = 0; k < kinds; k++) { int j = rng.I(free.Count); bowls[k] = new Bowl { p = AT[free[j]], k = (Kind)use[k] }; free.RemoveAt(j); }
            // heaps: each lies away from its own bowl; from the second tray on two kinds lie in one heap
            int heaps = 4 + n / 2; for (int h = 0; h < heaps; h++)
            {
                int a = h % kinds; var own = bowls[a].p; Vector2 c = default; for (int tries = 0; tries < 40; tries++) { c = new Vector2(rng.R(-W + 1.3f, W - 1.3f), rng.R(-H + 1.6f, H - 1.6f)); if ((c - own).magnitude > 3.2f) break; }
                Heap(c, bowls[a].k, h < 2 ? 34 : 24); if (n > 0 && h % 2 == 1) Heap(c + new Vector2(rng.R(-.5f, .5f), rng.R(-.5f, .5f)), bowls[(a + 1) % kinds].k, 16);
            }
            all = left = grains.Count; for (int i = 0; i < 40; i++) Part(true);
        }
        void Heap(Vector2 c, Kind k, int n) { if (k == Kind.Star) n /= 7; if (k == Kind.Saffron) n /= 2; for (int i = 0; i < n; i++) { float a = rng.R(0, 6.28f), r = Mathf.Sqrt(rng.F()) * (.25f + .16f * Mathf.Sqrt(n)); grains.Add(new Grain { k = k, p = c + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r, a = rng.R(0, 6.28f) }); } }

        /// <summary>One frame: where the brush is now (null: lifted).</summary>
        public void Step(float dt, Vector2? to)
        {
            fell.Clear(); if (over) return; if (rest > 0) { rest -= dt; if (rest <= 0) { if (tray + 1 >= TRAYS) over = true; else Lay(tray + 1); } return; }
            t += dt; Vector2 move = default; if (to is Vector2 q) { if (!down) { brush = q; down = true; speed = 0; } else move = Vector2.ClampMagnitude(q - brush, 26 * dt); } else if (down) { down = false; speed = 0; for (int i = 0; i < grains.Count; i++) { var g = grains[i]; g.held = false; grains[i] = g; } }
            float d = move.magnitude; if (down) speed = Mathf.Lerp(speed, d / dt, .5f); int n = Mathf.Clamp(Mathf.CeilToInt(d / .09f), 1, 6); if (d > .012f) dir = ((Vector2)Vector3.Slerp(dir, move / d, Mathf.Min(1, .25f + d * 3.2f))).normalized; if (dir.sqrMagnitude < .5f) dir = move / Mathf.Max(d, 1e-4f);
            for (int s = 0; s < n; s++) { if (down && d > 0) { brush += move / n; Sweep(move / dt, d / n); } Roll(dt / n); Part(false); }
            if (left <= all * .10f || t >= TRAY) { int bonus = t < TRAY ? Mathf.CeilToInt(TRAY - t) * 2 : 0; points = Mathf.Max(0, points + bonus); rest = 1.2f; }
        }
        /// <summary>The front of the brush: a shallow bow, so that what lies before it stays before it.</summary>
        static float Front(float x) => .16f + .30f * (x / HALF) * (x / HALF);
        /// <summary>Slower than this the bristles only stroke: rice and anise stay, saffron catches.</summary>
        public const float GENTLE = 3.2f;
        void Sweep(Vector2 v, float way)
        {
            var side = new Vector2(dir.y, -dir.x); for (int i = 0; i < grains.Count; i++)
            {
                var g = grains[i]; var o = g.p - brush; float x = Vector2.Dot(o, side), y = Vector2.Dot(o, dir), r = K[(int)g.k].r; if (g.held) { var want = brush + side * g.hold.x + dir * g.hold.y; g.v = v; g.p = want; grains[i] = g; continue; }
                if (Mathf.Abs(x) > HALF + r * .5f || y < -.30f || y > Front(x) + r) continue; float along = Mathf.Max(0, Vector2.Dot(v, dir)); if (speed < GENTLE && g.k != Kind.Saffron) continue; if (g.k == Kind.Saffron) { g.held = true; g.hold = new Vector2(x, Mathf.Clamp(y, -.05f, .25f)); }
                float push = Front(x) + r - y; if (g.k == Kind.Star) { g.p += dir * Mathf.Min(push, way * .45f); g.spin = x * -3; g.a += x * way * -1.5f; grains[i] = g; continue; } g.p += dir * Mathf.Min(push, .16f); var gv = v * K[(int)g.k].take; if (Vector2.Dot(g.v, dir) < along * K[(int)g.k].take) g.v = gv - side * x * .35f; g.spin = x * -3; grains[i] = g;
            }
        }
        void Roll(float dt)
        {
            for (int i = grains.Count - 1; i >= 0; i--)
            {
                var g = grains[i]; float s = g.v.magnitude; if (s > 0 && !g.held) { float f = Mathf.Max(0, s - K[(int)g.k].stop * dt - s * .6f * dt); g.v *= f / s; g.p += g.v * dt; } g.a += g.spin * s * dt * .4f; if (g.k == Kind.Pepper) g.a += s * dt * 4; float r = K[(int)g.k].r;
                int b = -1; for (int k = 0; k < bowls.Length; k++) if ((g.p - bowls[k].p).sqrMagnitude < BOWL * BOWL) b = k; if (b >= 0) { bool ok = bowls[b].k == g.k; int worth = g.k == Kind.Star ? 5 : g.k == Kind.Saffron ? 2 : 1; if (ok) { bowls[b].right++; right++; trayRight++; points += worth; } else { bowls[b].wrong++; wrong++; trayWrong++; points -= 2 * worth; } left--; fell.Add((g.p, ok, g.k)); grains[i] = grains[^1]; grains.RemoveAt(grains.Count - 1); continue; }
                if (g.p.x < -W + r) { g.p.x = -W + r; g.v.x = Mathf.Abs(g.v.x) * .35f; } if (g.p.x > W - r) { g.p.x = W - r; g.v.x = -Mathf.Abs(g.v.x) * .35f; } if (g.p.y < -H + r) { g.p.y = -H + r; g.v.y = Mathf.Abs(g.v.y) * .35f; } if (g.p.y > H - r) { g.p.y = H - r; g.v.y = -Mathf.Abs(g.v.y) * .35f; } grains[i] = g;
            }
        }
        /// <summary>No two grains in one place; a moving one gives some of its way to the one it hits.</summary>
        void Part(bool still)
        {
            const float C = .62f; foreach (var l in grid.Values) l.Clear(); for (int i = 0; i < grains.Count; i++) { int k = Cell(grains[i].p, C); if (!grid.TryGetValue(k, out var l)) grid[k] = l = new List<int>(); l.Add(i); }
            for (int i = 0; i < grains.Count; i++) { var g = grains[i]; for (int cx = -1; cx <= 1; cx++) for (int cy = -1; cy <= 1; cy++) if (grid.TryGetValue(Cell(g.p + new Vector2(cx * C, cy * C), C), out var l)) foreach (int j in l) { if (j <= i) continue; var o = grains[j]; var d = o.p - g.p; float r = K[(int)g.k].r + K[(int)o.k].r, q = d.sqrMagnitude; if (q >= r * r || q < 1e-8f) continue; if (g.k == Kind.Saffron || o.k == Kind.Saffron) continue; float e = Mathf.Sqrt(q); d /= e; float mg = K[(int)g.k].m, mo = K[(int)o.k].m, sh = (r - e) * .8f; g.p -= d * sh * mo / (mg + mo); o.p += d * sh * mg / (mg + mo); if (!still) { float u = Vector2.Dot(g.v - o.v, d); if (u > 0) { float im = 1.15f * u * mg * mo / (mg + mo); g.v -= d * im / mg; o.v += d * im / mo; } } grains[j] = o; } grains[i] = g; }
        }
        static int Cell(Vector2 p, float c) => Mathf.FloorToInt(p.x / c) * 4099 + Mathf.FloorToInt(p.y / c);
    }
}
