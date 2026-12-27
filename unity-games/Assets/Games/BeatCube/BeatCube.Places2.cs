using UnityEngine;

namespace Sap
{
    /// <summary>GHOST, WOLF, ZERO and LAST, the shapes they are built of, the tunnels between the places and the trail of the cube.</summary>
    public sealed partial class BeatCube
    {
        // ------------------------------------------------------------------ shapes
        void Gear(Vector2 c, float r, int teeth, float rot, Color col, Color hole)
        {
            pen = col; Disc(c, r * .86f, 3); float w = Mathf.PI / teeth * .52f; for (int i = 0; i < teeth; i++) { float a = rot + i * 6.2831853f / teeth; Vector2 D(float q, float l) => c + new Vector2(Mathf.Cos(q), Mathf.Sin(q)) * l; Quad(D(a - w * 1.3f, r * .82f), D(a + w * 1.3f, r * .82f), D(a + w * .8f, r), D(a - w * .8f, r), 3); }
            pen = hole; for (int i = 0; i < 6; i++) { float a = rot + (i + .5f) * 6.2831853f / 6; Disc(c + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r * .66f, r * .11f, 3); }
        }
        void Wolf_(Vector2 o, float s, float ph, Color col)
        {
            pen = col; float bob = .12f * Mathf.Sin(ph); Vector2 A(float x, float yy) => o + new Vector2(x, yy + bob) * s; Quad(A(-1, .62f), A(.8f, .55f), A(1.05f, 1.1f), A(-1, 1.05f), 3); Quad(A(.55f, .7f), A(1.05f, .75f), A(1.6f, 1.45f), A(1.0f, 1.45f), 3); Tri3(A(1.0f, 1.15f), A(2.05f, 1.28f), A(1.15f, 1.72f), 3); Tri3(A(1.05f, 1.5f), A(1.42f, 1.5f), A(1.08f, 1.98f), 3); Tri3(A(-.85f, 1.05f), A(-.9f, .72f), A(-2.0f, 1.1f + .22f * Mathf.Sin(ph + 1)), 3);
            for (int i = 0; i < 4; i++) { float x = i < 2 ? .72f : -.78f, a = Mathf.Sin(ph + (i < 2 ? 0 : 2.2f) + (i & 1) * .7f) * 1.05f; Vector2 hip = A(x, .75f), foot = hip + new Vector2(Mathf.Sin(a), -Mathf.Cos(a)) * s * .95f, n = new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * s; Quad(hip - n * .17f, hip + n * .17f, foot + n * .07f, foot - n * .07f, 3); }
        }
        void Ghost_(Vector2 c, float r, float mouth, float shut, Color body, Color ink, float full = 1)
        {
            pen = body; Disc(c, r, 3, full, 0, 0, Mathf.PI); Rect(c.x - r, c.y - r * 1.05f, r * 2, r * 1.05f, 3, full); for (int i = 0; i < 4; i++) Disc(new(c.x - r + r * .25f + i * r * .5f, c.y - r * 1.05f), r * .25f, 3, full, 0, Mathf.PI, Mathf.PI * 2);
            pen = ink; float e = r * .20f * Mathf.Max(.10f, 1 - shut); for (int i = -1; i < 2; i += 2) Rect(c.x + i * r * .36f - r * .10f, c.y + r * .12f - e, r * .20f, e * 2, 3); Disc(new(c.x, c.y - r * .32f), r * (.07f + .20f * mouth), 3);
        }
        void Bird(float x, float yy, float w, float f) { Vector2 c = new(x, yy); Tri3(c + new Vector2(-.30f, .03f) * w, c + new Vector2(.34f, .12f) * w, c + new Vector2(0, -.14f) * w, 3); for (int i = -1; i < 2; i += 2) { Vector2 m = c + new Vector2(i * .62f, f * .8f) * w, e = c + new Vector2(i * 1.25f, f * .35f) * w; Quad(c + new Vector2(0, -.08f) * w, m + new Vector2(0, -.09f) * w, m + new Vector2(0, .13f) * w, c + new Vector2(0, .14f) * w, 3); Tri3(m + new Vector2(0, -.09f) * w, e, m + new Vector2(0, .13f) * w, 3); } }
        void Cloud(Vector2 c, float s, float full) { Disc(c, s, 3, full); Disc(c + new Vector2(-s * 1.05f, -s * .25f), s * .68f, 3, full); Disc(c + new Vector2(s * 1.0f, -s * .20f), s * .74f, 3, full); Rect(c.x - s * 1.5f, c.y - s * .93f, s * 3.1f, s * .55f, 3, full); }

