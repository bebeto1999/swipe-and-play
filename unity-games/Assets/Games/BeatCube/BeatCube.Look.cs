using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Beat Cube looks and sounds like: a poster printed in two inks on coloured paper, a new print for every part of the song, and a tune whose lead is the thumb's.</summary>
    public sealed partial class BeatCube
    {
        enum Snds { Kick = 1, Clap, Hat, Open, Bass, Stab, Fine, Dull, Hit, Out, Encore, Part, LeadA = 20, LeadB = 21, LeadC = 22 }
        /// <summary>Paper and two inks; where both inks lie over each other the third colour comes by itself. Tilt: how steep the ground runs across the poster.</summary>
        static readonly (Color paper, Color a, Color b, float tilt)[] PRINT = { (C("#f8ecd2"), C("#f6503a"), C("#2a58d8"), 36), (C("#ffd53d"), C("#ff5a8a"), C("#1c7d68"), 24), (C("#f7c9d9"), C("#ff7a22"), C("#1b3a86"), 44), (C("#c4eadf"), C("#ef4b5e"), C("#22508f"), -26), (C("#f3f0e8"), C("#ffb612"), C("#3a2a78"), 52), (C("#ffbd93"), C("#e02f7c"), C("#20409f"), 34) };
        static Color C(string h) => Gfx.Hex(h); static Color Lin2(Color a, Color b) => (a.linear * b.linear).gamma;
        Mesh sheet, prints, strips, words; Material paperMat, stripMat, wordMat; readonly List<Vector3> vv = new(); readonly List<Color> cc = new(); readonly List<Vector2> uu = new(); readonly List<int> tri = new();
        struct Bit { public Vector2 p, v; public float rot, spin, size, life; public int ink, shape; } readonly List<Bit> bits = new();
        float tilt, rise, slip, bump, flat, wordT, titleT, cubeKick; string word = ""; Vector2 anchor, reg; int step; Color inkA, inkB, paper, dark; float Beat => Mathf.Exp(-Mathf.Repeat(song / B, 1) * 5); float High => 10 * Hud.H / 412;

        // ------------------------------------------------------------------ the band, for a run without the sung song (Snd.Track)
        /// <summary>How loud the song is played: a run is then as loud as with the band (-16.7 against -16.4 LUFS over 100 s).</summary>
        const float SUNG = 1.4f;
        protected override void DefineSounds(Synth s)
        {
            float lp = 0, l2 = 0; s.Sfx((int)Snds.Kick, .32f, t => (Synth.Slide(t, 190, 48, 40) * Mathf.Exp(-t * 11) + Synth.Noise() * Mathf.Exp(-t * 220) * .3f) * .95f); s.Sfx((int)Snds.Clap, .25f, t => { float e = t < .03f ? Mathf.Exp(-(t % .01f) * 240) : Mathf.Exp(-(t - .03f) * 20); lp += (Synth.Noise() - lp) * .55f; l2 += (lp - l2) * .12f; return (lp - l2) * e * .9f; });
            s.Sfx((int)Snds.Hat, .07f, t => { float n = Synth.Noise(), o = n - lp; lp = n; return o * Mathf.Exp(-t * 80) * .4f; }); s.Sfx((int)Snds.Open, .22f, t => { float n = Synth.Noise(), o = n - lp; lp = n; return o * Mathf.Exp(-t * 16) * .32f; });
            float Saw(float t, float hz, int n, float soft) { float o = 0; for (int i = 1; i <= n; i++) o += Mathf.Sin(6.2831853f * hz * i * t) / i * Mathf.Exp(-t * i * soft); return o; }
            s.Sfx((int)Snds.Bass, .28f, t => (Saw(t, Synth.Hz(38), 9, 3.2f) * .5f + Synth.Sin(t, Synth.Hz(38)) * .5f) * Mathf.Exp(-t * 6) * Mathf.Min(1, t * 400) * .8f);
            // a chord cut out of paper: D minor nine, played at other pitches for the other chords
            s.Sfx((int)Snds.Stab, .30f, t => { float o = 0; foreach (int k in new[] { 50, 57, 60, 64, 65 }) o += Saw(t, Synth.Hz(k + 12), 5, 6); return o * .13f * Mathf.Exp(-t * 9) * Mathf.Min(1, t * 500); });
            s.Sfx((int)Snds.LeadA, .55f, t => { float hz = Synth.Hz(62), o = 0; for (int i = 1; i <= 9; i += 2) o += Synth.Sin(t, hz * i) / i * Mathf.Exp(-t * i * 3.5f); return (o * .6f + Synth.Sin(t, hz * 2) * .25f * Mathf.Exp(-t * 14)) * Mathf.Exp(-t * 4.2f) * Mathf.Min(1, t * 600) * .75f; });
            s.Sfx((int)Snds.LeadB, .55f, t => { float hz = Synth.Hz(62); return (Synth.Sin(t, hz) + .6f * Synth.Sin(t, hz * 2) + .4f * Synth.Sin(t, hz * 3) + .3f * Synth.Sin(t, hz * 6) * Mathf.Exp(-t * 30)) * Mathf.Exp(-t * 3.6f) * Mathf.Min(1, t * 300) * .38f; });
            s.Sfx((int)Snds.LeadC, .6f, t => { float hz = Synth.Hz(62); return (Synth.Bell(t, hz, 2, 2.4f, .5f) + .35f * Synth.Bell(t, hz * 2, 3, 1.2f, .3f)) * .62f * Mathf.Min(1, t * 500); });
            s.Sfx((int)Snds.Fine, .12f, t => Synth.Noise() * Mathf.Exp(-t * 50) * .18f + Synth.Sin(t, 2349) * Mathf.Exp(-t * 38) * .2f); s.Sfx((int)Snds.Dull, .12f, t => Synth.Slide(t, 170, 90, 30) * Mathf.Exp(-t * 30) * .5f);
            s.Sfx((int)Snds.Hit, .5f, t => { lp += (Synth.Noise() - lp) * (.6f * Mathf.Exp(-t * 9) + .03f); return lp * Mathf.Exp(-t * 7) * 1.3f + Mathf.Sign(Synth.Sin(t, 74)) * Mathf.Exp(-t * 10) * .25f; });
            s.Sfx((int)Snds.Out, 1.3f, t => { float f = Mathf.Exp(-t * 1.9f), p = Synth.Hz(50) * (f + .001f); lp += (Saw(t, 1, 1, 0) - lp) * .5f; return (Synth.Slide(t, 293, 40, 2.2f) + .5f * Synth.Slide(t, 440, 60, 2.2f) + .4f * Synth.Slide(t, 587, 80, 2.2f)) * .4f * Mathf.Exp(-t * 2.4f); });
            s.Sfx((int)Snds.Encore, 1.9f, t => { float o = 0; int[] k = { 62, 65, 69, 72, 74, 77, 81 }; for (int i = 0; i < 7; i++) { float u = t - i * B / 4; if (u > 0) o += Saw(u, Synth.Hz(k[i]), 5, 4) * Mathf.Exp(-u * 3); } return o * .16f; }); s.Sfx((int)Snds.Part, .5f, t => Synth.Noise() * Mathf.Exp(-t * 9) * .35f * Mathf.Min(1, t * 200) + Synth.Slide(t, 300, 900, 8) * Mathf.Exp(-t * 9) * .12f);
        }
        static readonly int[] ROOTS = { 0, 0, 5, 5, -4, -2, 0, 0 };
        void Rewind(float to) => step = Mathf.CeilToInt((to + .02f) / (B / 4));
        /// <summary>The band plays by the song's time, a little ahead of it, so that nothing the phone does can shake it.</summary>
        void Play()
        {
            if (sung) return; while (step * B / 4 < song + Snd.Ahead)
            {
                int n = step++; float t = n * B / 4; if (t < song - .05f || t > At(PARTS * BEATS) - .01f) continue; double when = origin + t; int q = Mathf.Clamp(Mathf.FloorToInt(t / At(BEATS)), 0, PARTS - 1), k = ((n % 128) + 128) % 128, inBar = k % 16, root = ROOTS[k / 16]; void Hit(Snds id, float v, float semi = 0, float pan = 0) => Snd.At((int)id, when, v, Mathf.Pow(2, semi / 12f), 0, pan);
                if (n < 0) { if (inBar % 4 == 0) Hit(Snds.Hat, .9f); if (n >= -16 && inBar % 4 == 0) Hit(Snds.Dull, .7f, n == -4 ? 7 : 0); continue; }
                bool fill = k >= 120; if (inBar % 4 == 0 && !(fill && inBar % 8 == 4)) Hit(Snds.Kick, .62f); if (inBar % 8 == 4) Hit(Snds.Clap, .36f); if (inBar % 4 == 2) Hit(q > 0 ? Snds.Open : Snds.Hat, .42f, 0, .15f); if (q > 1 && inBar % 2 == 1) Hit(Snds.Hat, .22f, 0, -.2f); if (fill && inBar % 2 == 0) Hit(Snds.Clap, .12f + .02f * inBar);
                if (inBar is 0 or 3 or 6 or 10 or 14 || q > 3 && inBar is 8 or 12) Hit(Snds.Bass, .50f, root + (inBar is 6 or 14 ? 12 : 0)); if (q > 0 && inBar is 2 or 9 || q > 2 && inBar == 12) Hit(Snds.Stab, .30f, root > 3 ? root - 12 : root, -.15f);
            }
        }

        // ------------------------------------------------------------------ what happens
        protected override void Build() { sheet = new Mesh { name = "paper" }; prints = new Mesh { name = "prints", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 }; prints.MarkDynamic(); sheet.MarkDynamic(); strips = new Mesh { name = "strips" }; words = new Mesh { name = "words" }; strips.MarkDynamic(); words.MarkDynamic(); int q0 = art.extra.renderQueue; Material Ink(int q, bool cover) { var m = new Material(art.extra) { renderQueue = q0 + q }; if (cover) { m.SetFloat("_Src", 1); m.SetFloat("_Dst", 0); } return m; } paperMat = Ink(-1, true); stripMat = Ink(1, true); wordMat = Ink(2, false); }
        void LookBegin() { bits.Clear(); slip = bump = flat = wordT = cubeKick = 0; titleT = 1.6f; word = ""; tilt = PRINT[part].tilt; rise = Ground(At(part * BEATS), true); anchor = Place(); }
        void Lively(float dt)
        {
            if (dt <= 0) return; wordT -= dt; titleT -= dt; slip = Mathf.Lerp(slip, 0, Ease.K(5, dt)); bump = Mathf.Lerp(bump, 0, Ease.K(9, dt)); flat = Mathf.Lerp(flat, 0, Ease.K(14, dt)); cubeKick = Mathf.Lerp(cubeKick, 0, Ease.K(8, dt)); turn = Mathf.MoveTowards(turn, turnTo, dt * 90 / (AIR * .85f)); tilt = Mathf.Lerp(tilt, PRINT[Mathf.Min(part, PARTS - 1)].tilt, Ease.K(7, dt)); anchor = Vector2.Lerp(anchor, Place(), Ease.K(7, dt)); rise = Mathf.Lerp(rise, Ground(song, true), Ease.K(4.5f, dt));
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.life -= dt; b.p += b.v * dt; b.v.y -= 16 * dt; b.rot += b.spin * dt; bits[i] = b; if (b.life <= 0) bits.RemoveAt(i); }
        }
        /// <summary>Where the ground under the cube is in the picture. The poster goes up and down with that ground (`rise`), so a jump from a high step stays in the picture like any other.</summary>
        Vector2 Place() { float to = PRINT[Mathf.Min(part, PARTS - 1)].tilt; return new Vector2(to < 0 ? -2.5f : to > 50 ? -2.1f : -2.4f, to < 0 ? High * .05f : -High * .17f); }
        void Say(string s) { word = s; wordT = .55f; }
        void Scatter(int n, float speed, int ink = -1) { var at = P(0, y + .45f); for (int i = 0; i < n; i++) { var d = Random.insideUnitCircle; bits.Add(new Bit { p = at, v = d * speed + new Vector2(-1, speed * .45f), rot = Random.value * 6, spin = Random.Range(-14f, 14f), size = Random.Range(.10f, .26f), life = Random.Range(.5f, 1.1f), ink = ink < 0 ? Random.Range(0, 3) : ink, shape = Random.Range(0, 3) }); } }
        void Jumped(Note n, float t)
        {
            cubeKick = 1; bool mine = n != null && n.t >= autoTo - .01f; if (sung) { Snd.Play((int)Snds.Dull, mine || n == null ? .5f : .3f); if (mine && Mathf.Abs(n.err) < SPOT) { Snd.Play((int)Snds.Fine, .5f, 1, 0); bump = 1; Scatter(5, 5); } return; } if (n == null || n.t < autoTo - .01f) { if (n == null) Snd.Play((int)Snds.Dull, .5f); else Snd.Play((int)Snds.LeadA + part % 3, .4f, Mathf.Pow(2, (n.midi - 62) / 12f), 0); return; }
            Snd.Play((int)Snds.LeadA + part % 3, .85f, Mathf.Pow(2, (n.midi - 62) / 12f), 0); if (Mathf.Abs(n.err) < SPOT) { Snd.Play((int)Snds.Fine, .5f, 1, 0); bump = 1; Scatter(5, 5); }
        }
        void Landed() { flat = 1; Scatter(3, 2.4f, 0); }
        void Passed(Note n, bool fine, int pay) { if (fine) Say(streak % 8 == 0 && streak > 0 ? "ROW OF " + streak : "SPOT ON"); else Say(n.err > 0 ? "LATE" : "EARLY"); }
        void Hit(bool free) { Snd.Play((int)Snds.Hit, .9f); slip = 1; Rig.Shake(.25f); Scatter(16, 9, 1); Say(free ? "TAP!" : "MISPRINT"); Freeze(.04f); }
        void NewPart(int pay) { Snd.Play((int)Snds.Part, .8f); titleT = 1.6f; bump = 1.5f; Scatter(20, 11); }
        void Lost() { if (!all) Snd.Cut(); Snd.Play((int)(all ? Snds.Encore : Snds.Out), .9f); slip = all ? .3f : 1.6f; Scatter(all ? 90 : 40, all ? 16 : 11); }

        // ------------------------------------------------------------------ printing
        Vector2 P(float s, float h) { h -= rise; float r = tilt * Mathf.Deg2Rad, c = Mathf.Cos(r), n = Mathf.Sin(r); return anchor + new Vector2(s * c - h * n, s * n + h * c); }
        void Vert(Vector2 p, int ink, float full) { vv.Add(ink == 1 ? p + reg : p); cc.Add(ink == 0 ? inkA : inkB); uu.Add(new Vector2(full, ink == 0 ? .78f : .26f)); }
        /// <summary>ink 0 or 1, or 2 for both over each other.</summary>
        void Quad(Vector2 a, Vector2 b, Vector2 c, Vector2 d, int ink, float full = 1) { if (ink == 2) { Quad(a, b, c, d, 0, full); ink = 1; } int o = vv.Count; Vert(a, ink, full); Vert(b, ink, full); Vert(c, ink, full); Vert(d, ink, full); tri.Add(o); tri.Add(o + 1); tri.Add(o + 2); tri.Add(o); tri.Add(o + 2); tri.Add(o + 3); }
        void Tri3(Vector2 a, Vector2 b, Vector2 c, int ink, float full = 1) { if (ink == 2) { Tri3(a, b, c, 0, full); ink = 1; } int o = vv.Count; Vert(a, ink, full); Vert(b, ink, full); Vert(c, ink, full); tri.Add(o); tri.Add(o + 1); tri.Add(o + 2); }
        void Block(float s0, float s1, float h0, float h1, int ink, float full = 1) => Quad(P(s0, h0), P(s1, h0), P(s1, h1), P(s0, h1), ink, full);
        void Disc(Vector2 c, float r, int ink, float full = 1, float r0 = 0, float from_ = 0, float to = 6.2831853f) { int n = Mathf.Max(6, (int)(14 + r * 6)); for (int i = 0; i < n; i++) { float a = Mathf.Lerp(from_, to, i / (float)n), b = Mathf.Lerp(from_, to, (i + 1f) / n); Vector2 u = new(Mathf.Cos(a), Mathf.Sin(a)), v = new(Mathf.Cos(b), Mathf.Sin(b)); if (r0 > 0) Quad(c + u * r0, c + u * r, c + v * r, c + v * r0, ink, full); else Tri3(c, c + u * r, c + v * r, ink, full); } }
        // letters built from squares and quarter circles, three wide and five high
        static readonly Dictionary<char, string> TYPE = new() { ['A'] = "q#p#.#####.##.#", ['B'] = "##p#.###.#.###d", ['C'] = "q###..#..#..b##", ['D'] = "##p#.##.##.###d", ['E'] = "####..##.#..###", ['H'] = "#.##.#####.##.#", ['I'] = "###.#..#..#.###", ['O'] = "q#p#.##.##.#b#d", ['P'] = "##p#.###d#..#..", ['S'] = "q###..b#p..###d", ['T'] = "###.#..#..#..#.", ['1'] = "##..#..#..#.###", ['2'] = "##p..#q#d#..###", ['3'] = "##p..#.##..###d", ['4'] = "#.##.#b##..#..#", ['5'] = "####..##p..###d", ['6'] = "q###..##p#.#b#d", ['0'] = "q#p#.##.##.#b#d", ['7'] = "###..#..#..#..#", ['8'] = "q#p#.#####.#b#d", ['9'] = "q#p#.#b##..###d", ['F'] = "####..##.#..#..", ['G'] = "q###..#.##.#b#d", ['J'] = "..#..#..##.#b#d", ['K'] = "#.##.###.#.##.#", ['L'] = "#..#..#..#..###", ['N'] = "##p#.##.##.##.#", ['R'] = "##p#.###.#.##.#", ['U'] = "#.##.##.##.#b#d", ['V'] = "#.##.##.#b#d.#.", ['X'] = "#.##.#.#.#.##.#", ['Y'] = "#.##.#b#d.#..#.", ['Z'] = "###..#.#.#..###", ['M'] = "####p#.#.##.#.##.#.##.#.#", ['W'] = "#.#.##.#.##.#.##.#.#b###d", ['!'] = "###.#" };
        void Glyph(char ch, System.Func<float, float, Vector2> at, float w, float h, int ink, float full = 1)
        {
            if (!TYPE.TryGetValue(ch, out var g)) return; int cols = g.Length / 5; for (int i = 0; i < g.Length; i++)
            {
                char c = g[i]; if (c == '.') continue; float x0 = i % cols * w, y1 = (5 - i / cols) * h, x1 = x0 + w, y0 = y1 - h; if (c == '#') { Quad(at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), ink, full); continue; }
                float cx = c is 'q' or 'b' ? x1 : x0, cy = c is 'q' or 'p' ? y0 : y1, sx = c is 'q' or 'b' ? -w : w, sy = c is 'q' or 'p' ? h : -h; for (int k = 0; k < 6; k++) { float a = k / 6f * Mathf.PI / 2, b = (k + 1) / 6f * Mathf.PI / 2; Tri3(at(cx, cy), at(cx + Mathf.Cos(a) * sx, cy + Mathf.Sin(a) * sy), at(cx + Mathf.Cos(b) * sx, cy + Mathf.Sin(b) * sy), ink, full); }
            }
        }
        void Backdrop(int q)
        {
            float b = Beat, w = 5, t = High / 2, run = song * .9f; Vector2 mid = new(1.4f, t * .28f);
            switch (q)
            {
                case 0: Disc(mid, 3.3f + .25f * b, 0, .42f); Disc(mid, 4.6f + .4f * b, 1, .16f, 4.0f + .3f * b); break;
                case 1: for (int i = -7; i < 9; i++) { float x = i * 1.9f - Mathf.Repeat(run, 1.9f); Quad(new(x, -t), new(x + .75f + .3f * b, -t), new(x + .75f + .3f * b + t, t), new(x + t, t), 0, .20f); } break;
                case 2: for (int i = 0; i < 5; i++) Disc(new Vector2(5, t * .55f), 1.6f + i * 1.75f + .25f * b, i % 2, .30f, .8f + i * 1.75f + .25f * b); break;
                case 3: for (int i = -4; i < 6; i++) { float x = i * 3.4f + Mathf.Repeat(run, 3.4f) - 3, y0 = t * .30f, s = 2.6f + .3f * b, k = 1.15f; Vector2 tip = new(x + s, y0), d = new(k, 0); Quad(new(x, y0 + s), new Vector2(x, y0 + s) + d, tip + d, tip, 1, .15f); Quad(tip, tip + d, new Vector2(x, y0 - s) + d, new(x, y0 - s), 1, .15f); } break;
                case 4: for (int i = 0; i < 7; i++) { float x = -5 + i * 10 / 7f, hgt = t * (.35f + .6f * Mathf.Abs(Mathf.Sin(i * 2.3f + Mathf.Floor(song / B) * 1.7f)) * (.45f + .55f * b)); Quad(new(x, t), new(x + 1.05f, t), new(x + 1.05f, t - hgt), new(x, t - hgt), 0, .55f); } break;
                default: var c = P(0, .45f); for (int i = 0; i < 18; i += 1) { float a = i / 18f * 6.2832f + song * .12f; if ((i & 1) == 0) Tri3(c, c + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * 24, c + new Vector2(Mathf.Cos(a + .35f), Mathf.Sin(a + .35f)) * 24, 0, .22f + .16f * b); } break;
            }
            // the number of the part, as tall as the poster allows
            float k2 = titleT > 0 ? Ease.S(titleT * 1.5f) : 0, size = (1 + .05f * b + .12f * k2); float cw = 1.35f * size, ch = Mathf.Min(1.55f, High * .085f) * size; Vector2 o = new(4.6f - cw * 3, t * (q == 3 ? -.30f : .62f) - ch * 5 * (q == 3 ? 1 : .62f)); if (!over) Glyph((char)('1' + q), (x, yy) => o + new Vector2(x, yy), cw, ch, 1, .20f + .35f * k2);
        }
        protected override void Draw()
        {
            int q = Mathf.Min(part, PARTS - 1); var pr = PRINT[q]; paper = pr.paper; inkA = pr.a; inkB = pr.b; dark = Lin2(Lin2(paper, inkA), inkB); float wob = Mathf.Sin(Real * 31) * slip; reg = new Vector2(.055f + .55f * slip + .1f * wob, -.045f + .22f * slip - .2f * wob); Rig.hfov = 20; cam.backgroundColor = paper; Rig.Look(new Vector3(0, 0, -5 / Mathf.Tan(10 * Mathf.Deg2Rad)), Vector3.zero, Vector3.up);
            vv.Clear(); cc.Clear(); uu.Clear(); tri.Clear(); inkA = paper; Quad(new(-9, -16), new(9, -16), new(9, 16), new(-9, 16), 0); inkA = pr.a; Fill(sheet); Gfx.One(sheet, Matrix4x4.identity, paperMat, false, false); Backdrop(q); float now = song;
            // ground, letters, points, columns
            foreach (var s in segs)
            {
                float a = (s.a - now) * V, b = (s.b - now) * V; if (b < -9 || a > 16) continue; if (s.ch == ' ') { Block(a, b, -20, s.h, 0); continue; } float cw = (b - a) / 3, h0 = s.h; float lift = a < 1 && b > 0 && !air ? -.10f * flat : 0; Glyph(s.ch, (x, yy) => P(a + x, h0 - 5.5f + yy + lift), cw, 1.1f, 2);
            }
            foreach (var n in notes) { float s = (n.t - now) * V; if (s < -5 || s > 15 || n.kind is Kind.Letter && false) continue; float g = GroundAt(n.t), r = n.played && !n.hit ? .30f * Mathf.Clamp01(1 - (now - n.t) * 2) : .15f + .05f * Beat; if (r > .02f && g > -50) Disc(P(s, g - .5f), r, 1); }
            foreach (var t in things) { float s = (t.t - now) * V; if (s < -6 || s > 16) continue; if (t.hang) { float d = t.h + 1.36f, w = .32f; Block(s - w, s + w, d + w, 26, 2); Disc(P(s, d + w), w, 2, 1, 0, tilt * Mathf.Deg2Rad + Mathf.PI, tilt * Mathf.Deg2Rad + Mathf.PI * 2); } else for (int i = 0; i < t.n; i++) { float m = s + (t.n == 2 ? (i - .5f) * .74f : 0); Tri3(P(m - .46f, t.h), P(m + .46f, t.h), P(m, t.h + 1.02f), 2); } }
            // bits of ink and the cube: three layers, one inside the other
            foreach (var b in bits) { float s = b.size * Mathf.Clamp01(b.life * 3), c = Mathf.Cos(b.rot) * s, n = Mathf.Sin(b.rot) * s; var i = new Vector2(c, n); var j = new Vector2(-n, c); if (b.shape == 0) Tri3(b.p - i - j, b.p + i - j, b.p + j, b.ink); else if (b.shape == 1) Quad(b.p - i - j, b.p + i - j, b.p + i + j, b.p - i + j, b.ink); else Disc(b.p, s, b.ink); }
            if (!(over && !all) && !(safe > 0 && song > autoTo && Mathf.Repeat(safe * 8, 1) > .6f)) Cube(); else if (over && !all && lone < .1f) Cube();
            Fill(prints); Gfx.One(prints, Matrix4x4.identity, art.extra, false, false); HudDraw();
        }
        float GroundAt(float t) { float h = -99; foreach (var s in segs) if (s.a <= t + .02f && s.b >= t - .02f) h = Mathf.Max(h, s.h); return h; }
        void Cube()
        {
            float squash = air ? 0 : flat * .22f, r = (tilt - turn) * Mathf.Deg2Rad, hw = .46f * (1 + squash), hh = .46f * (1 - squash); var c = P(0, y + hh); float a0 = air || Mathf.Abs(Mathf.DeltaAngle(turn, turnTo)) > 1 ? r : tilt * Mathf.Deg2Rad; Vector2 i = new(Mathf.Cos(a0), Mathf.Sin(a0)), j = new(-i.y, i.x); void Sq(float k0, float k1, int ink, float full) { Vector2 I(float k) => i * hw * k; Vector2 J(float k) => j * hh * k; if (k0 <= 0) { Quad(c - I(k1) - J(k1), c + I(k1) - J(k1), c + I(k1) + J(k1), c - I(k1) + J(k1), ink, full); return; } Vector2 A = c - I(k1) - J(k1), B1 = c + I(k1) - J(k1), C1 = c + I(k1) + J(k1), D = c - I(k1) + J(k1), a = c - I(k0) - J(k0), b = c + I(k0) - J(k0), e = c + I(k0) + J(k0), d = c - I(k0) + J(k0); Quad(A, B1, b, a, ink, full); Quad(B1, C1, e, b, ink, full); Quad(C1, D, d, e, ink, full); Quad(D, A, a, d, ink, full); }
            Sq(.76f, 1, 1, layers > 2 ? 1 : .22f); Sq(.40f, .64f, 1, layers > 1 ? 1 : .22f); Sq(0, .40f, 2, 1); if (bump > .05f) { Vector2 z = i * hw, w = j * hh; float k = 1 + (1 - Mathf.Min(1, bump)) * 1.6f, t = .16f * Mathf.Min(1, bump); Sq(k, k + t, 0, 1); }
        }
        void Fill(Mesh m) { m.Clear(); m.SetVertices(vv); m.SetColors(cc); m.SetUVs(0, uu); m.SetTriangles(tri, 0); m.bounds = new Bounds(Vector3.zero, Vector3.one * 999); vv.Clear(); cc.Clear(); uu.Clear(); tri.Clear(); }

        // ------------------------------------------------------------------ words: the same type as the ground is made of, printed on strips of paper
        readonly List<(Vector2 a, Vector2 b, Color c)> strip = new(); readonly List<(string s, float x, float y, float size, int ink)> texts = new();
        static float Wide(string s, float size) { float w = 0; foreach (char ch in s) w += (ch == ' ' ? 1.6f : TYPE.TryGetValue(ch, out var g) ? g.Length / 5 : 1) + .45f; return (w - .45f) * size * .2f * .92f; }
        /// <summary>Words at a place on the screen (412 wide, y from the top), on a strip of paper of their own when `on`.</summary>
        void Words(string s, float x, float y, float size, bool on, float align = .5f, int ink = 2, float most = 372) { size *= Mathf.Min(1, most / Wide(s, size)); float w = Wide(s, size); x -= w * align; if (on) strip.Add((new(x - size * .22f, y - size * .72f), new(x + w + size * .22f, y + size * .72f), paper)); texts.Add((s, x, y, size, ink)); }
        Vector2 Px(float x, float y) => new((x - 206) / 41.2f, (Hud.H / 2 - y) / 41.2f);
        void PrintWords()
        {
#if UNITY_EDITOR
            seen.Clear(); seen.AddRange(strip);
#endif
            foreach (var (a, b, c) in strip) { Vector2 p = Px(a.x, a.y), q = Px(b.x, b.y); inkA = c; Quad(p, new(q.x, p.y), q, new(p.x, q.y), 0); } inkA = PRINT[Mathf.Min(part, PARTS - 1)].a; Fill(strips); Gfx.One(strips, Matrix4x4.identity, stripMat, false, false); strip.Clear(); var was = reg; reg *= .5f;
            foreach (var (s, x, y, size, ink) in texts) { float c = size * .2f / 41.2f, at = 0; var o = Px(x, y + size / 2); foreach (char ch in s) { if (ch != ' ') Glyph(ch, (u, v) => new Vector2(o.x + at + u, o.y + v), c * .92f, c, ink); at += ((ch == ' ' ? 1.6f : TYPE.TryGetValue(ch, out var g) ? g.Length / 5 : 1) + .45f) * c * .92f; } }
            foreach (var (a, b, ink, full) in boxes) { Vector2 p = Px(a.x, a.y), q = Px(b.x, b.y); Quad(p, new(q.x, p.y), q, new(p.x, q.y), ink, full); } boxes.Clear(); texts.Clear(); Fill(words); Gfx.One(words, Matrix4x4.identity, wordMat, false, false); reg = was;
        }
        readonly List<(Vector2 a, Vector2 b, int ink, float full)> boxes = new(); void Box(float x, float y, float w, float h, int ink, float full = 1) => boxes.Add((new(x - w / 2, y - h / 2), new(x + w / 2, y + h / 2), ink, full));

        void HudDraw()
        {
            // the head of the poster: a strip of bare paper with a rule under it
            float hy = Hud.Top + 14, foot = hy + 26; strip.Add((new(-20, -400), new(440, foot), paper)); Box(206, foot, 460, 3, 2); string sc = Score.ToString(); Words(sc, 206, hy - 3, 34, false, .5f, 2, 170); for (int i = 0; i < 3; i++) Box(28 + i * 21, hy - 3, i < layers ? 15 : 5, i < layers ? 15 : 5, 1); for (int i = 0; i < PARTS; i++) { float u = Mathf.Clamp01(song / At(BEATS) - i); Box(326 + i * 12.5f, hy + 6, 8, 3, 0); if (u > 0) Box(326 + i * 12.5f, hy - 3 + 10 * (1 - u), 8, 20 * u, 2); }
            if (!Hud.quiet) Talk(foot); PrintWords();
        }
        void Talk(float foot)
        {
            float wy = Mathf.Max(Hud.H * .25f, foot + 50), wx = 206, most = 372; bool down = tilt < 0, small = Hud.H < 640;
            // where neither the cube nor the track ahead is: on the right when it runs down, on the left on a short screen
            if (down) { wx = 292; most = 206; } else if (small) { wx = 103; most = 178; } if (over) { if (lone > .25f) { float k = Ease.Back(Mathf.Clamp01((lone - .25f) * 3)); Words(all ? "ENCORE!" : "TORN DOWN", 206, wy + 14, 62 * k, true); if (lone > .5f) Words("BEST ROW " + best + " SPOT ON " + spot, 206, wy + 76, 19, true); } return; }
            if (Waits) { if (waitTo - Snd.Song < WAIT - .4f) { Words("READY", wx, wy, 34, true, .5f, 2, most); for (int i = 0; i < 3; i++) Box(wx - 24 + i * 24, wy + 38, 9 + 5 * Mathf.Max(0, Mathf.Sin(Real * 3 - i)), 9 + 5 * Mathf.Max(0, Mathf.Sin(Real * 3 - i)), 1); } return; }
            if (streak > 2) Words("ROW " + streak, down ? 292 : 206, foot + 17, 15, true); if (Bot) return;
            if (part == 0 && song < At(6)) { bool near = false; foreach (var n in notes) if (!n.passed && n.t - song is < .22f and > -.12f) near = true; Words("TAP TO THE BEAT", wx, wy, 30, true, .5f, 2, most); if (near) Words("TAP!", wx, wy + (small ? 40 : 58), small ? 34 : 50, true); } else if (part == 1 && song < At(BEATS + 7)) { Words("STAY LOW", wx, wy, 34, true, .5f, 2, most); Words("WHERE IT HANGS DOWN", wx, wy + 40, 18, true, .5f, 2, most); } else if (part == 2 && titleT > .2f) Words("RUN ON THE WORDS", wx, wy, 28, true, .5f, 2, most); else if (wordT > 0) Words(word, wx, wy, 30 * Ease.Back(Mathf.Clamp01((.55f - wordT) * 9)), true, .5f, 2, most);
        }
    }
}
