using UnityEngine;

namespace Sap
{
    /// <summary>The seven places of the journey, one for each song. Every place has a thing for the kick, one for the snare and one for the voice, and three depths that move at different speeds.</summary>
    public sealed partial class BeatCube
    {
        /// <summary>Paper; two inks; light and dark for the cube, the words and the head of the poster. Tilt: how steep the way runs across the picture.</summary>
        struct Pal { public Color paper, a, b, light, dark; public float tilt; }
        static Pal Of(string paper, string a, string b, string light, string dark, float tilt) => new() { paper = C(paper), a = C(a), b = C(b), light = C(light), dark = C(dark), tilt = tilt };
        static readonly Pal[] PAL =
        {
            Of("#f8ecd2", "#f6503a", "#2a58d8", "#f8ecd2", "#2a1450", 30), Of("#1a2272", "#ff5f8f", "#0c1144", "#ffe07a", "#141a52", 13), Of("#dfe6e0", "#7fc4b8", "#5a6a94", "#f4f6ee", "#39456e", 20),
            Of("#ffd98f", "#ff5a2a", "#5a1747", "#fff1c8", "#5a1747", 17), Of("#0f2a4a", "#34b38a", "#081428", "#e4f0ff", "#0a1a36", -14), Of("#eceae2", "#ff4b1f", "#1c1c22", "#f6f4ec", "#1c1c22", 8), Of("#ffb067", "#ff2f55", "#3f1484", "#ffe9c4", "#3f1484", 34),
        };
        // the first place is the poster of before: another print every eight bars
        static readonly Pal[] PRINT = { Of("#f8ecd2", "#f6503a", "#2a58d8", "#f8ecd2", "#2a1450", 30), Of("#ffd53d", "#ff5a8a", "#1c7d68", "#fff0b0", "#4a2a3c", 24), Of("#f7c9d9", "#ff7a22", "#1b3a86", "#fde6ee", "#2b1a4a", 36), Of("#c4eadf", "#ef4b5e", "#22508f", "#e4f6f0", "#23244e", 28), Of("#f3f0e8", "#ffb612", "#3a2a78", "#f8f6f0", "#3a2a50", 34) };
        Pal Look_(Leg v) => v.i == 0 ? PRINT[(Mathf.Clamp((int)(v.Beat(song) / 32), 0, 4) + v.k / 7) % PRINT.Length] : PAL[v.i];

        // ------------------------------------------------------------------ what one hears at this moment
        float K, S, Vo, T0, Half; Vector2 far;
        /// <summary>The big things in the sky are smaller on a short, wide screen, so that they stay clear of the head of the poster.</summary>
        float Big => Mathf.Clamp((Half - 2.6f) / 5.6f, .6f, 1);
        void Listen(Leg v)
        {
            float b = Mathf.Clamp(v.Beat(song), 0, v.u.end - .01f); var (ka, kh) = v.u.Last(b, true); var (sa, sh) = v.u.Last(b, false); K = Mathf.Exp(-ka * 8) * kh; S = Mathf.Exp(-sa * 9) * sh; T0 = b; Half = High / 2; Vo = 0;
            foreach (var (q, len, high) in v.u.sung) { float s = b - q / 4f; if (s < 0) break; float l = Mathf.Max(.5f, len / 4f); if (s < l + .5f) Vo = Mathf.Max(Vo, Mathf.Min(1, s * 6) * Mathf.Clamp01((l + .5f - s) * 2) * (.6f + .13f * high)); } far = new Vector2(song * V, pathCam);
        }
        static float Hash(int n) { uint x = (uint)n * 2654435769u; x ^= x >> 15; x *= 2246822519u; x ^= x >> 13; return (x & 0xffffff) / 16777216f; }
        void Paper(Color c) { pen = c; Quad(new(-9, -16), new(9, -16), new(9, 16), new(-9, 16), 3); }
        /// <summary>A field of dots that grows denser from y0 to y1.</summary>
        void Glow(Color c, float y0, float y1, float f0, float f1) { pen = c; Quad(new(-9, y0), new(9, y0), new(9, y1), new(-9, y1), 3, f0, f1); Quad(new(-9, -18), new(9, -18), new(9, y0), new(-9, y0), 3, f0); }
        /// <summary>Light below the hills: what one sees through a gap in the way is always much lighter than the ground.</summary>
        void Haze(Color c, float yy) { pen = c; Quad(new(-9, yy - 20), new(9, yy - 20), new(9, yy), new(-9, yy), 3); for (int i = 0; i < 4; i++) Quad(new(-9, yy + i * .45f), new(9, yy + i * .45f), new(9, yy + i * .45f + .45f), new(-9, yy + i * .45f + .45f), 3, .72f - i * .2f); }
        /// <summary>A range of hills down to the bottom of the picture.</summary>
        void Range(System.Func<float, float> top, Color c, float full = 1, float down = 24) { pen = c; for (float x = -6; x < 6; x += .4f) { float a = top(x), b = top(x + .4f); Quad(new(x, a - down), new(x + .4f, b - down), new(x + .4f, b), new(x, a), 3, full); } }