        // ------------------------------------------------------------------ GHOST: fog, pale houses that breathe, somebody in it
        void Fog(Leg v, Pal p)
        {
            float base_ = anchor.y - .4f; Paper(p.paper); Glow(C("#bcd3cc"), base_ - 1, Half * .95f, .75f, .05f); Vector2 g = new(1.7f + .25f * Mathf.Sin(song * .8f), Half * .36f + .3f * Mathf.Sin(song * 1.3f)); float r = (2.1f + .12f * K) * Big;
            pen = C("#8cc6ba"); Disc(g + new Vector2(0, -.3f), r * 1.5f + .6f * Vo, 3, .62f + .2f * Vo); Ghost_(g + new Vector2(.12f, -.10f), r, 0, 1, C("#5f9f98"), C("#5f9f98")); Ghost_(g, r, Vo, Mathf.Clamp01(S * 1.4f), p.light, p.dark);
            Houses(.06f, 2.3f, base_ + 1.6f, 2.0f, C("#b2cdc8"), C("#dfe6e0"), 5); Mist(base_ + 2.2f, .25f, .75f); Houses(.18f, 3.1f, base_ + .2f, 2.2f, C("#8fb0b4"), C("#f4f6ee"), 9); Mist(base_ + .4f, .5f, .7f);
            // the song begins at full strength: at first the fog is so thick that the rest of the picture comes out of it slowly
            float thick = 1 - Mathf.Clamp01(T0 / 12); if (thick > 0 && !v.again) { pen = p.light; Quad(new(-9, -16), new(9, -16), new(9, 16), new(-9, 16), 3, .9f * thick); }
        }
        void Houses(float speed, float wide, float low, float tall, Color wall, Color eye, int seed)
        {
            float x0 = far.x * speed; for (int i = Mathf.FloorToInt((x0 - 7) / wide); i * wide - x0 < 6; i++)
            {
                float breath = 1 + .07f * K * ((i & 1) == 0 ? 1 : .4f), m = i * wide - x0 + wide / 2, w = wide * .36f * breath, h = low + (.35f + .65f * Hash(i * 7 + seed)) * tall * breath; pen = wall; Rect(m - w, h - 26, w * 2, 26, 3); Tri3(new(m - w * 1.18f, h), new(m + w * 1.18f, h), new(m, h + w * 1.3f), 3); Rect(m + w * .45f, h + .2f, w * .28f, w * 1.0f, 3);
                float open = .30f * w * Mathf.Max(.12f, 1 - Mathf.Clamp01(S * 1.5f)); pen = eye; for (int k = -1; k < 2; k += 2) Rect(m + k * w * .42f - w * .17f, h - w * .55f - open, w * .34f, open * 2, 3); Rect(m - w * .16f, h - w * 1.9f, w * .32f, w * .75f, 3);
            }
        }
        void Mist(float yy, float speed, float full) { pen = C("#f4f6ee"); for (int i = 0; i < 5; i++) { float w = 2.2f + 1.6f * Hash(i + 3), x = 8 - Mathf.Repeat(song * speed * (1 + Hash(i)) + i * 3.7f, 16), h = .34f + .2f * Hash(i + 8), q = yy + (Hash(i + 20) - .5f) * 1.3f; Quad(new(x - w, q - h), new(x + w, q - h), new(x + w * .7f, q + h), new(x - w * .7f, q + h), 3, full); } }

