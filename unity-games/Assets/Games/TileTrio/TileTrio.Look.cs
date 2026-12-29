using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>What Tile Trio looks and sounds like: a picnic at noon from above, butter biscuits with iced pictures on a gingham cloth, an enamel tray.</summary>
    public sealed partial class TileTrio
    {
        // ------------------------------------------------------------------ sounds
        /// <summary>1 a biscuit is taken from the cloth. 2 it lies in the tray. 3 three break. 4 a covered one. 5 undo. 6 shuffle. 7 back three. 8 a helper that cannot help. 9 a pile is eaten. 10 a new pile is laid. 11 the tray is full. 12 all eaten. 13 a helper left pays.</summary>
        enum Sfx { Take = 1, Lie, Snap, Covered, Undo, Shuffle, Back, No, Pile, Deal, Full, All, Saved }
        protected override void DefineSounds(Synth s)
        {
            float Bell(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .35f * Synth.Sin(t, hz * 2.41f) * Mathf.Exp(-t * 14) + .18f * Synth.Sin(t, hz * 4.1f) * Mathf.Exp(-t * 30)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 900); float Pat(float t, float hz) => t < 0 ? 0 : (Synth.Slide(t, hz * 1.5f, hz, 70) + Synth.Noise() * .35f * Mathf.Exp(-t * 60)) * Mathf.Exp(-t * 42) * Mathf.Min(1, t * 1500); float Crack(float t) => t < 0 ? 0 : Synth.Noise() * Mathf.Exp(-t * 85) + Synth.Slide(t, 900, 300, 60) * Mathf.Exp(-t * 60) * .7f;
            s.Sfx((int)Sfx.Take, .12f, t => Pat(t, 210) * .55f); s.Sfx((int)Sfx.Lie, .3f, t => Bell(t, 1180, .07f) * .22f + Pat(t, 330) * .4f); s.Sfx((int)Sfx.Snap, .7f, t => (Crack(t) + Crack(t - .035f) * .6f + Crack(t - .08f) * .35f) * .42f + (Bell(t, Synth.Hz(74), .25f) + .5f * Bell(t, Synth.Hz(81), .2f)) * .3f); s.Sfx((int)Sfx.Covered, .16f, t => Pat(t, 120) * .5f);
            s.Sfx((int)Sfx.Undo, .24f, t => Pat(t, 260) * .4f + Pat(t - .09f, 200) * .45f); s.Sfx((int)Sfx.Shuffle, .7f, t => { float o = 0; for (int i = 0; i < 9; i++) o += Pat(t - i * .06f, 180 + 40 * (i * 5 % 7)) * .4f; return o; }); s.Sfx((int)Sfx.Back, .4f, t => { float o = 0; for (int i = 0; i < 3; i++) o += Pat(t - i * .09f, 200 + 40 * i) * .5f; return o; }); s.Sfx((int)Sfx.No, .2f, t => Bell(t, 240, .06f) * .4f);
            s.Sfx((int)Sfx.Pile, 1.5f, t => { float o = 0; int[] k = { 69, 74, 78, 81, 86 }; for (int i = 0; i < 5; i++) o += Bell(t - .075f * i, Synth.Hz(k[i]), .4f) * .26f; return o; }); s.Sfx((int)Sfx.Deal, .9f, t => { float o = 0; for (int i = 0; i < 14; i++) o += Pat(t - i * .05f, 170 + 30 * (i * 3 % 5)) * .32f; return o; });
            s.Sfx((int)Sfx.Full, 1.3f, t => { float o = 0; int[] k = { 66, 62, 57 }; for (int i = 0; i < 3; i++) o += Bell(t - .17f * i, Synth.Hz(k[i]), .3f) * .32f; return o + Pat(t, 90) * .5f; }); s.Sfx((int)Sfx.All, 2.4f, t => { float o = 0; int[] k = { 62, 69, 74, 78, 81, 86, 90 }; for (int i = 0; i < 7; i++) o += Bell(t - .09f * i, Synth.Hz(k[i]), .7f) * .24f; return o; }); s.Sfx((int)Sfx.Saved, .5f, t => (Bell(t, Synth.Hz(86), .14f) + Bell(t - .05f, Synth.Hz(93), .16f)) * .28f);
            // 98 beats, D major: a plucked guitar, a whistle, a tap on the basket
            Song.Voice whistle = (t, hz, len) => (Synth.Sin(t, hz * (1 + .004f * Mathf.Sin(t * 33) * Mathf.Min(1, t * 4))) + .05f * Synth.Noise()) * Mathf.Min(1, t * 18) * Mathf.Exp(-Mathf.Max(0, t - len * .7f) * 9); var m = new Song { bpm = 98, bars = 8, gain = .42f }; int[] root = { 50, 45, 43, 50, 47, 43, 45, 50 }; int[][] ch = { new[] { 62, 66, 69 }, new[] { 61, 64, 69 }, new[] { 62, 67, 71 }, new[] { 62, 66, 69 }, new[] { 62, 66, 71 }, new[] { 62, 67, 71 }, new[] { 61, 64, 67 }, new[] { 62, 66, 69 } };
            for (int q = 0; q < 8; q++) { float o = q * 4; m.Add(Song.Bass, o, 1.2f, root[q], .24f, .3f); m.Add(Song.Bass, o + 2, 1.2f, root[q] + (q % 2 == 0 ? 7 : -5), .18f, .3f); for (int b = 0; b < 4; b++) { foreach (int n in ch[q]) m.Add(Song.Pluck, o + b + .5f + (n - ch[q][0]) * .004f, .4f, n, .055f, .3f); m.Add(Song.Shaker, o + b, .2f, 60, .03f); m.Add(Song.Shaker, o + b + .5f, .2f, 60, .05f); } m.Add(Song.Snap, o + 1, .2f, 60, .06f); m.Add(Song.Snap, o + 3, .2f, 60, .06f); }
            foreach (var (w, l, n) in new (float, float, int)[] { (0, .5f, 78), (.5f, .5f, 81), (1, 1.4f, 78), (3, .9f, 74), (4, .5f, 76), (4.5f, .5f, 78), (5, 1.8f, 76), (8, .5f, 74), (8.5f, .5f, 79), (9, 1.4f, 83), (11, .9f, 81), (12, 2.6f, 78), (16, .5f, 78), (16.5f, .5f, 81), (17, 1.4f, 83), (19, .9f, 81), (20, .5f, 79), (20.5f, .5f, 78), (21, 1.8f, 74), (24, .5f, 76), (24.5f, .5f, 79), (25, 1.4f, 78), (27, .9f, 76), (28, 2.8f, 74) }) m.Add(whistle, w, l, n, .10f, .2f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours and places
        static Color C(string h) => Gfx.Hex(h); static readonly Color Ink = C("#1C2E4A"), Cloth = C("#FFF8EA"), Gold = C("#FFD25E"), None = new(0, 0, 0, 0), Biscuit = C("#E2B46C"), Crumb = C("#D79A52");
        float Fit => Mathf.InverseLerp(560, 760, Hud.H); float HelpR => Mathf.Lerp(26, 33, Fit); float HelpY => Hud.H - Mathf.Lerp(36, 92, Fit) - Mathf.Max(0, Hud.H - 760) * .10f; Vector2 HelpAt(int h) => new(76 + h * 114, HelpY); const float RIM = 10;
        float TrayH => Mathf.Lerp(56, 70, Fit); float TrayY => HelpY - HelpR - 12 - TrayH / 2; const float TrayX = 200, TrayW = 376; float RowH => Mathf.Lerp(40, 52, Fit); float RowY => TrayY - TrayH / 2 - 5 - RowH / 2; float Top0 => Hud.Top + 62;
        float Room => RowY - RowH / 2 - 4 - Top0 - 12; float big = 1; /* a small pile is laid out larger */ float BH => Mathf.Min(68, Room / 5) * big; float BW => Mathf.Min(68 * .95f * big, Mathf.Min(BH * .95f, 60.5f * big)); float Lift => BH * .075f; Vector2 mid; /* the middle of this pile, in half biscuits */
        Vector2 Home(TrioRules.T q) => new(206 + (q.c + 1 - mid.x) * BW / 2, Top0 + 12 + Room / 2 + (q.r + 1 - mid.y) * BH / 2 - q.l * Lift); float SlotS => Mathf.Min((TrayW - 34) / 7 / BW, (TrayH - 14) / BH) * .97f; Vector2 Slot(float i, int n) { float pitch = (TrayW - 24) / 7; if (n > 7) pitch *= 6f / (n - 1); return new Vector2(TrayX - (TrayW - 24) / 2 + (TrayW - 24) / 14 + i * pitch, TrayY); } Vector2 Wait_(int i) => new(70 + i * BW * .84f, RowY); float RowS => Mathf.Min(1, (RowH - 1) / BH);
        int Helper(Vector2 p) { for (int h = 0; h < 3; h++) if ((p - HelpAt(h)).magnitude < HelpR + 6 && p.y < HelpY + HelpR + Mathf.Min(6, (Hud.H - HelpY - HelpR) * .3f)) return h; return -1; }
        /// <summary>The biscuit that is seen under the finger; beside all of them the nearest free one.</summary>
        int Under(Vector2 p)
        {
            int best = -1, layer = -1; foreach (var q in R.tiles) { if (q.at is TrioRules.At.Tray or TrioRules.At.Gone) continue; bool row = q.at == TrioRules.At.Row; var c = row ? Wait_(q.place) : Home(q); float s = row ? RowS : 1; if (Mathf.Abs(p.x - c.x) > BW * s / 2 || Mathf.Abs(p.y - c.y) > BH * s / 2) continue; int l = row ? 99 : q.l; if (l > layer) { layer = l; best = q.id; } } if (best >= 0) return best;
            float near = 8; foreach (var q in R.tiles) { if (q.at is TrioRules.At.Tray or TrioRules.At.Gone || !R.IsFree(q.id)) continue; bool row = q.at == TrioRules.At.Row; var c = row ? Wait_(q.place) : Home(q); float s = row ? RowS : 1, dx = Mathf.Max(0, Mathf.Abs(p.x - c.x) - BW * s / 2), dy = Mathf.Max(0, Mathf.Abs(p.y - c.y) - BH * s / 2), d = Mathf.Sqrt(dx * dx + dy * dy); if (d < near) { near = d; best = q.id; } } return best;
        }

        // ------------------------------------------------------------------ what moves: each biscuit follows the rules a little later
        sealed class Show { public Vector2 p, from; public float s, fromS, go = 1, wait, shake, flip = -1, crack = -1, cover; public int k, drawn; public bool dead; } readonly List<Show> show = new(); readonly List<int> vis = new(); readonly List<(int[] ids, float t, int chain, int points)> snaps = new(); struct Bit { public Vector2 p, v; public float t, life, r, a; public Color c; } readonly List<Bit> bits = new();
        readonly float[] push = new float[3], no = new float[3], gone = new float[3]; float sceneT, shown, endT, waveT, chainT, laid, savedT; Vector2 waveAt; bool dealt; Material ground, low, tile, high; int keep;
        bool Busy => snaps.Count > 0 || laid > 0;
        protected override void Build() { ground = Page.Mat(2900, "GROUND"); low = Page.Mat(2910); tile = Page.Mat(2920); high = Page.Mat(2930); }
        void LookBegin()
        {
            sceneT = endT = signK = 0; signT = 9; signN = 1; lampsWas = R.lamps; triosWas = R.trios; System.Array.Clear(lit, 0, 2); System.Array.Clear(puff, 0, 2); pileT = -1; pilePay = 0; waveAt = Vector2.zero; waveT = 9; chainT = 9; savedT = 9; laid = 0; keep = 0; level = 0; shown = R.score; snaps.Clear(); bits.Clear(); System.Array.Clear(push, 0, 3); System.Array.Clear(no, 0, 3); System.Array.Clear(gone, 0, 3); R.events.Clear(); Lay(!preview); Page.Eye();
        }
        /// <summary>A new pile: biscuit after biscuit lands on the cloth, the lowest first.</summary>
        void Lay(bool fall)
        {
            float x0 = 99, x1 = 0, y0 = 99, y1 = 0; foreach (var q in R.tiles) { x0 = Mathf.Min(x0, q.c); x1 = Mathf.Max(x1, q.c + 2); y0 = Mathf.Min(y0, q.r); y1 = Mathf.Max(y1, q.r + 2); } mid = new Vector2((x0 + x1) / 2, (y0 + y1) / 2); big = 1; big = Mathf.Clamp(Mathf.Min(Room / ((y1 - y0) / 2 * BH), 303 / ((x1 - x0) / 2 * BW)), .9f, 1.26f); show.Clear(); vis.Clear(); laid = 0; int n = 0;
            foreach (var q in R.tiles) { var at = Home(q); show.Add(new Show { k = q.k, p = at, s = 1, from = at + new Vector2(0, -26), fromS = 1.25f, go = fall ? 0 : 1, wait = fall ? .05f + n * .55f / R.tiles.Count + q.l * .05f : 0, cover = R.IsFree(q.id) ? 0 : 1 }); n++; } foreach (int i in R.tray) vis.Add(i); if (!fall) for (int i = 0; i < vis.Count; i++) { show[vis[i]].p = Slot(i, vis.Count); show[vis[i]].s = SlotS; } if (fall) { laid = .9f; Snd.Play((int)Sfx.Deal, .5f); }
        }
        void Fly(int i, float wait = 0) { var v = show[i]; v.from = v.p; v.fromS = v.s; v.go = 0; v.wait = wait; }
        void Heard()
        {
            foreach (var e in R.events) switch (e.e)
            {
                case TrioRules.Ev.Deal: Lay(true); break;
                case TrioRules.Ev.Take: { int at = -1; for (int i = 0; i < vis.Count; i++) if (!show[vis[i]].dead && R.tiles[vis[i]].k == R.tiles[e.a].k) at = i; vis.Insert(at < 0 ? vis.Count : at + 1, e.a); Fly(e.a); Snd.Play((int)Sfx.Take, .5f, 1 + .02f * vis.Count); break; }
                case TrioRules.Ev.Trio: { foreach (int i in e.ids) show[i].dead = true; snaps.Add((e.ids, .19f, e.a, e.n)); if (!Bot) broke = true; break; }
                case TrioRules.Ev.Covered: show[e.a].shake = 1; if (e.b >= 0) show[e.b].shake = .7f; Snd.Play((int)Sfx.Covered, .45f); break;
                case TrioRules.Ev.Undo: vis.Remove(e.a); Fly(e.a); gone[0] = 1; Snd.Play((int)Sfx.Undo, .5f); break;
                case TrioRules.Ev.Back: for (int i = 0; i < R.row.Count; i++) { vis.Remove(R.row[i]); Fly(R.row[i], i * .06f); } gone[2] = 1; Snd.Play((int)Sfx.Back, .5f); break;
                case TrioRules.Ev.Shuffle: { int n = 0; foreach (var q in R.tiles) if (q.at == TrioRules.At.Pile) { show[q.id].flip = -.012f * n++; } gone[1] = 1; Snd.Play((int)Sfx.Shuffle, .55f); break; }
                case TrioRules.Ev.No: no[e.a] = 1; Snd.Play((int)Sfx.No, .4f); break;
                case TrioRules.Ev.Pile: pileT = 0; pilePay = e.n; break; case TrioRules.Ev.Saved: keep = e.a; break; case TrioRules.Ev.Over: endT = 0; break;
            }
            R.events.Clear();
        }
        float pileT = -1; int pilePay;
        /// <summary>The two lamps count down: each goes out with a puff when a tap was no trio, and what the next trio pays flies from them, shrinks with them and goes with the last.</summary>
        readonly float[] lit = new float[2], puff = new float[2]; float signT, signK; int signN, lampsWas, triosWas; Vector2 LampAt(int i) => new(352 - 24 * i, TrayY - TrayH / 2 - 13);
        void Lamps(float dt)
        {
            int lamps = R.over ? 0 : R.lamps; for (int i = 0; i < 2; i++) { if (i >= lamps && i < lampsWas && !R.over) { puff[i] = 1; for (int b = 0; b < 6; b++) bits.Add(new Bit { p = LampAt(i) + rng.Disc() * 5, v = rng.Disc() * 70 + new Vector2(0, -60), r = 1.6f + 1.6f * rng.F(), life = .4f + .2f * rng.F(), a = 6 * rng.F(), c = Gold }); } puff[i] = Mathf.MoveTowards(puff[i], 0, dt * 3); lit[i] = Mathf.MoveTowards(lit[i], i < lamps ? 1 : 0, dt * 7); }
            signT += dt; if (R.trios != triosWas) { if (R.trios > triosWas) signT = 0; triosWas = R.trios; } if (lamps > 0) signN = R.chain + 1; signK = Mathf.MoveTowards(signK, lamps == 0 ? 0 : lamps == 1 ? .84f : 1, dt * 5); lampsWas = lamps;
        }
        void Lively(float dt)
        {
            Lamps(dt); sceneT += dt; waveT += dt; chainT += dt; if (laid > 0) laid -= dt; for (int h = 0; h < 3; h++) { push[h] = Mathf.MoveTowards(push[h], 0, dt * 6); no[h] = Mathf.MoveTowards(no[h], 0, dt * 3); gone[h] = Mathf.MoveTowards(gone[h], 0, dt * 2.5f); } shown = Mathf.MoveTowards(shown, R.score, Mathf.Max(90, (R.score - shown) * 8) * dt);
            for (int i = 0; i < show.Count; i++)
            {
                var v = show[i]; var q = R.tiles[i]; v.shake = Mathf.MoveTowards(v.shake, 0, dt * 3.4f); v.cover = Mathf.MoveTowards(v.cover, q.at == TrioRules.At.Pile && !R.IsFree(i) ? 1 : 0, dt * 6); if (v.flip >= -9 && v.flip != -1) { } if (v.flip > -1) { v.flip += dt * 3.2f; if (v.flip > .5f) v.k = q.k; if (v.flip >= 1) v.flip = -1; }
                if (v.crack >= 0) v.crack += dt * 2.9f; int at = vis.IndexOf(i); Vector2 to; float s; if (at >= 0) { to = Slot(at, vis.Count); s = SlotS; } else if (q.at == TrioRules.At.Row) { to = Wait_(q.place); s = RowS; } else { to = Home(q); s = 1; }
                if (v.wait > 0) { v.wait -= dt; continue; } if (v.go < 1) { v.go = Mathf.Min(1, v.go + dt / .17f); float e = Ease.Out(v.go); v.p = Vector2.Lerp(v.from, to, e) - new Vector2(0, 22 * Mathf.Sin(v.go * Mathf.PI) * (at >= 0 ? 1 : .3f)); v.s = Mathf.Lerp(v.fromS, s, e); if (v.go >= 1 && at >= 0 && dt > 0) Snd.Play((int)Sfx.Lie, .45f, 1 + .03f * at); } else { v.p = Vector2.Lerp(v.p, to, Ease.K(20, dt)); v.s = Mathf.Lerp(v.s, s, Ease.K(20, dt)); }
            }
            for (int n = 0; n < snaps.Count; n++)
            {
                var z = snaps[n]; if (n > 0 && z.t < .11f) continue; float was = z.t; z.t -= dt; snaps[n] = z; if (z.t > 0) continue; var c = Vector2.zero; foreach (int i in z.ids) { show[i].crack = 0; c += show[i].p / 3; for (int b = 0; b < 7; b++) bits.Add(new Bit { p = show[i].p + rng.Disc() * 18, v = rng.Disc() * 120 + new Vector2(0, -70), r = 2 + 3 * rng.F(), life = .5f + .3f * rng.F(), a = 6 * rng.F(), c = b % 3 == 0 ? Cloth : Crumb }); }
                Snd.Play((int)Sfx.Snap, .6f, Snd.Step5(Mathf.Min(z.chain - 1, 9))); chainT = 0; float big = 26 + 4 * Mathf.Min(5, z.chain), half = .43f * big * ("+" + z.points).Length; /* it ends where the sign of the lamps begins */ Hud.PopHud("+" + z.points, Mathf.Clamp(c.x, half + 6, Mathf.Min(215, 220 - half)), TrayY - TrayH / 2 - 14, big, z.chain > 1 ? Gold : Cloth, Ink, 1.2f, 26); if (z.chain >= 3) { waveT = 0; waveAt = c; } foreach (int i in z.ids) dying.Add((i, .20f)); snaps.RemoveAt(n--);
            }
            for (int i = dying.Count - 1; i >= 0; i--) { var d = dying[i]; d.t -= dt; dying[i] = d; if (d.t <= 0) { vis.Remove(d.i); dying.RemoveAt(i); } }
            if (pileT >= 0 && snaps.Count == 0) { float was = pileT; pileT += dt; if (was < .28f && pileT >= .28f) { Snd.Play((int)Sfx.Pile, .6f); Hud.PopHud("+" + pilePay, 206, Top0 + 2.5f * BH, 58, Gold, Ink, 1.3f, 14); waveT = 0; waveAt = new Vector2(206, Top0 + 2.5f * BH); } if (pileT > 1.4f) pileT = -1; }
            if (R.over) { float was = endT; endT += dt; if (R.won) for (int i = 0; i < keep; i++) { float at = .9f + i * .16f; if (was < at && endT >= at) { Snd.Play((int)Sfx.Saved, .5f, 1 + .06f * i); Hud.PopHud("+" + TrioRules.SAVED, 206, Hud.Top + 74, 30, Gold, Ink, .7f, 10); } } }
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.t += dt; if (b.t > b.life) { bits.RemoveAt(i); continue; } b.v.y += 420 * dt; b.p += b.v * dt; bits[i] = b; }
        }
        readonly List<(int i, float t)> dying = new();
        void Ended() { Snd.Duck(.4f, 1, .6f); Snd.Play((int)(R.won ? Sfx.All : Sfx.Full), .6f); if (R.won) for (int b = 0; b < 26; b++) bits.Add(new Bit { p = new Vector2(206, Top0 + 2.5f * BH) + rng.Disc() * 90, v = rng.Disc() * 230 + new Vector2(0, -160), r = 2 + 4 * rng.F(), life = .9f + .5f * rng.F(), a = 6 * rng.F(), c = b % 3 == 0 ? Cloth : Crumb }); }

        // ------------------------------------------------------------------ the picture
        void Card(Show v, int kind, Material m, float x = 0, float a = 1)
        {
            var p = v.p; float sx = 1; if (v.wait > 0 && v.go < 1) return; if (v.shake > 0) p.x += 5 * v.shake * Mathf.Sin(v.shake * 24); if (v.flip >= 0) sx = Mathf.Abs(Mathf.Cos(v.flip * Mathf.PI)); p.x += x; float s = v.s * (v.crack >= 0 ? 1 + .1f * v.crack : 1); Page.Put(m, p.x, p.y, BW + 12, BH + 12, new Color((v.k + .01f) / 16f, v.cover, Mathf.Clamp01(v.crack), a), kind, 0, 0, Mathf.Max(.04f, sx) * s, s);
        }
        protected override void Draw()
        {
            Page.Eye(); float run = waveT < 1.6f ? 1 - waveT / 1.6f : 0; Shader.SetGlobalVector("_TtView", new Vector4(Hud.H, sceneT)); Shader.SetGlobalVector("_TtWave", new Vector4(waveAt.x, waveAt.y, waveT * 520, run)); Page.Ground(ground, Color.white);
            bool lost = R.over && !R.won && snaps.Count == 0; float danger = lost ? 1 : R.tray.Count >= 6 ? .45f + .35f * Mathf.Sin(sceneT * 7) : 0; Page.Put(low, TrayX + (lost && endT < .5f ? 5 * Mathf.Sin(endT * 45) * (1 - endT * 2) : 0), TrayY, TrayW + 16, TrayH + 16, Color.white, 2, danger);
            for (int h = 0; h < 3; h++) { var p = HelpAt(h); bool can = R.Can(h) || R.wait > 0 && R.help[h] > 0; p.x += 5 * no[h] * Mathf.Sin(no[h] * 28); float d = 1 - .07f * push[h] + .10f * gone[h]; Page.Put(low, p.x, p.y, 2 * HelpR + 12, 2 * HelpR + 12, Color.white, 3, h + (can ? 0 : .5f), 0, d, d); }
            foreach (var q in R.tiles) if (q.at == TrioRules.At.Pile && show[q.id].go >= 1) Card(show[q.id], 1, tile, 0); foreach (var q in R.tiles) if (q.at == TrioRules.At.Row || q.at == TrioRules.At.Pile && show[q.id].go < 1) Card(show[q.id], 1, tile);
            float jig = lost && endT < .5f ? 5 * Mathf.Sin(endT * 45) * (1 - endT * 2) : 0; foreach (int i in vis) if (show[i].go >= 1) Card(show[i], 1, tile, jig); foreach (int i in vis) if (show[i].go < 1) Card(show[i], 1, tile);
            /* two lamps on the rim: so many taps until the chain is gone; beside them what the next trio pays */
            float ly = TrayY - TrayH / 2 - 13; for (int i = 0; i < 2; i++) { var p = LampAt(i); float d = 1 + .5f * puff[i] * Mathf.Sin(puff[i] * Mathf.PI); Page.Put(high, p.x, p.y, 52, 52, Color.white, 4, lit[i], 0, d, d); }
            if (signK > .01f) { float fly = Ease.Out(signT / .24f), pop = signK * Mathf.Lerp(.35f, 1, fly) * (1 + .22f * Mathf.Max(0, 1 - Mathf.Abs(signT - .24f) * 5)), sx = Mathf.Lerp(338, 276, fly); Page.Put(high, sx, ly - 3, 76, 43, Color.white, 5, 0, 0, pop, pop); Page.Word("×" + signN, sx, ly - 4, 24 * pop, Gold, None); }
            for (int i = 0; i < 3; i++) { float now = i == R.pile && !R.won ? 1 : 0; bool eaten = i < R.pile || R.won || i == R.pile && R.wait > 0; Page.Put(high, 28 + i * 27, Hud.Top + 30, 27, 29, Color.white, 8, eaten ? 2 : now > 0 ? 1 : 0); }
            foreach (var b in bits) Page.Put(high, b.p.x, b.p.y, b.r * 2, b.r * 2, b.c.A(1 - b.t / b.life), 6, b.a);
            for (int h = 0; h < 3; h++) { var p = HelpAt(h) + new Vector2(HelpR * .78f, HelpR * .72f); Page.Put(high, p.x, p.y, 40, 40, Color.white, 5); Page.Word(R.help[h].ToString(), p.x, p.y - 1, 22, R.help[h] > 0 ? Gold : C("#9FB0C8"), None); }
            Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, Hud.Top + 30, 41, Ink, Cloth); Teaching();
        }
        void Teaching()
        {
            if (Bot || Over || R.over || Hud.quiet || R.wait > 0 || laid > 0 || sceneT < .8f) return; var off = new Vector2(3, 9); if (!broke) { int i = Good(out _); if (i >= 0 && !Busy) Teach.Tap((R.tiles[i].at == TrioRules.At.Row ? Wait_(R.tiles[i].place) : Home(R.tiles[i])) + off); return; } if (backed || R.tray.Count < 5 || quiet < 2.5f || !R.Can(2)) return; Good(out int n); if (n < 2) Teach.Tap(HelpAt(2) + off);
        }
    }
}