        void Scene(Leg v)
        {
            round = v.k / 7; Listen(v); var p = Look_(v); inkA = p.a; inkB = p.b;
            switch (v.i) { case 1: City(v, p); break; case 3: Desert(v, p); break; case 2: Fog(v, p); break; case 4: Forest(v, p); break; case 5: Machine(v, p); break; case 6: Sky(v, p); break; default: Poster(v, p); break; }
            Tube(v, p, song); Track(v, p); Front(v, p); if (v == Now) Rush(p);
        }
        /// <summary>From here on only the next place is printed. The way over is the place's own: torn paper, a tunnel, burning fog, a cliff, a hollow tree, a shaft.</summary>
        void Seam(Leg one, float at, float fringe)
        {
            float s = (at - song) * V, u = (at - song); Color edge = Color.white; Vector4 a, b; switch (one.i)
            {
                case 1: case 4: { float r = u > 0 ? Mathf.Lerp(3.4f, .1f, u / 1.9f) : 3.4f + 26 * u * u * 1.2f; a = new Vector4(2, P(Mathf.Max(0, s), .8f).x, P(Mathf.Max(0, s), .8f).y, Mathf.Max(.01f, r)); b = new Vector4(0, -1, one.i == 1 ? .06f : .7f, 0); edge = one.i == 1 ? C("#ffe07a") : C("#3a2416"); break; }
                case 3: case 5: { float to = one.i == 3 ? -1 : 1, y0 = u > 0 ? Mathf.Lerp(anchor.y, to * (Half + 1.5f), u / 1.1f) : Mathf.Lerp(anchor.y, -to * (Half + 2), -u / .6f); a = new Vector4(1, 0, y0, 0); b = new Vector4(to * Mathf.PI / 2 + tilt * .4f * Mathf.Deg2Rad, 1, .8f, 0); break; }
                default: { var o = P(s, .5f); a = new Vector4(1, o.x, o.y, 0); b = new Vector4((tilt - 8) * Mathf.Deg2Rad, 1, one.i == 2 ? 2.4f : .75f, 0); if (one.i == 2) edge = C("#ff8a2c"); break; }
            }
            var wide = a; if (a.x < 1.5f) { wide.y -= Mathf.Cos(b.x) * fringe; wide.z -= Mathf.Sin(b.x) * fringe; } else wide.w += fringe; Cut(wide, b); Paper(edge); Cut(a, b);
        }