        // ------------------------------------------------------------------ WOLF: the forest under the moon
        void Forest(Leg v, Pal p)
        {
            float base_ = anchor.y - 1.2f; Paper(p.paper); Glow(C("#1f6a86"), base_, Half * .9f, .8f, 0); Vector2 moon = new(1.5f, Half * .36f); float r = (2.5f + .12f * K) * Big; if (Vo > .02f) { pen = p.a; for (int i = 0; i < 2; i++) Disc(moon, r + .7f + i * .9f + .6f * Vo, 3, .5f * Vo, r + .35f + i * .9f + .5f * Vo); }
            pen = p.a; Disc(moon + new Vector2(-.13f, -.11f), r, 3); pen = p.light; Disc(moon, r, 3); pen = C("#a9c4e6"); Disc(moon + new Vector2(.9f, .6f), .55f, 3, .7f); Disc(moon + new Vector2(-.6f, -.9f), .75f, 3, .7f); Disc(moon + new Vector2(.2f, 1.4f), .30f, 3, .7f);
            Trees(.05f, 1.15f, C("#1a4a66"), .16f, 3); string kind = Of(v.u, T0); bool run = kind is "chorus" or "drop"; Range(x => base_ + 1.5f + .5f * Mathf.Sin((x + far.x * .12f) * .7f), C("#14385a"));
            Trees(.30f, 3.6f, C("#0c2242"), .32f, 11);
            Haze(C("#2b7f96"), base_ - 1.6f);
            // the pack: beside the cube in the loud parts
            packIn = Mathf.MoveTowards(packIn, run ? 1 : 0, Time.deltaTime * .8f); if (packIn > 0) for (int i = 0; i < 4; i++) { float x = Mathf.Lerp(-9 - i * 2, -3.4f + i * 2.35f + .4f * Mathf.Sin(song * 1.1f + i * 2), Ease.S(packIn)); Wolf_(new(x, base_ + 2.35f + .5f * Mathf.Sin((x + far.x * .12f) * .7f) + (i & 1) * .55f), .74f + .12f * Hash(i), T0 * Mathf.PI * 2 + i * 1.3f, i == 1 ? p.light : C("#8fb4dc")); }
            // eyes in the dark open with the snare
            pen = C("#ffe07a"); for (int i = 0; i < 5; i++) { float x = 6 - Mathf.Repeat(far.x * .30f + i * 2.63f, 12), q = base_ + .4f + 1.4f * Hash(i + 60), h = .12f * Mathf.Clamp01(S * 1.6f); if (h > .02f) { Rect(x, q - h, .20f, h * 2, 3); Rect(x + .34f, q - h, .20f, h * 2, 3); } }
        }
        float packIn;
        void Trees(float speed, float wide, Color col, float thick, int seed)
        {
            float x0 = far.x * speed, bend = (.5f + 1.3f * K) * thick; pen = col; for (int i = Mathf.FloorToInt((x0 - 7) / wide); i * wide - x0 < 7; i++)
            {
                float x = i * wide - x0 + Hash(i + seed) * wide * .5f, w = thick * (.7f + .6f * Hash(i * 3 + seed)); Vector2 T(float side, float yy) { float u = (yy + Half) / (2 * Half); return new(x + side * w * (1.25f - .5f * u) + bend * u * u * 2.2f, yy); }
                for (int k = 0; k < 6; k++) { float a = Mathf.Lerp(-Half, Half, k / 6f), b = Mathf.Lerp(-Half, Half, (k + 1) / 6f); Quad(T(-1, a), T(1, a), T(1, b), T(-1, b), 3); }
                for (int k = 0; k < 4; k++) { float q = Half * (.05f + .24f * k + .1f * Hash(i * 5 + k + seed)), side = ((i + k) & 1) * 2 - 1, l = (1.1f + Hash(i + k * 9)) * (.5f + thick * 2.2f); Vector2 at = T(0, q); Tri3(at + new Vector2(0, -.16f), at + new Vector2(0, .22f), at + new Vector2(side * l, .55f * l), 3); }
            }
        }

