using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>What Block Drop looks and sounds like: a small plaster terrace from above, cubes of coloured plaster, hatches that open, the light of one day.</summary>
    public sealed partial class BlockDrop
    {
        // ------------------------------------------------------------------ sounds
        /// <summary>1 a piece is lifted. 2 it lies. 3 a hatch opens. 4 a line sinks. 5 back to its pad. 6 does not fit. 7 three new pieces. 8 the board is empty. 9 the golden hour. 10 no room. 11 the day is done.</summary>
        enum Sfx { Lift = 1, Lie, Hatch, Sink, Back, No, Deal, Empty, Gold, Lost, Day }
        protected override void DefineSounds(Synth s)
        {
            float Stone(float t, float hz) => t < 0 ? 0 : (Synth.Slide(t, hz * 1.4f, hz, 60) + .5f * Synth.Sin(t, hz * 2.7f) * Mathf.Exp(-t * 60) + Synth.Noise() * .45f * Mathf.Exp(-t * 90)) * Mathf.Exp(-t * 30) * Mathf.Min(1, t * 1500); float Wood(float t, float hz) => t < 0 ? 0 : (Synth.Sin(t, hz) + .4f * Synth.Sin(t, hz * 2.9f) * Mathf.Exp(-t * 40)) * Mathf.Exp(-t * 26) * Mathf.Min(1, t * 1200); float Bar(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .25f * Synth.Sin(t, hz * 3.93f) * Mathf.Exp(-t * 22)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 700);
            s.Sfx((int)Sfx.Lift, .12f, t => Stone(t, 300) * .3f); s.Sfx((int)Sfx.Lie, .25f, t => Stone(t, 150) * .6f + Stone(t - .02f, 110) * .3f); s.Sfx((int)Sfx.Hatch, .16f, t => Wood(t, 420) * .35f); s.Sfx((int)Sfx.Sink, .9f, t => (Synth.Noise() * .10f + Synth.Sin(t, 62) * .35f) * Mathf.Sin(Mathf.Min(1, t / .5f) * Mathf.PI) + (Bar(t, Synth.Hz(67), .28f) + .7f * Bar(t - .06f, Synth.Hz(71), .28f) + .6f * Bar(t - .12f, Synth.Hz(74), .32f)) * .32f);
            s.Sfx((int)Sfx.Back, .2f, t => Stone(t, 210) * .35f); s.Sfx((int)Sfx.No, .2f, t => Wood(t, 150) * .5f + Wood(t - .07f, 130) * .4f); s.Sfx((int)Sfx.Deal, .4f, t => { float o = 0; for (int i = 0; i < 3; i++) o += Stone(t - i * .09f, 190 + 30 * i) * .35f; return o; }); s.Sfx((int)Sfx.Empty, 1.8f, t => { float o = 0; int[] k = { 67, 71, 74, 79, 83, 86 }; for (int i = 0; i < 6; i++) o += Bar(t - .08f * i, Synth.Hz(k[i]), .5f) * .28f; return o; });
            s.Sfx((int)Sfx.Gold, 2.2f, t => { float o = 0; int[] k = { 55, 62, 67, 71, 74 }; for (int i = 0; i < 5; i++) o += Bar(t - .11f * i, Synth.Hz(k[i]), .7f) * .28f; return o; }); s.Sfx((int)Sfx.Lost, 1.2f, t => { float o = 0; int[] k = { 62, 59, 55 }; for (int i = 0; i < 3; i++) o += Bar(t - .18f * i, Synth.Hz(k[i]), .35f) * .32f; return o; }); s.Sfx((int)Sfx.Day, 2.8f, t => { float o = 0; int[] k = { 55, 62, 67, 71, 74, 79, 83 }; for (int i = 0; i < 7; i++) o += Bar(t - .12f * i, Synth.Hz(k[i]), .9f) * .24f; return o; });
            // 92 beats, G major: nylon guitar and a wooden xylophone, a hand drum
            Song.Voice wood = (t, hz, len) => (Synth.Sin(t, hz) + .22f * Synth.Sin(t, hz * 3.93f) * Mathf.Exp(-t * 26)) * Mathf.Exp(-t * 6.5f) * Mathf.Min(1, t * 600), drum = (t, hz, len) => (Synth.Slide(t, hz * 1.5f, hz, 40) + Synth.Noise() * .2f * Mathf.Exp(-t * 70)) * Mathf.Exp(-t * 15) * Mathf.Min(1, t * 900); var m = new Song { bpm = 92, bars = 8, gain = .42f }; int[] root = { 43, 48, 45, 50, 43, 52, 48, 50 }; int[][] ch = { new[] { 62, 67, 71 }, new[] { 60, 64, 67 }, new[] { 60, 64, 69 }, new[] { 62, 66, 69 }, new[] { 62, 67, 71 }, new[] { 59, 64, 67 }, new[] { 60, 64, 67 }, new[] { 60, 66, 69 } };
            for (int q = 0; q < 8; q++) { float o = q * 4; int[] pat = { 0, 1, 2, 1, 0, 2, 1, 2 }; m.Add(Song.Pluck, o, 1.6f, root[q], .16f, .35f); m.Add(Song.Pluck, o + 2, 1.4f, root[q] + 7, .11f, .35f); for (int e = 0; e < 8; e++) m.Add(Song.Pluck, o + e * .5f, .5f, ch[q][pat[e]], e % 4 == 0 ? .10f : .07f, .35f); m.Add(drum, o, .3f, 40, .16f); m.Add(drum, o + 1.5f, .3f, 47, .07f); m.Add(drum, o + 2.5f, .3f, 43, .11f); m.Add(drum, o + 3, .3f, 47, .07f); m.Add(Song.Shaker, o + 1, .2f, 60, .04f); m.Add(Song.Shaker, o + 3, .2f, 60, .04f); }
            foreach (var (w, l, n) in new (float, float, int)[] { (0, 1, 74), (1.5f, .5f, 71), (2, 1.5f, 79), (4, 1, 76), (5.5f, .5f, 74), (6, 1.5f, 72), (8, 1, 72), (9.5f, .5f, 76), (10, 1.5f, 81), (12, 1, 78), (13.5f, .5f, 76), (14, 1.5f, 74), (16, 1, 74), (17.5f, .5f, 79), (18, 1.5f, 83), (20, 1, 79), (21.5f, .5f, 76), (22, 1.5f, 71), (24, 1, 72), (25.5f, .5f, 76), (26, 1.5f, 79), (28, 1, 78), (29.5f, .5f, 74), (30, 1.5f, 69) }) m.Add(wood, w, l, n, .15f, .3f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours and places
        static Color C(string h) => Gfx.Hex(h); static readonly Color Sign = C("#3A2A24"), Pale = C("#F5E8D5"), Light = C("#FFD078"), None = new(0, 0, 0, 0), Dust = C("#D9B79A"); static readonly Color[] Cube = { C("#BE3F27"), C("#2456B8"), C("#A85F00"), C("#74365F") };
        float PadS => Mathf.Clamp(Hud.H * .168f, 90, 119); float PadY => Hud.H - PadS / 2 - Mathf.Lerp(8, 50, Mathf.InverseLerp(545, 740, Hud.H)) - Mathf.Max(0, Hud.H - 740) * .40f; Vector2 PadAt(int s) => new(18 + PadS / 2 + s * (PadS + 9) + (119 - PadS) * 1.5f, PadY); float BoardY => Hud.Top + Mathf.Lerp(50, 70, Mathf.InverseLerp(545, 700, Hud.H)); float Cell => Mathf.Min(39, (PadY - PadS / 2 - 11 - BoardY - 9) / 8); float BoardX => 340 - 8 * Cell - (39 - Cell) * 4; float Side => 8 * Cell; float DayH => Mathf.Min(Mathf.Min(Side - 6, 268), Hud.H * .62f - 40 - BoardY); /* it ends above the tab */ float Small(int k) => Mathf.Min(27, (PadS - 16) / Mathf.Max(DropRules.Wide(k), DropRules.High(k)));
        /// <summary>A lifted piece hangs so high over the thumb that its foot is still seen.</summary>
        float Below(int k) => 34 + DropRules.High(k) * Cell / 2 + 16; Vector2 Hang(int k, Vector2 p) => new(p.x, p.y - Below(k)); bool OnBoard(Vector2 p) => p.x > BoardX - 10 && p.x < BoardX + Side + 10 && p.y > BoardY - 10 && p.y < BoardY + Side + 10;
        int Pad(Vector2 p) { for (int s = 0; s < 3; s++) { var c = PadAt(s); if (Mathf.Abs(p.x - c.x) < PadS / 2 + 4.5f && p.y > c.y - PadS / 2 - 8 && p.y < c.y + PadS / 2 + Mathf.Min(14, (Hud.H - c.y - PadS / 2) * .3f)) return s; /* a thumb that rests on the edge of the glass takes nothing */ } return -1; } Vector2 CellAt(int i) => new(BoardX + (i % 8 + .5f) * Cell, BoardY + (i / 8 + .5f) * Cell);

        // ------------------------------------------------------------------ what moves
        struct Fall { public int c; public float t; public bool on, heard; } readonly Fall[] fall = new Fall[64]; readonly float[] land = new float[64], shake = new float[3], fresh = new float[3], homeT = new float[3], dim = new float[3]; readonly Vector2[] from = new Vector2[3]; struct Bit { public Vector2 p, v; public float t, life, r, a; public Color c; } readonly List<Bit> bits = new(); readonly int[] seen = new int[64]; Material ground, low, mid, high; float sceneT, shown, day, gold, streakT, endT, lift; Vector2 hung; bool ended; int streakN; readonly int[] redo = new int[64]; readonly float[] redoT = new float[64];
        protected override void Build() { ground = Page.Mat(2900, "GROUND"); low = Page.Mat(2910); mid = Page.Mat(2920); high = Page.Mat(2930); }
        void LookBegin()
        {
            sceneT = endT = lift = 0; streakT = 9; streakN = R.streak; shown = R.score; day = Day; gold = R.Golden ? 1 : 0; ended = false; hung = at = began = to = Vector2.zero; held = 0; level = 0; bits.Clear(); System.Array.Clear(fall, 0, 64); System.Array.Clear(land, 0, 64); System.Array.Clear(redoT, 0, 64); for (int s = 0; s < 3; s++) { shake[s] = dim[s] = 0; fresh[s] = homeT[s] = 1; from[s] = Vector2.zero; } System.Array.Copy(R.cell, seen, 64); System.Array.Copy(R.cell, redo, 64); R.events.Clear(); Page.Eye();
        }
        float Day => Mathf.Clamp01(R.placed / 45f); void Shake(int s) { shake[s] = 1; Snd.Play((int)Sfx.No, .45f); } void Return(int s, bool went) { from[s] = went ? hung : PadAt(s); homeT[s] = went ? 0 : 1; }
        static Color Hour(float d) => d < .5f ? Color.Lerp(C("#FFF6E0"), C("#FFE7A8"), d * 2) : Color.Lerp(C("#FFE7A8"), C("#F29A3C"), (d - .5f) * 2);
        void Heard()
        {
            foreach (var e in R.events) switch (e.e)
            {
                case DropRules.Ev.Deal: for (int s = 0; s < 3; s++) { fresh[s] = -.12f * s; homeT[s] = 1; } Snd.Play((int)Sfx.Deal, .45f); if (e.a == DropRules.GOLD) { Snd.Play((int)Sfx.Gold, .55f); Hud.PopHud("×2", BoardX + Side / 2, BoardY + Side / 2, 78, Light, Sign, 1.5f, 10); } break;
                case DropRules.Ev.Place: foreach (int a in DropRules.PIECES[e.n].at) { int i = a + e.b; seen[i] = R.colour[e.a]; land[i] = 1; if (dice.Next(3) == 0) bits.Add(new Bit { p = CellAt(i) + rng.Disc() * Cell * .5f, v = rng.Disc() * 55, r = 1.5f + 2 * rng.F(), life = .35f, a = 6 * rng.F(), c = Dust }); } Snd.Play((int)Sfx.Lie, .55f, 1 - .02f * DropRules.PIECES[e.n].at.Length); break;
                case DropRules.Ev.Lines: { var c = Vector2.zero; int n = 0; bool left = lastX > 3.5f; for (int i = 0; i < 64; i++) if ((e.m >> i & 1) != 0) { fall[i] = new Fall { on = true, c = seen[i], t = -.028f * ((left ? 7 - i % 8 : i % 8) + i / 8 * .6f) - .06f }; seen[i] = -1; c += CellAt(i); n++; } c /= n; Snd.Play((int)Sfx.Sink, .6f, Snd.Step5(Mathf.Min(8, e.b - 1 + e.a - 1))); streakT = 0; streakN = e.b; Hud.PopHud("+" + e.n, Mathf.Clamp(c.x, BoardX + 60, BoardX + Side - 60), Mathf.Clamp(c.y, BoardY + 40, BoardY + Side - 30), Mathf.Min(62, 34 + 8 * e.a + 2 * e.b), R.Golden ? Light : Color.white, Sign, 1.3f, 30); break; }
                case DropRules.Ev.Empty: Snd.Play((int)Sfx.Empty, .6f); Hud.PopHud("+" + e.n, BoardX + Side / 2, BoardY + Side * .75f, 60, Light, Sign, 1.6f, 20); break; case DropRules.Ev.Day: Hud.PopHud("+" + e.n, BoardX + Side / 2, BoardY + Side * .30f, 64, Light, Sign, 1.8f, 16); break; case DropRules.Ev.Over: endT = 0; break;
            }
            R.events.Clear(); if (R.streak == 0) streakN = 0;
        }
        float lastX => at.x > 0 ? (at.x - BoardX) / Cell : 0;
        void Lively(float dt)
        {
            sceneT += dt; streakT += dt; day = Mathf.MoveTowards(day, Day, dt * .12f); gold = Mathf.MoveTowards(gold, R.Golden ? 1 : 0, dt * .7f); shown = Mathf.MoveTowards(shown, R.score, Mathf.Max(60, (R.score - shown) * 7) * dt); lift = Mathf.MoveTowards(lift, moved ? 1 : 0, dt * 9);
            for (int s = 0; s < 3; s++) { shake[s] = Mathf.MoveTowards(shake[s], 0, dt * 3); if (fresh[s] < 1) fresh[s] = Mathf.Min(1, fresh[s] + dt / .28f); homeT[s] = Mathf.Min(1, homeT[s] + dt / .18f); dim[s] = Mathf.MoveTowards(dim[s], R.piece[s] >= 0 && R.wait <= 0 && !R.Open(s) ? 1 : 0, dt * 5); }
            if (slot >= 0 && moved) { var p = Hang(R.piece[slot], at); hung = lift < 1 ? Vector2.Lerp(PadAt(slot), p, Ease.Out(lift)) : p; }
            for (int i = 0; i < 64; i++) { land[i] = Mathf.MoveTowards(land[i], 0, dt * 6); redoT[i] = Mathf.MoveTowards(redoT[i], 0, dt * 4); if (!fall[i].on) continue; float was = fall[i].t; fall[i].t += dt; if (was < 0 && fall[i].t >= 0 && !fall[i].heard) { fall[i].heard = true; if (i % 8 % 2 == 0) Snd.Play((int)Sfx.Hatch, .3f, 1 + .04f * (i % 8)); if (dice.Next(2) == 0) bits.Add(new Bit { p = CellAt(i) + rng.Disc() * Cell * .4f, v = rng.Disc() * 70 + new Vector2(0, -30), r = 1.5f + 2.5f * rng.F(), life = .5f, a = 6 * rng.F(), c = gold > .5f ? Light : Dust }); } if (fall[i].t > .62f) fall[i].on = false; }
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.t += dt; if (b.t > b.life) { bits.RemoveAt(i); continue; } b.v *= Mathf.Exp(-3 * dt); b.p += b.v * dt; bits[i] = b; }
            if (R.over) { float was = endT; endT += dt; if (!R.whole) Redo(was); }
        }
        const float BACK = .75f, EACH = .52f;
        /// <summary>No room left: the board goes back to where this set began and shows a way in which all three would have fitted.</summary>
        void Redo(float was)
        {
            if (was < BACK && endT >= BACK) { for (int i = 0; i < 64; i++) { redo[i] = R.dealtCell[i]; redoT[i] = R.dealtCell[i] == seen[i] ? 0 : 1; } } for (int k = 0; k < 3; k++) { float end = BACK + .25f + EACH * (k + 1); if (was >= end || endT < end) continue; var (s, c) = R.way[k]; int p = R.dealtPiece[s]; foreach (int a in DropRules.PIECES[p].at) { redo[a + c] = R.colour[s]; redoT[a + c] = 0; land[a + c] = 1; } Snd.Play((int)Sfx.Lie, .4f); ulong b = 0; for (int i = 0; i < 64; i++) if (redo[i] >= 0) b |= 1UL << i; ulong f = DropRules.Full(b, out int n); if (n > 0) { Snd.Play((int)Sfx.Sink, .4f); for (int i = 0; i < 64; i++) if ((f >> i & 1) != 0) { fall[i] = new Fall { on = true, c = redo[i], t = -.02f * (i % 8) }; redo[i] = -1; } } }
        }
        void Ended() { ended = true; Snd.Duck(.4f, 1, .6f); Snd.Play((int)(R.whole ? Sfx.Day : Sfx.Lost), .6f); }

        // ------------------------------------------------------------------ the picture
        void Block(Material m, Vector2 p, float cell, int c, float shade = 0, float a = 1, float s = 1) => Page.Put(m, p.x, p.y, cell + 6.6f, cell + 6.6f, Cube[c].A(a), 0, shade, 0, s, s);
        void Piece(Material m, int k, int c, Vector2 mid_, float cell, float shade = 0, float a = 1) { float w = DropRules.Wide(k), h = DropRules.High(k); foreach (int i in DropRules.PIECES[k].at) Block(m, mid_ + new Vector2(i % 8 + .5f - w / 2, i / 8 + .5f - h / 2) * cell, cell, c, shade, a); }
        protected override void Draw()
        {
            Page.Eye(); Shader.SetGlobalVector("_BdView", new Vector4(Hud.H, sceneT, day, gold)); Shader.SetGlobalVector("_BdBoard", new Vector4(BoardX, BoardY, Cell)); Page.Ground(ground, Color.white);
            /* fifteen notches: the hours of the day, the last three golden */
            { float x = (BoardX + Side + 9 + 412) / 2 + 1, h = DayH, y0 = BoardY + 3, one = h / 15; for (int i = 0; i < 15; i++) { int k = i + 1 < R.set || R.whole ? 1 : i + 1 == R.set ? 2 : 0; Page.Put(low, x, y0 + (i + .5f) * one, k == 2 ? 40 : 30, one - 1.5f, Hour(i / 14f), 4, k); } }
            bool redoing = R.over && !R.whole && endT >= BACK; for (int i = 0; i < 64; i++) { var p = CellAt(i); int c = redoing ? redo[i] : seen[i]; if (fall[i].on) { float t = fall[i].t; if (t < 0) { Block(mid, p, Cell, fall[i].c); continue; } float open = t < .10f ? t / .10f : t > .46f ? 1 - (t - .46f) / .16f : 1, sink = Mathf.Clamp01((t - .04f) / .30f); Page.Put(low, p.x, p.y, Cell, Cell, Color.white, 1, Mathf.Clamp01(open)); if (sink < 1) Block(mid, p, Cell, fall[i].c, sink * .8f, 1 - sink * sink, 1 - .42f * sink); continue; } if (c < 0) continue; float s = 1 + .10f * Mathf.Sin(land[i] * Mathf.PI); Block(mid, p, Cell, c, 0, redoing ? 1 - redoT[i] : 1, s); }
            if (slot >= 0 && moved && aimAt >= 0) { int k = R.piece[slot]; ulong f = DropRules.Full(DropRules.With(R.board, k, aimAt % 8, aimAt / 8), out _); foreach (int a in DropRules.PIECES[k].at) { var p = CellAt(a + aimAt); Page.Put(mid, p.x, p.y, Cell - 1, Cell - 1, Cube[R.colour[slot]], 2); } for (int r = 0; r < 8; r++) if ((f >> 8 * r & 0xFF) == 0xFF) Page.Put(mid, BoardX + Side / 2, BoardY + (r + .5f) * Cell, Side + 4, Cell + 2, Color.white, 9); for (int c = 0; c < 8; c++) if ((f >> c & 0x0101010101010101UL) == 0x0101010101010101UL) Page.Put(mid, BoardX + (c + .5f) * Cell, BoardY + Side / 2, Cell + 2, Side + 4, Color.white, 9); }
            for (int s = 0; s < 3; s++)
            {
                var p = PadAt(s); bool mine = chosen == s; Page.Put(low, p.x, p.y, PadS + 10, PadS + 10, Color.white, 3, dim[s]); if (mine) Page.Put(low, p.x, p.y, PadS + 2, PadS + 2, Color.white, 9); int k = redoing ? -1 : R.piece[s]; if (k < 0 || slot == s && moved) continue; float f = Mathf.Clamp01(fresh[s]), e = Ease.Out(f); if (fresh[s] <= 0) continue; var q = p + new Vector2(6 * shake[s] * Mathf.Sin(shake[s] * 26), 3 * dim[s] - (1 - e) * 26 - (mine ? 4 : 0)); float cell = Small(k); if (homeT[s] < 1) { float h = Ease.Out(homeT[s]); q = Vector2.Lerp(from[s], q, h); cell = Mathf.Lerp(Cell, Small(k), h); } Piece(homeT[s] < 1 ? high : mid, k, R.colour[s], q, cell, dim[s], f);
            }
            if (redoing) for (int k = 0; k < 3; k++) { float t0 = BACK + .25f + EACH * k, u = Mathf.Clamp01((endT - t0) / (EACH - .08f)); if (endT >= t0 + EACH) continue; var (s, c) = R.way[k]; int p = R.dealtPiece[s]; var goal = new Vector2(BoardX + (c % 8 + DropRules.Wide(p) / 2f) * Cell, BoardY + (c / 8 + DropRules.High(p) / 2f) * Cell); float e = Ease.S(u); Piece(high, p, R.colour[s], Vector2.Lerp(PadAt(s), goal, e), Mathf.Lerp(Small(p), Cell, e)); }
            if (slot >= 0 && moved) { int k = R.piece[slot]; float cell = Mathf.Lerp(Small(k), Cell, Ease.Out(lift)); Page.Put(high, hung.x, hung.y + 14, DropRules.Wide(k) * cell + 40, DropRules.High(k) * cell + 40, Color.white, 7); Piece(high, k, R.colour[slot], hung, cell); }
            foreach (var b in bits) Page.Put(high, b.p.x, b.p.y, b.r * 2, b.r * 2, b.c.A(1 - b.t / b.life), 6, b.a);
            /* the streak: what the next line is multiplied by, and how many pieces may still go without one */
            if (streakN >= 1 && !R.over) { float pop = 1 + .25f * Mathf.Max(0, 1 - streakT * 4), y = Hud.Top + 30; Page.Put(high, 60, y, 84, 38, Color.white, 5, 0, 0, pop, pop); Page.Word("×" + Mathf.Min(DropRules.MOST, R.streak + 1), 46, y - 1, 24 * pop, Light, None); for (int i = 0; i < 3; i++) Page.Put(high, 82, y - 10 + i * 10, 9, 9, Color.white, 8, i < DropRules.GRACE - R.dry ? 1 : 0); }
            Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, Hud.Top + 28, 43, Sign, None); Teaching();
        }
        /// <summary>The hand takes the square of the first set to the gap that fills two rows; later, if nothing lies yet, the best place.</summary>
        void Teaching()
        {
            if (Bot || Over || R.over || laidOne || Hud.quiet || R.wait > 0 || sceneT < .9f || slot >= 0) return; int s = -1, at_ = -1; for (int i = 0; i < 3 && s < 0; i++) if (R.piece[i] == DropRules.SQUARE) for (int c = 0; c < 7; c++) if (R.Fits(DropRules.SQUARE, c, 6)) { s = i; at_ = 48 + c; } if (s < 0) { Best(out s, out at_, 0); if (s < 0) return; }
            int k = R.piece[s]; var goal = new Vector2(BoardX + (at_ % 8 + DropRules.Wide(k) / 2f) * Cell, BoardY + (at_ / 8 + DropRules.High(k) / 2f) * Cell); var a = PadAt(s) + new Vector2(0, 14); var b = goal + new Vector2(0, Below(k)); Teach.Drag(.9f, 1, a, b); if (!Teach.Down) return; float u = Mathf.Clamp01(Vector2.Distance(Teach.At, a) / Mathf.Max(1, Vector2.Distance(a, b))); var p = Vector2.Lerp(PadAt(s), Hang(k, Teach.At), Mathf.Min(1, u * 4)); Piece(high, k, R.colour[s], p, Mathf.Lerp(Small(k), Cell, Mathf.Min(1, u * 4)), 0, .62f); if (u > .92f) for (int r = 6; r < 8; r++) Page.Put(mid, BoardX + Side / 2, BoardY + (r + .5f) * Cell, Side + 4, Cell + 2, Color.white, 9);
        }
    }
}
