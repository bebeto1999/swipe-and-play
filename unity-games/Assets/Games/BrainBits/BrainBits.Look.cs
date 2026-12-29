using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Brain Bits looks and sounds like: a toy gym in one plain colour for each test, thick cream keys, and a pink brain that lifts weights.</summary>
    public sealed partial class BrainBits
    {
        // ------------------------------------------------------------------ sounds: every number is one clear sound
        /// <summary>1 right, one note, higher the longer the row. 2 the multiplier climbs. 3 wrong. 4 a new test. 5 the rule changes. 6 a tile lights up. 7 the tiles hide. 8 a note of the tune (C, E, G, C). 9 a whole round without a fault. 10 the last seconds of a test. 11 the test is closed. 12 a bar of the end. 13 the end.</summary>
        enum Sfx { Right = 1, Up, Wrong, Open, Rule, Tile, Hide, Note, Clean, Tick, Close, Bar, End }
        protected override void DefineSounds(Synth s)
        {
            float Bar(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .30f * Synth.Sin(t, hz * 3.98f) * Mathf.Exp(-t * 26) + .10f * Synth.Sin(t, hz * 9.2f) * Mathf.Exp(-t * 60)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 900); float Iron(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .7f * Synth.Sin(t, hz * 1.51f) + .5f * Synth.Sin(t, hz * 2.67f) * Mathf.Exp(-t * 12) + .3f * Synth.Sin(t, hz * 4.3f) * Mathf.Exp(-t * 24)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 1200) * .4f; float Rubber(float t, float hz) => t < 0 ? 0 : Synth.Slide(t, hz * 1.7f, hz, 26) * Mathf.Exp(-t * 15) * Mathf.Min(1, t * 400);
            s.Sfx((int)Sfx.Right, .4f, t => Bar(t, 523.25f, .13f) * .6f); s.Sfx((int)Sfx.Up, .8f, t => Iron(t, 660, .22f) * .7f + Bar(t - .05f, 1046.5f, .2f) * .3f); s.Sfx((int)Sfx.Wrong, .5f, t => Rubber(t, 95) * .8f + Rubber(t - .14f, 78) * .5f); s.Sfx((int)Sfx.Open, .9f, t => { float o = 0; int[] k = { 60, 64, 67, 72 }; for (int i = 0; i < 4; i++) o += Bar(t - i * .07f, Synth.Hz(k[i] + 12), .16f); return o * .30f; }); s.Sfx((int)Sfx.Rule, .5f, t => (Bar(t, 880, .08f) + Bar(t - .10f, 1174.7f, .12f)) * .4f + Iron(t, 300, .05f) * .4f); s.Sfx((int)Sfx.Tile, .25f, t => Bar(t, 1046.5f, .07f) * .4f); s.Sfx((int)Sfx.Hide, .25f, t => Rubber(t, 240) * .4f);
            s.Sfx((int)Sfx.Note, .7f, t => (Synth.Sin(t, 523.25f) + .35f * Synth.Sin(t, 1046.5f) * Mathf.Exp(-t * 5) + .2f * Synth.Sin(t, 1569.8f) * Mathf.Exp(-t * 9)) * Mathf.Exp(-t * 4.5f) * Mathf.Min(1, t * 260) * .55f); s.Sfx((int)Sfx.Clean, .9f, t => { float o = 0; int[] k = { 72, 76, 79, 84, 88 }; for (int i = 0; i < 5; i++) o += Bar(t - i * .055f, Synth.Hz(k[i]), .2f); return o * .26f; }); s.Sfx((int)Sfx.Tick, .12f, t => Bar(t, 1318.5f, .03f) * .5f); s.Sfx((int)Sfx.Close, .6f, t => Iron(t, 440, .16f) * .5f + Iron(t - .13f, 440, .16f) * .5f); s.Sfx((int)Sfx.Bar, .4f, t => Synth.Slide(t, 180, 520, 9) * Mathf.Exp(-t * 7) * Mathf.Min(1, t * 200) * .45f + Iron(t - .16f, 700, .07f) * .4f);
            s.Sfx((int)Sfx.End, 1.8f, t => { float o = 0; int[] k = { 67, 72, 76, 79, 84 }; for (int i = 0; i < 5; i++) o += Bar(t - i * .11f, Synth.Hz(k[i]), i == 4 ? .5f : .2f); return o * .28f + Iron(t - .44f, 523, .3f) * .3f; });
            // toy instruments: a toy piano, a tuba, claps
            Song.Voice toy = (t, hz, len) => Bar(t, hz, .22f), tuba = (t, hz, len) => (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2) + .25f * Synth.Sin(t, hz * 3)) * Mathf.Min(1, t * 50) * Mathf.Exp(-t * 4.2f), reed = (t, hz, len) => (Synth.Sin(t, hz) + .33f * Synth.Sin(t, hz * 3) + .15f * Synth.Sin(t, hz * 5)) * Mathf.Min(1, t * 30) * Mathf.Clamp01((len * .8f - t) * 12) * .6f;
            var m = new Song { bpm = 112, bars = 8, gain = .40f }; int[] root = { 36, 36, 41, 43, 36, 45, 41, 43 }; int[][] ch = { new[] { 60, 64, 67 }, new[] { 60, 64, 67 }, new[] { 60, 65, 69 }, new[] { 59, 62, 67 }, new[] { 60, 64, 67 }, new[] { 60, 64, 69 }, new[] { 60, 65, 69 }, new[] { 59, 65, 67 } };
            for (int q = 0; q < 8; q++) { float o = q * 4; m.Add(tuba, o, .8f, root[q], .38f, .2f); m.Add(tuba, o + 2, .8f, root[q] + 7, .30f, .2f); foreach (float w in new[] { 1f, 3f }) { for (int k = 0; k < 3; k++) m.Add(reed, o + w, .5f, ch[q][k], .055f, .1f); m.Add(Song.Clap, o + w, .2f, 60, .09f, .1f); } for (int i = 0; i < 8; i++) { if (i % 2 == 1) m.Add(Song.Shaker, o + i * .5f, .1f, 60, .10f, .1f); if ((i * 3 + q) % 8 < 5) m.Add(toy, o + i * .5f, .4f, ch[q][(i + q) % 3] + 12, i == 0 ? .16f : .10f, .3f); } }
            s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours
        static Color C(string h) => Gfx.Hex(h); static readonly Color Cream = C("#FFF8EA"), Plum = C("#2B2140"), Good = C("#2EB84F"), Bad = C("#E0303C"), Gold = C("#FFC800"), None = new(0, 0, 0, 0); static readonly Color[] FIELD = { C("#FF7A85"), C("#FFC53A"), C("#4DB5F5"), C("#2FC9A3"), C("#A98DFF"), C("#FFE3B8") }, INK = { C("#C4121F"), C("#1F4FE0"), C("#FFC800"), C("#2EB84F"), C("#FFA3D6") }, WARM = { C("#D4232F"), C("#FF8A2A"), C("#FFC800") }, COOL = { C("#1F4FE0"), C("#4DB5F5"), C("#7A3FE0") }, PAD = { C("#FF7A85"), C("#FFC800"), C("#4DB5F5"), C("#5BD37A") }; static readonly string[] WORD = { "RED", "BLUE", "YELLOW", "GREEN", "PINK" }, NAME = { "COLOURS", "SORTING", "SUMS", "MEMORY", "MELODY" }; static readonly int[] SIGN = { 0, 5, 1, 4 };
        // ------------------------------------------------------------------ places: the keys lie under the Skip tab, what is read stands above it
        float TabY => Hud.H * .62f; bool Low => Hud.H < 660; float A => Hud.Top + (Low ? 78 : 78 + BrainH + 4); float BrainH => Low ? 0 : 74 + Mathf.Max(0, Hud.H - 732) * .36f; float B => TabY - 34; float U => Mathf.Min(1.25f, (B - A) / 206); float CH => Mathf.Min(108, (B - A - 54) / 2); float KeyTop => TabY + 38; float KeyH => Mathf.Min(116 + Mathf.Max(0, Hud.H - 732) * .16f, Hud.H - KeyTop - 18); Vector2 Key(int k) => new(k == 0 ? 107 : 305, KeyTop + KeyH / 2); float AnsH => Mathf.Min(92 + Mathf.Max(0, Hud.H - 732) * .1f, (Hud.H - KeyTop - 30) / 2); Vector2 Ans(int k) => new(k % 2 == 0 ? 107 : 305, KeyTop + AnsH / 2 + k / 2 * (AnsH + 12));
        float GS => Mathf.Min(293, Hud.H - A - 20); float GX => 204 - GS / 2; float GY => A + Mathf.Max(6, (Hud.H - A - GS) * .36f); float GT => (GS - 10 * (R.size - 1)) / R.size; Vector2 Tile(int k) => new(GX + GT / 2 + k % R.size * (GT + 10), GY + GT / 2 + k / R.size * (GT + 10)); float PT => (GS - 14) / 2; Vector2 Pad(int k) => new(GX + PT / 2 + k % 2 * (PT + 14), GY + PT / 2 + k / 2 * (PT + 14));
        static bool In(Vector2 p, Vector2 c, float w, float h) => Mathf.Abs(p.x - c.x) <= w / 2 && Mathf.Abs(p.y - c.y) <= h / 2;
        /// <summary>What a thumb touches there: a key, an answer, a tile or a pad, a little larger than drawn; -1 nothing.</summary>
        int Under(Vector2 p) { switch (R.test) { case 0: case 1: for (int k = 0; k < 2; k++) if (In(p, Key(k), 198, KeyH + 28)) return k; return -1; case 2: for (int k = 0; k < 4; k++) if (In(p, Ans(k), 196, AnsH + 11)) return k; return -1; case 3: for (int k = 0; k < R.size * R.size; k++) if (In(p, Tile(k), GT + 9, GT + 9)) return k; return -1; case 4: for (int k = 0; k < 4; k++) if (In(p, Pad(k), PT + 13, PT + 13)) return k; return -1; default: return -1; } }
        Vector2 Place(int t, int k) => t < 2 ? Key(k) : t == 2 ? Ans(k) : t == 3 ? Tile(k) : Pad(k);

        // ------------------------------------------------------------------ what moves
        Material ground, low, mid, high; float sceneT, cardT, liftT, lift, mood, moodT, shown, multT, ruleT, openT, endT, wipe; int streak, badKey, goodKey; readonly float[] press = new float[16], glow = new float[4]; float encore; int encoreAt; readonly float[] bars = new float[5]; Color was, now; struct Bit { public Vector2 p, v; public float t, life, s; public Color c; } readonly List<Bit> bits = new(); Rng luck = new(3);
        protected override void Build() { ground = Page.Mat(2900, "GROUND"); low = Page.Mat(2910); mid = Page.Mat(2920, "BRAIN"); high = Page.Mat(2930); }
        void LookBegin() { said = ""; level = 0; bits.Clear(); luck = new Rng(3); sceneT = endT = lift = mood = moodT = 0; liftT = multT = ruleT = 9; cardT = 0; openT = 0; shown = R.score; streak = 0; badKey = goodKey = -1; encore = -1; encoreAt = -1; for (int i = 0; i < 16; i++) press[i] = 0; for (int i = 0; i < 4; i++) glow[i] = 0; for (int i = 0; i < 5; i++) bars[i] = -1; was = now = FIELD[Mathf.Clamp(R.test, 0, 5)]; wipe = 9; R.events.Clear(); Page.Eye(); }
        void Burst(Vector2 p, Color c, int n) { for (int i = 0; i < n && bits.Count < 80; i++) { float a = luck.F() * 6.283f; bits.Add(new Bit { p = p, v = new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * luck.R(90, 230) + Vector2.down * 60, life = luck.R(.4f, .75f), s = luck.R(7, 14), c = i % 3 == 0 ? Cream : c }); } }
        void Pressed(int t, int k) { press[k] = 1; var p = Place(t, k); if (R.shut > 0) { badKey = k; goodKey = -1; } else Burst(p + Vector2.down * 20, t == 4 ? PAD[k] : Gold, t < 3 ? 6 : 4); }
        string said = ""; void Say(string w, float x, float y, float size, Color c, Color e, float life = .8f) { Hud.Unsay(said); Hud.PopHud(said = w, x, y, size, c, e, life, 22); }
        void Heard()
        {
            foreach (var e in R.events) switch (e.e)
            {
                case BrainRules.Ev.Open: was = now; now = FIELD[e.k]; wipe = 0; openT = 0; Snd.Play((int)Sfx.Open, .5f, 1 + .06f * e.k); Snd.Duck(e.k == 4 ? .35f : 1, 1, .5f); badKey = goodKey = -1; encore = -1; break; case BrainRules.Ev.Item: cardT = 0; badKey = goodKey = -1; break;
                case BrainRules.Ev.Right: { streak++; liftT = 0; mood = 1; moodT = .9f; if (e.k < 4) Snd.Play((int)Sfx.Right, .5f, Snd.Step5((streak - 1) % 11)); if (e.k < 3) Say("+" + e.v, Low ? 300 : 360, Low ? Hud.Top + 36 : A - BrainH * .30f, Low ? 20 : 26, Cream, Plum); break; }
                case BrainRules.Ev.Wrong: streak = 0; mood = -1; moodT = 1.2f; badKey = e.v; Snd.Play((int)Sfx.Wrong, .55f); if (!Bridge.calm) Rig.Shake(.22f); goodKey = e.k switch { 0 => R.yes ? 1 : 0, 1 => (R.byColour ? R.warm : R.round) ? 0 : 1, 2 => System.Array.IndexOf(R.choice, R.ans), 4 => R.pos < R.seq.Count ? R.seq[R.pos] : -1, _ => -1 }; break;
                case BrainRules.Ev.Rule: ruleT = 0; Snd.Play((int)Sfx.Rule, .5f); break; case BrainRules.Ev.Up: multT = 0; Snd.Play((int)Sfx.Up, .5f, 1 + .1f * (e.k - 2)); Burst(new Vector2(366, Hud.Top + 34), Gold, 8); break; case BrainRules.Ev.Show: cardT = 0; badKey = goodKey = -1; encore = -1; if (R.test == 3) Snd.Play((int)Sfx.Tile, .5f, 1 + .05f * e.k); break; case BrainRules.Ev.Yours: if (R.test == 3) Snd.Play((int)Sfx.Hide, .4f); break;
                case BrainRules.Ev.Note: glow[e.k] = 1; if (e.v == 0) liftT = 0; Snd.Play((int)Sfx.Note, .7f, PITCH[e.k]); break; case BrainRules.Ev.Clean: if (R.test == 3) Snd.Play((int)Sfx.Clean, .5f); else if (e.k >= 5) { encore = 0; encoreAt = -1; } else Snd.Play((int)Sfx.Clean, .4f); Say("+" + e.v, Low ? 300 : 360, Low ? Hud.Top + 36 : A - BrainH * .30f, Low ? 20 : 28, Gold, Plum, 1); for (int i = 0; i < 3; i++) Burst(new Vector2(GX + GS * (i + .5f) / 3, GY + GS / 2), i == 1 ? Gold : Cream, 7); mood = 1; moodT = 1.2f; break;
                case BrainRules.Ev.Tick: Snd.Play((int)Sfx.Tick, .3f); break; case BrainRules.Ev.Close: was = now; now = FIELD[5]; wipe = 0; endT = 0; Snd.Duck(.6f, 1, .5f); Snd.Play((int)Sfx.Close, .5f); mood = 1; moodT = 9; break;
                case BrainRules.Ev.Bar: bars[e.k] = 0; Snd.Play((int)Sfx.Bar, .5f, Mathf.Pow(2, (e.k * 2) / 12f)); if (e.k == 4) Snd.Play((int)Sfx.End, .6f); break;
            }
            R.events.Clear();
        }
        static readonly float[] PITCH = { 1, 1.2599f, 1.4983f, 2 };
        void Lively(float dt)
        {
            sceneT += dt; cardT += dt; liftT += dt; multT += dt; ruleT += dt; openT += dt; endT += dt; wipe += dt; for (int i = 0; i < 16; i++) press[i] = Mathf.MoveTowards(press[i], 0, dt * 6); for (int i = 0; i < 4; i++) glow[i] = Mathf.MoveTowards(glow[i], 0, dt * 3.6f); for (int i = 0; i < 5; i++) if (bars[i] >= 0) bars[i] += dt; if ((moodT -= dt) <= 0) mood = Mathf.MoveTowards(mood, 0, dt * 5);
            shown = Mathf.MoveTowards(shown, R.score, Mathf.Max(60, (R.score - shown) * 9) * dt); float up = mood < -.5f ? -.35f : liftT < .55f ? Mathf.Sin(Mathf.Clamp01(liftT / .55f) * Mathf.PI) : R.phase == BrainRules.Phase.End ? .5f + .5f * Mathf.Sin(sceneT * 7) : .06f * Mathf.Sin(sceneT * 2.4f); lift = Mathf.Lerp(lift, up, Ease.K(22, dt));
            /* a long tune comes once more by itself, all pads along */
            if (encore >= 0) { encore += dt; int k = (int)((encore - .12f) / .10f); if (k != encoreAt && k >= 0) { encoreAt = k; int n = R.seq.Count - 1; if (k < n) { Snd.Play((int)Sfx.Note, .55f, PITCH[R.seq[k]] * 2, .01f); for (int i = 0; i < 4; i++) glow[i] = i == R.seq[k] ? 1 : .55f; } else encore = -1; } }
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; if ((b.t += dt) >= b.life) { bits.RemoveAt(i); continue; } b.v += Vector2.up * 500 * dt; b.p += b.v * dt; bits[i] = b; }
        }

        // ------------------------------------------------------------------ the picture
        void Card(float x, float y, float w, float h, Color c, float thick = 6, float sx = 1, float sy = 1, float a = 1) => Page.Put(low, x, y, w + 32, h + 32, c.A(a), 0, thick, 0, sx, sy);
        void Thing(float x, float y, float s, int sign, Color c, float turn = 0, float sx = 1, float sy = 1) => Page.Put(high, x, y, s, s, c, 1, sign, turn, sx, sy);
        void Button(int t, int k, float w, float h, Color c) { var p = Place(t, k); float d = press[k]; bool shut = R.shut > 0; if (shut && k == badKey) c = Bad; else if (shut && k == goodKey) c = Color.Lerp(Cream, Good, .75f); else if (shut) c = Color.Lerp(c, now, .35f); Card(p.x, p.y + 6 * d, w, h, c, 10 - 6 * d); }
        protected override void Draw()
        {
            Page.Eye(); int t = R.test; float bx = 206, by = Hud.Top + 80 + BrainH * .52f; Shader.SetGlobalVector("_BbView", new Vector4(Hud.H, sceneT, wipe < .7f ? Ease.S(wipe / .7f) * 900 : 9999, Hud.H * .62f)); Shader.SetGlobalVector("_BbFrom", new Vector4(bx, by, 0, 0)); Shader.SetGlobalColor("_BbA", was.linear); Shader.SetGlobalColor("_BbB", now.linear); Page.Ground(ground, Color.white);
            float blink = Mathf.Repeat(sceneT, 3.1f) < .12f ? 1 : 0; Shader.SetGlobalVector("_BbPose", new Vector4(lift, mood, blink, Mathf.Min(5, t))); bool end = R.phase == BrainRules.Phase.End; if (!Low) { float bh = BrainH * (end ? 1.25f : 1); Page.Put(low, bx, by + BrainH * .46f, bh * 1.5f, bh * .2f, Plum.A(.22f), 3); float sq = mood < -.5f ? .94f : 1 + .05f * Mathf.Sin(sceneT * 5); Page.Put(mid, bx, by + (end ? 6 : 0), bh * 1.9f, bh * 1.2f, Color.white, 2, 0, mood < -.5f ? Mathf.Sin(sceneT * 30) * 3 * Mathf.Max(0, moodT) : 0, 2 - sq, sq); }
            float y = Hud.Top + 32; int sc = Mathf.RoundToInt(shown); Hud.Text(sc.ToString(), 206, y, 38, Plum, None);
            for (int i = 0; i < 5; i++) Thing(26 + i * 20, y, i == t ? 21 : 15, 0, i < t ? Plum : i == t ? Gold : Color.Lerp(now, Cream, .6f)); { float z = 1 + .4f * Mathf.Exp(-multT * 6) * Mathf.Cos(multT * 16); Card(368, y - 1, 58 * z, 36 * z, R.Mult >= 4 ? Gold : Cream, 3); Hud.Text("×" + R.Mult, 368, y - 1, 21 * z, Plum, None); float f = R.Mult >= 4 ? 1 : (float)(R.meter / BrainRules.STEP % 1); Page.Put(high, 368, y + 24, 54, 7, Plum.A(.25f), 4); if (f > .02f) Page.Put(high, 341 + 27 * f, y + 24, 54 * f, 7, Plum, 4); }
            if (!end) { float f = Mathf.Clamp01((float)(R.left / R.secs)); Page.Put(low, 206, Hud.Top + 71, 380, 9, Plum.A(.22f), 4); Page.Put(low, 16 + 190 * f, Hud.Top + 71, 380 * f + .1f, 9, R.left < 3 && Mathf.Repeat(sceneT * 3, 1) < .4f ? Cream : Plum, 4); }
            if (R.phase == BrainRules.Phase.Open) { float k = Ease.Back(Mathf.Clamp01((openT - .25f) * 3.4f)) * (1 - Ease.In((openT - 1.35f) * 5)); if (k > .01f && t < 5) Hud.Text(NAME[t], 206, Hud.H * .5f, 52 * k, Cream, Plum); }
            else if (end) End(); else switch (t) { case 0: Clash(); break; case 1: Sorting(); break; case 2: Sums(); break; case 3: Grid(); break; default: Tune(); break; }
            foreach (var b in bits) { float k = b.t / b.life; Page.Put(high, b.p.x, b.p.y, b.s * (1 - k * .6f), b.s * (1 - k * .6f), b.c, 4); } if (!Bot && !Hud.quiet && !Over && R.phase == BrainRules.Phase.Play) Show();
        }
        float In0 => Ease.Back(Mathf.Clamp01(cardT * 5.5f)); float Shut => R.shut > 0 ? Ease.S((float)(BrainRules.SHUT - R.shut) * 6) : 0;
        void Clash()
        {
            float h = CH, u = Mathf.Min(1.16f, h / 84), y1 = A + 4 + h / 2, y2 = B - 8 - h / 2, k = In0, g = Shut; Card(206, y1, 344, h, Color.Lerp(Cream, now, .45f * g), 5, 1, k); Hud.Text(WORD[R.word], 206, y1 - 2, 44 * u * k, Plum, None); Hud.Text("SAME COLOUR?", 206, (y1 + y2) / 2 + 3, Mathf.Min(20, 21 * u), Plum, None);
            if (R.patch) Card(206, y2, 344, h, Color.Lerp(INK[R.ink], now, .3f * g), 5, 1, k); else { Card(206, y2, 344, h, Color.Lerp(Cream, now, .45f * g), 5, 1, k); Hud.Text(WORD[R.text], 206, y2 - 2, 46 * u * k, INK[R.ink], Plum); }
            for (int i = 0; i < 2; i++) { Button(0, i, 182, KeyH, Cream); var p = Key(i) + new Vector2(0, 6 * press[i]); Thing(p.x, p.y - 12, Mathf.Min(58, KeyH * .52f), i == 0 ? 3 : 2, Plum); Hud.Text(i == 0 ? "NO" : "YES", p.x, p.y + KeyH * .33f, 19, Plum, None); }
        }
        void Sorting()
        {
            float u = U, k = In0, y = (A + B) / 2, d = 126 * u; Thing(206, y, d, 0, Color.Lerp(Cream, now, .5f * Shut)); var c = (R.warm ? WARM : COOL)[R.shade]; Thing(206, y, d * .62f * k, R.round ? 0 : 1, c);
            float f = Mathf.Clamp01(ruleT / .36f), w = Mathf.Abs(Mathf.Cos(f * Mathf.PI)); bool byC = f < .5f ? R.oldRule : R.byColour; for (int i = 0; i < 2; i++) { var p = Key(i) + new Vector2(0, 6 * press[i]); if (f < 1) Card(p.x, p.y, 182, KeyH, Cream, 10, Mathf.Max(.05f, w)); else Button(1, i, 182, KeyH, Cream); float s = Mathf.Min(66, KeyH * .56f); if (byC) { Thing(p.x, p.y - 12, s, i == 0 ? 6 : 7, i == 0 ? WARM[1] : COOL[0], 0, w); if (w > .7f) Hud.Text(i == 0 ? "WARM" : "COOL", p.x, p.y + KeyH * .33f, 19, Plum, None); } else { Thing(p.x, p.y - 12, s, i == 0 ? 0 : 1, Color.Lerp(Cream, Plum, .28f), 0, w); if (w > .7f) Hud.Text(i == 0 ? "ROUND" : "SQUARE", p.x, p.y + KeyH * .33f, 19, Plum, None); } }
        }
        void Sums()
        {
            float u = U, k = In0, y = (A + B) / 2, h = 122 * u; Card(206, y, 330, h, Color.Lerp(Cream, now, .45f * Shut), 6, 1, k); string q = R.x + " " + (R.sign == 'x' ? '×' : R.sign == '/' ? '÷' : R.sign) + " " + R.y; Hud.Text(q, 206, y - 2, 56 * u * k, Plum, None); for (int i = 0; i < 4; i++) { Button(2, i, 182, AnsH, Cream); var p = Ans(i); Hud.Text(R.choice[i].ToString(), p.x, p.y - 4 + 6 * press[i], 44 * AnsH / 92, R.shut > 0 && i == badKey ? Cream : Plum, None); }
        }
        void Grid()
        {
            bool show = !R.open && R.Shown, done = !R.open && !show; for (int i = 0; i < R.size * R.size; i++) { var p = Tile(i); bool lit = R.lit.Contains(i), found = R.found.Contains(i), miss = i == R.miss; float a = Mathf.Clamp01((cardT - .02f * (i % 5)) * 6), fl = show ? Mathf.Clamp01((cardT - .22f) * 6) : R.open ? 1 - Mathf.Clamp01((float)(R.age - BrainRules.BLIND) * 6) : 1; bool on = found || lit && (show ? fl > .5f : done || fl > .5f && R.found.Count == 0); float sx = lit && !found && R.miss < 0 && R.found.Count == 0 && fl is > 0 and < 1 ? Mathf.Max(.06f, Mathf.Abs(fl * 2 - 1)) : 1; float d = press[i]; Card(p.x, p.y + 4 * d, GT, GT, miss ? Bad : on ? Gold : Cream, on ? 3 : 8 - 4 * d, sx * a, a); if (miss) Thing(p.x, p.y, GT * .5f, 3, Cream); else if (on) Thing(p.x, p.y - 1, GT * .52f, found ? 2 : 4, found ? Plum : Cream, 0, sx); }
        }
        void Tune()
        {
            for (int i = 0; i < 4; i++) { var p = Pad(i); float g = glow[i], a = Mathf.Clamp01((cardT + openT - 1.4f) * 5), z = 1 + .05f * g; bool bad = i == badKey && R.miss < 0 && badKey >= 0 && mood < 0; Card(p.x, p.y + 4 * press[i], PT * z, PT * z, bad ? Bad : Color.Lerp(Color.Lerp(PAD[i], now, R.open || R.phase != BrainRules.Phase.Play ? 0 : .42f), Color.white, g * .72f), 10 - 5 * press[i], a, a); Thing(p.x, p.y - 2, 60 * z * PT / 140, bad ? 3 : SIGN[i], g > .4f ? PAD[i] : Cream); if (goodKey == i && mood < 0) Thing(p.x, p.y - 2, PT * .84f, 9, Good); }
            int n = Mathf.Min(12, R.seq.Count); for (int i = 0; i < n; i++) Thing(206 + (i - (n - 1) / 2f) * 20, GY - 16, 14, 0, i < R.pos ? Plum : Color.Lerp(now, Cream, .7f));
        }
        void End()
        {
            int best = 0; for (int i = 1; i < 5; i++) if (R.part[i] > R.part[best]) best = i; float top = Mathf.Max(1, R.part[best]), foot = Mathf.Min(Hud.H - 90, A + 420), full = foot - A - 90; for (int i = 0; i < 5; i++) { float x = 44 + i * 69, k = bars[i] < 0 ? 0 : Ease.Back(Mathf.Clamp01(bars[i] * 3)); Card(x, foot + 34, 56, 44, FIELD[i], 4); Thing(x, foot + 33, 32, i switch { 0 => 10, 1 => 1, 2 => 11, 3 => 4, _ => 12 }, Cream); if (k <= 0) continue; float h = Mathf.Max(14, full * R.part[i] / top * k); Card(x, foot - h / 2, 50, h, FIELD[i], 0); Hud.Text(Mathf.RoundToInt(R.part[i] * Mathf.Clamp01(k)).ToString(), x, foot - h - 16, Mathf.Min(21, 66 / Hud.Width(R.part[i].ToString(), 1)), Plum, None); if (i == best && bars[4] > .45f && R.score > 0) { float c = Ease.Elastic((bars[4] - .45f) * 1.4f); Thing(x, foot - h - 48, 40 * c, 8, Gold); } }
        }
        /// <summary>The hand: in every test until its first right answer.</summary>
        void Show()
        {
            int t = R.test, k = Right; if (k < 0) return; float a = (float)R.age; if (t == 0 && R.patch && !(taught[0] && taught[5])) { /* the colour falls out of the word: does it fit? */ float y1 = A + 4 + CH / 2, y2 = B - 8 - CH / 2, q = Mathf.Repeat(a, 1.7f), f = Mathf.Clamp01((q - .15f) / .4f); if (q > .15f && q < 1.4f) { float y = Mathf.Lerp(y1 + 26, y2 - 12, Ease.In(f)), x = 86; if (f >= 1) { float z = (q - .55f) / .85f; if (R.yes) { if (z < .5f) Page.Put(high, x, y, 40 + 90 * z, 40 + 90 * z, Cream.A(1 - z * 2), 5); y = -99; } else { x -= 70 * z; y -= 190 * z * (1 - z) - 60 * z * z; } } if (y > 0) Thing(x, y, 34, 13, INK[R.word]); } }
            bool need = t == 0 ? !taught[R.yes ? 0 : 5] && a > (R.yes ? .8f : 1.2f) : t == 1 && R.since == 1 && R.item > 1 ? !taught[6] && a > 1.5f : !taught[t] && a > (t < 3 ? 1.1f : .7f); if (need) { var p = Place(t, k); Teach.Tap(p + new Vector2(p.x > 206 ? -26 : 24, 14)); }
        }
    }
}