        // ------------------------------------------------------------------ ZERO: inside the machine
        void Machine(Leg v, Pal p)
        {
            float base_ = anchor.y; Color steel = C("#c9c6ba"), mid = C("#8e8c86"); Paper(p.paper); pen = steel; for (int i = -7; i < 8; i++) Rect(i * 1.5f - Mathf.Repeat(far.x * .03f, 1.5f), -16, .06f, 32, 3); for (int i = -9; i < 10; i++) Rect(-9, i * 1.5f, 18, .06f, 3); Glow(C("#ff4b1f"), base_ - 1, Half * .4f, .30f + .3f * S, 0);
            // wheels turn in eighths; what is counted: the beats to the next drop
            float e8 = Mathf.Floor(T0 * 2) + Ease.S(Mathf.Clamp01(Mathf.Repeat(T0 * 2, 1) * 2.6f)), turn_ = e8 * Mathf.PI / 24; Vector2 c = new(1.4f, Half * .34f); Gear(new(-3.6f, Half * .62f), 1.9f, 10, -turn_ * 2.4f + .15f, mid, p.paper); void Counter()
            {
            Gear(c, 3.2f * Big, 24, turn_, p.b, p.paper); pen = p.a; Disc(c, (1.86f + .14f * K) * Big, 3); pen = p.light; Disc(c, 1.62f * Big, 3);
            int left = 0; foreach (var q in v.u.parts) if (q.kind is "drop" or "chorus" && q.at > T0) { left = Mathf.CeilToInt(q.at - T0); break; } string s = left > 99 ? "99" : left.ToString(); float cw = (s.Length == 1 ? .42f : .28f) * Big, ch = .40f * Big, w = s.Length * 3 * cw + (s.Length - 1) * cw * .7f, at = c.x - w / 2; pen = left is > 0 and <= 8 ? p.a : p.b; foreach (char q in s) { float ax = at; Glyph(q, (x, yy) => new(ax + x, c.y - 2.5f * ch + yy), cw, ch, 3); at += 3.7f * cw; }
            }
            // pistons: the drums, kick and snare by turns
            float x0 = far.x * .16f; for (int i = Mathf.FloorToInt((x0 - 7) / 2.2f); i * 2.2f - x0 < 6; i++) { float x = i * 2.2f - x0, push = (i & 1) == 0 ? K : S, h = Half * (.60f + .14f * Hash(i + 4)) - 1.0f * push; pen = mid; Rect(x + .42f, h, .36f, 26, 3); pen = p.b; Rect(x, h - .8f, 1.2f, .85f, 3); pen = p.a; Rect(x, h - .62f, 1.2f, .20f, 3); float lo = base_ + .5f + .9f * Hash(i + 9) + .8f * push; pen = mid; Rect(x + 1.3f, lo - 26, .36f, 26, 3); pen = p.b; Rect(x + .9f, lo - .1f, 1.2f, .75f, 3); pen = p.a; Rect(x + .9f, lo + .32f, 1.2f, .18f, 3); }
            // the voice: a row of meters
            for (int i = 0; i < 13; i++) { float n = Vo * (.35f + .65f * Mathf.Abs(Mathf.Sin(i * 1.7f + Mathf.Floor(T0 * 4) * 2.1f))); for (int k = 0; k < 6; k++) { pen = k / 6f < n ? k > 3 ? p.a : p.b : steel; Rect(-5.1f + i * .8f, base_ + 2.5f + k * .24f, .62f, .16f, 3); } }
            Counter();
        }

