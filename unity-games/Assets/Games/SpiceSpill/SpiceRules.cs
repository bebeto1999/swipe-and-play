using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Spilled spices on a slate, a trough along whole sides of it, one soft brush. What lies under the brush goes where the brush goes, forwards and back; how well it is taken depends on the kind and on the speed:
    /// a flick sends the peppercorns rolling and slips over rice and anise; an ordinary stroke takes everything, the heavy anise a little behind; the gentlest one takes nothing but saffron, which clings to the bristles until the brush is lifted.
    /// x to the right, y up, the middle of the slate is 0, 0.
    /// </summary>
    public sealed class SpiceRules
    {
        public enum Kind { Pepper, Rice, Star, Saffron }
        /// <summary>Half the slate; the reach of the brush; the seconds a tray may take.</summary>
        public const float W = 3.7f, H = 5.1f, B = .85f, LONG = 50; /** <summary>So many wrong ones may lie in the troughs of a clean tray; the seconds between two trays.</summary> */ public const int NEAT = 3; public const float REST = 2.6f; public const int TRAYS = 7; const int POURS = 2;
        /// <summary>A stroke slower than GENTLE takes only saffron; one quicker than SLIP goes over rice and anise.</summary>
        public const float GENTLE = 3.6f, SLIP = 11;
        /// <summary>The brush runs after the thumb by so much a second, and its speed is felt over a moment: touches come unevenly, and one late event must not make a firm stroke gentle or let it slip.</summary>
        const float FOLLOW = 45, QUICKER = 38, SLOWER = 14;
        /// <summary>radius, slowing down (units/s²), slowing down with speed (1/s), weight, points</summary>
        static readonly (float r, float stop, float drag, float m, int worth)[] K = { (.19f, 7, 1.2f, 1, 2), (.17f, 80, 2, .8f, 2), (.40f, 90, 3, 6, 6), (.16f, 90, 3, .3f, 4) };
        public static int Worth(Kind k) => K[(int)k].worth;
        public struct Grain { public int id; public Kind k; public Vector2 p, v; public float a, spin; public bool held, home; public Vector2 hold; /** <summary>Seconds until it lies on the slate.</summary> */ public float air; }
        public struct Trough { public Kind k; public int right, wrong; public bool any; }
        /// <summary>Left, right, top, bottom; a side without a trough is a wall.</summary>
        public static readonly Vector2[] OUT = { Vector2.left, Vector2.right, Vector2.up, Vector2.down };
        public readonly List<Grain> grains = new(); public readonly Trough[] sides = new Trough[4]; public readonly List<(Vector2 p, float r)> stones = new(); public readonly int[] leftOf = new int[4];
        public int tray, right, wrong, left, all, points, trayRight, trayWrong, trayPoints, clean; public float t, rest, speed; public bool over, down; public Vector2 brush, vb;
        public readonly List<(Vector2 p, bool ok, Kind k)> fell = new(); /** <summary>How many grains the brush moves now, for the sound.</summary> */ public int moving; /** <summary>How many portions were tipped out; whether one was in this frame.</summary> */ public int pours; int born; public bool poured, dream; float S = 1; readonly Dictionary<int, List<int>> grid = new(); Rng rng;
        public float Radius(Kind k) => K[(int)k].r;
        public SpiceRules(int seed, int first = 0) { rng = new Rng(seed); Lay(first); }
        public SpiceRules(SpiceRules o) { grains.AddRange(o.grains); o.sides.CopyTo(sides, 0); o.leftOf.CopyTo(leftOf, 0); stones.AddRange(o.stones); tray = o.tray; right = o.right; wrong = o.wrong; left = o.left; all = o.all; points = o.points; trayRight = o.trayRight; trayWrong = o.trayWrong; t = o.t; brush = o.brush; vb = o.vb; down = o.down; speed = o.speed; pours = o.pours; dream = true; rng = new Rng(1); }
        /// <summary>The free peppercorns of the very first portion, while nothing is home yet: where the middle of them lies.</summary>
        public Vector2? Loose() { if (tray != 0 || trayRight + trayWrong > 0) return null; Vector2 s = default; int n = 0; foreach (var g in grains) if (g.id <= 12 && g.k == Kind.Pepper) { s += g.p; n++; } return n > 5 ? s / n : null; }
        public int Side(Kind k) { for (int i = 0; i < 4; i++) if (sides[i].any && sides[i].k == k) return i; return 0; }

        // ---- the seven trays: which kinds, where their troughs may lie, how the heaps lie. Each asks for something else
        void Lay(int n)
        {
            tray = n; t = 0; rest = 0; trayRight = trayWrong = 0; grains.Clear(); stones.Clear(); down = false; vb = default; pours = 0; all = left = 0; for (int i = 0; i < 4; i++) { sides[i] = default; leftOf[i] = 0; } S = rng.Chance(.5f) ? -1 : 1; void Trough_(Kind k, int side) => sides[S < 0 ? side ^ 1 : side] = new Trough { k = k, any = true };
            switch (n)
            {
                case 0: Trough_(Kind.Saffron, 0); Trough_(Kind.Pepper, 1); break;
                case 1: Trough_(Kind.Pepper, 2); Trough_(Kind.Rice, 3); break;
                case 2: Trough_(Kind.Pepper, 0); Trough_(Kind.Star, 1); break;
                case 3: Trough_(Kind.Saffron, 2); Trough_(Kind.Rice, 3); break;
                case 4: Trough_(Kind.Pepper, 0); Trough_(Kind.Star, 1); stones.Add((default, 1.25f)); break;
                case 5: Trough_(Kind.Pepper, 2); Trough_(Kind.Rice, 0); Trough_(Kind.Saffron, 1); break;
                default: Trough_(Kind.Star, 3); Trough_(Kind.Pepper, 0); Trough_(Kind.Rice, 1); break;
            }
            Pour(); for (int i = 0; i < grains.Count; i++) { var g = grains[i]; g.air = 0; grains[i] = g; }
        }
        /// <summary>A portion tipped on the slate; the second one comes when little of the first is left.</summary>
        void Pour()
        {
            int was = grains.Count; bool two = pours++ > 0; switch (tray)
            {
                case 0: // first a patch of pepper that lies free: one plain stroke sideways, at any speed, brings it home. Then gentle or firm: threads of saffron lie across a heap of pepper
                    if (!two) { for (int i = 0; i < 12; i++) grains.Add(new Grain { id = ++born, k = Kind.Pepper, p = new Vector2(S * .5f + rng.R(-.80f, .80f), -1.3f + rng.R(-.42f, .42f)), a = rng.R(0, 6.28f) }); Mix(new(S * -.2f, 2.4f), Kind.Saffron, 7, Kind.Pepper, 14); } else { Mix(new(S * .3f, -2.0f), Kind.Saffron, 7, Kind.Pepper, 14); } break;
                case 1: // flick: pepper and rice in one heap; pepper rolls out of it
                    if (!two) { Mix(new(-1.6f, S * -.6f), Kind.Pepper, 12, Kind.Rice, 10); Mix(new(1.6f, S * -.2f), Kind.Pepper, 12, Kind.Rice, 10); } else Mix(new(S * 1.2f, S * -.4f), Kind.Pepper, 13, Kind.Rice, 12); break;
                case 2: // slip: a quick brush takes the pepper off the heavy anise
                    if (!two) { Mix(new(S * .5f, 2.3f), Kind.Star, 5, Kind.Pepper, 17); Mix(new(S * .5f, -2.3f), Kind.Star, 5, Kind.Pepper, 17); } else Mix(new(S * .5f, 1.0f), Kind.Star, 5, Kind.Pepper, 16); break;
                case 3: // gentle, then firm: threads of saffron lie in the rice
                    if (!two) { Mix(new(-1.6f, S * -.8f), Kind.Saffron, 8, Kind.Rice, 16); Mix(new(1.6f, S * .6f), Kind.Saffron, 8, Kind.Rice, 16); } else Mix(new(0, 0), Kind.Saffron, 8, Kind.Rice, 16); break;
                case 4: // round the mortar: it stands in the middle, and every heap lies on the far side
                    if (!two) { Heap(new(S * 2.3f, .9f), Kind.Pepper, 14); Heap(new(S * 2.3f, -2.9f), Kind.Pepper, 13); Heap(new(S * -2.2f, 2.6f), Kind.Star, 4); Heap(new(S * -2.2f, -1.8f), Kind.Star, 3); } else { Heap(new(S * 2.3f, 2.2f), Kind.Pepper, 9); Heap(new(S * -2.2f, 2.4f), Kind.Star, 2); } break;
                case 5: // three kinds, two of them in one heap
                    if (!two) { Mix(new(0, .8f), Kind.Pepper, 15, Kind.Rice, 13); Heap(new(S * -1.4f, -2.9f), Kind.Saffron, 9); Heap(new(S * 1.5f, -2.9f), Kind.Rice, 12); } else { Mix(new(0, -1.2f), Kind.Saffron, 8, Kind.Rice, 14); Heap(new(S * .3f, 2.2f), Kind.Pepper, 9); } break;
                default: // all that was learned
                    if (!two) { Mix(new(0, 2.6f), Kind.Star, 5, Kind.Rice, 16); Mix(new(0, -1.2f), Kind.Pepper, 15, Kind.Rice, 13); } else { Mix(new(0, 1), Kind.Star, 4, Kind.Pepper, 15); Heap(new(S * .6f, -2.4f), Kind.Rice, 8); } break;
            }
            for (int i = 0; i < 60; i++) { Part(true, was); Edges(was); } for (int i = was; i < grains.Count; i++) { var g = grains[i]; g.air = .25f + .5f * rng.F(); grains[i] = g; leftOf[(int)g.k]++; all++; left++; } poured = true;
        }
        void Mix(Vector2 c, Kind a, int na, Kind b, int nb) { Heap(c, a, na, na + nb); Heap(c, b, nb, na + nb); }
        void Heap(Vector2 c, Kind k, int n, int of = 0) { c += new Vector2(rng.R(-.3f, .3f), rng.R(-.3f, .3f)); float r0 = .30f * Mathf.Sqrt(Mathf.Max(n, of)) * (k == Kind.Star ? 1.25f : 1); for (int i = 0; i < n; i++) { float a = rng.R(0, 6.28f), r = Mathf.Sqrt(rng.F()) * r0; grains.Add(new Grain { id = ++born, k = k, p = c + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r, a = rng.R(0, 6.28f) }); } }
        void Edges(int from) { for (int i = from; i < grains.Count; i++) { var g = grains[i]; float m = .55f; g.p.x = Mathf.Clamp(g.p.x, -W + m, W - m); g.p.y = Mathf.Clamp(g.p.y, -H + m, H - m); grains[i] = g; } }

        /// <summary>One frame: where the brush is now (null: lifted).</summary>
        public void Step(float dt, Vector2? to)
        {
            fell.Clear(); poured = false; if (over) return; if (rest > 0) { rest -= dt; if (rest <= 0) { if (tray + 1 >= TRAYS) over = true; else Lay(tray + 1); } return; }
            t += dt; Vector2 move = default; if (to is Vector2 q) { q = Clear(q); if (!down) { brush = q; down = true; speed = 0; vb = default; } else move = Vector2.ClampMagnitude((q - brush) * (1 - Mathf.Exp(-Mathf.Min(dt * FOLLOW, 1))), 30 * dt); }
            else Lift();
            var now = move / dt; vb = down ? Vector2.Lerp(vb, now, 1 - Mathf.Exp(-Mathf.Min(dt * 45, 1))) : default; speed = down ? Mathf.Lerp(speed, now.magnitude, 1 - Mathf.Exp(-Mathf.Min(dt * (now.magnitude > speed ? QUICKER : SLOWER), .8f))) : 0; int n = Mathf.Clamp(Mathf.CeilToInt(Mathf.Max(move.magnitude / .10f, dt / .009f)), 1, 8); moving = 0;
            for (int s = 0; s < n; s++) { if (down) { brush = Clear(brush + move / n); Take(dt / n); } Roll(dt / n); Part(false); }
            for (int i = 0; i < grains.Count; i++) if (grains[i].v.sqrMagnitude > 1) moving++;
            if (pours < POURS && !dream && left <= all * .22f) Pour();
            // the last few of a kind find their own way: nobody hunts crumbs
            for (int k = 0; k < 4; k++) if (leftOf[k] > 0 && leftOf[k] <= (k == (int)Kind.Star ? 1 : k == (int)Kind.Saffron ? 2 : 4)) for (int i = 0; i < grains.Count; i++) if ((int)grains[i].k == k) { var g = grains[i]; g.home = true; g.held = false; grains[i] = g; }
            if (left == 0 && pours >= POURS || t >= LONG) { bool neat = left == 0 && trayWrong <= NEAT; int more = left == 0 ? (neat ? 40 : 0) + Mathf.CeilToInt(Mathf.Max(0, LONG - t) * (neat ? 2 : 1)) : 0; if (neat) clean++; points = Mathf.Max(0, points + more); trayPoints = more; rest = REST; down = false; if (left > 0 && trayRight == 0) { rest = 0; over = true; } }
        }
        /// <summary>The brush leaves the slate; what clung to it stays where it is.</summary>
        public void Lift() { if (!down) return; down = false; for (int i = 0; i < grains.Count; i++) { var g = grains[i]; g.held = false; grains[i] = g; } }
        /// <summary>A touch between two trays: go on. The ring on the plate is always seen to its end.</summary>
        public void Hurry() { if (rest > .35f && rest < REST - 1.5f) rest = .35f; }
        Vector2 Clear(Vector2 q) { q.x = Mathf.Clamp(q.x, -W, W); q.y = Mathf.Clamp(q.y, -H, H); foreach (var (p, r) in stones) { var d = q - p; float m = d.magnitude; if (m < r + .30f) q = p + (m > .01f ? d / m : Vector2.up) * (r + .30f); } return q; }
        /// <summary>How firmly the brush takes a kind at this speed, 0 to 1.</summary>
        public static float Grip(Kind k, float v) => k == Kind.Saffron ? 1 : Mathf.Clamp01((v - GENTLE) / 1.2f) * k switch { Kind.Star => .8f * (1 - Mathf.Clamp01((v - SLIP) / 2)), Kind.Rice => 1 - .78f * Mathf.Clamp01((v - SLIP) / 2), _ => 1 };
        void Take(float dt)
        {
            for (int i = 0; i < grains.Count; i++)
            {
                var g = grains[i]; if (g.home || g.air > 0) continue; if (g.held) { g.v = vb; g.p = Vector2.Lerp(g.p, brush + g.hold, 1 - Mathf.Exp(-40 * dt)); grains[i] = g; continue; } var o = g.p - brush; float d = o.magnitude; if (d > B + K[(int)g.k].r * .5f) continue; if (g.k == Kind.Saffron && d < B * .8f && speed > .3f) { g.held = true; g.hold = o; grains[i] = g; continue; }
                float w = Mathf.Clamp01((B + .1f - d) / (B * .4f)), grip = Grip(g.k, speed); if (grip <= 0) continue; var want = vb; if (g.k == Kind.Pepper) want *= 1.1f; bool ahead = g.k == Kind.Pepper && Vector2.Dot(g.v, vb) > vb.sqrMagnitude; float e = 1 - Mathf.Exp(-(ahead ? 2 : 38) * w * grip * dt); g.v += (want - g.v) * e; g.spin = Mathf.Clamp((o.x * vb.y - o.y * vb.x) * -.6f, -8, 8); grains[i] = g;
            }
        }
        void Roll(float dt)
        {
            for (int i = grains.Count - 1; i >= 0; i--)
            {
                var g = grains[i]; if (g.air > 0) { g.air -= dt; grains[i] = g; continue; } var c = K[(int)g.k]; if (g.home) { var go = OUT[Side(g.k)]; g.v = Vector2.Lerp(g.v, go * 7 + Around(g.p, go) * 6, 1 - Mathf.Exp(-6 * dt)); g.p += g.v * dt; g.a += dt * 9; }
                else if (!g.held) { float s = g.v.magnitude; if (s > 0) { bool under = down && (g.p - brush).sqrMagnitude < B * B * .6f && Grip(g.k, speed) > .3f; float f = Mathf.Max(0, s - (under ? 0 : c.stop) * dt - s * c.drag * dt); g.v *= f / s; g.p += g.v * dt; g.a += (g.spin * .4f + (g.k == Kind.Pepper ? 3 : 0)) * s * dt * .5f; g.spin *= 1 - 3 * dt; } }
                foreach (var (q, r) in stones) { var d = g.p - q; float m = d.magnitude; if (m < r + c.r && m > .001f) { d /= m; g.p = q + d * (r + c.r); float u = Vector2.Dot(g.v, d); if (u < 0) g.v -= d * u * 1.3f; } }
                int side = g.p.x < -W ? 0 : g.p.x > W ? 1 : g.p.y > H ? 2 : g.p.y < -H ? 3 : -1; if (side >= 0 && sides[side].any)
                {
                    bool ok = sides[side].k == g.k; if (ok) { sides[side].right++; right++; trayRight++; points += c.worth; } else { sides[side].wrong++; wrong++; trayWrong++; points = Mathf.Max(0, points - 2 * c.worth); } left--; leftOf[(int)g.k]--; fell.Add((g.p, ok, g.k)); grains[i] = grains[^1]; grains.RemoveAt(grains.Count - 1); continue;
                }
                float w = W - c.r, h = H - c.r; if (!sides[0].any && g.p.x < -w) { g.p.x = -w; g.v.x = Mathf.Abs(g.v.x) * .3f; } if (!sides[1].any && g.p.x > w) { g.p.x = w; g.v.x = -Mathf.Abs(g.v.x) * .3f; } if (!sides[2].any && g.p.y > h) { g.p.y = h; g.v.y = -Mathf.Abs(g.v.y) * .3f; } if (!sides[3].any && g.p.y < -h) { g.p.y = -h; g.v.y = Mathf.Abs(g.v.y) * .3f; } grains[i] = g;
            }
        }
        Vector2 Around(Vector2 p, Vector2 go) { foreach (var (q, r) in stones) { var d = p - q; if (Vector2.Dot(d, go) < .2f && d.magnitude < r + .9f) { var s = new Vector2(-go.y, go.x); return Vector2.Dot(d, s) >= 0 ? s : -s; } } return default; }
        /// <summary>No two grains in one place; a moving one gives some of its way to the one it hits. Saffron lies on top of the others. While a portion is laid out (still), the grains before `fresh` lie there already and do not move.</summary>
        void Part(bool still, int fresh = 0)
        {
            const float C = .82f; foreach (var l in grid.Values) l.Clear(); for (int i = 0; i < grains.Count; i++) { int k = Cell(grains[i].p, C); if (!grid.TryGetValue(k, out var l)) grid[k] = l = new List<int>(); l.Add(i); }
            for (int i = 0; i < grains.Count; i++)
            {
                var g = grains[i]; for (int cx = -1; cx <= 1; cx++) for (int cy = -1; cy <= 1; cy++) if (grid.TryGetValue(Cell(g.p + new Vector2(cx * C, cy * C), C), out var l)) foreach (int j in l)
                {
                    if (j <= i || still && j < fresh) continue; var o = grains[j]; if ((g.k == Kind.Saffron) != (o.k == Kind.Saffron) || g.home || o.home || !still && (g.air > 0 || o.air > 0)) continue; var d = o.p - g.p; float r = K[(int)g.k].r + K[(int)o.k].r, q = d.sqrMagnitude; if (g.k == Kind.Saffron) r *= .7f; if (q >= r * r || q < 1e-8f) continue; float e = Mathf.Sqrt(q); d /= e;
                    float mg = still && i < fresh ? 1e6f : K[(int)g.k].m, mo = K[(int)o.k].m, sh = (r - e) * (still ? .8f : .5f); g.p -= d * sh * mo / (mg + mo); o.p += d * sh * mg / (mg + mo); if (!still) { float u = Vector2.Dot(g.v - o.v, d); if (u > 0) { float im = 1.1f * u * mg * mo / (mg + mo); g.v -= d * im / mg; o.v += d * im / mo; } } grains[j] = o;
                }
                grains[i] = g;
            }
        }
        static int Cell(Vector2 p, float c) => Mathf.FloorToInt(p.x / c) * 4099 + Mathf.FloorToInt(p.y / c);
    }
}
