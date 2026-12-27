using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>How Beat Cube is printed: every place a poster of a few inks, see-through ones that darken each other and opaque ones, screened dots, a little misprint, and torn paper between two places. The places are in BeatCube.Places.cs.</summary>
    public sealed partial class BeatCube
    {
        enum Snds { Fine = 7, Dull, Hit, Out, Part = 12 }
        static Color C(string h) => Gfx.Hex(h); static Color Lin2(Color a, Color b) => (a.linear * b.linear).gamma;
        readonly List<(Mesh mesh, Material mat)> pool = new(); int used, q0; int round; bool opaque; Vector4 cut, cut2; readonly List<Vector3> vv = new(); readonly List<Color> cc = new(); readonly List<Vector2> uu = new(); readonly List<int> tri = new();
        struct Bit { public Vector2 p, v; public float rot, spin, size, life; public int ink, shape; } readonly List<Bit> bits = new();
        float tilt, rise, slip, bump, flat, wordT, cubeKick, pathCam, zoom, lean, thump, broke, seenHang; string word = ""; Vector2 anchor, reg; Color inkA, inkB, pen; float High => 10 * Hud.H / 412;

        // the band is gone: the music is the seven songs (Shell/songs/beatcube). These are the small sounds of the cube.
        protected override void DefineSounds(Synth s)
        {
            float lp = 0; float Saw(float t, float hz, int n, float soft) { float o = 0; for (int i = 1; i <= n; i++) o += Mathf.Sin(6.2831853f * hz * i * t) / i * Mathf.Exp(-t * i * soft); return o; }
            s.Sfx((int)Snds.Fine, .12f, t => Synth.Noise() * Mathf.Exp(-t * 50) * .18f + Synth.Sin(t, 2349) * Mathf.Exp(-t * 38) * .2f); s.Sfx((int)Snds.Dull, .12f, t => Synth.Slide(t, 170, 90, 30) * Mathf.Exp(-t * 30) * .5f);
            s.Sfx((int)Snds.Hit, .5f, t => { lp += (Synth.Noise() - lp) * (.6f * Mathf.Exp(-t * 9) + .03f); return lp * Mathf.Exp(-t * 7) * 1.3f + Mathf.Sign(Synth.Sin(t, 74)) * Mathf.Exp(-t * 10) * .25f; });
            s.Sfx((int)Snds.Out, 1.3f, t => { float f = Mathf.Exp(-t * 1.9f), p = Synth.Hz(50) * (f + .001f); lp += (Saw(t, 1, 1, 0) - lp) * .5f; return (Synth.Slide(t, 293, 40, 2.2f) + .5f * Synth.Slide(t, 440, 60, 2.2f) + .4f * Synth.Slide(t, 587, 80, 2.2f)) * .4f * Mathf.Exp(-t * 2.4f); });
            s.Sfx((int)Snds.Part, .5f, t => Synth.Noise() * Mathf.Exp(-t * 9) * .35f * Mathf.Min(1, t * 200) + Synth.Slide(t, 300, 900, 8) * Mathf.Exp(-t * 9) * .12f);
        }

        // ------------------------------------------------------------------ what happens
        protected override void Build() => q0 = art.extra.renderQueue - 40;
        void LookBegin() { bits.Clear(); was.Clear(); crossings.Clear(); packIn = 0; slip = bump = flat = wordT = cubeKick = lean = thump = broke = 0; seenHang = 0; word = ""; var p = PAL[Now.i]; tilt = p.tilt; zoom = ZOOM; rise = 0; pathCam = Path(0); anchor = Place(); }
        const float ZOOM = .80f;
        void Lively(float dt)
        {
            if (dt <= 0) return; wordT -= dt; slip = Mathf.Lerp(slip, 0, Ease.K(5, dt)); bump = Mathf.Lerp(bump, 0, Ease.K(9, dt)); flat = Mathf.Lerp(flat, 0, Ease.K(14, dt)); cubeKick = Mathf.Lerp(cubeKick, 0, Ease.K(8, dt)); lean = Mathf.Lerp(lean, 0, Ease.K(1.1f, dt)); broke += dt; turn = Mathf.MoveTowards(turn, turnTo, dt * 90 / (AIR * .85f)); tilt = Mathf.Lerp(tilt, PAL[Now.i].tilt + lean, Ease.K(5, dt)); anchor = Vector2.Lerp(anchor, Place(), Ease.K(5, dt)); rise = Mathf.Lerp(rise, Ground(song, true), Ease.K(4.5f, dt)); pathCam = Mathf.Lerp(pathCam, Path(song), Ease.K(10, dt)); Remember();
            var u = Now.u; int ph = u.Part(Now.Beat(song)); float to = ZOOM; if (u.parts[ph].kind == "build") { float a = u.parts[ph].at, e = ph + 1 < u.parts.Length ? u.parts[ph + 1].at : u.end; to = Mathf.Lerp(ZOOM, .90f, (Now.Beat(song) - a) / (e - a)); } else if (u.parts[ph].kind == "drop") to = .75f; zoom = Mathf.Lerp(zoom, to, Ease.K(3, dt));
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.life -= dt; b.p += b.v * dt; b.v.y -= 16 * dt; b.rot += b.spin * dt; bits[i] = b; if (b.life <= 0) bits.RemoveAt(i); }
        }
        /// <summary>Where the ground under the cube is in the picture.</summary>
        Vector2 Place() { float to = PAL[Now.i].tilt; return new Vector2(to < 0 ? -3.2f : to > 28 ? -2.9f : -3.2f, to < 0 ? High * .05f : -High * .16f); }
        void Say(string s) { word = s; wordT = .55f; }
        void Scatter(int n, float speed, int ink = -1) { var at = P(0, y + .45f); for (int i = 0; i < n; i++) { var d = Random.insideUnitCircle; bits.Add(new Bit { p = at, v = d * speed + new Vector2(-1, speed * .45f), rot = Random.value * 6, spin = Random.Range(-14f, 14f), size = Random.Range(.10f, .26f), life = Random.Range(.5f, 1.1f), ink = ink < 0 ? Random.Range(0, 3) : ink, shape = Random.Range(0, 3) }); } }
        void Jumped(Note n, float t) { cubeKick = 1; bool mine = n != null && n.t >= autoTo - .01f; Snd.Play((int)Snds.Dull, mine || n == null ? .5f : .3f); if (mine && Mathf.Abs(n.err) < SPOT) { Snd.Play((int)Snds.Fine, .5f, 1, 0); bump = 1; Scatter(5, 5); } }
        void Landed() { flat = 1; Scatter(3, 2.4f, 0); }
        void Passed(Note n, bool fine, int pay) { if (fine) Say(streak % 4 == 0 && streak > 0 ? "ROW OF " + streak : "SPOT ON"); else Say(n.err > 0 ? "LATE" : "EARLY"); }
        void Hit(bool free) { Snd.Play((int)Snds.Hit, .9f); slip = 1; Rig.Shake(.25f); Scatter(16, 9, 1); Say(free ? "TAP!" : "MISPRINT"); Freeze(.04f); }
        void Part(string kind) { if (kind == "drop") { lean = PAL[Now.i].tilt < 0 ? -7 : 7; broke = 0; bump = 1.5f; Scatter(26, 12); } }
        void NewPlace() { Snd.Play((int)Snds.Part, .8f); bump = 1.5f; Scatter(30, 12); }
        void Lost() { Snd.Cut(); Snd.Play((int)Snds.Out, .9f); slip = 1.6f; Scatter(40, 11); }

        // ------------------------------------------------------------------ the way through the picture
        /// <summary>How high the way lies there: it falls into the metro and over the cliff, shoots up the shaft, and rolls in a build. Only the picture bends: the jumps are those of flat ground.</summary>
        float Path(float t)
        {
            float h = 0; foreach (var v in legs)
            {
                float b = v.u.spb; if (v != legs[^1] && !After(v).again) { var (much, beats) = v.i switch { 1 => (-15f, 4.6f), 3 => (-30f, 3f), 4 => (-6f, 4.6f), 5 => (30f, 3f), _ => (0f, 1f) }; if (much != 0) h += much * Ease.S(Mathf.Clamp01((t - v.to) / (beats * b) + 1)); }
                if (t < v.from || t >= v.to) continue; float at = v.Beat(t); int p = v.u.Part(at); if (v.u.parts[p].kind == "build") { float a = v.u.parts[p].at, e = p + 1 < v.u.parts.Length ? v.u.parts[p + 1].at : v.u.end; h += .42f * Mathf.Clamp01((at - a) / 8) * Mathf.Clamp01((e - at) / 1.5f) * (1 - Mathf.Cos(at * Mathf.PI)); }
            }
            return h;
        }
        Leg After(Leg v) => legs[Mathf.Min(legs.Count - 1, legs.IndexOf(v) + 1)];
        Vector2 P(float s, float h) { h += Path(song + s / V) - pathCam - rise; float r = tilt * Mathf.Deg2Rad, c = Mathf.Cos(r) * zoom, n = Mathf.Sin(r) * zoom; return anchor + new Vector2(s * c - h * n, s * n + h * c); }
        bool Bent(float a, float b) { float x = Path(song + a / V), m = Path(song + (a + b) / 2 / V), z = Path(song + b / V); return Mathf.Abs(x - m) + Mathf.Abs(z - m) > .01f; }

        // ------------------------------------------------------------------ printing
        void Vert(Vector2 p, int ink, float full) { vv.Add(ink == 1 ? p + reg : p); cc.Add(ink == 3 ? pen : ink == 0 ? inkA : inkB); uu.Add(new Vector2(full, ink == 3 ? .5f : ink == 0 ? .78f : .26f)); }
        void Need(bool solid) { if (solid == opaque) return; Flush(); opaque = solid; }
        /// <summary>One more sheet through the press: everything drawn since the last one, over what is there.</summary>
        void Flush()
        {
            if (tri.Count == 0) return;
#if UNITY_EDITOR
            if (counting) { vv.Clear(); cc.Clear(); uu.Clear(); tri.Clear(); return; }
#endif
            if (used >= pool.Count) { var mesh = new Mesh { name = "ink", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 }; mesh.MarkDynamic(); pool.Add((mesh, new Material(art.extra) { renderQueue = q0 + pool.Count })); }
            var (m, mat) = pool[used++]; m.Clear(); m.SetVertices(vv); m.SetColors(cc); m.SetUVs(0, uu); m.SetTriangles(tri, 0); m.bounds = new Bounds(Vector3.zero, Vector3.one * 999); vv.Clear(); cc.Clear(); uu.Clear(); tri.Clear(); mat.SetFloat("_Src", opaque ? 5 : 2); mat.SetFloat("_Dst", opaque ? 10 : 0); mat.SetFloat("_Op", opaque ? 1 : 0); mat.SetFloat("_Turn", (round % 4) switch { 0 => 0, 1 => -.9f + 6.2831853f, 2 => 2.7f, _ => .7f }); mat.SetVector("_Cut", cut); mat.SetVector("_Cut2", cut2); Gfx.One(m, Matrix4x4.identity, mat, false, false);
        }
        void Cut(Vector4 a, Vector4 b) { Flush(); cut = a; cut2 = b; }
        /// <summary>ink 0 or 1, 2 for both over each other, 3 the opaque pen.</summary>
        void Quad(Vector2 a, Vector2 b, Vector2 c, Vector2 d, int ink, float full = 1) => Quad(a, b, c, d, ink, full, full);
        void Quad(Vector2 a, Vector2 b, Vector2 c, Vector2 d, int ink, float low, float high) { Need(ink == 3); if (ink == 2) { Quad(a, b, c, d, 0, low, high); ink = 1; } int o = vv.Count; Vert(a, ink, low); Vert(b, ink, low); Vert(c, ink, high); Vert(d, ink, high); tri.Add(o); tri.Add(o + 1); tri.Add(o + 2); tri.Add(o); tri.Add(o + 2); tri.Add(o + 3); }
        void Tri3(Vector2 a, Vector2 b, Vector2 c, int ink, float full = 1) { Need(ink == 3); if (ink == 2) { Tri3(a, b, c, 0, full); ink = 1; } int o = vv.Count; Vert(a, ink, full); Vert(b, ink, full); Vert(c, ink, full); tri.Add(o); tri.Add(o + 1); tri.Add(o + 2); }
        void Rect(float x, float y, float w, float h, int ink, float full = 1) => Quad(new(x, y), new(x + w, y), new(x + w, y + h), new(x, y + h), ink, full);
        void Block(float s0, float s1, float h0, float h1, int ink, float full = 1) { int n = Bent(s0, s1) ? Mathf.Max(1, Mathf.CeilToInt((s1 - s0) / .4f)) : 1; for (int i = 0; i < n; i++) { float a = Mathf.Lerp(s0, s1, (float)i / n), b = Mathf.Lerp(s0, s1, (i + 1f) / n); Quad(P(a, h0), P(b, h0), P(b, h1), P(a, h1), ink, full); } }
        void Disc(Vector2 c, float r, int ink, float full = 1, float r0 = 0, float from_ = 0, float to = 6.2831853f) { int n = Mathf.Max(6, (int)(14 + r * 6)); for (int i = 0; i < n; i++) { float a = Mathf.Lerp(from_, to, i / (float)n), b = Mathf.Lerp(from_, to, (i + 1f) / n); Vector2 u = new(Mathf.Cos(a), Mathf.Sin(a)), v = new(Mathf.Cos(b), Mathf.Sin(b)); if (r0 > 0) Quad(c + u * r0, c + u * r, c + v * r, c + v * r0, ink, full); else Tri3(c, c + u * r, c + v * r, ink, full); } }
        // letters built from squares and quarter circles, three wide and five high
        static readonly Dictionary<char, string> TYPE = new() { ['A'] = "q#p#.#####.##.#", ['B'] = "##p#.###.#.###d", ['C'] = "q###..#..#..b##", ['D'] = "##p#.##.##.###d", ['E'] = "####..##.#..###", ['H'] = "#.##.#####.##.#", ['I'] = "###.#..#..#.###", ['O'] = "q#p#.##.##.#b#d", ['P'] = "##p#.###d#..#..", ['S'] = "q###..b#p..###d", ['T'] = "###.#..#..#..#.", ['1'] = "##..#..#..#.###", ['2'] = "##p..#q#d#..###", ['3'] = "##p..#.##..###d", ['4'] = "#.##.#b##..#..#", ['5'] = "####..##p..###d", ['6'] = "q###..##p#.#b#d", ['0'] = "q#p#.##.##.#b#d", ['7'] = "###..#..#..#..#", ['8'] = "q#p#.#####.#b#d", ['9'] = "q#p#.#b##..###d", ['F'] = "####..##.#..#..", ['G'] = "q###..#.##.#b#d", ['J'] = "..#..#..##.#b#d", ['K'] = "#.##.###.#.##.#", ['L'] = "#..#..#..#..###", ['N'] = "##p#.##.##.##.#", ['R'] = "##p#.###.#.##.#", ['U'] = "#.##.##.##.#b#d", ['V'] = "#.##.##.#b#d.#.", ['X'] = "#.##.#.#.#.##.#", ['Y'] = "#.##.#b#d.#..#.", ['Z'] = "###..#.#.#..###", ['M'] = "####p#.#.##.#.##.#.##.#.#", ['W'] = "#.#.##.#.##.#.##.#.#b###d", ['!'] = "###.#", ['Q'] = "q#p#.##.##.#b##" };
        void Glyph(char ch, System.Func<float, float, Vector2> at, float w, float h, int ink, float full = 1)
        {
            if (!TYPE.TryGetValue(ch, out var g)) return; int cols = g.Length / 5; for (int i = 0; i < g.Length; i++)
            {
                char c = g[i]; if (c == '.') continue; float x0 = i % cols * w, y1 = (5 - i / cols) * h, x1 = x0 + w, y0 = y1 - h; if (c == '#') { Quad(at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), ink, full); continue; }
                float cx = c is 'q' or 'b' ? x1 : x0, cy = c is 'q' or 'p' ? y0 : y1, sx = c is 'q' or 'b' ? -w : w, sy = c is 'q' or 'p' ? h : -h; for (int k = 0; k < 6; k++) { float a = k / 6f * Mathf.PI / 2, b = (k + 1) / 6f * Mathf.PI / 2; Tri3(at(cx, cy), at(cx + Mathf.Cos(a) * sx, cy + Mathf.Sin(a) * sy), at(cx + Mathf.Cos(b) * sx, cy + Mathf.Sin(b) * sy), ink, full); }
            }
        }

        protected override void Draw()
        {
            used = 0; opaque = true; cut = cut2 = default; cut2.y = 1; float wob = Mathf.Sin(Real * 31) * slip; round = Now.k / 7; reg = new Vector2(.055f + .55f * slip + .1f * wob, -.045f + .22f * slip - .2f * wob); Rig.hfov = 20; cam.backgroundColor = PAL[Now.i].paper; Rig.Look(new Vector3(0, 0, -5 / Mathf.Tan(10 * Mathf.Deg2Rad)), Vector3.zero, Vector3.up);
            // the change of place: while the seam is in the picture both posters are printed, each on its side of it
            var v = Now; Leg one = v, two = null; float at = 0; if (leg > 0 && !v.again && song - v.from < 1.3f) { one = legs[leg - 1]; two = v; at = v.from; } else if (leg + 1 < legs.Count && !legs[leg + 1].again && legs[leg + 1].from - song < 2.2f) { two = legs[leg + 1]; at = two.from; }
            Scene(one); if (two != null) { Seam(one, at, .26f); Scene(two); Cut(default, new Vector4(0, 1, 0, 0)); }
            foreach (var b in bits) { float s = b.size * Mathf.Clamp01(b.life * 3), c = Mathf.Cos(b.rot) * s, n = Mathf.Sin(b.rot) * s; var i = new Vector2(c, n); var j = new Vector2(-n, c); var p = Look_(v); pen = b.ink == 0 ? p.a : b.ink == 1 ? p.b : p.light; if (b.shape == 0) Tri3(b.p - i - j, b.p + i - j, b.p + j, 3); else if (b.shape == 1) Quad(b.p - i - j, b.p + i - j, b.p + i + j, b.p - i + j, 3); else Disc(b.p, s, 3); }
            round = Now.k / 7; Trail(v, Look_(v)); if (!over && !(safe > 0 && song > autoTo && Mathf.Repeat(safe * 8, 1) > .6f) || over && lone < .1f) Cube(); HudDraw(); Flush();
        }
        void Cube()
        {
            var p = Look_(Now); float squash = air ? 0 : flat * .22f, r = (tilt - turn) * Mathf.Deg2Rad, hw = .46f * zoom * (1 + squash), hh = .46f * zoom * (1 - squash); var c = P(0, y + .46f * (1 - squash)); float a0 = air || Mathf.Abs(Mathf.DeltaAngle(turn, turnTo)) > 1 ? r : tilt * Mathf.Deg2Rad; Vector2 i = new(Mathf.Cos(a0), Mathf.Sin(a0)), j = new(-i.y, i.x); void Sq(float k, Color col, float full = 1) { pen = col; Vector2 I = i * hw * k, J = j * hh * k; Quad(c - I - J, c + I - J, c + I + J, c - I + J, 3, full); }
            Sq(1.36f, p.light); Sq(1, layers > 2 ? p.dark : Color.Lerp(p.dark, p.light, .72f)); Sq(.78f, p.light); Sq(.64f, layers > 1 ? p.dark : Color.Lerp(p.dark, p.light, .72f)); Sq(.42f, p.a); if (bump > .05f) { float k = 1 + (1 - Mathf.Min(1, bump)) * 1.6f, t = .16f * Mathf.Min(1, bump); pen = p.a; Vector2 I = i * hw, J = j * hh; void Bar(Vector2 u, Vector2 w) => Quad(c + u * k - w * (k + t), c + u * (k + t) - w * (k + t), c + u * (k + t) + w * (k + t), c + u * k + w * (k + t), 3); Bar(I, J); Bar(-I, J); Bar(J, I); Bar(-J, I); }
        }

        // ------------------------------------------------------------------ words: the same type as the ground is made of, printed on strips of paper
        readonly List<(Vector2 a, Vector2 b)> strip = new(); readonly List<(string s, float x, float y, float size, int ink)> texts = new();
        static float Wide(string s, float size) { float w = 0; foreach (char ch in s) w += (ch == ' ' ? 1.6f : TYPE.TryGetValue(ch, out var g) ? g.Length / 5 : 1) + .45f; return (w - .45f) * size * .2f * .92f; }
        /// <summary>Words at a place on the screen (412 wide, y from the top), on a strip of paper of their own when `on`.</summary>
        void Words(string s, float x, float y, float size, bool on, float align = .5f, int ink = 2, float most = 372) { size *= Mathf.Min(1, most / Wide(s, size)); float w = Wide(s, size); x -= w * align; if (on) strip.Add((new(x - size * .22f, y - size * .72f), new(x + w + size * .22f, y + size * .72f))); texts.Add((s, x, y, size, ink)); }
        Vector2 Px(float x, float y) => new((x - 206) / 41.2f, (Hud.H / 2 - y) / 41.2f);
        void PrintWords()
        {
#if UNITY_EDITOR
            seen.Clear(); seen.AddRange(strip);
#endif
            var pal = Look_(Now); pen = pal.light; bool night = Now.i is 1 or 4; float head = strip.Count > 0 ? strip[0].b.y : 0; bool first = true; foreach (var (a, b) in strip) { pen = first && night ? pal.dark : pal.light; first = false; Vector2 p = Px(a.x, a.y), q = Px(b.x, b.y); Quad(p, new(q.x, p.y), q, new(p.x, q.y), 3); } strip.Clear(); var was = reg; reg *= .5f; Color Of_(int ink, float y) => ink == 0 ? pal.a : night && y < head + 4 ? pal.light : pal.dark;
            foreach (var (s, x, y, size, ink) in texts) { float c = size * .2f / 41.2f, at = 0; var o = Px(x, y + size / 2); pen = Of_(ink, y); foreach (char ch in s) { if (ch != ' ') Glyph(ch, (u, v) => new Vector2(o.x + at + u, o.y + v), c * .92f, c, 3); at += ((ch == ' ' ? 1.6f : TYPE.TryGetValue(ch, out var g) ? g.Length / 5 : 1) + .45f) * c * .92f; } }
            foreach (var (a, b, ink, full) in boxes) { Vector2 p = Px(a.x, a.y), q = Px(b.x, b.y); pen = Of_(ink, (a.y + b.y) / 2); Quad(p, new(q.x, p.y), q, new(p.x, q.y), 3, full); } boxes.Clear(); texts.Clear(); reg = was;
        }
        readonly List<(Vector2 a, Vector2 b, int ink, float full)> boxes = new(); void Box(float x, float y, float w, float h, int ink, float full = 1) => boxes.Add((new(x - w / 2, y - h / 2), new(x + w / 2, y + h / 2), ink, full));

        void HudDraw()
        {
            // the head of the poster: a strip of bare paper with a rule under it; on the right the seven places, filled as far as one has come
            float hy = Hud.Top + 14, foot = hy + 26; strip.Add((new(-20, -400), new(440, foot))); Box(206, foot, 460, 3, 2); string sc = Score.ToString(); Words(sc, 206, hy - 3, 34, false, .5f, 2, 170); for (int i = 0; i < 3; i++) Box(28 + i * 21, hy - 3, i < layers ? 15 : 5, i < layers ? 15 : 5, 1);
            for (int i = 0; i < 7; i++) { float u = i < Now.i ? 1 : i > Now.i ? 0 : Mathf.Clamp01(Now.Beat(song) / Now.u.end); Box(316 + i * 12f, hy + 6, 8, 3, 0); if (u > 0) Box(316 + i * 12f, hy - 3 + 10 * (1 - u), 8, 20 * u, 2); }
            if (!Hud.quiet) Talk(foot); PrintWords();
        }
        void Talk(float foot)
        {
            float wy = Mathf.Max(Hud.H * .25f, foot + 50), wx = 206, most = 372; bool down = tilt < 0, small = Hud.H < 640;
            // where neither the cube nor the way ahead is: on the right when it runs down, on the left on a short screen
            if (down) { wx = 292; most = 206; } else if (small) { wx = 103; most = 178; } if (over) { if (lone > .25f) { float k = Ease.Back(Mathf.Clamp01((lone - .25f) * 3)); Words("TORN DOWN", 206, wy + 14, 62 * k, true); if (lone > .5f) Words(Now.n > 0 ? Now.n + 1 + " PLACES  BEST ROW " + best : "BEST ROW " + best + "  SPOT ON " + spot, 206, wy + 76, 19, true); } return; }
            if (Waits) { if (waitTo - Snd.Song < WAIT - .4f) { Words("READY", wx, wy, 34, true, .5f, 2, most); for (int i = 0; i < 3; i++) Box(wx - 24 + i * 24, wy + 38, 9 + 5 * Mathf.Max(0, Mathf.Sin(Real * 3 - i)), 9 + 5 * Mathf.Max(0, Mathf.Sin(Real * 3 - i)), 1); } return; }
            if (Bot) return; float hang = 9; foreach (var q in things) if (q.hang && q.t > song) { hang = q.t - song; break; }
            if (hits + streak < 4 && Now.n == 0) { bool near = false; foreach (var n in notes) if (!n.passed && n.t - song is < .22f and > -.12f) near = true; Words("TAP TO THE BEAT", wx, wy, 30, true, .5f, 2, most); if (near) Words("TAP!", wx, wy + (small ? 40 : 58), small ? 34 : 50, true); } else if (Now.n == 0 && hang < 1.2f && seenHang < 2.4f) { seenHang += Time.deltaTime; Words("STAY LOW", wx, wy, 34, true, .5f, 2, most); Words("WHERE IT HANGS DOWN", wx, wy + 40, 18, true, .5f, 2, most); } else if (wordT > 0) Words(word, wx, wy, 30 * Ease.Back(Mathf.Clamp01((.55f - wordT) * 9)), true, .5f, 2, most);
        }
    }
}