        // ------------------------------------------------------------------ LAST: the burning sky
        void Sky(Leg v, Pal p)
        {
            float base_ = anchor.y; Paper(p.paper); Glow(p.a, base_ - 2, Half, .95f, .10f); Vector2 sun = new(2.0f, Half * .16f); for (int i = 3; i >= 0; i--) { pen = (i & 1) == 0 ? C("#ffd23c") : p.a; Disc(sun, 1.7f + i * .75f + (.25f + .2f * i) * K, 3, i == 0 ? 1 : .75f - .12f * i); }
            // flames: the voice
            for (int i = 0; i < 12; i++) { float x = -5.5f + i, h = (1.2f + 4.2f * Vo) * (.45f + .55f * Mathf.Abs(Mathf.Sin(i * 2.1f + song * 5))); pen = (i & 1) == 0 ? C("#ffd23c") : C("#ff7a2a"); Tri3(new(x - .8f, base_ - 1), new(x + .8f, base_ - 1), new(x + .4f * Mathf.Sin(song * 6 + i), base_ + h), 3, .85f); }
            // clouds of dots, torn apart at a drop
            float split = 1.7f * Ease.S(Mathf.Clamp01(broke * 2.5f)) * (1 - Mathf.Clamp01((broke - 7) / 4)); if (Now != v) split = 0; for (int d = 0; d < 3; d++) for (int i = 0; i < 4; i++) { float sp = .05f + d * .09f, x = 7.5f - Mathf.Repeat(far.x * sp + i * 4.1f + d * 1.7f, 16.4f), hy = Hash(i + d * 7), q = Half * (.12f + .78f * hy); q += (hy > .45f ? 1 : -1) * split * (1 + d * .4f); pen = d == 0 ? C("#d81e62") : d == 1 ? C("#8c1a78") : p.b; Cloud(new(x, q), .75f + .35f * d + .06f * K, .55f + .1f * d); }
            // everything one has met on the way flies by
            float n8 = T0 / 6; int j = Mathf.FloorToInt(n8); float fr = n8 - j, fx = 7.5f - 15 * fr, fy = Half * (.30f + .32f * Hash(j + 2)) + .5f * Mathf.Sin(song * 2); switch (((j % 6) + 6) % 6)
            {
                case 0: pen = p.a; Disc(new(fx + .1f, fy - .1f), 1.1f, 3); pen = C("#ffe07a"); Disc(new(fx, fy), 1.1f, 3); break;
                case 1: for (int i = 0; i < 3; i++) { pen = p.light; Rect(fx + i * 2.2f, fy, 2.05f, 1.0f, 3); pen = p.b; for (int w = 0; w < 4; w++) Rect(fx + i * 2.2f + .15f + w * .47f, fy + .40f, .32f, .36f, 3); } break;
                case 2: Ghost_(new(fx, fy), 1.0f, Vo, S, p.light, p.dark); break;
                case 3: pen = p.dark; for (int i = 0; i < 3; i++) Bird(fx + i * 1.3f, fy + (i & 1) * .8f, .62f, .5f - S); break;
                case 4: for (int i = 0; i < 2; i++) Wolf_(new(-fx + i * 2.4f, fy - .6f), .60f, T0 * 6.28f + i, i == 0 ? p.dark : p.light); break;
                default: Gear(new(fx, fy), 1.3f, 10, song * 2, p.dark, p.a); break;
            }
            pen = p.light; for (int i = 0; i < 14; i++) { int key = Mathf.FloorToInt(T0 * 2); float x = Hash(i * 3 + key) * 11 - 5.5f, q = base_ + Hash(i * 5 + key) * Half * 1.2f, r = .10f * S; if (r > .015f) Quad(new(x - r, q), new(x, q - r * 1.6f), new(x + r, q), new(x, q + r * 1.6f), 3); }
        }

        // ------------------------------------------------------------------ from one place to the next
        /// <summary>The metro and the hollow tree: for the last beats of a song the way has a roof.</summary>
        void Tube(Leg v, Pal p, float now)
        {
            if (v.i is not (1 or 4) || v == legs[^1] || After(v).again) return; float a = Mathf.Max(-9, (v.to - 4.6f * v.u.spb - now) * V), b = 16, end = (v.to - now) * V; if (b <= a) return; bool metro = v.i == 1; float shift = now * V, hi = 3.1f;
            pen = metro ? C("#2c3796") : C("#4a2c1c"); Block(a, b, -1, hi, 3); for (int c = Mathf.FloorToInt((a + shift) / 1.2f); c * 1.2f - shift < b; c++) { float x = c * 1.2f - shift; if (x < a || x + .7f > b) continue; if (metro) { pen = C("#1e2874"); Block(x, x + .06f, 0, hi, 3); pen = (c & 1) == 0 ? p.light : p.a; Block(x + .3f, x + .95f, 2.35f, 2.6f, 3); } else { pen = C("#6b4226"); Block(x, x + .10f, .2f, hi, 3); Block(x + .5f, x + .56f, .9f, 2.4f, 3); } }
            if (end < b) { pen = p.b; Block(Mathf.Max(a, end), b, -26, 0, 3); } pen = metro ? p.b : C("#24130c"); Block(a, b, hi, 26, 3); pen = metro ? p.light : p.a; Block(a, b, hi, hi + .15f, 3);
        }
        /// <summary>Streaks while one falls or is shot up.</summary>
        void Rush(Pal p) { float s = (Path(song + .02f) - Path(song - .02f)) / .04f, k = Mathf.Clamp01((Mathf.Abs(s) - 9) / 14); if (k <= 0) return; pen = p.light; for (int i = 0; i < 16; i++) { float x = -5 + i * .66f + .3f * Hash(i), q = Half - Mathf.Repeat((s < 0 ? -1 : 1) * song * (22 + 14 * Hash(i + 5)) + i * 5.3f, Half * 2), l = k * (1.2f + 2 * Hash(i + 9)); Rect(x, q - l, .05f + .05f * Hash(i + 1), l * 2, 3, .9f * k); } }

