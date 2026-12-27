using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What stands in front of the way, large and close: it moves faster than the ground and jumps with kick, snare and voice, as the big prints of the first poster do. The low things stay under the way; the tall ones cross it only where no jump is near. The cube is printed after all of it.</summary>
    public sealed partial class BeatCube
    {
        const float FAST = 1.7f; float FK, FS, FV; readonly List<Vector2> edge = new(); readonly Dictionary<Leg, List<float>> crossings = new();
#if UNITY_EDITOR
        /// <summary>For `check=Sight`: the boxes of the front layer of this frame (x0, y0, x1, y1), and whether it is only counted, not printed.</summary>
        readonly List<Vector4> close = new(); bool counting; /** <summary>For pictures only (`set.often=1`): something tall crosses every second and a half, wherever.</summary> */ public static float often;
#endif
        void Near(float x0, float y0, float x1, float y1)
        {
#if UNITY_EDITOR
            close.Add(new Vector4(x0, y0, x1, y1));
#endif
        }
        /// <summary>The seconds at which something tall passes the cube: at most one in six beats. It runs 1.7 times as fast as the way, so it can only hide an obstacle that comes from .12 s before to .56 s after it; where there is one, or a word, nothing crosses (a little more room in LAST, where the way is steepest and the strips are long).</summary>
        List<float> Crossings(Leg v)
        {
            if (crossings.TryGetValue(v, out var l)) return l; l = new List<float>(); if (Bridge.calm) return crossings[v] = l; float last = v.At(v.a) + 2 * v.u.spb, lo = v.i == 6 ? .20f : .12f, hi = v.i == 6 ? .70f : .56f;
#if UNITY_EDITOR
            if (often > 0) { for (float t = v.from; t < v.to; t += 1.5f) l.Add(t); return crossings[v] = l; }
#endif
            for (float b = v.a + 4; b < v.u.end - 8; b += .5f)
            {
                float t = v.At(b); if (t < last + 6 * v.u.spb) continue; bool free = true; foreach (var n in notes) if (n.t > t - lo - AIR / 2 && n.t < t + hi - AIR / 2) { free = false; break; } if (free) foreach (var q in things) if (q.t > t - lo - .02f && q.t < t + hi + .02f) { free = false; break; } if (free) foreach (var s in segs) if (s.ch != ' ' && s.b > t - .2f && s.a < t + 1.2f) { free = false; break; }
                if (free) { l.Add(t); last = t; }
            }
            return crossings[v] = l;
        }
        /// <summary>The line of the ground in the picture; of a word only its foot.</summary>
        void Edge_() { edge.Clear(); foreach (var s in segs) { float a = Mathf.Max((s.a - song) * V, -5), b = Mathf.Min((s.b - song) * V, 13), h = s.ch == ' ' ? s.h : s.h - 4.6f; if (b <= a) continue; edge.Add(P(a, h)); for (int i = Mathf.CeilToInt((a + song * V) / .7f); i * .7f - song * V < b; i++) edge.Add(P(i * .7f - song * V, h)); edge.Add(P(b, h)); } }
        /// <summary>How high something may stand there, w wide to each side.</summary>
        float Room(float x, float w) { float top = Half; foreach (var p in edge) top = Mathf.Min(top, p.y - .75f + 1.2f * Mathf.Max(0, Mathf.Abs(p.x - x) - w)); return top; }
        /// <summary>A row of things along the lower edge, one every `every`. What draws one gets its number, its foot and its size.</summary>
        void Row(float every, float wide, float tall, float big, System.Action<int, Vector2, float> one, float shift = 0)
        {
            float run = far.x * (Bridge.calm ? .8f : .8f * FAST) + shift, rush = 1 - Mathf.Clamp01((Mathf.Abs(Path(song + .02f) - Path(song - .02f)) / .04f - 4) / 6); for (int i = Mathf.FloorToInt((run - 8) / every); i * every - run < 8; i++)
            {
                float x = i * every - run + (Hash(i * 3 + 40) - .5f) * every * .3f, room = Room(x, wide * big) + Half, k = Mathf.Min(big * (.85f + .3f * Hash(i + 71)), room / tall) * rush; if (k < .28f || Mathf.Abs(x) > 5.2f + wide * k) continue; Near(x - wide * k, -Half, x + wide * k, -Half + tall * k); one(i, new Vector2(x, -Half), k);
            }
        }
        /// <summary>The tall ones: x is where it stands now.</summary>
        void Cross(Leg v, float wide, System.Action<int, float> one) { var l = Crossings(v); for (int i = 0; i < l.Count; i++) { float x = P(0, 0).x + (l[i] - song) * V * .8f * FAST; if (Mathf.Abs(x) > 5.4f + wide) continue; Near(x - wide, -Half, x + wide, Half); one(i, x); } }

        void Front(Leg v, Pal p)
        {
            float soft = Bridge.calm ? .25f : 1; FK = K * soft; FS = S * soft; FV = Vo * (Bridge.calm ? .5f : 1); Edge_(); string kind = Of(v.u, Mathf.Max(0, T0)); float big = (kind is "drop" or "chorus" ? 1.3f : 1) * Mathf.Lerp(.7f, 1.22f, Big);
            switch (v.i)
            {
                case 1: Street(v, p, big); break; case 2: Shapes(v, p, big); break; case 3: Grass(v, p, big); break; case 4: Ferns(v, p, big); break; case 5: Works(v, p, big); break; case 6: Fire(v, p, big); break;
                default: // MORNING: big dots and bars of the second ink, printed right over the ground
                    Row(4.6f, 1.5f, 3.6f, big, (i, o, k) => { if ((i & 1) == 0) { Disc(o + new Vector2(0, (1.2f + .9f * FK) * k), (1.25f + .25f * FK) * k, 1, .62f); Disc(o + new Vector2(0, (1.2f + .9f * FK) * k), (.55f + .2f * FS) * k, 0, 1); } else for (int j = -1; j < 2; j++) { float h = (1.5f + 1.7f * (j == 0 ? FK : j < 0 ? FS : FV)) * k; Rect(o.x + j * .85f * k - .32f * k, o.y, .64f * k, h, 1, .75f); } });
                    Cross(v, 1.1f, (i, x) => { float w = .55f + .2f * FK; Quad(new(x - w - 1, -Half), new(x + w - 1, -Half), new(x + w + 1, Half), new(x - w + 1, Half), i & 1, .34f); }); break;
            }
        }
        // ------------------------------------------------------------------ STAY: taxis and loudspeakers on the near pavement, a street lamp
        void Street(Leg v, Pal p, float big)
        {
            Color cab = C("#ffc531"), ink = C("#0a0f36"); Row(5.6f, 2.1f, 3.1f, big, (i, o, k) =>
            {
                if ((i & 1) == 0)
                {
                    float hop = .55f * FK; Vector2 A(float x, float yy) => o + new Vector2(x, yy + .42f + hop) * k; void Box_(float x0, float y0, float x1, float y1, Color c) { pen = c; Quad(A(x0, y0), A(x1, y0), A(x1, y1), A(x0, y1), 3); }
                    if (FV > .05f) { pen = C("#fff1b8"); Quad(A(2.0f, .55f), A(3.6f + FV, .1f), A(3.6f + FV, 1.2f), A(2.0f, .75f), 3, .55f * FV); } Box_(-2.12f, .02f, 2.12f, 1.10f, ink); pen = ink; Quad(A(-1.42f, 1.0f), A(1.30f, 1.0f), A(.78f, 1.92f), A(-1.02f, 1.92f), 3); Box_(-2.0f, .12f, 2.0f, 1.0f, cab); pen = cab; Quad(A(-1.22f, 1.0f), A(1.10f, 1.0f), A(.70f, 1.80f), A(-.94f, 1.80f), 3); pen = C("#8fd0ff"); Quad(A(-1.02f, 1.02f), A(-.10f, 1.02f), A(-.10f, 1.66f), A(-.82f, 1.66f), 3); Quad(A(.06f, 1.02f), A(.88f, 1.02f), A(.58f, 1.66f), A(.06f, 1.66f), 3);
                    for (int c = 0; c < 10; c++) Box_(-2.0f + c * .4f, .46f + (c & 1) * .14f, -1.6f + c * .4f, .60f + (c & 1) * .14f, ink); Box_(-.42f, 1.86f, .24f, 2.10f + .12f * FS, p.light); Box_(1.82f, .62f, 2.02f, .84f, p.light); Box_(-2.02f, .62f, -1.84f, .84f, p.a);
                    foreach (float w in new[] { -1.2f, 1.2f }) { pen = ink; Disc(o + new Vector2(w, .42f) * k, .46f * k, 3); pen = p.light; Disc(o + new Vector2(w, .42f) * k, .20f * k, 3); }
                }
                else for (int j = 0; j < 2; j++)
                {
                    float x = (j * 1.5f - .75f) * k, h = (j == 0 ? 2.3f : 1.7f) * k; pen = p.a; Rect(o.x + x - .70f * k, o.y, 1.40f * k, h + .08f * k, 3); pen = ink; Rect(o.x + x - .62f * k, o.y, 1.24f * k, h, 3); float r = (.40f + .15f * (j == 0 ? FK : FS)) * k; Vector2 c = o + new Vector2(x, .62f * k); pen = p.a; Disc(c, r, 3); pen = p.light; Disc(c, r * .45f, 3); if (j == 0) { pen = p.light; Disc(o + new Vector2(x, 1.62f * k), (.20f + .12f * FS) * k, 3); }
                }
            });
            Cross(v, .5f, (i, x) => { float top = Half * .30f + 1; pen = ink; Rect(x - .19f, -Half, .38f, top + Half, 3); pen = C("#5a66c8"); Rect(x - .12f, -Half, .10f, top + Half, 3); pen = p.light; Disc(new(x, top + .3f), 1.0f + .9f * FS, 3, .45f); pen = ink; Rect(x - .55f, top - .15f, 1.1f, .22f, 3); Quad(new(x - .62f, top + .82f), new(x + .62f, top + .82f), new(x + .20f, top + 1.12f), new(x - .20f, top + 1.12f), 3); pen = C("#fff1b8"); Quad(new(x - .36f, top + .07f), new(x + .36f, top + .07f), new(x + .54f, top + .82f), new(x - .54f, top + .82f), 3); });
        }
        // ------------------------------------------------------------------ GHOST: shapes of fog that look up
        void Shapes(Leg v, Pal p, float big)
        {
            Row(3.9f, 1.7f, 3.4f, big, (i, o, k) =>
            {
                float up = (1.2f + .75f * FK + .15f * Mathf.Sin(song * 1.7f + i)) * k, r = 1.35f * k; Vector2 c = o + new Vector2(0, up); pen = C("#8cc6ba"); Disc(c + new Vector2(.12f, .10f) * k, r, 3); Rect(o.x - r + .12f * k, o.y, r * 2, up, 3); pen = p.light; Disc(c, r, 3); Rect(o.x - r, o.y, r * 2, up, 3); Disc(o + new Vector2(-1.5f, .2f) * k, .8f * k, 3); Disc(o + new Vector2(1.5f, .1f) * k, .9f * k, 3);
                float open = .34f * k * Mathf.Max(.14f, Mathf.Min(1, .35f + FS * 1.6f)); pen = p.dark; for (int s = -1; s < 2; s += 2) Rect(c.x + s * .48f * k - .15f * k, c.y + .25f * k - open, .30f * k, open * 2, 3); Disc(new(c.x, c.y - .55f * k), (.10f + .30f * FV) * k, 3);
            });
            Cross(v, .9f, (i, x) => { Vector2 c = new(x, Half * .08f + .8f * FK); pen = p.light; Rect(x - .72f, -Half, 1.44f, c.y + Half, 3, .72f); Ghost_(c, .95f, FV, Mathf.Clamp01(1 - FS * 2), p.light, p.dark, .95f); });
        }
        // ------------------------------------------------------------------ GOLD: tufts of grass and stones, a cactus
        void Grass(Leg v, Pal p, float big)
        {
            Row(2.5f, 1.2f, 3.0f, big, (i, o, k) =>
            {
                if (i % 3 != 0) for (int j = 0; j < 7; j++) { float u = (j - 3) / 3f, h = (2.0f - .7f * Mathf.Abs(u) + .8f * FK * (1 - .4f * Mathf.Abs(u))) * k, sway = (.18f * Mathf.Sin(song * 2.2f + i) + .5f * FS) * k; pen = (j & 1) == 0 ? C("#ffb43c") : C("#ff7a2a"); Tri3(o + new Vector2(u * .75f - .20f, 0) * k, o + new Vector2(u * .75f + .20f, 0) * k, o + new Vector2(u * 1.25f * k + sway, h), 3); }
                else { Vector2 q = o + new Vector2(0, .30f * FS * k); pen = C("#c8402c"); Quad(o + new Vector2(-1.15f, 0) * k, o + new Vector2(1.15f, 0) * k, q + new Vector2(.72f, 1.15f) * k, q + new Vector2(-.60f, 1.35f) * k, 3); pen = p.paper; Quad(q + new Vector2(-.85f, .75f) * k, q + new Vector2(.10f, .95f) * k, q + new Vector2(.72f, 1.15f) * k, q + new Vector2(-.60f, 1.35f) * k, 3); }
            });
            Cross(v, .5f, (i, x) => { float top = Half * .22f + .5f; void Limb(Color c, float g) { pen = c; Rect(x - .36f - g, -Half, .72f + g * 2, top + Half, 3); Disc(new(x, top), .36f + g, 3); for (int s = -1; s < 2; s += 2) { float at = top - 1.9f - (s > 0 ? .8f : 0), up = at + 1.0f + .9f * FS, ax = x + s * .95f; Rect(Mathf.Min(x, ax) - g, at - .22f - g, .95f + g * 2, .44f + g * 2, 3); Rect(ax - .22f - g, at - .22f - g, .44f + g * 2, up - at + .22f + g, 3); Disc(new(ax, up), .22f + g, 3); } } Limb(p.paper, .10f); Limb(C("#1f7a5c"), 0); pen = C("#4fb07c"); Rect(x - .14f, -Half, .08f, top + Half, 3); });
        }
        // ------------------------------------------------------------------ WOLF: ferns and mushrooms, a trunk close by
        void Ferns(Leg v, Pal p, float big)
        {
            Row(2.9f, 1.3f, 3.0f, big, (i, o, k) =>
            {
                if (i % 3 != 0) for (int j = 0; j < 5; j++)
                {
                    float a = (.95f - j * .475f) * (1 - .25f * FK) + .12f * Mathf.Sin(song * 1.6f + i), l = (2.3f + .55f * FK - .25f * Mathf.Abs(j - 2)) * k; Vector2 d = new(Mathf.Sin(a), Mathf.Cos(a)), n = new(d.y, -d.x), tip = o + d * l; pen = (j & 1) == 0 ? p.a : C("#1e7f72"); Tri3(o - n * .09f * k, o + n * .09f * k, tip, 3); for (int m = 1; m < 6; m++) { Vector2 c = o + d * (l * m / 6.5f); float w = (.62f - .08f * m) * k; Tri3(c, c + d * .22f * k, c + (n * w + d * w * .6f), 3); Tri3(c, c + d * .22f * k, c + (-n * w + d * w * .6f), 3); }
                }
                else { float h = (1.0f + .7f * FS) * k; pen = p.light; Rect(o.x - .20f * k, o.y, .40f * k, h, 3); pen = C("#7a5cff"); Disc(o + new Vector2(0, h), (.95f + .15f * FS) * k, 3, 1, 0, 0, Mathf.PI); pen = p.light; Disc(o + new Vector2(-.42f * k, h + .34f * k), .13f * k, 3); Disc(o + new Vector2(.10f * k, h + .55f * k), .16f * k, 3); Disc(o + new Vector2(.52f * k, h + .24f * k), .11f * k, 3); }
            });
            Cross(v, .75f, (i, x) =>
            {
                pen = C("#2f6f8c"); Quad(new(x - .75f, -Half), new(x + .62f, -Half), new(x + .42f, Half), new(x - .52f, Half), 3); pen = C("#050d1c"); Quad(new(x - .60f, -Half), new(x + .62f, -Half), new(x + .42f, Half), new(x - .38f, Half), 3); for (int s = -1; s < 2; s += 2) { float q = Half * (.34f + .12f * s); Tri3(new(x, q - .25f), new(x, q + .30f), new(x + s * (2.0f + .5f * FK), q + 1.3f + .5f * FK), 3); }
                float open = .20f * Mathf.Clamp01(.2f + FS * 1.5f); pen = C("#ffe07a"); Rect(x - .26f, Half * .12f - open, .17f, open * 2, 3); Rect(x + .06f, Half * .12f - open, .17f, open * 2, 3);
            });
        }
        // ------------------------------------------------------------------ ZERO: wheels that turn in eighths, stamping rods
        void Works(Leg v, Pal p, float big)
        {
            float e8 = Mathf.Floor(T0 * 2) + Ease.S(Mathf.Clamp01(Mathf.Repeat(T0 * 2, 1) * 2.6f)); Row(3.7f, 1.75f, 3.0f, big, (i, o, k) =>
            {
                if ((i & 1) == 0) { float r = (1.55f + .12f * FK) * k; Vector2 c = o + new Vector2(0, .75f * k); Gear(c, r + .12f * k, 10, e8 * Mathf.PI / 10 * (Hash(i) > .5f ? 1 : -1), p.light, p.light); Gear(c, r, 10, e8 * Mathf.PI / 10 * (Hash(i) > .5f ? 1 : -1), p.a, p.light); pen = p.b; Disc(c, (.40f + .16f * FS) * k, 3); }
                else for (int j = -1; j < 2; j++) { float h = (1.0f + 1.5f * (j == 0 ? FK : j < 0 ? FS : FV)) * k, x = o.x + j * 1.0f * k; pen = C("#8e8c86"); Rect(x - .15f * k, o.y, .30f * k, h, 3); pen = p.light; Rect(x - .42f * k, o.y + h, .84f * k, .50f * k, 3); pen = p.a; Rect(x - .42f * k, o.y + h + .15f * k, .84f * k, .18f * k, 3); }
            });
            Cross(v, .5f, (i, x) => { float h = Half * .18f - 1.6f * FK; pen = p.light; Rect(x - .28f, -Half, .56f, Half * 2, 3); pen = C("#8e8c86"); Rect(x - .20f, -Half, .40f, Half * 2, 3); pen = p.b; Rect(x - .50f, h, 1.0f, 1.5f, 3); pen = p.a; Rect(x - .50f, h + .35f, 1.0f, .26f, 3); Rect(x - .50f, h + .90f, 1.0f, .26f, 3); });
        }
        // ------------------------------------------------------------------ LAST: flames, and scraps of the posters that burn
        void Fire(Leg v, Pal p, float big)
        {
            Row(1.25f, .8f, 3.2f, big, (i, o, k) => { float h = (1.1f + .9f * FK + 1.1f * FV * (.5f + .5f * Mathf.Sin(song * 9 + i * 2.1f))) * k, lean_ = .35f * Mathf.Sin(song * 6 + i) * k; pen = (i & 1) == 0 ? p.a : C("#ff7a2a"); Tri3(o + new Vector2(-.80f, 0) * k, o + new Vector2(.80f, 0) * k, o + new Vector2(lean_, h), 3); pen = C("#ffd23c"); Tri3(o + new Vector2(-.42f, 0) * k, o + new Vector2(.42f, 0) * k, o + new Vector2(lean_ * .6f, h * .58f), 3); });
            // a torn strip of an old poster, never square: only the cube is
            void Scrap(Vector2 c, float s, float a, int i) { Vector2 e = new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * s, f = new Vector2(-e.y, e.x) * .5f; Pal q = PRINT[((i % 5) + 5) % 5]; Vector2 O(float x, float yy) => c + e * x + f * yy; void Torn(float g) { Quad(O(-1.5f - g, -.9f - g), O(.1f, -1.0f - g), O(.1f, .8f + g), O(-1.2f - g, 1.0f + g), 3); Quad(O(.1f, -1.0f - g), O(1.3f + g, -.7f - g), O(1.6f + g, .5f + g), O(.1f, .8f + g), 3); for (int z = 0; z < 3; z++) { float y0 = Mathf.Lerp(-.7f - g, .5f + g, z / 3f), y1 = Mathf.Lerp(-.7f - g, .5f + g, (z + 1) / 3f), x0 = 1.3f + g + .1f * z, x2 = -1.5f - g + .1f * z; Tri3(O(x0 - .05f, y0), O(x0 + .32f, (y0 + y1) / 2 + .1f), O(x0 + .08f, y1), 3); Tri3(O(x2 + .1f, y0 - .1f), O(x2 - .28f, (y0 + y1) / 2), O(x2 + .16f, y1 + .1f), 3); } } pen = C("#ffd23c"); Torn(.42f + .25f * FK); pen = p.dark; Torn(.18f); pen = q.paper; Torn(0); pen = q.a; for (int j = 0; j < 4; j++) Quad(O(-1.0f + j * .6f, -.75f), O(-.75f + j * .6f + .2f * FS, -.75f), O(-.75f + j * .6f + .2f * FS, .6f), O(-1.0f + j * .6f, .6f), 3); }
            Row(4.9f, 1.4f, 5.0f, big, (i, o, k) => { if (k > .5f) Scrap(o + new Vector2(0, (2.5f + 1.0f * FK + .25f * Mathf.Sin(song * 2 + i)) * k), .75f * k, song * (1.1f + Hash(i)) * (Hash(i + 5) > .5f ? 1 : -1) + i, i); }, 1.9f);
            Cross(v, 1.5f, (i, x) => Scrap(new(x, Half * .10f + 1.2f * FK + 1.1f * Mathf.Sin(song * 2.4f)), .72f, song * 1.8f + i, i + 2));
        }
    }
}
