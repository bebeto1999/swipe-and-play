using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Double Up looks and sounds like: glazed number tiles in a plum tray on lilac linen, by a window. The higher the number, the thicker the tile.</summary>
    public sealed partial class DoubleUp
    {
        // ------------------------------------------------------------------ sounds: every number is one clear sound
        /// <summary>1 the tiles slide. 2 two become one, deeper the bigger it is. 3 several at once, on top. 4 a new tile falls. 5 a stud lights up. 6 an extra tile falls. 7 the small tiles turn over. 8 a new aim is reached. 9 nothing can move. 10 the undo. 11 nothing goes that way. 12 the end.</summary>
        enum Sfx { Slide = 1, Merge, Chord, Drop, Stud, Extra, Lift, Aim, Stuck, Undo, Lean, End }
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; float Rub(float t, float open, float d) { if (t < 0) return 0; float n = Synth.Noise(); a += (n - a) * open; b += (a - b) * .12f; return (a - b) * Mathf.Exp(-t * d) * Mathf.Min(1, t * 90); }
            float Clay(float t, float hz, float d) => t < 0 ? 0 : (Synth.Slide(t, hz * 1.25f, hz, 90) + .45f * Synth.Sin(t, hz * 2.31f) * Mathf.Exp(-t * 34) + .25f * Synth.Sin(t, hz * 4.2f) * Mathf.Exp(-t * 70)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 1400); float Cup(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .3f * Synth.Sin(t, hz * 2.74f) * Mathf.Exp(-t * 20)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 900);
            s.Sfx((int)Sfx.Slide, .16f, t => Rub(t, .30f, 24) * 1.1f); s.Sfx((int)Sfx.Merge, .34f, t => Clay(t, 392, .06f) * .55f + Cup(t, 784, .09f) * .28f); s.Sfx((int)Sfx.Chord, .8f, t => { float o = 0; int[] k = { 67, 71, 74 }; for (int i = 0; i < 3; i++) o += Cup(t - i * .025f, Synth.Hz(k[i] + 12), .24f); return o * .2f; }); s.Sfx((int)Sfx.Drop, .16f, t => Clay(t, 620, .03f) * .5f); s.Sfx((int)Sfx.Stud, .12f, t => (Synth.Sin(t, 1700) + .5f * Synth.Sin(t, 2900)) * Mathf.Exp(-t * 70) * Mathf.Min(1, t * 1500) * .4f); s.Sfx((int)Sfx.Extra, .3f, t => Clay(t, 210, .06f) * .75f + Rub(t, .2f, 20) * .5f);
            s.Sfx((int)Sfx.Lift, 1.1f, t => { float o = 0; int[] k = { 67, 71, 74, 79, 83, 86, 91, 95 }; for (int i = 0; i < 8; i++) o += Cup(t - i * .055f, Synth.Hz(k[i]), .16f) * .24f + Clay(t - i * .055f, 520 + 40 * i, .025f) * .20f; return o; }); s.Sfx((int)Sfx.Aim, 1.5f, t => { float o = 0; int[] k = { 55, 62, 67, 71, 74, 79 }; for (int i = 0; i < 6; i++) o += Cup(t - i * .07f, Synth.Hz(k[i] + 12), .5f); return o * .20f; });
            s.Sfx((int)Sfx.Stuck, .6f, t => Clay(t, 165, .10f) * .6f + Clay(t - .16f, 139, .12f) * .6f); s.Sfx((int)Sfx.Undo, .5f, t => { float o = 0; for (int i = 0; i < 4; i++) o += Cup(t - i * .06f, Synth.Hz(86 - i * 5), .07f); return o * .28f + Rub(t, .25f, 9) * .35f; }); s.Sfx((int)Sfx.Lean, .14f, t => Clay(t, 150, .03f) * .5f); s.Sfx((int)Sfx.End, 2.2f, t => { float o = 0; int[] k = { 79, 74, 71, 67, 62, 55 }; for (int i = 0; i < 6; i++) o += Cup(t - i * .17f, Synth.Hz(k[i]), .6f); return o * .20f + Clay(t - .95f, 98, .3f) * .5f; });
            // a slow guitar and a few notes of a piano
            Song.Voice pluck = (t, hz, len) => Song.Pluck(t, hz, len), piano = (t, hz, len) => (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2.001f) * Mathf.Exp(-t * 3) + .22f * Synth.Sin(t, hz * 3.004f) * Mathf.Exp(-t * 6)) * Mathf.Exp(-t * 1.9f) * Mathf.Min(1, t * 260);
            var m = new Song { bpm = 84, bars = 8, gain = .42f }; int[] root = { 43, 40, 48, 50, 43, 47, 48, 50 }; int[][] ch = { new[] { 62, 67, 71 }, new[] { 62, 67, 71 }, new[] { 60, 64, 67 }, new[] { 60, 66, 69 }, new[] { 62, 67, 74 }, new[] { 62, 66, 71 }, new[] { 60, 64, 71 }, new[] { 62, 66, 69 } }; int[] way = { 0, 1, 2, 1, 2, 1, 0, 1 };
            for (int q = 0; q < 8; q++) { float o = q * 4; m.Add(Song.Bass, o, 2.4f, root[q], .26f, .4f); m.Add(Song.Bass, o + 2.5f, 1.2f, root[q] + 7, .15f, .3f); for (int i = 0; i < 8; i++) m.Add(pluck, o + i * .5f + (i % 2) * .02f, .6f, ch[q][way[i]] - 12, i == 0 ? .17f : .11f, .5f); }
            (float, float, int)[] tune = { (0, 3, 83), (3.5f, .5f, 81), (4, 3, 79), (8, 2, 76), (10, 2, 79), (12, 3, 78), (16, 3, 83), (19.5f, .5f, 86), (20, 3, 81), (24, 2, 79), (26, 2, 76), (28, 3, 74) }; foreach (var (w, l, n) in tune) m.Add(piano, w, l, n, .12f, .8f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours and places
        static Color C(string h) => Gfx.Hex(h); static readonly Color Ink = C("#2A1B14"), Cream = C("#FFF4DC"), Gold = C("#F2C230"), None = new(0, 0, 0, 0); static readonly Color[] GLAZE = { C("#F6EBD6"), C("#F7D9B8"), C("#F2A65A"), C("#E8743B"), C("#BF3434"), C("#7F2A56"), C("#9ADBC8"), C("#45B39D"), C("#1B7285"), C("#2B4C9B"), C("#F2C230"), C("#1E1E24") };
        static int Log(int v) { int k = 0; while (v > 2) { v >>= 1; k++; } return k; } static bool White(int k) => k is 4 or 5 or 8 or 9; static bool Dark(int k) => k is 4 or 5 or 8 or 9 or >= 11; static float Thick(int k) => 4 + Mathf.Min(8, k * .8f);
        // Two pages: a tall one with the aims in a row under the tray, and one with the aims beside it.
        bool Tall => Hud.H >= 850; float S => Tall ? 390 : Mathf.Min(344, Hud.H - 222); float TX => Tall ? 11 : (354 - S) / 2 + 3; float TY => Hud.Top + 58; float Gap => 6; float T0 => 8; float Tile => (S - 2 * T0 - 5 * Gap) / 4; Vector2 At(int i) => new(TX + T0 + Gap + Tile / 2 + i % 4 * (Tile + Gap), TY + T0 + Gap + Tile / 2 + i / 4 * (Tile + Gap));
        float StudY => TY + S + 14; float MidX => TX + S / 2; float KeyY => Tall ? StudY + 158 : Mathf.Min(StudY + 60, Hud.H - 34); Rect Key => new(MidX - 74, KeyY - 32, 148, 64);
        Vector2 Aim(int i) => Tall ? new Vector2(MidX + (i - 2) * 68, StudY + 88) : new Vector2(383, AimLow - AimStep * (i + .5f)); float AimLow => Mathf.Min(TY + S * .84f, Hud.H * .62f - 34); float AimStep => (AimLow - TY - 4) / 5;

        // ------------------------------------------------------------------ what moves
        struct Mover { public int from, to, v; public bool merge; } readonly List<Mover> movers = new(); readonly float[] pop = new float[16], fall = new float[16], flip = new float[16]; readonly int[] show = new int[16], after = new int[16]; float slide, sceneT, endT, lean, shown; int leanDir, lit, best, heard; readonly float[] aimT = new float[5]; Material ground, low, mid, high; const float SLIDE = .11f, FALL = .16f, FLIP = .30f; struct Late { public float t; public int id; public float v, p; } readonly List<Late> late = new();
        // The studs light up one after another; at eight the row flashes, empties and goes on, and with the flash an extra tile falls. All of it is over before the last one lands.
        const float HOLD = .09f; int studFrom, studAdd, studDone, extras; float studT, studStart, studStep, flash; float FullAt(int n) => studStart + (8 * (n + 1) - studFrom) * studStep + n * HOLD;
        void Studs(float dt)
        {
            flash = 0; if (studAdd == 0) return; studT += dt; int l = studFrom, n = 0, full = 0; float t = studStart; bool end = true;
            for (int j = 1; j <= studAdd; j++) { t += studStep; if (studT < t) { end = false; break; } l++; n = j; if (l < 8) continue; if (studT < t + HOLD) { if (full < extras) flash = 1 - (studT - t) / HOLD; end = false; break; } t += HOLD; l = 0; full++; }
            lit = l; int every = (studAdd + 7) / 8; if (n / every > studDone / every) Snd.Play((int)Sfx.Stud, .22f, 1 + .06f * Mathf.Max(1, l)); studDone = n; if (end) studAdd = 0;
        }
        protected override void Build() { ground = Page.Mat(2900, "GROUND"); low = Page.Mat(2910); mid = Page.Mat(2920); high = Page.Mat(2930); }
        void LookBegin() { said = ""; level = 0; movers.Clear(); late.Clear(); for (int i = 0; i < 16; i++) { show[i] = after[i] = R.g[i]; pop[i] = fall[i] = flip[i] = 9; if (R.g[i] > 0) fall[i] = -.05f * (i % 5); } slide = 9; sceneT = endT = lean = 0; shown = 0; lit = R.studs; studFrom = studAdd = studDone = extras = 0; flash = studT = studStart = studStep = 0; heard = R.score; best = R.top; for (int i = 0; i < 5; i++) aimT[i] = R.top >= 128 << i ? 9 : -1; R.events.Clear(); Page.Eye(); }
        /// <summary>The next move does not wait for the picture: whatever still moves is there at once.</summary>
        void Settle() { if (slide < SLIDE) Land(); for (int i = 0; i < 16; i++) { if (fall[i] < FALL) fall[i] = 9; if (flip[i] < FLIP) flip[i] = 9; } studAdd = 0; lit = R.studs; }
        void Land() { slide = 9; movers.Clear(); for (int i = 0; i < 16; i++) show[i] = after[i]; }
        readonly int[] spare = new int[16]; string said = ""; void Later(float t, Sfx id, float v, float p = 1) => late.Add(new Late { t = t, id = (int)id, v = v, p = p });
        void Heard()
        {
            int merges = 0, big = 0, k = 0, gained = R.score - heard; heard = R.score; bool moved = false; foreach (var e in R.events) switch (e.e)
            {
                case DoubleRules.Ev.Slide: if (!moved) { moved = true; slide = 0; movers.Clear(); for (int i = 0; i < 16; i++) { after[i] = 0; pop[i] = fall[i] = flip[i] = 9; } } if (e.merge) { merges++; big = Mathf.Max(big, e.v); pop[e.to] = -SLIDE; } movers.Add(new Mover { from = e.from, to = e.to, v = e.merge ? e.v / 2 : e.v, merge = e.merge }); after[e.to] = e.v; break;
                case DoubleRules.Ev.Lift: after[e.to] = e.v; flip[e.to] = -SLIDE - .10f - .045f * k++; break; case DoubleRules.Ev.Drop: after[e.to] = e.v; fall[e.to] = -SLIDE * .8f; Later(SLIDE + .05f, Sfx.Drop, .28f, .9f + .3f * (float)dice.NextDouble()); break;
                case DoubleRules.Ev.Extra: after[e.to] = e.v; fall[e.to] = -FullAt(extras) - .02f; Later(FullAt(extras++) + .02f + FALL * .8f, Sfx.Extra, .55f); break; case DoubleRules.Ev.Stud: studFrom = lit; studAdd = e.v; studDone = extras = 0; studT = 0; studStep = e.v <= 8 ? .03f : e.v <= 16 ? .019f : .013f; studStart = SLIDE * .5f + (k > 0 ? .10f + .045f * k : 0); break; case DoubleRules.Ev.Lean: lean = 1; leanDir = e.v; Snd.Play((int)Sfx.Lean, .35f); break;
                case DoubleRules.Ev.Stuck: Later(.45f, Sfx.Stuck, .6f); break; case DoubleRules.Ev.Undo: Snd.Play((int)Sfx.Undo, .5f); Hud.Clear(); slide = 9; movers.Clear(); for (int i = 0; i < 16; i++) { if (show[i] != R.g[i]) pop[i] = 0; show[i] = after[i] = R.g[i]; flip[i] = fall[i] = 9; } studAdd = 0; lit = R.studs; break;
            }
            if (moved) { Snd.Play((int)Sfx.Slide, .30f, .9f + .2f * (float)dice.NextDouble()); if (merges > 0) Later(SLIDE * .8f, Sfx.Merge, .5f + .03f * Log(big), Mathf.Pow(2, (5 - Log(big)) / 6f)); if (merges > 1) Later(SLIDE, Sfx.Chord, .3f + .08f * merges, merges > 2 ? 1.122f : 1); if (gained >= 32) { Hud.Unsay(said); Hud.PopHud(said = "+" + gained, MidX + Hud.Width(R.score.ToString(), 40) / 2 + 12 + Hud.Width("+" + gained, 20) / 2, Hud.Top + 32, 20, C("#7F2A56"), C("#E9E1F3"), .8f, 14); } if (k > 0) Later(SLIDE + .10f, Sfx.Lift, .65f); if (R.top > best) { best = R.top; int i = Log(best) - 6; if (i is >= 0 and < 5) { aimT[i] = -.25f; Later(.3f, Sfx.Aim, i > 0 ? .55f : .35f, Mathf.Pow(2, (i - 1) / 6f)); } } }
            R.events.Clear();
        }
        void Ended() { Snd.Duck(.35f, 1, .6f); Snd.Play((int)Sfx.End, .7f); }
        void Lively(float dt)
        {
            sceneT += dt; if (Over) endT += dt; if (slide < SLIDE) { slide += dt; if (slide >= SLIDE) Land(); } for (int i = 0; i < 16; i++) { pop[i] += dt; fall[i] += dt; flip[i] += dt; } for (int i = 0; i < 5; i++) if (aimT[i] > -1) aimT[i] += dt; lean = Mathf.MoveTowards(lean, 0, dt * 6); shown = Mathf.MoveTowards(shown, R.score, Mathf.Max(80, (R.score - shown) * 9) * dt);
            Studs(dt); for (int i = late.Count - 1; i >= 0; i--) { var l = late[i]; if ((l.t -= dt) <= 0) { Snd.Play(l.id, l.v, l.p); late.RemoveAt(i); } else late[i] = l; }
        }

        // ------------------------------------------------------------------ the picture
        void Shade(float x, float y, float s, float a, float far) { if (a > .01f) Page.Put(low, x + 3 + far * .5f, y + 5 + far, s + 26, s + 26, C("#1c0c20").A(a), 2); }
        void Stone(Material m, float x, float y, float s, int v, float sx = 1, float sy = 1, float a = 1, bool word = true, bool small = false)
        {
            int k = Mathf.Min(11, Log(v)); float t = small ? 3 : Thick(k); Page.Put(m, x, y, s + 32, s + 32, GLAZE[k].A(a), 0, t + (k == 10 ? 200 : k == 11 ? 300 : Dark(k) ? 100 : 0) + (small ? 1000 : 0), 0, sx, sy); if (!word) return; string n = v.ToString(); float u = s / 78, size = (n.Length <= 2 ? 45 : n.Length == 3 ? 37 : n.Length == 4 ? 30 : 24) * u, wide = Hud.Width(n, size), q = Mathf.Min(1, (s - 12 * u) / wide); Page.Word(n, x, y - t * .62f * sy + (k == 10 ? 4 * u : 0), size, (k >= 11 ? Gold : White(k) ? Color.white : Ink).A(a), None, q, sx, sy);
        }
        protected override void Draw()
        {
            Page.Eye(); Shader.SetGlobalVector("_DuView", new Vector4(Hud.H, sceneT, 0, 0)); Shader.SetGlobalVector("_DuTray", new Vector4(TX, TY, S, Tile)); Page.Ground(ground, Color.white); float over = Over ? Ease.S(endT * 2.2f) : 0;
            var push = leanDir switch { 0 => Vector2.left, 1 => Vector2.right, 2 => Vector2.down, _ => Vector2.up } * (7 * lean * Mathf.Sin(lean * 3)); bool teach = !Bot && !Over && !Hud.quiet; Vector2 hint = default; float ty = TY + S * .86f; int dir = -1;
            if (teach && !taught && R.moves == 0) { dir = 1; for (int r = 0; r < 4; r++) if (R.g[r * 4 + 3] > 0) dir = 0; hint = dir == 0 ? Vector2.left : Vector2.right; Teach.Drag(.35f, 1, new Vector2(MidX, ty) - hint * 62, new Vector2(MidX, ty) + hint * 62); } else if (teach && !down && flat >= 8 && R.still > 2 && !R.stuck) { dir = 3; Teach.Drag(.35f, 1, new Vector2(MidX, ty - 124), new Vector2(MidX, ty)); hint = Vector2.up; }
            bool warn = teach && !R.stuck && R.Rest < 10; if (warn && dir < 0) for (int q = 0; q < 4; q++) { int d = q == 2 ? 3 : q == 3 ? 2 : q; if (!DoubleRules.Slide(R.g, d, spare, out _, out _)) continue; dir = d; hint = d switch { 0 => Vector2.left, 1 => Vector2.right, 2 => Vector2.down, _ => Vector2.up }; var c = new Vector2(MidX, ty - (d < 2 ? 0 : 62)); Teach.Drag(.35f, 1, c - hint * 62, c + hint * 62); break; } if (warn) Page.Put(mid, MidX - 60 * (1 - (float)R.Rest / 10), StudY + 19, 120 * (float)R.Rest / 10 + 8, 6, C("#7F2A56"), 5);
            if (dir >= 0) push += hint * (10 * Ease.S(Teach.Gone) * (Teach.Down ? 1 : 0));
            int top = 0; for (int i = 1; i < 16; i++) if (R.g[i] > R.g[top]) top = i; float big = 1 + .9f * Ease.Back(Mathf.Clamp01((endT - .15f) * 2.2f)); var bp = Vector2.Lerp(At(top), new Vector2(MidX, TY + S / 2), Ease.S((endT - .1f) * 2.4f)); var hide = new Rect(bp.x - Tile * big / 2 - Tile * .5f, bp.y - Tile * big / 2 - Tile * .5f, Tile * (big + 1), Tile * (big + 1));
            if (slide < SLIDE) foreach (var q in movers) { var p = Vector2.Lerp(At(q.from), At(q.to), Ease.Out(slide / SLIDE)); Shade(p.x, p.y, Tile, .42f, 0); Stone(mid, p.x, p.y, Tile, q.v); }
            else for (int i = 0; i < 16; i++) { int v = show[i]; if (v == 0 || Over && i == top) continue; if (fall[i] < 0) continue; var p = At(i) + push; float f = Mathf.Clamp01(fall[i] / FALL), sx = 1, sy = 1, high_ = (1 - Ease.In(f)) * 20; if (fall[i] < FALL) sx = sy = 1 + .22f * (1 - f); float b = pop[i]; if (b is >= 0 and < .22f) sx = sy = 1 + .15f * Mathf.Sin(b / .22f * Mathf.PI); float fl = flip[i]; if (fl < 0) v /= 2; else if (fl < FLIP) { float w = Mathf.Cos(fl / FLIP * Mathf.PI); if (w > 0) v /= 2; sy *= Mathf.Max(.04f, Mathf.Abs(w)); } Shade(p.x, p.y, Tile, .42f * Mathf.Clamp01(f + .2f) * (.4f + .6f * sy), high_ * .5f); Stone(mid, p.x, p.y - high_, Tile, v, sx, sy, Mathf.Clamp01(f * 7 + .1f), !(Over && hide.Contains(p) && endT > .1f)); }
            if (Over && slide >= SLIDE) { Shade(bp.x, bp.y, Tile * big, .5f * over, 16 * over); Stone(high, bp.x, bp.y - 6 * over, Tile * big, R.g[top]); }
            for (int i = 0; i < 8; i++) Page.Put(low, MidX + (i - 3.5f) * 20, StudY, 22 + 7 * flash, 22 + 7 * flash, Color.Lerp(Gold, Color.white, .55f * flash), 1, Mathf.Clamp01(lit - i));
            for (int i = 0; i < 5; i++) { var p = Aim(i); bool got = aimT[i] >= 0; float s = got ? 1 + .35f * Mathf.Exp(-aimT[i] * 5) * Mathf.Cos(aimT[i] * 14) : 1; int v = 128 << i; string n = v.ToString(); float h = Tall ? 42 : Mathf.Min(42, AimStep - 8); Page.Put(mid, p.x, p.y, 52 * s + 32, h * s + 32, got ? GLAZE[6 + i] : C("#C6B9DA"), got ? 0 : 4, got ? (Dark(6 + i) ? 1103 : 1003) : 0); float size = Mathf.Min(20, h * .56f); Page.Word(n, p.x, p.y - (got ? 2 : 0), size * s, got && White(6 + i) ? Color.white : got ? Ink : C("#45345A"), None, Mathf.Min(1, 45 / Hud.Width(n, size))); }
            { float glow = R.stuck && !Over ? .5f + .5f * Mathf.Sin(sceneT * 7) : 0; bool can = R.CanUndo && !Over; Page.Put(mid, MidX, KeyY, 148 + 32, 64 + 32, can ? Color.Lerp(C("#FFF4DC"), Gold, glow * .8f) : C("#CFC4E0"), 3, can ? 1 : 0, 0, 1 + .04f * glow, 1 + .04f * glow); if (R.stuck && !Over) Page.Put(mid, MidX - 60 * (float)(R.stuckFor / DoubleRules.WAIT), KeyY + 25, 120 * (1 - (float)(R.stuckFor / DoubleRules.WAIT)) + 8, 6, C("#7F2A56"), 5); if (teach && R.stuck && !undone) Teach.Tap(new Vector2(MidX + 40, KeyY + 6)); }
            int sc = Mathf.RoundToInt(shown); Hud.Text(sc.ToString(), MidX, Hud.Top + 30, sc > 99999 ? 34 : 40, Ink, None);
        }
    }
}
