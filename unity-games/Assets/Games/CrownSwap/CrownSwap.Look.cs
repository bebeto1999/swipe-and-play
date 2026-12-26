using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Crown Swap looks and sounds like: jelly with weight, cream that splashes, and a pudding for a king.</summary>
    public sealed partial class CrownSwap
    {
        static readonly Color Ink = Gfx.Hex("#4a1030"), Gold = Gfx.Hex("#ffe14a"); static readonly Color[] JUICE = { Gfx.Hex("#ff3b5c"), Gfx.Hex("#ffc21a"), Gfx.Hex("#3d9bff"), Gfx.Hex("#3fd45a"), Gfx.Hex("#b050ff"), Gfx.Hex("#ff8426"), Gfx.Hex("#fff3e6"), Gfx.Hex("#ff8fb4"), Gfx.Hex("#ffd348") };
        static readonly string[] NAME = { "sweet0", "sweet1", "sweet2", "sweet3", "sweet4", "sweet5", "cream", "cake", "crown" }, ROWS = { "sweet0row", "sweet1row", "sweet2row", "sweet3row", "sweet4row", "sweet5row" }, COLS = { "sweet0col", "sweet1col", "sweet2col", "sweet3col", "sweet4col", "sweet5col" };
        struct Ghost { public int k, sp; public Vector2 at; public Vector2? into; public float t; } readonly List<Ghost> ghosts = new();
        struct Streak { public float x, y, t; public bool across; } readonly List<Streak> streaks = new(); struct RayT { public Vector2 a, b; public float t; public Color c; } readonly List<RayT> rays = new(); struct Token { public int k; public Vector2 from; public float t; } readonly List<Token> tokens = new();
        Spring king; float glad, bump, low; string words = ""; float wordsT = 9, wordsBig; readonly float[] iceNow = new float[W * H]; Mesh quad; Material room;
        void Dress() { ghosts.Clear(); streaks.Clear(); rays.Clear(); tokens.Clear(); king = default; glad = bump = low = 0; words = ""; wordsT = 9; saidT = -9; saidAt = default; wordsBig = 0; System.Array.Clear(iceNow, 0, iceNow.Length); hintAt = -1; hintT = 0; }

        // ------------------------------------------------------------------ what the rules tell the picture
        void Gone(P p, int c, int r, Vector2? into)
        {
            ghosts.Add(new Ghost { k = p.k, sp = p.sp, at = new Vector2(p.x, p.y), into = into }); var col = JUICE[p.k]; if (into != null) return; int n = p.k == CREAM ? 12 : 7;
            for (int i = 0; i < n; i++) { float a = Random.value * 6.2832f, v = Random.Range(1.5f, 5f); Fx.Add(new Fx.P { pos = At(c, r, -.6f), vel = new Vector3(Mathf.Cos(a) * v, Mathf.Sin(a) * v + 1.6f, Random.Range(-1f, 0)), grav = 13, drag = 1.4f, life = Random.Range(.35f, .65f), s0 = Random.Range(.09f, .19f), s1 = .02f, col = i % 3 == 0 ? Color.white : col, kind = 1, add = 0, floor = -9999 }); }
            Fx.Glow(At(c, r, -.5f), col.A(.6f), .9f, .22f);
        }
        void IceFx(int c, int r) { for (int i = 0; i < 9; i++) { float a = Random.value * 6.2832f, v = Random.Range(1.5f, 4.5f); Fx.Add(new Fx.P { pos = At(c + Mathf.Cos(a) * .3f, r + Mathf.Sin(a) * .3f, -.55f), vel = new Vector3(Mathf.Cos(a) * v, Mathf.Sin(a) * v + 2, 0), grav = 14, drag = 1, life = .6f, s0 = .16f, s1 = .05f, rot = a, spin = 9, col = Gfx.Hex("#dff6ff"), kind = 4, add = 0, floor = -9999 }); } }
        void CakeFx(int c) { Fx.Ring(At(c, 0), Gold, .3f, 2.4f, .45f); Fx.Burst(At(c, 0, -.8f), 22, Gold, 6, .16f, .7f, 3, 9); glad = 1; }
        void BoomFx(int c, int r, int rad) { Fx.Ring(At(c, r, -.8f), Color.white, .4f, 1.6f + 2.2f * rad, .4f); Fx.Glow(At(c, r, -.8f), Gfx.Hex("#fff0c8"), 1.4f + rad * 1.5f, .3f); Fx.Burst(At(c, r, -.8f), 14 + 10 * rad, Gfx.Hex("#fff6e6"), 5 + 2 * rad, .20f, .6f, 1, 9, 0); }
        void Beam(int c, int r, bool across, float s) => streaks.Add(new Streak { x = c, y = r, across = across, t = -s });
        void Ray(float a, float b, float c, float d, float wait, int k) => rays.Add(new RayT { a = new Vector2(a, b), b = new Vector2(c, d), t = -wait, c = JUICE[Mathf.Clamp(k, 0, 8)] });
        void Fly(int k, int c, int r) => tokens.Add(new Token { k = k, from = new Vector2(c, r) });
        Vector2 saidAt; float saidT = -9; static float Fit(string s, float size) => Mathf.Min(size, 322 / Mathf.Max(.1f, Hud.Width(s, 1)));
        /// <summary>One number at a time in one place, and none under the big words.</summary>
        void Say(int n, Vector2 at) { if (n < 60 || wordsT < .9f && Mathf.Abs(at.y - 3.9f) < 1.7f || T - saidT < .5f && (saidAt - at).magnitude < 1.7f) return; saidAt = at; saidT = T; Hud.PopWorld(n.ToString(), At(at.x, Mathf.Min(at.y, H - 1.2f), -1.4f), Mathf.Min(.62f, .34f + n * .0007f), Color.white, Ink, .75f, .9f); }
        void Big(string s, float much) { words = s; wordsT = 0; wordsBig = much; glad = Mathf.Max(glad, .6f + .4f * much); king.v += 4; }
        void Praise() { if (chain >= 2) king.v += 2; if (chain == 3) Big("SWEET!", .3f); else if (chain == 5) Big("DELICIOUS!", .5f); else if (chain == 7) Big("FIT FOR A KING!", .8f); }
        void Cheer() { glad = 1.6f; king.v += 7; for (int i = 0; i < 40; i++) Fx.Add(new Fx.P { pos = At(Random.Range(-.5f, 6.5f), 8.2f, -1.2f), vel = new Vector3(Random.Range(-2f, 2f), Random.Range(0, 5f), 0), grav = 6, drag = .8f, life = 1.6f, s0 = .20f, s1 = .12f, spin = Random.Range(-8f, 8f), col = JUICE[i % 6], kind = 4, add = 0, floor = -9999 }); }
        void Farewell() { king.v -= 3; }

        void Squash(float dt)
        {
            for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) { var p = g[c, r]; if (p == null) continue; int n = dt > .02f ? 2 : 1; float h = dt / n; for (int i = 0; i < n; i++) { p.sqv += (-p.sq * 620 - p.sqv * 17) * h; p.sq = Mathf.Clamp(p.sq + p.sqv * h, -.34f, .34f); } }
        }
        void Lively(float dt)
        {
            glad = Mathf.Max(0, glad - dt); bump = Mathf.Max(0, bump - dt * 4); wordsT += dt; king.Step(0, 2.2f, .22f, dt); low = moves <= 3 && phase == Phase.Play ? low + dt : 0;
            for (int i = ghosts.Count - 1; i >= 0; i--) { var o = ghosts[i]; o.t += dt; ghosts[i] = o; if (o.t > .2f) ghosts.RemoveAt(i); } for (int i = streaks.Count - 1; i >= 0; i--) { var o = streaks[i]; o.t += dt; streaks[i] = o; if (o.t > .42f) streaks.RemoveAt(i); }
            for (int i = rays.Count - 1; i >= 0; i--) { var o = rays[i]; o.t += dt; rays[i] = o; if (o.t > .34f) rays.RemoveAt(i); } for (int i = tokens.Count - 1; i >= 0; i--) { var o = tokens[i]; o.t += dt * 1.9f; tokens[i] = o; if (o.t > 1) { tokens.RemoveAt(i); bump = 1; } }
        }

        // ------------------------------------------------------------------ sounds: sugar glass, corks and a little harpsichord
        protected override void DefineSounds(Synth s)
        {
            float a = 0;
            s.Sfx((int)Sfx.Swap, .16f, t => { a += (Synth.Noise() - a) * .35f; return a * Synth.Env(t, .02f, .03f) * .5f + Synth.Slide(t, 330, 620, 26) * Synth.Env(t, .01f, .03f) * .35f; });
            s.Sfx((int)Sfx.Bad, .22f, t => (Synth.Slide(t, 240, 170, 20) + .4f * Synth.Slide(t, 236, 160, 20)) * Mathf.Exp(-t * 16) * .5f);
            s.Sfx((int)Sfx.Pop, .42f, t => Synth.Slide(t, 760, 523, 60) * Mathf.Exp(-t * 22) * .5f + Synth.Bell(t, 1046.5f, 2, 1.1f, .11f) * .34f + Synth.Noise() * Mathf.Exp(-t * 170) * .3f);
            s.Sfx((int)Sfx.Land, .1f, t => Synth.Slide(t, 260, 130, 50) * Mathf.Exp(-t * 46) * .6f);
            s.Sfx((int)Sfx.Line, .55f, t => { a += (Synth.Noise() - a) * Mathf.Lerp(.7f, .08f, Mathf.Min(1, t * 3)); return a * Synth.Env(t, .015f, .13f) * 1.0f + Synth.Slide(t, 1500, 380, 9) * Synth.Env(t, .01f, .1f) * .26f; });
            s.Sfx((int)Sfx.Bomb, .8f, t => { a += (Synth.Noise() - a) * .16f; return Synth.Slide(t, 190, 48, 14) * Mathf.Exp(-t * 6.5f) * .8f + a * Mathf.Exp(-t * 10) * 1.5f; });
            s.Sfx((int)Sfx.Crown, 1.5f, t => { float o = 0; int[] n = { 72, 76, 79, 84, 88, 91, 96 }; for (int i = 0; i < 7; i++) o += Synth.Bell(t - i * .05f, Synth.Hz(n[i]), 2.76f, 1.3f, .4f); return o * .2f; });
            s.Sfx((int)Sfx.Fly, .6f, t => Synth.Sin(t, 520 + 260 * t + 60 * Mathf.Sin(t * 120)) * Synth.Env(t, .05f, .22f) * .24f);
            s.Sfx((int)Sfx.Made, .6f, t => (Synth.Bell(t, 784, 2, 1.4f, .16f) + Synth.Bell(t - .06f, 1174.7f, 2, 1.4f, .2f) + .6f * Synth.Bell(t - .12f, 1568, 2, 1, .2f)) * .3f);
            s.Sfx((int)Sfx.Ice, .3f, t => { float o = 0; for (int i = 0; i < 4; i++) { float u = t - i * .021f; if (u > 0) o += Synth.Sin(u, 2100 + i * 640) * Mathf.Exp(-u * 40); } return o * .22f + Synth.Noise() * Mathf.Exp(-t * 60) * .35f; });
            s.Sfx((int)Sfx.Cake, .9f, t => { float o = 0; int[] n = { 67, 72, 76, 79 }; for (int i = 0; i < 4; i++) { float u = t - i * .07f; if (u > 0) o += Song.Pluck(u, Synth.Hz(n[i]), 1); } return o * .32f; });
            s.Sfx((int)Sfx.Win, 1.6f, t => { float o = 0; int[] n = { 67, 72, 76, 79, 84, 84 }; float[] at = { 0, .11f, .22f, .33f, .5f, .5f }; for (int i = 0; i < 6; i++) { float u = t - at[i]; if (u > 0) o += Song.Lead(u, Synth.Hz(n[i] - (i == 5 ? 5 : 0)), .3f) * Mathf.Exp(-u * 3.4f); } return o * .26f; });
            s.Sfx((int)Sfx.Out, 1.6f, t => { float o = 0; int[] n = { 72, 69, 65, 60 }; for (int i = 0; i < 4; i++) { float u = t - i * .19f; if (u > 0) o += Song.Pluck(u * .6f, Synth.Hz(n[i]), 1); } return o * .4f; });
            s.Sfx((int)Sfx.Coin, .35f, t => (Synth.Bell(t, 1318.5f, 2.76f, .9f, .1f) + Synth.Bell(t - .05f, 1760, 2.76f, .9f, .1f)) * .3f); s.Sfx((int)Sfx.Pick, .09f, t => Synth.Sin(t, 880) * Synth.Env(t, .004f, .018f) * .4f);
            s.Sfx((int)Sfx.Low, .5f, t => (Synth.Bell(t, 587, 2, 1, .12f) + Synth.Bell(t - .14f, 494, 2, 1, .14f)) * .34f);
            // a small minuet of our own in C, for harpsichord, plucked bass and a glass flute: eight bars of three
            Song.Voice harp = (t, hz, len) => { float o = 0; for (int i = 1; i < 7; i++) o += Synth.Sin(t, hz * i * (1 + .0004f * i * i)) / (i * .8f + .2f) * Mathf.Exp(-t * (2.6f + i * 1.3f)); return o * .34f * Mathf.Min(1, t * 700); };
            var m = new Song { bpm = 132, bars = 12, gain = .42f }; int[] bass = { 48, 45, 53, 43, 48, 52, 53, 43, 45, 50, 43, 48, 53, 50, 43, 48 }; int[][] ch = { new[] { 64, 67 }, new[] { 60, 64 }, new[] { 60, 65 }, new[] { 59, 65 } }; int[] which = { 0, 1, 2, 3, 0, 0, 2, 3, 1, 2, 3, 0, 2, 2, 3, 0 };
            int[][] tune = { new[] { 79, 76, 72 }, new[] { 81, 79, 76 }, new[] { 77, 81, 84 }, new[] { 83, 79, 74 }, new[] { 76, 79, 84 }, new[] { 83, 84, 79 }, new[] { 81, 77, 74 }, new[] { 71, 74, 79 }, new[] { 84, 81, 76 }, new[] { 81, 77, 74 }, new[] { 79, 74, 71 }, new[] { 72, 76, 79 }, new[] { 81, 84, 81 }, new[] { 77, 74, 77 }, new[] { 79, 77, 74 }, new[] { 72, -1, -1 } };
            for (int b = 0; b < 16; b++) { float at = b * 3; m.Add(Song.Bass, at, 1.2f, bass[b], .42f); foreach (int k in ch[which[b]]) { m.Add(harp, at + 1, .5f, k, .11f, .3f); m.Add(harp, at + 2, .5f, k, .09f, .3f); } for (int i = 0; i < 3; i++) if (tune[b][i] > 0) { m.Add(harp, at + i, .9f, tune[b][i], .26f, .5f); if (b >= 8) m.Add(Song.Glass, at + i, .6f, tune[b][i] + 12, .05f, .4f); } if (b % 4 == 3) { m.Add(harp, at + 2.5f, .4f, tune[b][0], .12f, .3f); } m.Add(Song.Shaker, at + 1, .1f, 60, .07f, .05f); m.Add(Song.Shaker, at + 2, .1f, 60, .05f, .05f); }
            s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ drawing
        protected override void Build()
        {
            quad = new Mesh { name = "quad" }; quad.vertices = new[] { new Vector3(-.5f, -.5f, 0), new Vector3(-.5f, .5f, 0), new Vector3(.5f, .5f, 0), new Vector3(.5f, -.5f, 0) }; quad.normals = new[] { Vector3.back, Vector3.back, Vector3.back, Vector3.back }; quad.triangles = new[] { 0, 1, 2, 0, 2, 3 }; quad.bounds = new Bounds(Vector3.zero, Vector3.one * 9999); room = new Material(art.extra) { renderQueue = 2450 };
        }
        void Panel(Vector3 at, float w, float h, int mode, Color tint, Material mat = null) => Gfx.Mesh(quad, Matrix4x4.TRS(at, Quaternion.identity, new Vector3(w, h, 1)), tint, new Vector4(mode, 0, 0, 0), mat ? mat : art.extra, false);

        protected override void Draw()
        {
            Gfx.World(Gfx.Hex("#b98aa8"), Gfx.Hex("#8a4a62"), Gfx.Hex("#ffd9c0"), Gfx.Hex("#5a2048"), Color.black, Color.black, 900, 999); Gfx.Sun(new Vector3(.38f, -.62f, .72f), Gfx.Hex("#fff0dc"), 1.05f, .75f); Gfx.Lamp(new Vector3(3, 9, -4), .1f, Color.black, 0);
            Panel(Spot(206, Hud.H * .42f, 5), 16, 28, 0, Color.white, room); for (int i = 0; i < iceNow.Length; i++) iceNow[i] = phase == Phase.Sweep ? 0 : ice[i]; Shader.SetGlobalFloatArray("_Ice", iceNow);
            Room(); Panel(new Vector3(3, 3.5f, .42f), W + .46f, H + .46f, 1, Color.white);
            for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) if (g[c, r] != null) Piece(g[c, r], c, r);
            foreach (var o in ghosts) { float u = o.t / .2f; var at = o.into != null ? Vector2.Lerp(o.at, o.into.Value, Ease.In(u)) : o.at; float s = o.into != null ? 1 - .35f * u : u < .3f ? 1 + u * .7f : 1.2f * (1 - (u - .3f) / .7f); Gfx.Mesh(Look(o.k, o.sp), At(at.x, at.y, -.35f), Tilt(o.k), Vector3.one * Mathf.Max(.02f, s), Color.white, new Vector4(.35f * u, .5f * u, 0, 0), false); }
            Effects(); Signs(); HudDraw();
        }
        static string Look(int k, int sp) => k < 6 && sp == ROW ? ROWS[k] : k < 6 && sp == COL ? COLS[k] : NAME[k];
        static Quaternion Tilt(int k) => k >= 6 ? Quaternion.Euler(-14, 0, 0) : Quaternion.identity;

        void Piece(P p, int c, int r)
        {
            float s = Mathf.Clamp01((8.45f - p.y) / .8f) * Mathf.Clamp01((p.y + 1.5f) / .8f); if (s <= .01f) return; float new1 = p.sp != NONE && T - p.born < .3f ? Ease.Back((T - p.born) / .3f) : 1, z = -.28f; var at = At(p.x, p.y, z); var q = Tilt(p.k); float glow = 0;
            if (p.busy && p.arc != 0) at.z -= .55f * p.arc * Mathf.Sin(Mathf.Min(1, p.mt) * Mathf.PI); float sq = p.sq; var scale = new Vector3(1 - sq * .7f, 1 + sq, 1 - sq * .4f) * (s * Mathf.Max(.05f, new1)); at.y += sq * .3f;
            if (sel && selX == c && selY == r) { scale *= 1.12f + .04f * Mathf.Sin(T * 11); at.z -= .3f; glow = .22f; } bool hint = Hint(c, r); if (hint) { float w = Mathf.Sin(idle * 9); scale *= 1 + .07f * w; q *= Quaternion.Euler(0, 0, 7 * w); glow = .12f + .1f * w; }
            float beat = .5f + .5f * Mathf.Sin(T * 5 + c); if (p.sp == ROW || p.sp == COL) glow += .10f + .14f * beat; if (p.sp == BOMB) { scale *= .80f; glow += .12f * beat; } if (p.sp == FLYER) { scale *= .78f; at.y += .05f * Mathf.Sin(T * 6 + c); at.z -= .1f; } if (p.k == CROWN) { q = Quaternion.Euler(-16, T * 70, 0); glow = .1f + .1f * beat; }
            if (p.k == CREAM) q *= Quaternion.Euler(0, (c * 71 + r * 37) % 360, 0);
            Gfx.Mesh(Look(p.k, p.sp), at, q, scale, Color.white, new Vector4(0, glow, 0, 0));
            if (p.sp == BOMB) Gfx.Mesh("wreath", at + Vector3.back * .05f, Quaternion.Euler(0, 0, T * 40), Vector3.one * (s * new1 * (1.02f + .05f * beat)), Color.white, new Vector4(0, .1f + .25f * beat, 0, 0)); if (p.sp == FLYER) Wings(at, s * new1);
        }
        void Wings(Vector3 at, float s) { float f = 18 + 34 * Mathf.Sin(T * 26 + at.x); for (int i = -1; i <= 1; i += 2) Gfx.Mesh("wing", at + new Vector3(i * .20f, .14f, -.08f) * s, Quaternion.Euler(0, i > 0 ? f : 180 - f, 0), Vector3.one * (s * 1.05f), Color.white, new Vector4(0, .15f, 0, 0), false); }
        /// <summary>After some seconds without a move the two sweets of a good move nod to each other.</summary>
        bool Hint(int c, int r) { if (idle < 4.5f || Bot || phase != Phase.Play || Over) return false; if (hintAt != moves || idle - hintT < 0 || idle > hintT + 3) { if (!Quiet || !Best0(out hc, out this.hr, out hd)) return false; hintAt = moves; hintT = idle; } return c == hc && r == this.hr || c == hc + DX[hd] && r == this.hr + DY[hd]; }
        int hintAt = -1; float hintT; bool Best0(out int c, out int r, out int d) { float top = 0; c = r = d = 0; for (int x = 0; x < W; x++) for (int y = 0; y < H; y++) for (int i = 0; i < 2; i++) { if (x + DX[i] >= W || y + DY[i] >= H) continue; float w = Worth(x, y, DX[i], DY[i]); if (w > top) { top = w; c = x; r = y; d = i; } } return top > 0; }

        void Room()
        {
            float room = boardTop - 14 - (Hud.Top + 66); if (extra > 110)
            {
                // the king sits above the board and lives with the game
                float s = Mathf.Min(1.25f, room / 145), y = boardTop - 8; var at = Spot(181, y, 1.5f); float u = PX * dist / (dist + 1.5f), k = s * 58 / u; float sq = Mathf.Clamp(king.x, -.3f, .3f), wob = Mathf.Sin(T * 2.2f) * .012f + sq; bool sad = Over || low > 0; float hop = glad > 0 ? Mathf.Abs(Mathf.Sin(T * 9)) * .16f * Mathf.Min(1, glad) : 0;
                Gfx.Mesh("throne", at + new Vector3(0, .05f, .9f) * k, Quaternion.identity, new Vector3(1.02f, .92f, 1) * k, Color.white); Gfx.Mesh("plate", at, Quaternion.identity, Vector3.one * k, Color.white); var kp = at + Vector3.up * (hop * k); var ks = new Vector3(1 - wob * .6f, 1 + wob - (sad ? .07f : 0), 1 - wob * .6f) * k; var kq = Quaternion.Euler(sad ? -9 : 0, Mathf.Sin(T * .9f) * 9, Mathf.Sin(T * 2.2f + 1) * 2);
                Gfx.Mesh("king", kp, kq, ks, Color.white); Gfx.Mesh("crown", kp + kq * new Vector3(0, 1.10f * ks.y + .26f * k, 0), kq * Quaternion.Euler(4, 20, sad ? 14 : 5), Vector3.one * k * .95f, Color.white);
                for (int i = -1; i <= 1; i += 2) { var b = at + new Vector3(i * 1.95f, .15f, .2f) * k; string[] tint = { "#8fe0b8", "#ff9fc0", "#c9a4ff", "#ffd27a" }; for (int j = 0; j < 3 - (i + 1) / 2; j++) Gfx.Mesh("macaron", b + new Vector3((j % 2) * .06f, j * .47f, 0) * k, Quaternion.Euler(-8, j * 50, j * 3), Vector3.one * k, Gfx.Hex(tint[(j + i + 1) % 4])); }
            }
            float under = Hud.H - (boardTop + PX * H + 14); if (under > 46) { float y0 = boardTop + PX * H + 14; Panel(Spot(206, y0 + 26 + 140, .6f), 12, 280 / PX, 3, Color.white); if (under > 90) for (int i = 0; i < 5; i++) { var b = Spot(48 + i * 72, y0 + 62 + (i % 2) * 10, -.2f); Gfx.Mesh(i % 2 == 0 ? "cake" : "macaron", b, Quaternion.Euler(-16, i * 40, 0), Vector3.one * (i % 2 == 0 ? 1.15f : 1.0f), i % 2 == 0 ? Color.white : Gfx.Hex(i == 1 ? "#8fe0b8" : "#c9a4ff")); } }
            Gfx.Mesh("cane", Spot(388, boardTop + PX * 4, .8f), Quaternion.identity, Vector3.one * 1.0f, Color.white);
        }

        void Effects()
        {
            foreach (var o in streaks) { if (o.t < 0) continue; float u = o.t / .42f, l = Ease.Out(u * 1.6f) * 8, w = .85f * (1 - u); var m = At(o.x, o.y, -.75f); Vector3 d = o.across ? Vector3.right : Vector3.up; float a0 = o.across ? Mathf.Min(l, o.x + .6f) : Mathf.Min(l, o.y + .6f), a1 = o.across ? Mathf.Min(l, W - .4f - o.x) : Mathf.Min(l, H - .4f - o.y); Fx.Line(m - d * a0, m + d * a1, w, new Color(1, .93f, .78f, .8f * (1 - u))); Fx.Line(m - d * a0, m + d * a1, w * .4f, Color.white.A(1 - u)); if (u < .5f) { Fx.Quad(m + d * a1, 1.3f, Color.white.A(.8f)); Fx.Quad(m - d * a0, 1.3f, Color.white.A(.8f)); } }
            foreach (var o in rays) { if (o.t < 0) continue; float u = o.t / .34f; Vector3 a = At(o.a.x, o.a.y, -.8f), b = At(o.b.x, o.b.y, -.8f), n = Vector3.Lerp(a, b, Ease.Out(u * 1.4f)); Fx.Line(Vector3.Lerp(a, b, Ease.In(u)), n, .26f * (1 - u) + .05f, o.c.A(1 - u)); Fx.Quad(n, .7f, Color.white.A(1 - u)); }
            foreach (var f in flights) { float u = Mathf.Clamp01(f.t / .62f), e = Ease.S(u); var to = f.to != null && goal != 1 ? new Vector2(f.to.x, f.to.y) : new Vector2(f.c, f.r); var p = Vector2.Lerp(f.from, to, e); p += new Vector2(Mathf.Sin(u * Mathf.PI) * (to.x > 3 ? -1.2f : 1.2f), Mathf.Sin(u * Mathf.PI) * 1.2f); var at = At(p.x, p.y, -1.2f); float s = 1 + .35f * Mathf.Sin(u * Mathf.PI); Gfx.Mesh(Look(Mathf.Min(f.k, 8), f.carry), at, Quaternion.Euler(0, 0, Mathf.Sin(u * 12) * 14), Vector3.one * (.8f * s), Color.white, new Vector4(0, .2f, 0, 0)); Wings(at, s); if (Random.value < .5f) Fx.Add(new Fx.P { pos = at, life = .4f, s0 = .14f, s1 = 0, col = Color.white, kind = 3, add = 1, floor = -9999 }); }
            foreach (var p in g) if (p != null && p.sp == STAR && p.y < 8) Fx.Quad(At(p.x, p.y, -.1f), 1.5f, new Color(1, .8f, .3f, .4f));
        }

        // ------------------------------------------------------------------ above the board: the goal left, the score, the moves right
        float SignY => Hud.Top + 32; const float GX = 72, MX = 330;
        void Signs()
        {
            float u = 1 / PX; Panel(Spot(GX, SignY, 0), 116 * u, 52 * u, 2, Color.white); Panel(Spot(MX, SignY, 0), 76 * u, 52 * u, 2, moves <= 3 && phase == Phase.Play ? Color.Lerp(Color.white, Gfx.Hex("#ff8a9a"), .5f + .5f * Mathf.Sin(T * 7)) : Color.white);
            var at = Spot(GX - 30, SignY, -.4f); float s = .78f + .18f * bump; if (goal == 1) IceSign(at, s); else { int k = goal == 0 ? goalK : goal == 2 ? CREAM : CAKE; Gfx.Mesh(NAME[k], at, Tilt(k), Vector3.one * s, Color.white, default, false); }
            foreach (var o in tokens) { float t = Ease.S(o.t); var a = At(o.from.x, o.from.y, -1.3f); var b = Spot(GX - 30, SignY, -1.3f); var p = Vector3.Lerp(a, b, t) + new Vector3(-Mathf.Sin(t * Mathf.PI) * .8f, 0, 0); if (o.k == 9) IceSign(p, .6f); else Gfx.Mesh(NAME[o.k], p, Tilt(o.k), Vector3.one * Mathf.Lerp(.9f, .6f, t), Color.white, new Vector4(0, .15f, 0, 0), false); }
        }
        void IceSign(Vector3 at, float s) => Panel(at, .86f * s, .86f * s, 4, Color.white);
        void HudDraw()
        {
            float y = SignY; bool ask = !preview && level == 1 && phase == Phase.Play && stageT > 2.2f && moves == 12, tight = Hud.H - boardTop - PX * H < 44; if (ask && tight) { Hud.Text("SWIPE A SWEET", 206, y - 8, 14, Color.white, Ink); Hud.Text("TO SWAP IT", 206, y + 9, 14, Color.white, Ink); } else Hud.Text(Score.ToString(), 206, y - 6, 32, Color.white, Ink); int left = Mathf.Max(0, need - got); Hud.Text(left == 0 ? "OK" : left.ToString(), GX + 22, y, 30 + 5 * bump, Ink, Color.white.A(0)); Hud.Text(moves.ToString(), MX, y - 7, 30, moves <= 3 ? Gfx.Hex("#d8123c") : Ink, Color.white.A(0)); Hud.Text(moves == 1 ? "MOVE" : "MOVES", MX, y + 15, 11, Ink, Color.white.A(0)); if (!(ask && tight)) Hud.Text("STAGE " + level, 206, y + 20, 14, Gold, Ink);
            float mid = boardTop + PX * H * .5f; if (!Over && phase == Phase.Play && stageT < 1.9f && !(preview && stages == 0 && level == 3 && stageT < .1f)) { float a = Mathf.Min(1, stageT * 5) * Mathf.Min(1, (1.9f - stageT) * 5); string t = goal == 0 ? "COLLECT " + need : goal == 1 ? "BREAK THE ICE" : goal == 2 ? "CLEAR THE CREAM" : "BRING THE CAKES DOWN"; Hud.Text(t, 181, mid, Fit(t, 30) * a, Color.white, Ink); }
            else if (wordsT < 1.1f && !Over) { float a = Ease.Elastic(wordsT * 2.2f) * Mathf.Min(1, (1.1f - wordsT) * 6); Hud.Text(words, 181, mid - 30 * wordsT, Fit(words, 30 + 14 * wordsBig) * Mathf.Min(1.08f, a), Gold, Ink); }
            if (ask && !tight) Hud.Text("SWIPE A SWEET TO SWAP IT", 181, boardTop + PX * H + 30, Fit("SWIPE A SWEET TO SWAP IT", 18), Color.white, Ink);
            if (Over && endT > .35f) { float a = Ease.Back((endT - .35f) * 3); Hud.Box(181, mid, 330, 132, 24, Ink.A(.86f * Mathf.Min(1, a)), Color.clear); Hud.Text("OUT OF MOVES!", 181, mid - 26, 28 * a, Color.white, Ink); Hud.Text(stages == 0 ? left + " TO GO" : stages + (stages == 1 ? " STAGE DONE" : " STAGES DONE"), 181, mid + 14, 22 * a, Gold, Ink); }
        }
    }
}
