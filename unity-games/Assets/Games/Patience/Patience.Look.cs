using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Patience looks and sounds like: a train compartment, a table of green leather under the window, ivory cards with wine-red backs. The land passes by; with every pass through the pack the day grows older.</summary>
    public sealed partial class Patience
    {
        // ------------------------------------------------------------------ sounds
        /// <summary>1 a card is lifted. 2 it is put down. 3 that does not go. 4 a card from the pack. 5 a covered card turns. 6 a gold back turns. 7 a card comes home, a note higher each. 8 the pack is turned over, a ticket is punched. 9 a move is taken back. 10 the last covered card is open. 11 the bell. 12 won. 13 the end. 14 the cards are dealt.</summary>
        enum Sfx { Lift = 1, Down, No, Draw, Turn, Gold, Home, Punch, Undo, Open, Bell, Win, End, Deal }
        protected override void DefineSounds(Synth s)
        {
            float Pad_(float t, float hz) => t < 0 ? 0 : Synth.Slide(t, hz * 1.5f, hz, 60) * Mathf.Exp(-t * 40) * Mathf.Min(1, t * 900); float a1 = 0; float Paper(float t, float d) { float n = Synth.Noise(); a1 += (n - a1) * .35f; return t < 0 || t > d ? 0 : (n - a1) * Mathf.Sin(t / d * Mathf.PI) * .5f; }
            float Key(float t, float midi, float d) { if (t < 0) return 0; float hz = Synth.Hz(midi); return (Synth.Sin(t, hz) + .34f * Synth.Sin(t, hz * 2.002f) * Mathf.Exp(-t * 4) + .14f * Synth.Sin(t, hz * 3.006f) * Mathf.Exp(-t * 9)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 500); } float Brass(float t, float hz, float d) => Synth.Bell(t, hz, 2.76f, 1.3f, d);
            s.Sfx((int)Sfx.Lift, .09f, t => Paper(t, .07f) * .5f); s.Sfx((int)Sfx.Down, .16f, t => Paper(t, .03f) * .6f + Pad_(t - .008f, 170) * .7f); s.Sfx((int)Sfx.No, .2f, t => (Pad_(t, 150) + Pad_(t - .07f, 140)) * .5f); s.Sfx((int)Sfx.Draw, .22f, t => Paper(t, .10f) * .7f + Pad_(t - .09f, 190) * .6f); s.Sfx((int)Sfx.Turn, .26f, t => Paper(t, .12f) * .7f + Pad_(t - .11f, 210) * .5f + Key(t - .11f, 74, .10f) * .14f);
            s.Sfx((int)Sfx.Gold, 1.1f, t => { float o = Paper(t, .12f) * .6f; int[] k = { 74, 79, 83, 86 }; for (int i = 0; i < 4; i++) o += Key(t - .1f - i * .07f, k[i], .4f) * .24f; return o; }); s.Sfx((int)Sfx.Home, .7f, t => Paper(t, .03f) * .4f + Pad_(t - .005f, 190) * .4f + Key(t - .01f, 60, .28f) * .42f);
            s.Sfx((int)Sfx.Punch, .8f, t => { float o = 0; for (int i = 0; i < 7; i++) o += Paper(t - i * .035f, .06f) * .4f; return o + (Synth.Noise() * .5f * Mathf.Exp(-Mathf.Max(0, t - .36f) * 260) * (t > .36f ? 1 : 0)) + (t > .36f ? Brass(t - .36f, 1500, .08f) * .4f : 0) + Pad_(t - .36f, 240) * .6f; }); s.Sfx((int)Sfx.Undo, .24f, t => Paper(t, .16f) * .7f + Pad_(t - .13f, 160) * .4f);
            s.Sfx((int)Sfx.Open, 1.2f, t => { float o = 0; int[] k = { 55, 62, 67, 71 }; for (int i = 0; i < 4; i++) o += Key(t - i * .05f, k[i], .8f); return o * .24f; }); s.Sfx((int)Sfx.Bell, 1.4f, t => Brass(t, 1318, .5f) * .4f + Pad_(t, 300) * .3f);
            s.Sfx((int)Sfx.Win, 3.6f, t => { float o = 0; int[][] k = { new[] { 55, 62, 67, 71 }, new[] { 60, 64, 67, 72 }, new[] { 62, 66, 69, 74 }, new[] { 55, 67, 71, 79 } }; for (int i = 0; i < 4; i++) foreach (int m_ in k[i]) o += Key(t - i * .34f, m_, i == 3 ? 1.1f : .4f); float w = t - 1.5f, wh = w is > 0 and < 1.3f ? (Synth.Sin(t, 740) + Synth.Sin(t, 932) + .7f * Synth.Sin(t, 1108)) * Mathf.Min(1, w * 9) * Mathf.Clamp01((w < .25f ? .25f - w : w > .4f ? 1.3f - w : 0) * 9) * .06f : 0; return o * .15f + wh; });
            s.Sfx((int)Sfx.End, 1.8f, t => { float o = 0; int[] k = { 67, 64, 60, 55 }; for (int i = 0; i < 4; i++) o += Key(t - i * .2f, k[i], .5f); return o * .3f; }); s.Sfx((int)Sfx.Deal, 1.15f, t => { float o = 0; for (int i = 0; i < 26; i++) o += Paper(t - i * .038f, .035f) * .5f + Pad_(t - i * .038f - .02f, 170 + 12 * (i % 5)) * .18f; return o; });
            // brushes, an upright bass, a soft piano, 96 beats, G major with a swing; the rails under it
            Song.Voice piano = (t, hz, len) => (Synth.Sin(t, hz) + .34f * Synth.Sin(t, hz * 2.002f) * Mathf.Exp(-t * 4) + .14f * Synth.Sin(t, hz * 3.006f) * Mathf.Exp(-t * 9)) * Mathf.Exp(-t * 2.3f) * Mathf.Min(1, t * 400) * Mathf.Clamp01((len + .5f - t) * 5); float br = 0; Song.Voice brush = (t, hz, len) => { float n = Synth.Noise(); br += (n - br) * .4f; return (n - br) * Mathf.Min(1, t * 26) * Mathf.Exp(-t * 11) * .5f; }; Song.Voice rail = (t, hz, len) => Synth.Slide(t, hz * 1.4f, hz, 50) * Mathf.Exp(-t * 26) * Mathf.Min(1, t * 500);
            var m = new Song { bpm = 96, bars = 8, gain = .42f }; int[] root = { 43, 40, 45, 38, 47, 40, 45, 38 }; int[][] ch = { new[] { 59, 62, 66 }, new[] { 59, 62, 67 }, new[] { 60, 64, 67 }, new[] { 60, 66, 69 }, new[] { 59, 62, 66 }, new[] { 56, 62, 65 }, new[] { 60, 64, 67 }, new[] { 60, 66, 71 } };
            for (int q = 0; q < 8; q++) { float o = q * 4; int next = root[(q + 1) % 8]; m.Add(Song.Bass, o, .9f, root[q], .22f, .3f); m.Add(Song.Bass, o + 1, .9f, root[q] + 7, .17f, .3f); m.Add(Song.Bass, o + 2, .9f, root[q] + 12, .17f, .3f); m.Add(Song.Bass, o + 3, .9f, next + (next > root[q] ? -1 : 1), .17f, .3f); foreach (int n in ch[q]) { m.Add(piano, o + .02f, .7f, n, .055f, .6f); m.Add(piano, o + 2.66f, .4f, n, .045f, .6f); } for (int i = 0; i < 4; i++) { m.Add(brush, o + i, .3f, 60, i % 2 == 1 ? .16f : .09f); m.Add(brush, o + i + .66f, .2f, 60, .06f); } m.Add(rail, o + 1.5f, .2f, 45, .10f); m.Add(rail, o + 1.75f, .2f, 42, .08f); m.Add(rail, o + 3.5f, .2f, 45, .10f); m.Add(rail, o + 3.75f, .2f, 42, .08f); }
            (float, float, int)[] tune = { (0, .66f, 74), (.66f, .34f, 76), (1, 1.4f, 78), (2.66f, .34f, 76), (3, 1, 74), (4.66f, .34f, 71), (5, .66f, 74), (5.66f, 1.3f, 67), (8, .66f, 72), (8.66f, .34f, 74), (9, 1.4f, 76), (10.66f, .34f, 79), (11, 1, 76), (12.66f, .34f, 74), (13, 1.8f, 69), (16, .66f, 74), (16.66f, .34f, 78), (17, 1.4f, 81), (18.66f, .34f, 79), (19, 1, 78), (20, .66f, 77), (20.66f, .34f, 76), (21, 1.6f, 74), (24, 1, 72), (25, .66f, 71), (25.66f, .34f, 69), (26, 1.4f, 67), (28.66f, .34f, 66), (29, 2.2f, 67) }; foreach (var (w, l, n) in tune) m.Add(piano, w, l, n, .13f, .6f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours and places
        static Color C(string h) => Gfx.Hex(h); static readonly Color White = Color.white, Ivory = C("#FFFAF0"), Brown = C("#2E1A10"), Brass = C("#C9A04E"), Night = C("#0F2A2B");
        float Tab0 => Hud.H * .62f - 30; float Tab1 => Hud.H * .62f + 30; const float WIN = 112; float Y0 => WIN + (Hud.H > 800 ? 16 : 7);
        float CH => Mathf.Min(66, (Hud.H - Tab1 - 16 - 46) / 2); float CW => CH * .712f; const float SX = 379; float StepX => 49.2f; float ColX(int c) => 28 + StepX * c;
        float Low0 => Hud.H > 800 ? Tab1 + 26 : Hud.H > 700 ? Tab1 + 30 : Tab1 + 5; Vector2 DrawnAt => new(SX, Low0 + CH / 2); Vector2 PackAt => new(SX, Low0 + CH * 1.5f + (Hud.H > 700 ? 9 : 4)); Rect UndoKey { get { float y = Low0 + CH * 2 + (Hud.H > 700 ? 16 : 7), h = Mathf.Min(58, Hud.H - 4 - y); return new Rect(SX - 29, y, 58, h); } }
        float HomeStep => Mathf.Min(CH + 5, (Tab0 - 8 - Y0 - CH) / 3); bool Near(Vector2 c, Vector2 p) => Mathf.Abs(p.x - c.x) < CW / 2 + 9 && Mathf.Abs(p.y - c.y) < CH / 2 + 4;
        /// <summary>Where the middle of a card lies, by its pile and its number in it.</summary>
        Vector2 Place(int pile, int i)
        {
            if (pile < 4) return new Vector2(SX, Y0 + CH / 2 + pile * HomeStep); if (pile == PatienceRules.WASTE) return DrawnAt; if (pile == PatienceRules.STOCK) return PackAt + new Vector2(0, -.12f * i); var q = R.p[pile]; int cov = 0; while (cov < q.Count && !R.up[q[cov]]) cov++;
            float open = Mathf.Min(40, (Hud.H - 8 - Y0 - CH - cov * 10) / Mathf.Max(1, q.Count - cov - 1)); return new Vector2(ColX(pile - 4), Y0 + CH / 2 + Mathf.Min(i, cov) * 10 + Mathf.Max(0, i - cov) * open);
        }
        (int, int) Under(Vector2 p)
        {
            for (int k = 0; k < 4; k++) if (Near(Place(k, 0), p) && Mathf.Abs(p.y - Place(k, 0).y) < HomeStep / 2 + 2) return (k, R.p[k].Count - 1); if (Near(DrawnAt, p)) return (PatienceRules.WASTE, R.p[PatienceRules.WASTE].Count - 1);
            int c = Mathf.RoundToInt((p.x - 28) / StepX); if (c is < 0 or > 6 || p.x > SX - CW / 2 - 8) return (-1, -1); var q = R.p[4 + c]; if (q.Count == 0) return (-1, -1); int best = -1; for (int i = 0; i < q.Count; i++) if (p.y >= Place(4 + c, i).y - CH / 2 - (R.up[q[i]] && (i == 0 || !R.up[q[i - 1]]) ? 7 : 0)) best = i; if (best < 0 || p.y > Place(4 + c, q.Count - 1).y + CH / 2 + 12) return (-1, -1); return (4 + c, best);
        }

        // ------------------------------------------------------------------ what moves
        readonly Vector2[] pos = new Vector2[52], vel = new Vector2[52]; readonly float[] flip = new float[52], shake = new float[52], wait = new float[52], turn = new float[52]; float sceneT, dealT, endT, nodT, day, punchT, ringT, shown; int heard; int nodC = -1; Material ground, low, mid, high, top; struct Bit { public Vector2 p, v; public float t; } readonly List<Bit> bits = new();
        static readonly int G_U = Shader.PropertyToID("_PtU"), G_B = Shader.PropertyToID("_PtB"); readonly Vector4[] gu = new Vector4[13], gb = new Vector4[13];
        protected override void Build()
        {
            ground = Page.Mat(2900, "GROUND"); low = Page.Mat(2910); mid = Page.Mat(2920); high = Page.Mat(2930); top = Page.Mat(2940); const string ranks = "A23456789XJQK"; for (int i = 0; i < 13; i++) foreach (var g in Gfx.art.glyphs) if (g.c == ranks[i]) { gu[i] = g.uv; gb[i] = g.box; } Shader.SetGlobalTexture("_PtFont", Gfx.art.font);
        }
        void LookBegin()
        {
            bits.Clear(); sceneT = preview ? 20 : dice.Next(400); endT = 0; dealT = preview ? 9 : 0; nodT = punchT = ringT = 9; nodC = -1; day = R.pass - 1; shown = heard = R.score; int order = 0; for (int i = 0; i < 52; i++) { shake[i] = wait[i] = turn[i] = 0; vel[i] = Vector2.zero; flip[i] = R.up[i] ? 1 : 0; }
            for (int k = 0; k < 13; k++) for (int i = 0; i < R.p[k].Count; i++) pos[R.p[k][i]] = Place(k, i); if (!preview) { for (int row = 0; row < 7; row++) for (int k = row; k < 7; k++) { int c = R.p[4 + k][row]; pos[c] = PackAt; wait[c] = .06f + .034f * order++; flip[c] = 0; } Snd.Play((int)Sfx.Deal, .5f); } Page.Eye();
        }
        void Heard()
        {
            int rose = R.score - heard; heard = R.score; /* an undone move that is made again brings nothing */
            foreach (var e in R.events) switch (e.e)
            {
                case PatienceRules.Ev.Move: if (e.b < 4) Homes(e.b, .55f); else Snd.Play((int)Sfx.Down, .5f, .95f + .1f * (float)dice.NextDouble()); break; case PatienceRules.Ev.Turn: if (e.n == 1 && rose >= 30) { rose -= 30; Snd.Play((int)Sfx.Gold, .55f); var c = Place(e.a, R.p[e.a].Count - 1); for (int i = 0; i < 14; i++) { float a = (float)dice.NextDouble() * 6.283f, v = 50 + 110 * (float)dice.NextDouble(); bits.Add(new Bit { p = c, v = new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * v }); } Hud.PopHud("+30", Mathf.Clamp(c.x, 34, 320), c.y + CH * .95f, 24, C("#FFD978"), Brown, 1, 14); } else Snd.Play((int)Sfx.Turn, .45f); break;
                case PatienceRules.Ev.Row: if (rose >= e.n) { var c = Place(e.a, Mathf.Max(0, R.p[e.a].Count - 1)); Hud.PopHud("+" + e.n, e.a < 4 ? SX - 48 : c.x, e.a < 4 ? c.y : c.y + CH * .5f + 22, 22, C("#FFD978"), Brown, .9f, 14); } break; case PatienceRules.Ev.Draw: Snd.Play((int)Sfx.Draw, .5f); break; case PatienceRules.Ev.Again: Snd.Play((int)Sfx.Punch, .55f); punchT = 0; break; case PatienceRules.Ev.Undo: Snd.Play((int)Sfx.Undo, .45f); break; case PatienceRules.Ev.Open: Snd.Play((int)Sfx.Open, .6f); break; case PatienceRules.Ev.Home: Homes(e.b, .4f); break; case PatienceRules.Ev.Bell: Snd.Play((int)Sfx.Bell, .6f); ringT = 0; break;
                case PatienceRules.Ev.Win: Snd.Play((int)Sfx.Win, .8f); Hud.PopHud("+" + (e.a + e.n), 180, Hud.H * .40f, 54, C("#FFD978"), Brown, 3, 26); if (e.b > 0) Hud.PopHud("+" + e.b, SX - 78, PackAt.y + CH / 2 - 4, 34, C("#FFD978"), Brown, 3, 12); break;
            }
            R.events.Clear();
        }
        void Homes(int suit, float vol) { int r = R.p[suit].Count - 2; int[] sc = { 0, 2, 4, 5, 7, 9, 11 }; Snd.Play((int)Sfx.Home, vol, Mathf.Pow(2, (sc[r % 7] + 12 * (r / 7) + new[] { 0, 2, 4, 7 }[suit] - 5) / 12f)); }
        void Lively(float dt)
        {
            if (!Bridge.calm) sceneT += dt; dealT += dt; nodT += dt; punchT += dt; ringT += dt; if (R.over) endT += dt; day = Mathf.MoveTowards(day, R.pass - 1, dt * .5f); shown = Mathf.MoveTowards(shown, R.score, Mathf.Max(60, (R.score - shown) * 7) * dt);
            if (still > 8 && !R.homing && !R.over && !Bot) { still = 4; nodT = 0; var m = R.Best(); nodC = m.from >= 0 ? R.p[m.from][m.i] : R.CanDraw ? 99 : -1; }
            for (int k = 0; k < 13; k++) for (int i = 0; i < R.p[k].Count; i++)
            {
                int c = R.p[k][i]; shake[c] = Mathf.MoveTowards(shake[c], 0, dt * 4); if (R.won) { float go = .35f + .055f * ((12 - i) * 4 + k); flip[c] = 1; if (endT < go) continue; if (wait[c] >= 0) { wait[c] = -1; vel[c] = new Vector2(-60 - 230 * (float)dice.NextDouble(), -260 * (float)dice.NextDouble()); } vel[c].y += 1100 * dt; pos[c] += vel[c] * dt; float floor = Hud.H - CH * .5f; if (pos[c].y > floor && vel[c].y > 0) { pos[c].y = floor; vel[c].y *= -.78f; } continue; }
                if (wait[c] > 0) { wait[c] = Mathf.Max(0, wait[c] - dt); continue; } bool held = k == grab && i >= grabI; Vector2 to = held && pulled ? now + grabOff + new Vector2(0, (i - grabI) * 30 - 6) : Place(k, i); pos[c] = Vector2.Lerp(pos[c], to, held ? Ease.K(40, dt) : Ease.K(R.homing ? 13 : 17, dt)); if (!held && (pos[c] - to).sqrMagnitude < .05f) pos[c] = to; flip[c] = Mathf.MoveTowards(flip[c], R.up[c] ? 1 : 0, dt / .2f);
            }
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.t += dt; b.v *= Mathf.Exp(-dt * 3); b.p += b.v * dt; if (b.t > .8f) bits.RemoveAt(i); else bits[i] = b; }
        }
        void Ended() { Snd.Duck(.4f, 1, .6f); if (!R.won) Snd.Play((int)Sfx.End, .7f); }

        // ------------------------------------------------------------------ the picture
        /// <summary>A card: which one, how bright its rim is, and whether one sees its face (0), its back (1) or a gold back (2).</summary>
        void Card(Material m, int c, Vector2 p, float air, float glow = 0) { float f = flip[c], sx = Mathf.Max(.04f, Mathf.Abs(Mathf.Cos(f * Mathf.PI))); Page.Put(m, p.x + 2 + air * 5, p.y + 3 + air * 8, CW + 18, CH + 18, Night.A(.42f), 3, 0, 0, sx); Page.Put(m, p.x, p.y, CW + 16, CH + 16, new Color(c, glow, 0, 1), 0, f > .5f ? 0 : R.gold[c] ? 2 : 1, 0, sx * (1 + .05f * air), 1 + .05f * air); }
        protected override void Draw()
        {
            Page.Eye(); Shader.SetGlobalVectorArray(G_U, gu); Shader.SetGlobalVectorArray(G_B, gb); Shader.SetGlobalVector("_PtView", new Vector4(Hud.H, sceneT, WIN, day)); Shader.SetGlobalVector("_PtCard", new Vector4(CW, CH, 0, 0)); Page.Ground(ground, White);
            for (int k = 0; k < 11; k++) if (R.p[k].Count < 2 || k < 4) { var p = Place(k, 0); if (k >= 4) p.y = Y0 + CH / 2; Page.Put(low, p.x, p.y, CW + 16, CH + 16, White, 2, k < 4 ? k : -1); } Page.Put(low, DrawnAt.x, DrawnAt.y, CW + 16, CH + 16, White, 2, -1); Page.Put(low, PackAt.x, PackAt.y, CW + 16, CH + 16, White, 2, -1);
            for (int layer = 0; layer < 2; layer++) for (int k = 0; k < 13; k++)
            {
                int n = R.p[k].Count; for (int i = 0; i < n; i++)
                {
                    int c = R.p[k][i]; var home = Place(k, i); bool held = k == grab && i >= grabI, fly = held || wait[c] < 0 || (pos[c] - home).sqrMagnitude > 9; if (fly != (layer == 1)) continue; if (!fly && (k < 4 || k >= 11) && i < n - 3) continue; if (wait[c] > 0) continue; var p = pos[c]; p.x += 4 * shake[c] * Mathf.Sin(shake[c] * 25); if (nodC == c && nodT < .6f) p.y -= 6 * Mathf.Abs(Mathf.Sin(nodT * 10.5f)) * (1 - nodT / .6f); if (k == PatienceRules.STOCK && nodC == 99 && nodT < .6f) p.y -= 6 * Mathf.Abs(Mathf.Sin(nodT * 10.5f)) * (1 - nodT / .6f); if (pressed != 0 && k == PatienceRules.STOCK) p.y += 2;
                    Card(layer == 0 ? mid : high, c, p, held && pulled ? 1 : held ? .4f : fly && wait[c] >= 0 ? .4f : 0, held ? 1 : 0);
                }
            }
            /* the pack's tickets, one for each pass; the turned pack; the bell */
            { bool empty = R.p[PatienceRules.STOCK].Count == 0; if (empty && !R.over) Page.Put(mid, PackAt.x, PackAt.y, 60, 60, new Color(1, 1, 1, R.CanBell ? 1 : .9f), R.CanBell ? 5 : 8, R.dead ? 1 - (float)R.Ends : pressed != 0 && R.CanBell ? holdT / .6f : 0, ringT < .8f ? 12 * Mathf.Sin(ringT * 30) * (1 - ringT / .8f) : 0); for (int i = 0; i < 3; i++) { bool left = i >= R.pass - 1; float pop = i == R.pass - 2 && punchT < .5f ? 1 + .5f * Mathf.Sin(punchT / .5f * Mathf.PI) : 1; Page.Put(high, PackAt.x - 14 + 14 * i, PackAt.y + CH / 2 - 1, 20, 20, White, 4, left ? 1 : 0, 0, pop, pop); } }
            { bool u = R.CanUndo; var r = UndoKey; float Beat = R.dead && !R.over ? 1 + .09f * Mathf.Sin(sceneT * 9) : 1; Page.Put(mid, r.center.x, r.center.y, 64, 64, White.A(u ? 1 : .45f), 6, u ? 1 : 0, 0, r.height / 58 * Beat, r.height / 58 * Beat); }
            foreach (var b in bits) Page.Put(top, b.p.x, b.p.y, 14, 14, C("#FFD978").A(1 - b.t / .8f), 7);
            Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, WIN - 18, 30, Ivory, Brown);
            if (Bot || Over || Hud.quiet || dealT < 1.4f || R.over || R.homing || grab >= 0) return; if (R.dead) { if (R.CanUndo) Teach.Tap(UndoKey.center + new Vector2(-4, 4)); return; } if (!moved && hint.from >= 0) { var p = Place(hint.from, hint.i); Teach.Tap(new Vector2(p.x + 4, p.y - CH * .16f)); } else if (!drew && hint.from < 0 && R.CanDraw) Teach.Tap(PackAt + new Vector2(-4, 4)); else if (!rang && R.CanBell && hint.from < 0) Teach.Hold(PackAt + new Vector2(-4, 4), .7f);
        }
    }
}