        // ------------------------------------------------------------------ the way itself, each place in its own print
        void Track(Leg v, Pal p)
        {
            float now = song, a0 = v == legs[0] ? -99 : v.from, cliff = v.i is 3 or 5 && v != legs[^1] && !After(v).again ? 2.4f * v.u.spb : 0; bool print = v.i == 0;
            foreach (var s in segs)
            {
                float ta = Mathf.Max(s.a, a0), tb = Mathf.Min(s.b, v.to - cliff); if (tb <= ta) continue; float a = (ta - now) * V, b = (tb - now) * V; if (b < -9 || a > 16) continue; a = Mathf.Max(a, -9); b = Mathf.Min(b, 16);
                if (s.ch != ' ') { float lift = a < 1 && b > 0 && !air ? -.10f * flat : 0, cw = (b - a) / 3; if (s.a < now - 1.1f || s.b > now + 1.9f) cw = (s.b - s.a) * V / 3; float x0 = (s.a - now) * V; bool lit = x0 < .3f; Letter(v, p, s, x0, cw, lift, lit); continue; }
                float solid = a; if (v == Now && Of(v.u, Mathf.Max(0, T0)) == "drop" && a < -.7f)
                {
                    // a drop: the way behind the cube breaks into pieces and falls
                    solid = Mathf.Min(b, -.7f); for (int c = Mathf.FloorToInt((a + now * V) / 1.3f); c * 1.3f - now * V < solid; c++) { float x0 = c * 1.3f - now * V, x1 = Mathf.Min(x0 + 1.3f, solid) + (print ? 0 : .03f), age = Mathf.Max(0, -.7f - x0 - 1.3f) / V, fall = age * age * (26 + 34 * Hash(c)) + age * 1.5f; x0 = Mathf.Max(x0, a); if (x1 - x0 < .05f) continue; if (print) Block(x0, x1, -26 - fall, s.h - fall, 0); else Ground_(v, p, x0, x1, s.h - fall, now); }
                    if (solid >= b) continue;
                }
                if (print) { Block(solid, b, -26, s.h, 0); continue; } Ground_(v, p, solid, b, s.h, now);
            }
            foreach (var n in notes) { if (n.t < a0 || n.t >= v.to) continue; float s = (n.t - now) * V; if (s < -5 || s > 15) continue; float g = GroundAt(n.t), r = n.played && !n.hit ? .30f * Mathf.Clamp01(1 - (now - n.t) * 2) : .15f + .06f * K; if (r <= .02f || g < -50) continue; if (print) Disc(P(s, g - .5f), r * zoom, 1); else { pen = v.i is 1 or 5 ? p.light : p.a; Disc(P(s, g - .5f), r * zoom, 3); } }
            foreach (var t in things)
            {
                if (t.t < a0 || t.t >= v.to) continue; float s = (t.t - now) * V; if (s < -6 || s > 16) continue; if (t.hang) { Hang(p, s, t.h, print, v.i); continue; }
                for (int i = 0; i < t.n; i++) { float m = s + (i - (t.n - 1) * .5f) * .74f; if (print) { Tri3(P(m - .46f, t.h), P(m + .46f, t.h), P(m, t.h + 1.02f), 2); continue; } Spike(p, m, t.h, v.i); }
            }
        }
        float GroundAt(float t) { float h = -99; foreach (var s in segs) { if (s.a > t + .02f) break; if (s.b >= t - .02f) h = Mathf.Max(h, s.h); } return h; }
        void Hang(Pal p, float s, float h, bool print, int place)
        {
            float d = h + 1.36f, w = .32f, r = tilt * Mathf.Deg2Rad; if (print) { Block(s - w, s + w, d + w, 26, 2); Disc(P(s, d + w), w * zoom, 2, 1, 0, r + Mathf.PI, r + Mathf.PI * 2); return; }
            pen = p.light; Block(s - w - .09f, s + w + .09f, d + w, 26, 3); Disc(P(s, d + w), (w + .09f) * zoom, 3, 1, 0, r + Mathf.PI, r + Mathf.PI * 2); pen = place == 1 ? p.a : p.dark; Block(s - w, s + w, d + w, 26, 3); Disc(P(s, d + w), w * zoom, 3, 1, 0, r + Mathf.PI, r + Mathf.PI * 2);
            pen = p.light; for (int i = 0; i < 9; i++) Block(s - w, s + w, d + .9f + i * 1.6f, d + 1.05f + i * 1.6f, 3, .6f);
        }
        void Spike(Pal p, float m, float h, int place)
        {
            var (edge, body, shade) = place switch { 2 => (p.light, p.dark, C("#e8597a")), 3 => (p.dark, p.light, C("#efc79a")), 4 => (p.light, C("#ff6f61"), C("#c23a4a")), 5 => (p.dark, p.a, C("#b8300f")), 6 => (p.dark, p.light, C("#f0b4d4")), _ => (p.light, p.a, C("#c22a63")) };
            pen = edge; Tri3(P(m - .60f, h), P(m + .60f, h), P(m, h + 1.22f), 3); pen = body; Tri3(P(m - .46f, h), P(m + .46f, h), P(m, h + 1.02f), 3); pen = shade; Tri3(P(m, h), P(m + .46f, h), P(m, h + 1.02f), 3);
        }
        void Letter(Leg v, Pal p, Seg s, float x0, float cw, float lift, bool lit)
        {
            Vector2 At(float x, float yy) => P(x0 + x, s.h - 5.5f + yy + lift); if (v.i == 0) { if (lit) Glyph(s.ch, At, cw, 1.1f, 2); else { Glyph(s.ch, At, cw, 1.1f, 0); Glyph(s.ch, At, cw, 1.1f, 1, .3f); } return; }
            pen = p.dark; Glyph(s.ch, (x, yy) => At(x + .14f, yy - .14f), cw, 1.1f, 3); pen = lit ? (v.i == 3 ? p.a : p.light) : v.i switch { 1 => C("#8f78e0"), 3 => C("#d2607a"), 5 => C("#8e8c86"), _ => Color.Lerp(p.a, p.dark, .25f) }; Glyph(s.ch, At, cw, 1.1f, 3);
        }
        /// <summary>Plain ground between two places of the way (in steps from the cube), h high.</summary>
        void Ground_(Leg v, Pal p, float a, float b, float h, float now)
        {
            float shift = now * V; switch (v.i)
            {
                case 1: // roofs: the windows below them light up as the cube runs over
                    pen = p.b; Block(a, b, -26, h, 3); pen = p.light; Block(a, b, h - .15f, h, 3); for (int c = Mathf.FloorToInt((a + shift) / 1.05f); c * 1.05f - shift < b; c++)
                    {
                        float x = c * 1.05f - shift; if (x + .3f < a || x + .82f > b) continue; float near = Mathf.Exp(-Mathf.Abs(x + .5f) * .55f); for (int r = 0; r < 9; r++) { float y1 = h - .95f - r * 1.25f, lamp = Hash(c * 31 + r * 7), on = lamp < .30f + .5f * near * (.3f + K) || x < .2f && x > -2.6f && r < 2 ? 1 : 0; pen = on > 0 ? (lamp > .22f ? p.light : C("#8f78e0")) : C("#1c2668"); Block(x + .30f, x + .82f, y1 - .72f, y1, 3); }
                    }
                    break;
                case 3: // a dune, cut open: ripples in the sand
                    pen = p.b; Block(a, b, -26, h, 3); pen = C("#ff9a3c"); Block(a, b, h - .20f, h, 3); pen = C("#8f2c5c"); for (int c = Mathf.FloorToInt((a + shift) / 1.4f); c * 1.4f - shift < b; c++) { float x = c * 1.4f - shift; for (int r = 0; r < 7; r++) { float w = .5f + .5f * Hash(c * 13 + r), x0 = Mathf.Max(a, x + Hash(c + r * 5) * .8f), x1 = Mathf.Min(b, x0 + w); if (x1 > x0) Block(x0, x1, h - 1.1f - r * .85f - .11f, h - 1.1f - r * .85f, 3); } }
                    break;
                case 2: // sunk in fog
                    pen = p.b; Block(a, b, -26, h, 3); pen = p.light; Block(a, b, h - .17f, h, 3); pen = p.paper; for (int r = 0; r < 6; r++) Block(a, b, h - 3.0f - r * 1.2f, h - 1.8f - r * 1.2f, 3, .06f + .13f * r); Block(a, b, -26, h - 9.0f, 3, .85f); break;
                case 4: // moss, and roots below it
                    pen = p.b; Block(a, b, -26, h, 3); pen = p.a; Block(a, b, h - .24f, h, 3); for (int c = Mathf.FloorToInt((a + shift) / .5f); c * .5f - shift < b; c++) { float x = c * .5f - shift; if (x < a || x + .42f > b) continue; float l = .3f + .5f * Hash(c + 3); pen = p.a; Tri3(P(x, h - .22f), P(x + .42f, h - .22f), P(x + .2f, h - .22f - l), 3); if (c % 3 == 0) { pen = C("#1b4a5c"); float w = 1.2f + 3.5f * Hash(c * 7), q = .5f * (Hash(c * 5) - .5f); Quad(P(x, h - 1.1f), P(x + .16f, h - 1.1f), P(Mathf.Clamp(x + q + .1f, a, b), h - 1.1f - w), P(Mathf.Clamp(x + q, a, b), h - 1.1f - w), 3); } }
                    break;
                case 5: // a girder
                    pen = p.b; Block(a, b, -26, h, 3); pen = C("#8e8c86"); Block(a, b, h - .17f, h, 3); pen = C("#4a4a52"); for (int c = Mathf.FloorToInt((a + shift) / 1.6f); c * 1.6f - shift < b; c++) { float x = c * 1.6f - shift; if (x < a || x + 1.6f > b) continue; for (int r = 0; r < 6; r++) { float t = h - .55f - r * 1.75f; Quad(P(x, t - 1.6f), P(x + .16f, t - 1.6f), P(x + 1.6f, t), P(x + 1.44f, t), 3); Quad(P(x + 1.44f, t - 1.6f), P(x + 1.6f, t - 1.6f), P(x + .16f, t), P(x, t), 3); } }
                    pen = C("#c9c6ba"); for (int r = 0; r < 6; r++) Block(a, b, h - .53f - r * 1.75f, h - .43f - r * 1.75f, 3); break;
                case 6: // embers
                    pen = p.b; Block(a, b, -26, h, 3); pen = C("#ffd23c"); Block(a, b, h - .18f, h, 3); for (int c = Mathf.FloorToInt((a + shift) / .8f); c * .8f - shift < b; c++) { float x = c * .8f - shift; if (x < a || x + .5f > b) continue; for (int r = 0; r < 8; r++) { float n = Hash(c * 19 + r * 3), l = .12f + .22f * n; if (n < .45f) continue; pen = n > .8f - .3f * K ? C("#ffd23c") : n > .6f ? p.a : C("#6a1fa0"); float t = h - .7f - r * .95f - .5f * Hash(c + r * 11); Quad(P(x + l, t - l * 1.5f), P(x + l * 2, t), P(x + l, t + l * 1.5f), P(x, t), 3); } }
                    break;
                default: pen = p.b; Block(a, b, -26, h, 3); pen = p.light; Block(a, b, h - .15f, h, 3); break;
            }
        }