        struct Was { public float t, y, r; } readonly System.Collections.Generic.List<Was> was = new();
        void Remember() { while (was.Count > 0 && (was[^1].t >= song || was.Count > 90)) was.RemoveAt(was[^1].t >= song ? was.Count - 1 : 0); was.Add(new Was { t = song, y = y, r = turn }); }
        /// <summary>What the cube leaves behind: a ribbon of light in the city, itself in the fog, dust in the sand, a leap in the forest, stamped steps in the machine, sparks in the burning sky.</summary>
        void Trail(Leg v, Pal p)
        {
            if (was.Count < 3 || over) return; Was At(float ago) { for (int i = was.Count - 1; i >= 0; i--) if (was[i].t <= song - ago) return was[i]; return was[0]; } Vector2 Mid(Was w) => P((w.t - song) * V, w.y + .46f);
            void Square(Was w, float k, float full) { var c = Mid(w); float r = (tilt - w.r) * Mathf.Deg2Rad, h = .46f * zoom * k; Vector2 i = new Vector2(Mathf.Cos(r), Mathf.Sin(r)) * h, j = new(-i.y, i.x); Quad(c - i - j, c + i - j, c + i + j, c - i + j, 3, full); }
            void Ribbon(float from_, float to, float off, float w, Color col, float full) { pen = col; Was a = At(from_); for (float t = from_ + .03f; t <= to; t += .03f) { Was b = At(t); if (b.t >= a.t) continue; float k = 1 - (t - from_) / (to - from_); Vector2 q = Mid(a) + new Vector2(0, off), z = Mid(b) + new Vector2(0, off); Vector2 n = new(0, w * (.25f + .75f * k)); Quad(z - n, q - n, q + n, z + n, 3, full); a = b; } }
            switch (v.i)
            {
                case 1: Ribbon(.04f, .42f, .16f, .09f, p.a, 1); Ribbon(.04f, .36f, -.02f, .07f, p.light, 1); break;
                case 2: for (int i = 4; i > 0; i--) { pen = i % 2 == 0 ? p.a : p.dark; Square(At(i * .085f), 1 - i * .10f, .75f - i * .14f); } break;
                case 3: for (int i = 1; i < 7; i++) { var w = At(i * .06f); if (w.y > Ground(w.t, true) + .15f) continue; pen = (i & 1) == 0 ? C("#ffc23a") : p.light; Disc(P((w.t - song) * V, w.y + .10f + i * .07f), (.10f + .05f * i) * zoom, 3, .8f - .09f * i); } break;
                case 4: Ribbon(.04f, .30f, .20f, .05f, p.light, 1); Ribbon(.04f, .24f, .02f, .05f, p.a, 1); Ribbon(.04f, .30f, -.18f, .05f, p.light, 1); break;
                case 5: for (int i = 3; i > 0; i--) { pen = i == 2 ? p.a : p.b; Square(At(i * .11f), .62f - i * .12f, 1); } break;
                case 6: for (int i = 9; i > 0; i--) { var w = At(i * .045f); var c = Mid(w); float s = .42f * (1 - i * .085f) * zoom; pen = i % 3 == 0 ? p.light : i % 3 == 1 ? C("#ffd23c") : p.a; float j = Mathf.Sin(song * 40 + i * 2) * .10f; Tri3(c + new Vector2(.1f, -s), c + new Vector2(.1f, s), c + new Vector2(-s * 1.7f, j), 3); } break;
            }
        }
    }
}
