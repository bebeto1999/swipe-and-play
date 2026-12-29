using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>What Number Place looks and sounds like: the puzzle page of a newspaper on a mint green table. Printed numbers, your own ones by hand in blue, a yellow marker for a finished line.</summary>
    public sealed partial class NumberPlace
    {
        // ------------------------------------------------------------------ sounds
        /// <summary>1 a cell is chosen. 2 a number is taken into the pen. 3 a number is written, a note higher for higher ones. 4 wrong: the pencil's tip breaks. 5 one line finished. 6 two at once. 7 three at once. 8 the grid is full. 9 the third mistake. 10 a cell glows.</summary>
        enum Sfx { Pick = 1, Pen, Write, Wrong, Line, Two, Three, Done, Lost, Glow }
        protected override void DefineSounds(Synth s)
        {
            float Str(float t, float midi, float d) { if (t < 0) return 0; float hz = Synth.Hz(midi); return (Synth.Sin(t, hz) + .42f * Synth.Sin(t, hz * 2.001f) * Mathf.Exp(-t * 8) + .2f * Synth.Sin(t, hz * 3.004f) * Mathf.Exp(-t * 15) + .08f * Synth.Sin(t, hz * 4.01f) * Mathf.Exp(-t * 26)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 700); }
            float a = 0, b = 0; float Paper(float t, float from, float len) { t -= from; float n = Synth.Noise(); a += (n - a) * .55f; b += (a - b) * .16f; return t < 0 || t > len ? 0 : (a - b) * Mathf.Sin(t / len * Mathf.PI) * (.75f + .25f * Mathf.Sin(t * 260)); }
            s.Sfx((int)Sfx.Pick, .12f, t => Synth.Slide(t, 420, 260, 60) * Mathf.Exp(-t * 60) * Mathf.Min(1, t * 1500) * .4f + Paper(t, 0, .05f) * .3f); s.Sfx((int)Sfx.Pen, .22f, t => Paper(t, 0, .14f) * .6f + Str(t - .03f, 67, .08f) * .16f); s.Sfx((int)Sfx.Write, .7f, t => Paper(t, 0, .09f) * .7f + Paper(t, .10f, .08f) * .5f + Str(t - .05f, 60, .24f) * .45f);
            s.Sfx((int)Sfx.Wrong, .4f, t => Synth.Noise() * Mathf.Exp(-t * 210) * .7f + Synth.Slide(t, 900, 240, 50) * Mathf.Exp(-t * 40) * .4f + (t > .09f ? Synth.Slide(t - .09f, 190, 130, 30) * Mathf.Exp(-(t - .09f) * 20) * .55f : 0));
            float Chord(float t, int[] k, float gap, float d) { float o = 0; for (int i = 0; i < k.Length; i++) o += Str(t - i * gap, k[i], d); return o; } s.Sfx((int)Sfx.Line, 1.2f, t => Paper(t, 0, .34f) * .55f + Chord(t - .1f, new[] { 60, 64, 67 }, .03f, .4f) * .24f); s.Sfx((int)Sfx.Two, 1.5f, t => Paper(t, 0, .34f) * .5f + Paper(t, .18f, .3f) * .4f + Chord(t - .1f, new[] { 60, 67, 72, 76 }, .05f, .5f) * .22f); s.Sfx((int)Sfx.Three, 2, t => Paper(t, 0, .34f) * .5f + Paper(t, .16f, .3f) * .4f + Chord(t - .1f, new[] { 60, 64, 67, 72, 76, 79 }, .06f, .7f) * .19f);
            s.Sfx((int)Sfx.Done, 2.8f, t => Chord(t, new[] { 55, 62, 67, 71, 74, 79, 83 }, .09f, 1) * .19f); s.Sfx((int)Sfx.Lost, 2, t => Chord(t, new[] { 67, 62, 58, 55 }, .2f, .6f) * .28f); s.Sfx((int)Sfx.Glow, 1, t => (Str(t, 79, .4f) + Str(t - .12f, 83, .4f)) * .12f);
            // guitar, piano, light brushes, 84 beats, G major
            Song.Voice gtr = (t, hz, len) => (Synth.Sin(t, hz) + .4f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 8) + .15f * Synth.Sin(t, hz * 3) * Mathf.Exp(-t * 16)) * Mathf.Exp(-t * 3) * Mathf.Min(1, t * 260), pno = (t, hz, len) => (Synth.Sin(t, hz) + .3f * Synth.Sin(t, hz * 2.003f) * Mathf.Exp(-t * 5) + .1f * Synth.Sin(t, hz * 4.01f) * Mathf.Exp(-t * 14)) * Mathf.Exp(-t * 1.9f) * Mathf.Min(1, t * 420), brush = (t, hz, len) => Synth.Noise() * .3f * Mathf.Min(1, t * 24) * Mathf.Exp(-t * 12);
            var m = new Song { bpm = 84, bars = 8, gain = .42f }; int[] root = { 43, 40, 48, 38, 43, 47, 45, 38 }; int[][] ch = { new[] { 55, 59, 62, 67 }, new[] { 55, 59, 64, 67 }, new[] { 55, 60, 64, 67 }, new[] { 57, 60, 62, 66 }, new[] { 55, 59, 62, 69 }, new[] { 54, 59, 62, 66 }, new[] { 57, 60, 64, 67 }, new[] { 57, 60, 62, 66 } }; int[] way = { 0, 2, 1, 3, 2, 3, 1, 2 };
            for (int q = 0; q < 8; q++) { float o = q * 4; m.Add(Song.Bass, o, 1.7f, root[q], .2f, .4f); m.Add(Song.Bass, o + 2, 1.7f, root[q] + (q % 2 == 0 ? 7 : 0), .14f, .4f); for (int i = 0; i < 8; i++) m.Add(gtr, o + i * .5f + (i % 2) * .04f, .6f, ch[q][way[i]], i % 4 == 0 ? .14f : .085f, .6f); m.Add(brush, o + 1, .4f, 60, .14f); m.Add(brush, o + 2.5f, .2f, 60, .06f); m.Add(brush, o + 3, .4f, 60, .14f); }
            foreach (var (w, l, n) in new (float, float, int)[] { (0, 1.4f, 74), (1.5f, .5f, 71), (2, 1.8f, 67), (4.5f, .5f, 71), (5, 1, 74), (6, 1.8f, 76), (8, 1.4f, 79), (9.5f, .5f, 76), (10, 1.8f, 72), (12.5f, .5f, 74), (13, 2.6f, 69), (16, 1.4f, 74), (17.5f, .5f, 78), (18, 1.8f, 81), (20.5f, .5f, 78), (21, 2.5f, 74), (24, 1.4f, 72), (25.5f, .5f, 76), (26, 1.8f, 79), (28.5f, .5f, 78), (29, 2.4f, 74) }) m.Add(pno, w, l, n, .14f, .6f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours and places
        static Color C(string h) => Gfx.Hex(h); static readonly Color Print = C("#22242A"), Blue = C("#1F4FB8"), Paper_ = C("#FFFCF3"), Yellow = C("#FFE680"), Red = C("#C62828"), Seen_ = C("#D3E3F2"), None = new(0, 0, 0, 0);
        float Top0 => Hud.Top + 50; bool Wide => Top0 + 396 < Hud.H * .62f - 33; float GS => Wide ? 396 : Mathf.Min(343.5f, Hud.H - Top0 - 26 - 2 * 58); float GX => Wide ? 8 : Mathf.Max(5, (357 - GS) / 2); float Cell_ => GS / 9; float SlipH => Mathf.Min(72, (Hud.H - (Top0 + GS) - 24) / 2 - 5); float SlipB => Hud.H - 5 - SlipH / 2 - Mathf.Clamp((Hud.H - (Top0 + GS) - 2 * SlipH - 50) * .35f, 0, 46); float SlipA => SlipB - SlipH - 6;
        Vector2 Mid(int i) => new(GX + (i % 9 + .5f) * Cell_, Top0 + (i / 9 + .5f) * Cell_); int CellUnder(Vector2 p) { float x = (p.x - GX) / Cell_, y = (p.y - Top0) / Cell_; if (x < -.15f || y < -.15f || x > 9.12f || y > 9.15f) return -1; return Mathf.Clamp((int)y, 0, 8) * 9 + Mathf.Clamp((int)x, 0, 8); }
        /// <summary>Where the hand taps next; with a cell chosen it is the number for that cell, also when it is another than the shown one.</summary>
        Vector2 Next => R.pen > 0 ? R.pen == R.whole[easy.i] ? Mid(easy.i) : Slip(R.pen) : R.sel >= 0 ? Slip(R.whole[R.sel]) : Mid(easy.i);
        /// <summary>The slip with number d (1 to 9); 10 is the place of the erasers.</summary>
        Vector2 Slip(int d) => new(206 + ((d - 1) % 5 - 2) * 80, d <= 5 ? SlipA : SlipB); int SlipUnder(Vector2 p) { if (p.y < SlipA - SlipH / 2 - 5 || p.y > SlipB + SlipH / 2 + Mathf.Min(6, (Hud.H - SlipB - SlipH / 2) * .3f)) return 0; /* the bare table below is for resting thumbs */ int c = Mathf.Clamp(Mathf.FloorToInt((p.x - 6) / 80), 0, 4), d = 1 + c + (p.y > (SlipA + SlipB) / 2 ? 5 : 0); return d > 9 ? 0 : d; }

        // ------------------------------------------------------------------ what moves
        readonly float[] ink = new float[81], press = new float[11], gone = new float[11]; float sceneT, shown, endT, glowT, badT = 9; int badI = -1, badD, stage; struct Sweep { public int kind, at; public float t; } readonly List<Sweep> sweeps = new(); Material ground, under, low, mid, top; bool lost;
        protected override void Build() { ground = Page.Mat(2900, "GROUND"); under = Page.Mat(2905); low = Page.Mat(2910); mid = Page.Mat(2920); top = Page.Mat(2930); }
        void LookBegin() { sceneT = endT = glowT = 0; badT = 9; badI = -1; badD = stage = level = 0; lost = false; sweeps.Clear(); shown = R.score; R.said.Clear(); for (int i = 0; i < 81; i++) ink[i] = R.val[i] > 0 ? 9 : 0; for (int d = 0; d < 11; d++) { press[d] = 0; gone[d] = d is > 0 and < 10 && R.Lacks(d) == 0 ? 9 : 0; } Page.Eye(); }
        float Room => SlipA - SlipH / 2 - Top0 - GS - 13; bool Below => Room > 56; Vector2 Side(int i) { float x = Below ? 206 : (GX + GS + 412) / 2, y = Below ? Top0 + GS + 15 + Room / 2 : Mid(i).y, tab = Hud.H * .62f; if (!Below && Mathf.Abs(y - tab) < 52) y = tab - 52; return new Vector2(x, y); }
        void Heard()
        {
            foreach (var e in R.said) switch (e.ev)
            {
                case PlaceRules.Ev.Pick: Snd.Play((int)Sfx.Pick, .4f); break; case PlaceRules.Ev.Pen: if (e.a > 0) Snd.Play((int)Sfx.Pen, .4f); break;
                case PlaceRules.Ev.Right: ink[e.a] = 0; if (!Bot) placed = true; easy = R.over ? (-1, 99) : R.Easiest(); Snd.Play((int)Sfx.Write, .5f, Mathf.Pow(2, new[] { 0, 2, 4, 5, 7, 9, 11, 12, 14 }[e.b - 1] / 12f)); break; case PlaceRules.Ev.Wrong: badI = e.a; badD = e.b; badT = 0; Snd.Play((int)Sfx.Wrong, .6f); break;
                case PlaceRules.Ev.Line: { int n = 0; for (int g = 0; g < 3; g++) if ((e.b & 1 << g) != 0) { sweeps.Add(new Sweep { kind = g, at = e.a, t = -.12f - .1f * n }); n++; } Snd.Play((int)(n == 1 ? Sfx.Line : n == 2 ? Sfx.Two : Sfx.Three), .55f); var p = Side(e.a); Hud.PopHud("+" + e.n, p.x, p.y, Below ? 38 + 4 * n : e.n > 99 ? 21 : 25, Blue, Paper_, 1.4f, 14); break; }
            }
            R.said.Clear();
        }
        void Lively(float dt)
        {
            sceneT += dt; badT += dt; if (R.over) { float was = endT; endT += dt; bool At(float t) => was < t && endT >= t; if (R.solved) { float x = GX + GS / 2; if (At(.75f)) { Snd.Play((int)Sfx.Done, .6f); Hud.PopHud("+100", x, Top0 + GS * .28f, 44, Red, Paper_, 1.6f, 12); } if (At(1.1f) && R.saved > 0) { stage = 1; Hud.PopHud("+" + R.saved, x, Top0 + GS * .5f, 44, Red, Paper_, 1.5f, 12); } if (At(1.45f) && R.quick > 0) { stage = 2; Hud.PopHud("+" + R.quick, x, Top0 + GS * .72f, 52, Red, Paper_, 1.5f, 12); } } }
            int to = R.solved ? R.score - (endT < .75f ? R.bonus : endT < 1.1f ? R.saved + R.quick : endT < 1.45f ? R.quick : 0) : R.score; shown = Mathf.MoveTowards(shown, to, Mathf.Max(80, (to - shown) * 8) * dt); for (int i = 0; i < 81; i++) if (R.val[i] > 0) ink[i] += dt; for (int d = 1; d < 11; d++) { press[d] = Mathf.MoveTowards(press[d], 0, dt * 5); if (d < 10 && R.Lacks(d) == 0) gone[d] += dt; } for (int i = sweeps.Count - 1; i >= 0; i--) { var q = sweeps[i]; q.t += dt; if (q.t > 1.3f) sweeps.RemoveAt(i); else sweeps[i] = q; }
            bool glow = R.still > 12 && !R.over && easy.i >= 0; if (glow && glowT == 0 && dt > 0 && !preview) Snd.Play((int)Sfx.Glow, .5f); glowT = glow ? glowT + dt : 0; if (placed && !penned && level >= 10 && R.still > 4 && !R.over) showPen += dt;
        }
        void Ended() { Snd.Duck(.4f, 1, .6f); if (!R.solved) Snd.Play((int)Sfx.Lost, .6f); }

        // ------------------------------------------------------------------ the picture
        protected override void Draw()
        {
            Page.Eye(); float z = Cell_, torn = Top0 + GS + 13; Shader.SetGlobalVector("_NpView", new Vector4(Hud.H, sceneT, torn, Wide ? 1 : 0)); Shader.SetGlobalVector("_NpGrid", new Vector4(GX, Top0, GS, torn + Room)); Page.Ground(ground, Color.white);
            int about = R.sel; if (about >= 0 && !R.over) { int r = about / 9, c = about % 9; Page.Put(low, GX + GS / 2, Mid(about).y, GS, z, Seen_, 2); Page.Put(low, Mid(about).x, Top0 + GS / 2, z, GS, Seen_, 2); Page.Put(low, GX + (c / 3 * 3 + 1.5f) * z, Top0 + (r / 3 * 3 + 1.5f) * z, 3 * z, 3 * z, Seen_, 2); }
            int lit = R.pen > 0 ? R.pen : R.light; if (lit > 0 && !R.over) for (int i = 0; i < 81; i++) if (R.val[i] == lit) Page.Put(low, Mid(i).x, Mid(i).y, z - 2, z - 2, Yellow, 3, 2); if (glowT > 0 && R.sel != easy.i) Page.Put(low, Mid(easy.i).x, Mid(easy.i).y, z - 1, z - 1, C("#FFD23E").A(.75f * (.5f - .5f * Mathf.Cos(glowT * 2.6f))), 3, 2);
            foreach (var q in sweeps) { if (q.t < 0) continue; float u = Ease.Out(q.t / .4f), al = 1 - Mathf.Clamp01((q.t - .8f) / .5f); int r = q.at / 9, c = q.at % 9; if (q.kind == 2) for (int j = 0; j < 3; j++) Page.Put(low, GX + (c / 3 * 3 + 1.5f) * z, Top0 + (r / 3 * 3 + j + .5f) * z, 3 * z, z * .94f, Yellow.A(al), 3, Mathf.Clamp01(u * 1.6f - j * .3f)); else if (q.kind == 0) Page.Put(low, GX + GS / 2, Mid(q.at).y, GS, z * .86f, Yellow.A(al), 3, u); else Page.Put(low, Mid(q.at).x, Top0 + GS / 2, GS, z * .86f, Yellow.A(al), 3, u, -90); }
            Page.Put(mid, GX + GS / 2, Top0 + GS / 2, GS + 8, GS + 8, Print, 1); if (R.sel >= 0 && !R.over) Page.Put(top, Mid(R.sel).x, Mid(R.sel).y, z + 3, z + 3, Print, 4);
            float see = R.solved ? 1 - .74f * Mathf.Clamp01((endT - .62f) / .25f) : 1; /* the sum stands before the grid */ for (int i = 0; i < 81; i++) { if (R.val[i] == 0) continue; var p = Mid(i); if (R.given[i]) { Page.Word(R.val[i].ToString(), p.x, p.y, z * .80f, Print.A(see), None); continue; } float u = ink[i], b = u < .22f ? 1.5f - .5f * Ease.Out(u / .22f) : 1; if (R.solved && endT > .15f) { float w = (endT - .15f) * 3 - (i / 9 + i % 9) * .1f; if (w is > 0 and < 1) p.y -= 7 * Mathf.Sin(w * Mathf.PI); } Page.Word(((char)('a' + R.val[i] - 1)).ToString(), p.x + 1, p.y, z * .84f * b, Color.Lerp(C("#4F86F0"), Blue, u / 1.2f).A(Mathf.Clamp01(u * 12) * see), None); }
            if (badI >= 0 && badT < (float)PlaceRules.RED) { var p = Mid(badI); float a = 1 - Mathf.Clamp01((badT - .7f) / .3f); p.x += 5 * Mathf.Exp(-badT * 6) * Mathf.Sin(badT * 40); Page.Put(top, p.x, p.y, z - 3, z - 3, Paper_.A(a), 2); Page.Word(((char)('a' + badD - 1)).ToString(), p.x, p.y, z * .9f, Red.A(a), None); Page.Put(top, p.x, p.y, z + 4, z + 4, Red.A(a), 4); if (badT > .55f) { float u = (badT - .55f) * 22; Page.Put(top, p.x + 9 * Mathf.Sin(u), p.y + 2, 40, 26, C("#E8879A").A(Mathf.Clamp01((1.1f - badT) * 6)), 5, 0, 12); } }
            /* the slips */
            for (int d = 1; d <= 9; d++)
            {
                var p = Slip(d); int n = R.Lacks(d); float tilt = (d * 37 % 7 - 3) * .9f, w = 74, h = SlipH; bool on = R.pen == d && !R.over; if (n == 0) { float u = Mathf.Clamp01(gone[d] / .35f); if (u < 1) Page.Put(mid, p.x, p.y + 60 * u * u, w + 16, h + 16, Paper_.A(1 - u), 7, 0, tilt + 30 * u); Page.Put(mid, p.x, p.y, 34, 34, C("#FFFCF3").A(.75f * u), 8); continue; }
                if (on) { p.y -= 6; tilt = 0; } float b = 1 - .05f * press[d]; Page.Put(mid, p.x, p.y, w + 16, h + 16, on ? Yellow : Paper_, 7, on ? 1 : 0, tilt, b, b); Page.Word(d.ToString(), p.x, p.y - h * .10f, Mathf.Min(48, h * .70f) * b, Print, None, 1, 1, 1, tilt); for (int k = 0; k < n; k++) Page.Put(top, p.x + (k - (n - 1) / 2f) * 6.5f, p.y + h * .36f, 5, 10, Blue, 9);
            }
            for (int k = 0; k < 3; k++) { var p = Slip(10) + new Vector2((k - 1) * 24, 0); bool left = k < 3 - R.wrong; if (stage >= 1 && left) p.y -= 14 * Mathf.Max(0, Mathf.Sin((endT - 1.1f - k * .07f) * 9)) * Mathf.Exp(-(endT - 1.1f) * 3); if (left) Page.Put(mid, p.x, p.y, 30, Mathf.Min(56, SlipH - 8), C("#E8879A"), 5, 1, 8 * (k - 1)); else Page.Put(mid, p.x, p.y, 22, 22, C("#1E5B4C").A(.55f), 10); }
            Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, Hud.Top + 24, 38, Print, Paper_);
            if (Bot || R.over || Hud.quiet || sceneT < .6f || badT < 1) return; var off = new Vector2(2, 6);
            if (!placed && easy.i >= 0) Teach.Tap(Next + off); else if (showPen > 0 && showPen < 5 && !penned && R.sel < 0 && easy.i >= 0) Teach.Taps(.8f, 1, Slip(R.whole[easy.i]) + off, Mid(easy.i) + off);
        }
    }
}