        // ------------------------------------------------------------------ MORNING: the poster of before
        void Poster(Leg v, Pal p)
        {
            Paper(p.paper); float b = Mathf.Max(K, Mathf.Exp(-Mathf.Repeat(T0, 1) * 5) * .4f), t = Half, run = song * .9f; Vector2 mid = new(1.4f, t * .28f);
            switch (Mathf.Clamp((int)(T0 / 16), 0, 9) % 6)
            {
                case 0: Disc(mid, 3.3f + .3f * b, 0, .42f); Disc(mid, 4.6f + .4f * b, 1, .16f, 4.0f + .3f * b); if (Vo > .02f) Disc(mid, 5.3f + .8f * Vo, 0, .30f * Vo, 5.1f); break;
                case 1: for (int i = -7; i < 9; i++) { float x = i * 1.9f - Mathf.Repeat(run, 1.9f); Quad(new(x, -t), new(x + .75f + .3f * b, -t), new(x + .75f + .3f * b + t, t), new(x + t, t), 0, .20f + .1f * Vo); } break;
                case 2: for (int i = 0; i < 5; i++) Disc(new Vector2(5, t * .55f), 1.6f + i * 1.75f + .25f * b, i % 2, .30f, .8f + i * 1.75f + .25f * b); break;
                case 3: for (int i = -4; i < 6; i++) { float x = i * 3.4f + Mathf.Repeat(run, 3.4f) - 3, y0 = t * .30f, s = 2.6f + .3f * b, k = 1.15f; Vector2 tip = new(x + s, y0), d = new(k, 0); Quad(new(x, y0 + s), new Vector2(x, y0 + s) + d, tip + d, tip, 1, .15f); Quad(tip, tip + d, new Vector2(x, y0 - s) + d, new(x, y0 - s), 1, .15f); } break;
                case 4: for (int i = 0; i < 7; i++) { float x = -5 + i * 10 / 7f, hgt = t * (.35f + .6f * Mathf.Abs(Mathf.Sin(i * 2.3f + Mathf.Floor(T0) * 1.7f)) * (.45f + .55f * b)); Quad(new(x, t), new(x + 1.05f, t), new(x + 1.05f, t - hgt), new(x, t - hgt), 0, .55f); } break;
                default: var c = P(0, .45f); for (int i = 0; i < 18; i += 1) { float a = i / 18f * 6.2832f + song * .12f; if ((i & 1) == 0) Tri3(c, c + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * 24, c + new Vector2(Mathf.Cos(a + .35f), Mathf.Sin(a + .35f)) * 24, 0, .22f + .16f * b); } break;
            }
        }

