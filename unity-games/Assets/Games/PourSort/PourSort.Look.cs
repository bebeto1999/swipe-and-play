using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Pour Sort looks and sounds like: eight drinks in clear jars, half of them on a shelf of glass across a white window, half on its sill. The light comes from behind.</summary>
    public sealed partial class PourSort
    {
        // ------------------------------------------------------------------ sounds
        /// <summary>1 a jar is lifted. 2 it is put down. 3 a drink runs, higher the fuller the jar. 4 that does not go. 5 a lid snaps, a note higher for each jar in the row. 6 the whole shelf in one row. 7 a shelf is done. 8 new jars are set down. 9 the spare jar. 10 a pour is taken back. 11 three pours are left. 12 the end.</summary>
        enum Sfx { Up = 1, Down, Pour, No, Snap, Flare, Done, Set, Spare, Undo, Few, End }
        protected override void DefineSounds(Synth s)
        {
            float Glass(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2.76f) * Mathf.Exp(-t * 16) + .22f * Synth.Sin(t, hz * 5.4f) * Mathf.Exp(-t * 34)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 1600); float Stone(float t, float hz) => t < 0 ? 0 : Synth.Slide(t, hz * 1.6f, hz, 80) * Mathf.Exp(-t * 46) * Mathf.Min(1, t * 1500); float Note(float t, float midi, float d) => t < 0 ? 0 : (Synth.Sin(t, Synth.Hz(midi)) + .3f * Synth.Sin(t, Synth.Hz(midi) * 3.93f) * Mathf.Exp(-t * 26)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 700);
            s.Sfx((int)Sfx.Up, .3f, t => Glass(t, 1480, .07f) * .4f); s.Sfx((int)Sfx.Down, .2f, t => Stone(t, 300) * .6f + Glass(t, 1180, .04f) * .28f);
            { float a = 0, b = 0; s.Sfx((int)Sfx.Pour, .62f, t => { float n = Synth.Noise(); a += (n - a) * .22f; b += (a - b) * .08f; float env = Mathf.Min(1, t * 14) * Mathf.Clamp01((.62f - t) * 7), o = (a - b) * .5f; for (int i = 0; i < 7; i++) { float u = t - .03f - i * .078f; if (u > 0) o += Synth.Slide(u, 330 + 46 * i, 620 + 70 * i, 18) * Mathf.Exp(-u * 34) * Mathf.Min(1, u * 400) * .42f; } return o * env; }); }
            s.Sfx((int)Sfx.No, .22f, t => (Stone(t, 190) + Stone(t - .07f, 170)) * .6f); s.Sfx((int)Sfx.Snap, .7f, t => Synth.Noise() * Mathf.Exp(-t * 240) * .5f + Stone(t, 420) * .5f + Note(t - .01f, 72, .22f) * .5f + Glass(t, 1046, .12f) * .16f);
            s.Sfx((int)Sfx.Flare, 1.9f, t => { float o = 0; int[] k = { 60, 64, 67, 72, 76, 79, 84 }; for (int i = 0; i < 7; i++) o += Note(t - i * .06f, k[i] + 12, .55f); return o * .17f + Song.Pad(t, Synth.Hz(60), 1) * .16f * Mathf.Exp(-t * 1.6f); }); s.Sfx((int)Sfx.Done, 1.1f, t => { float o = 0; int[] k = { 67, 72, 76 }; for (int i = 0; i < 3; i++) o += Note(t - i * .11f, k[i], .32f); return o * .34f; });
            s.Sfx((int)Sfx.Set, .8f, t => { float o = 0; for (int i = 0; i < 5; i++) o += Stone(t - i * .09f, 260 + 20 * (i % 3)) * .5f + Glass(t - i * .09f, 1100 + 130 * (i * 2 % 5), .04f) * .2f; return o; }); s.Sfx((int)Sfx.Spare, .7f, t => Stone(t, 280) * .6f + Glass(t, 1320, .2f) * .35f + Note(t - .06f, 79, .2f) * .3f);
            { float a = 0; s.Sfx((int)Sfx.Undo, .4f, t => { a += (Synth.Noise() - a) * .3f; float o = a * .35f * Mathf.Sin(Mathf.Clamp01(t / .3f) * Mathf.PI); for (int i = 0; i < 4; i++) { float u = t - i * .06f; if (u > 0) o += Synth.Slide(u, 700 - 90 * i, 420 - 60 * i, 18) * Mathf.Exp(-u * 34) * Mathf.Min(1, u * 400) * .4f; } return o; }); } s.Sfx((int)Sfx.Few, .6f, t => Note(t, 69, .16f) * .4f + Note(t - .14f, 64, .2f) * .4f);
            s.Sfx((int)Sfx.End, 2.4f, t => { float o = 0; int[] k = { 72, 67, 64, 60, 55 }; for (int i = 0; i < 5; i++) o += Note(t - i * .2f, k[i], .6f); return o * .26f + Song.Pad(t, Synth.Hz(48), 1) * .14f * Mathf.Exp(-t * 1.2f); });
            // a nylon guitar and a soft marimba, 84 beats, C major
            Song.Voice nylon = (t, hz, len) => (Synth.Sin(t, hz) + .38f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 9) + .12f * Synth.Sin(t, hz * 3) * Mathf.Exp(-t * 18)) * Mathf.Exp(-t * 3.4f) * Mathf.Min(1, t * 240);
            var m = new Song { bpm = 84, bars = 8, gain = .42f }; int[] root = { 48, 45, 41, 43, 48, 52, 41, 43 }; int[][] ch = { new[] { 60, 64, 67, 71 }, new[] { 60, 64, 67, 69 }, new[] { 57, 60, 65, 69 }, new[] { 59, 62, 65, 67 }, new[] { 60, 64, 67, 72 }, new[] { 59, 64, 67, 71 }, new[] { 57, 60, 64, 69 }, new[] { 59, 62, 67, 71 } }; int[] way = { 0, 2, 1, 3, 2, 1, 3, 2 };
            for (int q = 0; q < 8; q++) { float o = q * 4; m.Add(Song.Bass, o, 1.8f, root[q], .22f, .5f); m.Add(Song.Bass, o + 2.5f, 1, root[q] + (q % 2 == 0 ? 7 : 0), .14f, .3f); for (int i = 0; i < 8; i++) m.Add(nylon, o + i * .5f + (i % 2) * .03f, .7f, ch[q][way[i]], i % 4 == 0 ? .15f : .095f, .7f); m.Add(Song.Shaker, o + 1, .2f, 60, .06f); m.Add(Song.Shaker, o + 3, .2f, 60, .06f); }
            (float, float, int)[] tune = { (0, 1, 79), (1.5f, .5f, 76), (2, 1.5f, 72), (4.5f, .5f, 74), (5, 1, 76), (6.5f, 1, 69), (8, 1, 72), (9.5f, .5f, 74), (10, 1.5f, 77), (12.5f, .5f, 76), (13, 2, 74), (16, 1, 79), (17.5f, .5f, 81), (18, 1.5f, 84), (20.5f, .5f, 83), (21, 2, 79), (24, 1, 77), (25.5f, .5f, 76), (26, 1.5f, 72), (28.5f, .5f, 71), (29, 2.4f, 74) }; foreach (var (w, l, n) in tune) m.Add(Song.Marimba, w, l, n, .17f, .5f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours and places
        static Color C(string h) => Gfx.Hex(h); static readonly Color Ink = C("#24405A"), None = new(0, 0, 0, 0), White = Color.white; static readonly Color[] SKY = { C("#DDEFF7"), C("#EAF4F8"), C("#FBE9D6"), C("#F9DDE4") };
        /// <summary>0 strawberry, 1 orange, 2 lemon, 3 mint, 4 blueberry, 5 lavender, 6 rose, 7 elderberry.</summary>
        static readonly Color[] DRINK = { C("#E5344A"), C("#FF8A1F"), C("#FFD92E"), C("#2FB56B"), C("#3B4FC4"), C("#A77BE0"), C("#FF9EBB"), C("#4A1B3B") };
        static readonly int[][] SETS = { new[] { 0, 2, 4 }, new[] { 1, 4, 3 }, new[] { 2, 0, 3 }, new[] { 6, 4, 2 } };
        float KeyY => Hud.H - (Hud.H > 850 ? 62 : 38); Rect UndoKey => new(14, KeyY - 32, 118, 64); Rect SpareKey => new(280, KeyY - 32, 118, 64);
        float JH => Mathf.Min(192, (KeyY - 44 - (Hud.Top + 78) - 44) / 2); const float JW = 66; float Free => KeyY - 44 - (Hud.Top + 78) - 44 - 2 * JH; float Back0 => Hud.Top + 78 + Free * .35f + JH; float Front0 => Back0 + 44 + Free * .3f + JH;
        int Behind(int n) => n / 2; /* 5 jars: 2 behind, 3 in front; 6: 3 and 3; 7: 3 and 4; 8: 4 and 4 */
        /// <summary>The middle of the foot of a jar. The spare one joins those behind.</summary>
        Vector2 Foot(int i) { int plain = spareAt >= 0 ? view.Count - 1 : view.Count, back = Behind(plain); bool behind = i < back || i == spareAt; int n = behind ? back + (spareAt >= 0 ? 1 : 0) : plain - back, k = i == spareAt ? n - 1 : behind ? i : i - back; float step = n >= 5 ? 73 : 80; return new Vector2((behind && n >= 5 ? 206 : 202) + (k - (n - 1) / 2f) * step, behind ? Back0 : Front0); }
        int Under(Vector2 p) { int best = -1; float near = 41; for (int i = 0; i < view.Count; i++) { var f = Foot(i); if (p.y < f.y - JH - 27 || p.y > f.y + 27 || p.x > 350 && Mathf.Abs(p.y - Hud.H * .62f) < 34) continue; float d = Mathf.Abs(p.x - f.x); if (d < near) { near = d; best = i; } } return best; }

        // ------------------------------------------------------------------ what moves: the picture has its own jars, a pour behind the rules
        sealed class Jug { public readonly int[] col = new int[4]; public float level; public bool closed; public float lid = -1, up, slosh, sloshT = 9; } readonly List<Jug> view = new(), gone = new(); readonly float[] shake = new float[12]; int spareAt = -1;
        struct Act { public PourRules.Ev kind_; public int kind, a, b, n; public List<int>[] deal; } readonly Queue<Act> acts = new(); Act cur; float curT, sceneT, shown, endT, setT, goneT, flare, fewT, rowA, spareT, dropT; int viewShelf, pours, pourShown, owed; /* points of the saved pours that are still to be counted */ readonly List<int> row = new(), rowOld = new(); readonly int[] drink = new int[6]; Vector2 pourAt; float pourTurn; Material ground, low, mid, high, top; struct Bit { public Vector2 p, v; public float t; public Color c; } readonly List<Bit> bits = new();
        const float GO = .20f, RUN = .17f, HOME = .18f; float PourTime(int n) => GO + .10f + RUN * n + HOME; bool Busy => acts.Count + (cur.kind != 0 ? 1 : 0) >= 3 || viewShelf != R.shelf || Shelving; bool Shelving { get { foreach (var a in acts) if (a.deal != null) return true; return setT < .25f; } }
        protected override void Build() { ground = Page.Mat(2900, "GROUND"); low = Page.Mat(2910); mid = Page.Mat(2920); high = Page.Mat(2930); top = Page.Mat(2940); }
        void LookBegin() { acts.Clear(); cur = default; curT = ranBy = pourTurn = 0; pourAt = Vector2.zero; System.Array.Clear(drink, 0, 6); level = 0; owed = 0; ran = false; goneSpare = -1; /* a run may be begun anew in the middle of a pour */ bits.Clear(); gone.Clear(); row.Clear(); rowOld.Clear(); for (int i = 0; i < 12; i++) shake[i] = 0; sceneT = endT = flare = rowA = 0; goneT = fewT = spareT = dropT = 9; R.said.Clear(); shown = R.score; Table(R.jars.ToArray(), R.shelf); for (int i = 0; i < view.Count; i++) if (R.closed[i]) { view[i].closed = true; view[i].lid = 9; } pours = pourShown = R.pours; if (preview) setT = 9; Page.Eye(); }
        void Table(List<int>[] deal, int shelf)
        {
            view.Clear(); spareAt = -1; sel = -1; viewShelf = shelf; setT = 0; int k = PourRules.COLOURS[shelf]; var r = new System.Random((int)(R.made * 7919 + shelf * 31 + (R.score + 1) * 13)); if (preview) r = new System.Random(3); if (k == 3) { var t = SETS[r.Next(SETS.Length)]; for (int i = 0; i < 3; i++) drink[i] = t[i]; }
            else { var o = new List<int> { 0, 1, 2, 3, 4, 5, 6, 7 }; o.Remove(r.Next(2) == 0 ? 0 : 6); while (o.Count > k) { int i = r.Next(o.Count); if (o[i] is 2 or 4) continue; o.RemoveAt(i); } for (int i = 0; i < k; i++) { int j = r.Next(o.Count); drink[i] = o[j]; o.RemoveAt(j); } }
            foreach (var j in deal) { var g = new Jug { level = j.Count }; for (int i = 0; i < 4; i++) g.col[i] = i < j.Count ? drink[j[i]] : -1; view.Add(g); }
        }
        void Heard() { foreach (var e in R.said) if (e.ev == PourRules.Ev.Saved) owed = e.n; foreach (var e in R.said) acts.Enqueue(new Act { kind = 1, kind_ = e.ev, a = e.a, b = e.b, n = e.n, deal = e.ev == PourRules.Ev.Shelf ? R.jars.ConvertAll(x => new List<int>(x)).ToArray() : null }); R.said.Clear(); }
        void Splash(Vector2 at, Color c, int n) { for (int i = 0; i < n; i++) bits.Add(new Bit { p = at, v = new Vector2(((float)dice.NextDouble() - .5f) * 150, -60 - 130 * (float)dice.NextDouble()), c = c }); }
        /// <summary>True: this one takes time.</summary>
        bool Begins(Act a)
        {
            switch (a.kind_)
            {
                case PourRules.Ev.Pour: { var A = view[a.a]; var B = view[a.b]; int f = Mathf.RoundToInt(B.level); int c = A.col[Mathf.RoundToInt(A.level) - 1]; for (int i = 0; i < a.n; i++) B.col[f + i] = c; pours--; dropT = 0; Snd.Play((int)Sfx.Up, .25f, 1.1f); return true; }
                case PourRules.Ev.Close: { var B = view[a.a]; B.closed = true; B.lid = 0; if (a.b == 1) { rowOld.Clear(); row.Clear(); } row.Add(a.a); rowA = 1; Snd.Play((int)Sfx.Snap, .6f, Mathf.Pow(2, new[] { 0, 2, 4, 7, 9, 12 }[Mathf.Min(5, a.b - 1)] / 12f)); var f = Foot(a.a); Hud.PopHud("+" + a.n, f.x, f.y - JH - 30, 24, Ink, White, .9f, 16); Splash(f - new Vector2(0, JH + 4), White, 6); return false; }
                case PourRules.Ev.Row: flare = 1; Snd.Play((int)Sfx.Flare, .7f); Hud.PopHud("+" + a.n, 206, Back0 - JH * .45f, 44, Ink, White, 1.5f, 24); return false;
                case PourRules.Ev.Done: Snd.Play((int)Sfx.Done, .5f, 1 + .06f * a.a); Hud.PopHud("+" + a.n, 206, Front0 - JH * .45f, 36, Ink, White, 1.2f, 22); return true; case PourRules.Ev.Saved: Hud.PopHud("+" + a.n, 206, Hud.Top + (Hud.H > 700 ? 74 : 64), 24, Ink, White, 1.9f, 0); return true; case PourRules.Ev.Shelf: gone.Clear(); gone.AddRange(view); goneSpare = spareAt; goneT = 0; Table(a.deal, a.a); row.Clear(); pours += a.n + PourRules.EXTRA[a.a]; Snd.Play((int)Sfx.Set, .5f); hint = R.Hint(); return true;
                case PourRules.Ev.Spare: spareAt = view.Count; view.Add(new Jug { col = { [0] = -1, [1] = -1, [2] = -1, [3] = -1 } }); spareT = 0; pours -= a.n; Snd.Play((int)Sfx.Spare, .55f); return false; case PourRules.Ev.Few: fewT = 0; Snd.Play((int)Sfx.Few, .5f); return false;
                case PourRules.Ev.Undo: { var A = view[a.a]; var B = view[a.b]; int f = Mathf.RoundToInt(A.level), g = Mathf.RoundToInt(B.level); for (int i = 0; i < a.n; i++) { A.col[f + i] = B.col[g - 1 - i]; B.col[g - 1 - i] = -1; } A.level += a.n; B.level -= a.n; A.sloshT = B.sloshT = 0; pours++; Snd.Play((int)Sfx.Undo, .5f); return false; }
            }
            return false;
        }
        int goneSpare = -1; bool ran;
        void Lively(float dt)
        {
            sceneT += dt; setT += dt; goneT += dt; fewT += dt; spareT += dt; dropT += dt; if (Over) endT += dt; flare = Mathf.MoveTowards(flare, 0, dt * .75f); for (int i = 0; i < 12; i++) shake[i] = Mathf.MoveTowards(shake[i], 0, dt * 4); if (R.row == 0 && cur.kind == 0 && acts.Count == 0) rowA = Mathf.MoveTowards(rowA, 0, dt * 2.2f);
            for (int i = 0; i < view.Count; i++) { var j = view[i]; if (j.closed) j.lid += dt; j.sloshT += dt; j.up = Mathf.Lerp(j.up, sel == i ? 1 : 0, Ease.K(22, dt)); } for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.t += dt; b.v.y += 520 * dt; b.p += b.v * dt; if (b.t > .6f) bits.RemoveAt(i); else bits[i] = b; }
            { int to = R.score - owed; shown = Mathf.MoveTowards(shown, to, Mathf.Max(40, (to - shown) * 8) * dt); } if (pourShown != pours) pourShown = pours;
            float step = dt * (acts.Count > 0 ? 1.55f : 1); while (true)
            {
                if (cur.kind == 0) { if (acts.Count == 0) return; cur = acts.Dequeue(); curT = 0; ran = false; if (!Begins(cur)) { cur = default; continue; } } curT += step; step = 0; float all = cur.kind_ == PourRules.Ev.Pour ? PourTime(cur.n) : cur.kind_ == PourRules.Ev.Done ? .75f : cur.kind_ == PourRules.Ev.Saved ? 1.5f : .30f; if (cur.kind_ == PourRules.Ev.Saved) { int left = Mathf.CeilToInt(cur.a * (1 - Mathf.Clamp01((curT - .3f) / .9f))); if (left != pours) dropT = 0; pours = left; owed = 5 * left; }
                if (cur.kind_ == PourRules.Ev.Pour)
                {
                    var A = view[cur.a]; var B = view[cur.b]; float w = Mathf.Clamp01((curT - GO - .05f) / (RUN * cur.n)), from = Mathf.Round(A.level + ranBy), to = Mathf.Round(B.level - ranBy); if (curT > GO && !ran) { ran = true; Snd.Play((int)Sfx.Pour, .5f, .84f + .07f * to); }
                    A.level = from - cur.n * w; B.level = to + cur.n * w; ranBy = cur.n * w; float lev = A.level; int side = Foot(cur.b).x > 206 ? -1 : 1; if (Mathf.Abs(Foot(cur.b).x - Foot(cur.a).x) > 1 && cur.a != cur.b) side = Foot(cur.b).x < 150 ? 1 : Foot(cur.b).x > 262 ? -1 : Foot(cur.a).x > Foot(cur.b).x ? 1 : -1; /* side 1: it stands to the right of the other one and leans to the left */
                    float turn = side * Mathf.Min(82, Mathf.Atan((4.45f - lev) * (JH - 26) / 4 / (JW / 2 - 4)) * Mathf.Rad2Deg), rad = turn * Mathf.Deg2Rad; var lip = new Vector2(-side * (JW / 2 - 1), JH / 2); /* y up */ var mouth = Foot(cur.b) - new Vector2(0, JH + 10); var turned = new Vector2(lip.x * Mathf.Cos(rad) - lip.y * Mathf.Sin(rad), lip.x * Mathf.Sin(rad) + lip.y * Mathf.Cos(rad)); var there = new Vector2(mouth.x + side * 3 - turned.x, mouth.y + turned.y); var home = Foot(cur.a) - new Vector2(0, JH / 2);
                    float k = Ease.S(curT / GO) * (1 - Ease.S((curT - (all - HOME)) / HOME)); pourAt = Vector2.Lerp(home, there, k) - new Vector2(0, 30 * Mathf.Sin(k * Mathf.PI) * (curT < all / 2 ? 1 : .4f)); pourTurn = turn * k; if (w >= 1 && B.sloshT > .5f) B.sloshT = 0;
                    if (curT >= all) { for (int i = Mathf.RoundToInt(from) - cur.n; i < Mathf.RoundToInt(from); i++) A.col[i] = -1; A.level = from - cur.n; B.level = to + cur.n; A.sloshT = 0; ranBy = 0; Snd.Play((int)Sfx.Down, .3f); }
                }
                if (curT < all) return; cur = default;
            }
        }
        float ranBy;
        void Ended() { Snd.Duck(.4f, 1, .6f); Snd.Play((int)Sfx.End, .7f); }

        // ------------------------------------------------------------------ the picture
        /// <summary>A jar with what is in it. The four drinks are packed in the first number, the level is the second, the lean the third.</summary>
        void Vessel(Material m, Vector2 c, Jug j, float turn, float glow, float a) { float pack = 0; for (int i = 3; i >= 0; i--) pack = pack * 9 + (j.col[i] + 1); float sl = j.sloshT < 1.2f ? .16f * Mathf.Exp(-j.sloshT * 3.4f) * Mathf.Sin(j.sloshT * 21) : 0; Page.Put(m, c.x, c.y, JW + 24, JH + 24, new Color(pack, j.level, turn * Mathf.Deg2Rad + sl, a), 0, glow, turn); }
        void Lid(Material m, Vector2 foot, Jug j, float a) { if (!j.closed) return; float k = Mathf.Clamp01(j.lid / .16f), y = -26 * (1 - Ease.In(k)), sq = j.lid < .3f && k >= 1 ? 1 - .3f * Mathf.Sin((j.lid - .16f) / .14f * Mathf.PI) : 1; Page.Put(m, foot.x, foot.y - JH - 6 + y, JW + 30, 46, White.A(a * Mathf.Clamp01(k * 3 + .1f)), 1, 0, (1 - k) * 18, 1, sq); }
        void Stand(List<Jug> jars, float slide, float a, bool hot)
        {
            for (int i = 0; i < jars.Count; i++)
            {
                var j = jars[i]; var f = Foot(i); f.x += slide; bool pouring = hot && cur.kind != 0 && cur.kind_ == PourRules.Ev.Pour && cur.a == i; float up = 16 * j.up, sx = shake[i] * 5 * Mathf.Sin(shake[i] * 26); if (hot && i == spareAt) f.y -= 60 * Mathf.Exp(-spareT * 9) * Mathf.Max(0, Mathf.Cos(spareT * 9));
                bool onSill = f.y > Back0 + 20; Page.Put(low, f.x, f.y + 3, JW + 26, 16, C("#33566E").A(.26f * a * (1 - j.up * .5f)), 3); int n = Mathf.RoundToInt(j.level); if (n > 0) { for (int k = 0; k < n; k++) if (j.col[k] >= 0) Page.Put(low, f.x + 5 + k * 5, f.y + 12 + (onSill ? 7 : 3) * k, JW + 8, onSill ? 26 : 12, DRINK[j.col[k]].A((onSill ? .30f : .16f) * a), 3); }
                if (pouring) continue; Vessel(mid, new Vector2(f.x + sx, f.y - JH / 2 - up), j, 0, j.up, a); Lid(high, f, j, a);
            }
        }
        protected override void Draw()
        {
            Page.Eye(); float turnT = Mathf.Clamp01(setT / .8f); Color sky = Color.Lerp(SKY[Mathf.Max(0, viewShelf - 1)], SKY[viewShelf], viewShelf == 0 ? 1 : Ease.S(turnT)); Shader.SetGlobalVector("_PsView", new Vector4(Hud.H, sceneT, Back0, Front0)); Shader.SetGlobalVector("_PsSky", new Vector4(sky.r, sky.g, sky.b, flare)); Shader.SetGlobalFloat("_PsJar", JH); Page.Ground(ground, White);
            bool Runs = cur.kind != 0 && cur.kind_ == PourRules.Ev.Pour;
            if (goneT < .45f) { int keep = spareAt; var now = new List<Jug>(view); view.Clear(); view.AddRange(gone); spareAt = goneSpare; Stand(gone, -460 * Ease.In(goneT / .45f), 1, false); view.Clear(); view.AddRange(now); spareAt = keep; }
            if (setT < .6f) { Stand(view, 430 * (1 - Ease.Out((setT - .08f) / .5f)), 1, false); } else Stand(view, 0, 1, true);
            /* the line that ties the row */
            if (rowA > .01f && setT > .6f && row.Count > 1) for (int i = 0; i < row.Count; i++) { var p = Foot(row[i]) - new Vector2(0, JH + 8); Page.Put(top, p.x, p.y, 20, 20, C("#FFB300").A(rowA), 6, 1); if (i == 0) continue; var q = Foot(row[i - 1]) - new Vector2(0, JH + 8); var d = p - q; float l = d.magnitude; Page.Put(top, (p.x + q.x) / 2, (p.y + q.y) / 2, l, 22, C("#FFB300").A(rowA), 6, 0, -Mathf.Atan2(d.y, d.x) * Mathf.Rad2Deg); }
            if (Runs) { var B = view[cur.b]; var f = Foot(cur.b); float w = (curT - GO - .05f) / (RUN * cur.n); if (w is > -.05f and < 1.12f) { float y0 = f.y - JH - 12, y1 = f.y - 13 - B.level * (JH - 26) / 4, cut = Mathf.Clamp01((w - 1) / .12f), head = Mathf.Clamp01((w + .05f) / .12f); y0 = Mathf.Lerp(y0, y1, cut); y1 = Mathf.Lerp(y0, y1, head); int c = B.col[Mathf.Clamp(Mathf.RoundToInt(B.level - ranBy), 0, 3)]; if (c >= 0) Page.Put(low, f.x, (y0 + y1) / 2, 9, Mathf.Max(6, y1 - y0 + 6), DRINK[c], 4); } Vessel(high, pourAt, view[cur.a], pourTurn, 0, 1); }
            foreach (var b in bits) Page.Put(top, b.p.x, b.p.y, 9, 9, b.c.A(1 - b.t / .6f), 6, 1);
            /* what is above: the pours that are left, the score */
            float y = Hud.Top + 30; { float few = pours <= 3 && !Over ? 1 : 0, sway = few * 14 * Mathf.Sin(sceneT * 5), pop = 1 + .25f * Mathf.Exp(-dropT * 9); Page.Put(mid, 36, y, 44 * pop, 44 * pop, C("#2B8FD0"), 7, few, sway); Hud.Text(Mathf.Max(0, pourShown).ToString(), 76, y + 1, 30, Ink, White); } Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, y, 40, Ink, White);
            for (int i = 0; i < 4; i++) Page.Put(mid, 322 + i * 21, y, 15, 15, i < viewShelf ? Ink : i == viewShelf ? C("#FFB300") : C("#A9C3D0"), 6, 1);
            /* the two keys */
            { bool u = R.CanUndo && !Over && acts.Count == 0; Key_(UndoKey, u, 0, 0); bool s = R.CanSpare && !Over; float g = R.stuck && s ? .5f + .5f * Mathf.Sin(sceneT * 6) : 0; Key_(SpareKey, s, 1, g); if (R.sparesUsed > 0) { Page.Put(high, SpareKey.xMax - 38, KeyY, 24, 24, C("#2B8FD0"), 7); Hud.Text("5", SpareKey.xMax - 18, KeyY + 1, 24, s ? Ink : Ink.A(.6f), None); } }
            if (Bot || Over || Hud.quiet || setT < .7f) return; bool idle = cur.kind == 0 && acts.Count == 0;
            if (R.stuck && R.CanSpare && !spared) Teach.Tap(SpareKey.center); else if (idle && R.shelf == 0 && (!poured || still > 8) && hint.a >= 0) { int to = sel < 0 ? hint.a : sel == hint.a ? hint.b : -1; if (to < 0 && !poured) for (int i = 0; i < R.jars.Count; i++) if (R.Can(sel, i) && !(R.jars[i].Count == 0 && PourRules.One(R.jars[sel]))) { to = i; break; } if (to < 0) to = sel; /* another jar is lifted: put it down first */ var f = Foot(to); Teach.Tap(new Vector2(f.x + 4, f.y - JH * .42f)); }
        }
        void Key_(Rect r, bool on, int icon, float glow) => Page.Put(mid, r.center.x, r.center.y, r.width + 24, r.height + 24, (on ? Color.Lerp(White, C("#FFE680"), glow) : C("#E3EBEF")).A(on ? 1 : .8f), 5, icon + (on ? 10 : 0), 0, 1 + .05f * glow, 1 + .05f * glow);
    }
}