        // ------------------------------------------------------------------ STAY: the city at night
        void City(Leg v, Pal p)
        {
            float base_ = anchor.y + far.y * -.10f; Paper(p.paper); Glow(C("#6a2f9c"), base_ + 1, Half * .75f, .75f, 0); Glow(C("#ff5f8f"), base_, Half * .30f, .55f, 0); pen = p.light; for (int i = 0; i < 26; i++) { float x = Hash(i) * 11 - 5.5f, yy = Half * (.30f + .7f * Hash(i + 50)), r = .035f + .03f * Hash(i + 90) + (Hash(i + (int)(T0 * 2) * 7) > .9f ? .05f : 0); Rect(x - r, yy - r, r * 2, r * 2, 3); }
            // the moon beats with the kick, its ring is the voice
            Vector2 moon = new(2.2f, Half * .46f); if (Vo > .02f) { pen = p.a; Disc(moon, 2.2f + 1.1f * Vo, 3, .5f * Vo, 2.0f + .7f * Vo); } pen = p.a; Disc(moon + new Vector2(.12f, -.10f), 1.55f + .16f * K, 3); pen = p.light; Disc(moon, 1.55f + .16f * K, 3); pen = C("#ffc84a"); Disc(moon + new Vector2(-.45f, .35f), .30f, 3, .6f); Disc(moon + new Vector2(.5f, -.4f), .44f, 3, .6f);
            Towers(.05f, 1.25f, base_ + 3.2f, 3.4f, C("#33409e"), C("#8d6bd0"), 11, .16f, 2);
            // the train: it moves on where the beat is not
            float bridge = base_ + 2.7f, bx = far.x * .13f; pen = C("#4b57bd"); Rect(-6, bridge - .34f, 12, .34f, 3); for (int i = Mathf.FloorToInt((bx - 6) / 2.6f); i * 2.6f - bx < 6; i++) { float x = i * 2.6f - bx; Rect(x, bridge - 6, .34f, 6, 3); for (int k = 0; k < 6; k++) { float a0 = k / 6f * Mathf.PI, a1 = (k + 1) / 6f * Mathf.PI, m = x + 1.47f; Quad(new(m + Mathf.Cos(a1) * 1.13f, bridge - 1.55f + Mathf.Sin(a1) * 1.2f), new(m + Mathf.Cos(a0) * 1.13f, bridge - 1.55f + Mathf.Sin(a0) * 1.2f), new(m + Mathf.Cos(a0) * 1.13f, bridge - .3f), new(m + Mathf.Cos(a1) * 1.13f, bridge - .3f), 3); } }
            float beatOff = T0 + .5f, go = Mathf.Floor(beatOff) + Ease.S(Mathf.Clamp01(Mathf.Repeat(beatOff, 1) * 2.4f)), tx = 9 - Mathf.Repeat(go * 1.5f, 30); for (int i = 0; i < 4; i++) { float x = tx + i * 2.45f; pen = p.a; Rect(x, bridge + .04f, 2.3f, 1.05f, 3); pen = p.light; for (int w = 0; w < 4; w++) Rect(x + .18f + w * .53f, bridge + .46f, .36f, .38f, 3); pen = C("#c22a63"); Rect(x, bridge + .04f, 2.3f, .16f, 3); }
            Towers(.30f, 2.0f, base_ + .7f, 4.6f, C("#222c80"), p.light, 3, .30f + .35f * S, 3);
        }
        /// <summary>A row of houses; a few windows are lit, and others at every half beat.</summary>
        void Towers(float speed, float wide, float low, float tall, Color wall, Color lamp, int seed, float lit, int cols)
        {
            float x0 = far.x * speed; int key = (int)(T0 * 2); for (int i = Mathf.FloorToInt((x0 - 6) / wide); i * wide - x0 < 6; i++)
            {
                float x = i * wide - x0, h = low + (.25f + .75f * Hash(i * 17 + seed)) * tall, w = wide * (.80f + .2f * Hash(i * 5 + seed)); pen = wall; Rect(x, h - 26, w, 26, 3); if (Hash(i * 3 + seed) > .6f) Rect(x + w * .45f, h, w * .10f, .9f, 3); else if (Hash(i * 3 + seed) < .25f) Tri3(new(x, h), new(x + w, h), new(x + w / 2, h + .7f), 3);
                float cw = w / cols; pen = lamp; for (int r = 0; r < 9; r++) for (int c = 0; c < cols; c++) { float n = Hash(i * 131 + r * 17 + c * 5 + seed); if (n < lit * .55f || Hash(i * 77 + r * 13 + c + key * 3 + seed) < lit * .25f) Rect(x + cw * (c + .28f), h - .55f - r * .72f, cw * .46f, .36f, 3); }
            }
        }

        // ------------------------------------------------------------------ GOLD: the desert at sunrise
        void Desert(Leg v, Pal p)
        {
            float base_ = anchor.y - far.y * .06f; Paper(p.paper); Glow(C("#ff8a4a"), base_ + 1, Half * .9f, .85f, .02f); Vector2 sun = new(1.3f, Half * .20f + 1.2f * Big); float r = (2.7f + .34f * K) * Big;
            // rays: the voice; the sun: the kick
            pen = C("#fff1c8"); for (int i = 0; i < 20; i++) { float a = i / 20f * 6.2832f + song * .07f, w = .09f + .07f * Vo; Tri3(sun, sun + new Vector2(Mathf.Cos(a - w), Mathf.Sin(a - w)) * 18, sun + new Vector2(Mathf.Cos(a + w), Mathf.Sin(a + w)) * 18, 3, .16f + .42f * Vo); }
            pen = C("#ffb43c"); Disc(sun, r + .55f + .5f * K, 3, .55f); pen = C("#fff1c8"); Disc(sun + new Vector2(-.12f, .10f), r, 3); pen = p.a; Disc(sun, r, 3); pen = C("#ffc23a"); for (int i = 0; i < 6; i++) { float y0 = -r + i * .62f + Mathf.Repeat(song * .5f, .62f), h = .34f - i * .05f, w = Mathf.Sqrt(Mathf.Max(0, r * r - y0 * y0)), w1 = Mathf.Sqrt(Mathf.Max(0, r * r - (y0 + h) * (y0 + h))); Quad(new(sun.x - w, sun.y + y0), new(sun.x + w, sun.y + y0), new(sun.x + w1, sun.y + y0 + h), new(sun.x - w1, sun.y + y0 + h), 3); }
            // birds beat their wings with the snare
            pen = p.b; for (int i = 0; i < 6; i++) { float x = 6 - Mathf.Repeat(song * (.45f + .1f * Hash(i)) + i * 2.1f, 12), yy = Half * (.50f + .28f * Hash(i + 9)) + .2f * Mathf.Sin(song + i), f = .55f - 1.0f * S; Bird(x, yy, .40f + .2f * Hash(i + 4), f); }
            // three dunes that roll like waves
            float swell = .5f + .35f * K; float D(float x, float speed, float len, float high, float up, float ph) { float u = x + far.x * speed; return base_ + up + high * (Mathf.Sin(u / len) + .35f * Mathf.Sin(u / len * 2.3f + 1)) + .16f * swell * Mathf.Sin(u * 1.4f - T0 * Mathf.PI + ph); }
            Range(x => D(x, .05f, 2.6f, .9f, 2.6f, 0), C("#f98a3f")); Range(x => D(x, .05f, 2.6f, .9f, 2.05f, 0), C("#e0643c"), .5f); Range(x => D(x, .15f, 2.1f, 1.0f, 1.0f, 1), C("#d2493f")); Range(x => D(x, .15f, 2.1f, 1.0f, .5f, 1), C("#a8325a"), .5f); Range(x => D(x, .36f, 1.7f, .9f, -.7f, 2), C("#97305c")); Haze(C("#ffd98f"), base_ - 2.6f);
        }
    }
}
