using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Mahjong Match looks and sounds like: evening, ivory tiles with jade backs on a tray of red lacquer, a gold picture under them, a paper lamp at the upper left.</summary>
    public sealed partial class MahjongMatch
    {
        // ------------------------------------------------------------------ sounds
        /// <summary>1 a tile is chosen. 2 it is put down. 3 a blocked tile knocks. 4 a pair, two tiles clack. 5 two that differ. 6 the lamp climbs, a note higher each step. 7 the lamp sinks a step. 8 the tiles are shuffled. 9 two twins nod. 10 the mound lands. 11 the gold picture. 12 the end.</summary>
        enum Sfx { Pick = 1, Down, Blocked, Pair, Wrong, Lamp, Sink, Shuffle, Nod, Land, Gold, End }
        protected override void DefineSounds(Synth s)
        {
            float Bone(float t, float hz) => t < 0 ? 0 : (Synth.Sin(t, hz) + .6f * Synth.Sin(t, hz * 2.31f) + .3f * Synth.Sin(t, hz * 3.9f)) * Mathf.Exp(-t * 75) * Mathf.Min(1, t * 2400); float Wood(float t, float hz) => t < 0 ? 0 : Synth.Slide(t, hz * 1.5f, hz, 70) * Mathf.Exp(-t * 32) * Mathf.Min(1, t * 1500);
            float Silk(float t, float midi, float d) { if (t < 0) return 0; float hz = Synth.Hz(midi); return (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 7) + .32f * Synth.Sin(t, hz * 3) * Mathf.Exp(-t * 12) + .2f * Synth.Sin(t, hz * 4.01f) * Mathf.Exp(-t * 20)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 900); }
            s.Sfx((int)Sfx.Pick, .16f, t => Bone(t, 1250) * .5f + Wood(t, 310) * .25f); s.Sfx((int)Sfx.Down, .18f, t => Bone(t, 980) * .3f + Wood(t, 240) * .5f); s.Sfx((int)Sfx.Blocked, .24f, t => (Wood(t, 165) + .8f * Wood(t - .075f, 150)) * .6f);
            { float a = 0; s.Sfx((int)Sfx.Pair, .55f, t => { float n = Synth.Noise(); a += (n - a) * .5f; return Bone(t, 1400) * .55f + Bone(t - .035f, 1160) * .55f + Wood(t - .03f, 260) * .4f + (n - a) * .10f * Mathf.Exp(-Mathf.Abs(t - .16f) * 14); }); }
            s.Sfx((int)Sfx.Wrong, .4f, t => Wood(t, 210) * .5f + Wood(t - .09f, 178) * .5f + Silk(t - .02f, 50, .10f) * .22f); s.Sfx((int)Sfx.Lamp, .9f, t => Silk(t, 62, .32f) * .42f); s.Sfx((int)Sfx.Sink, .6f, t => Silk(t, 55, .2f) * .16f);
            s.Sfx((int)Sfx.Shuffle, 1.15f, t => { float o = 0; for (int i = 0; i < 16; i++) o += Bone(t - i * .058f - .012f * (i * 7 % 3), 900 + 130 * (i * 5 % 7)) * .3f * (i < 8 ? .5f + i * .06f : 1 - (i - 8) * .07f) + Wood(t - i * .058f, 230 + 20 * (i % 4)) * .16f; return o; });
            s.Sfx((int)Sfx.Nod, .5f, t => Bone(t, 1050) * .22f + Silk(t - .02f, 74, .16f) * .16f); s.Sfx((int)Sfx.Land, 1.2f, t => { float o = 0; for (int i = 0; i < 14; i++) o += Bone(t - i * .066f, 860 + 90 * (i * 3 % 5)) * .22f + Wood(t - i * .066f, 200 + 16 * (i % 5)) * .24f; return o; });
            { float a = 0; int[] k = { 62, 64, 67, 69, 71, 74, 76, 79, 81, 86 }; s.Sfx((int)Sfx.Gold, 3.2f, t => { float o = 0, n = Synth.Noise(); a += (n - a) * .5f; for (int i = 0; i < 10; i++) o += Silk(t - i * .075f, k[i], .9f) * .16f; return o + (n - a) * .05f * Mathf.Sin(Mathf.Clamp01(t / 1.4f) * Mathf.PI) + Song.Pad(t, Synth.Hz(50), 1) * .13f * Mathf.Exp(-t * .9f) + Synth.Slide(t, 90, 62, 20) * Mathf.Exp(-t * 3.2f) * .3f; }); }
            s.Sfx((int)Sfx.End, 2.2f, t => { float o = 0; int[] k = { 69, 67, 64, 62, 57 }; for (int i = 0; i < 5; i++) o += Silk(t - i * .2f, k[i], .6f); return o * .24f + Song.Pad(t, Synth.Hz(45), 1) * .13f * Mathf.Exp(-t * 1.2f); });
            // plucked strings, a wooden flute and a low drum, 72 beats, five notes on D
            Song.Voice lute = (t, hz, len) => (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 7) + .3f * Synth.Sin(t, hz * 3) * Mathf.Exp(-t * 12) + .16f * Synth.Sin(t, hz * 4.01f) * Mathf.Exp(-t * 20)) * Mathf.Exp(-t * 2.6f) * Mathf.Min(1, t * 400);
            Song.Voice flute = (t, hz, len) => { float v = 1 + .0045f * Mathf.Sin(t * 31) * Mathf.Clamp01(t * 2 - .4f), e = Mathf.Min(1, t * 11) * Mathf.Clamp01((len + .25f - t) * 5); return (Synth.Sin(t, hz * v) + .14f * Synth.Sin(t, hz * 2 * v) + .05f * Synth.Sin(t, hz * 3 * v) + .05f * Synth.Noise() * Mathf.Exp(-t * 6)) * e; };
            Song.Voice drum = (t, hz, len) => Synth.Slide(t, hz * 1.7f, hz, 26) * Mathf.Exp(-t * 5.5f) * Mathf.Min(1, t * 300); var m = new Song { bpm = 72, bars = 8, gain = .42f }; int[] root = { 38, 45, 43, 38, 35, 43, 45, 38 }; int[][] ch = { new[] { 62, 66, 69, 74 }, new[] { 61, 64, 69, 76 }, new[] { 62, 67, 71, 74 }, new[] { 62, 66, 69, 78 }, new[] { 59, 66, 71, 74 }, new[] { 59, 62, 67, 74 }, new[] { 57, 64, 69, 73 }, new[] { 57, 62, 66, 74 } }; int[] way = { 0, 2, 3, 1, 2, 3 }; float[] at = { 0, .5f, 1, 2, 2.5f, 3 };
            for (int q = 0; q < 8; q++) { float o = q * 4; m.Add(Song.Bass, o, 3, root[q], .20f, .8f); m.Add(drum, o, 1, 45, .20f); if (q % 2 == 1) { m.Add(drum, o + 2.5f, 1, 50, .11f); m.Add(drum, o + 3, 1, 45, .13f); } for (int i = 0; i < 6; i++) m.Add(lute, o + at[i], 1.2f, ch[q][way[i]], i == 0 ? .13f : .085f, 1); }
            (float, float, int)[] tune = { (0, 1.5f, 81), (1.5f, .5f, 78), (2, 2, 76), (5, .5f, 74), (5.5f, .5f, 76), (6, 2, 69), (8, 1, 71), (9, 1, 74), (10, 1.5f, 79), (11.5f, .5f, 76), (12, 3, 78), (16, 1.5f, 83), (17.5f, .5f, 81), (18, 2, 78), (20.5f, .5f, 76), (21, 1, 74), (22, 1.5f, 71), (24, 1, 73), (25, 1, 76), (26, 1.5f, 81), (28, 3, 74) }; foreach (var (w, l, n) in tune) m.Add(flute, w, l, n, .085f, .3f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours and places
        static Color C(string h) => Gfx.Hex(h); static readonly Color Gold = C("#F9CE72"), Dark = C("#3A0A0B"), White = Color.white, Shade = C("#22040A");
        /// <summary>Half a tile across and down.</summary>
        float V => Mathf.Min(35, (Hud.H - 22 - Head) / 16); float U => V * .754f; float Head => Hud.Top + 74; float Top0 => Head + Mathf.Max(0, Hud.H - 22 - Head - 16 * V) * .42f; const float LX = 4.4f, LY = 5.6f;
        Vector2 Spot(int c, int r, int l) => new(206 + 5 + (c + 1 - 7) * U - l * LX, Top0 + (r + 1) * V - l * LY); Vector2 At(int i) { var q = R.tiles[i]; return Spot(q.c, q.r, q.l); }
        /// <summary>The tile under a thumb: the one on top; beside a free tile eight pixels still count for it.</summary>
        int Under(Vector2 p)
        {
            int best = -1, near = -1; float dn = 9.2f; foreach (var q in R.tiles) { if (q.gone) continue; var c = At(q.id); float dx = Mathf.Abs(p.x - c.x) - U, dy = Mathf.Abs(p.y - c.y) - V; if (dx <= 0 && dy <= 0) { if (best < 0 || q.l > R.tiles[best].l) best = q.id; } else { float d = Mathf.Max(dx, dy); if (d < dn && R.IsFree(q.id)) { dn = d; near = q.id; } } }
            return best >= 0 && R.IsFree(best) ? best : near >= 0 ? near : best;
        }

        // ------------------------------------------------------------------ what moves
        struct Fly { public int k, i; public Vector2 a, b; public float t; public bool last; } readonly List<Fly> flying = new(); struct Bit { public Vector2 p, v; public float t, r; } readonly List<Bit> bits = new();
        readonly float[] nod = new float[60], shake = new float[60], lift = new float[60], open = new float[60]; readonly Vector2[] from = new Vector2[60]; readonly int[] fromK = new int[60]; float sceneT, setT, shufT, endT, lampT, wrongT, glow, shown; Material ground, high, top; readonly Material[] lay = new Material[4], cast = new Material[4]; readonly List<MahjongRules.T> sorted = new();
        protected override void Build() { ground = Page.Mat(2900, "GROUND"); for (int i = 0; i < 4; i++) { cast[i] = Page.Mat(2910 + 10 * i); lay[i] = Page.Mat(2915 + 10 * i); } high = Page.Mat(2960); top = Page.Mat(2970); }
        /// <summary>The lamp is bright at step 12; what comes after is a little more.</summary>
        static float Bright(float step) => step <= 12 ? step / 12 : 1 + .2f * (step - 12) / (MahjongRules.STEPS - 12);
        void Sort() { sorted.Clear(); foreach (var q in R.tiles) if (!q.gone) sorted.Add(q); sorted.Sort((a, b) => a.l != b.l ? a.l - b.l : a.r != b.r ? a.r - b.r : a.c - b.c); }
        void LookBegin() { flying.Clear(); bits.Clear(); for (int i = 0; i < 60; i++) { nod[i] = 9; shake[i] = lift[i] = 0; open[i] = R.IsFree(i) ? 1 : 0; fromK[i] = R.tiles[i].k; from[i] = At(i); } sceneT = endT = 0; shufT = lampT = wrongT = 9; setT = preview ? 9 : 0; shown = R.score; glow = Bright(R.step); Sort(); Page.Eye(); if (!preview) Snd.Play((int)Sfx.Land, .5f); }
        void Dust(Vector2 at, int n, float k = 1) { for (int i = 0; i < n; i++) { float a = (float)dice.NextDouble() * 6.283f, v = (40 + 120 * (float)dice.NextDouble()) * k; bits.Add(new Bit { p = at, v = new Vector2(Mathf.Cos(a) * v, Mathf.Sin(a) * v), r = 3 + 3.5f * (float)dice.NextDouble(), t = -.12f }); } }
        void Heard()
        {
            foreach (var e in R.events) switch (e.e)
            {
                case MahjongRules.Ev.Pick: Snd.Play((int)Sfx.Pick, .5f, .97f + .06f * (float)dice.NextDouble()); break; case MahjongRules.Ev.Down: Snd.Play((int)Sfx.Down, .4f); break; case MahjongRules.Ev.Blocked: if (e.b >= 0) nod[e.b] = 0; Snd.Play((int)Sfx.Blocked, .45f); break; case MahjongRules.Ev.Wrong: shake[e.a] = shake[e.b] = 1; wrongT = 0; Snd.Play((int)Sfx.Wrong, .5f); break;
                case MahjongRules.Ev.Pair: { Vector2 a = At(e.a), b = At(e.b), m = (a + b) / 2; m.x = Mathf.Clamp(m.x, 60, 350); bool last = R.left == 0; float w = U - 1; int s = a.x <= b.x ? -1 : 1; flying.Add(new Fly { k = R.tiles[e.a].k, i = e.a, a = a, b = last ? new Vector2(LampX, LampY) : m + new Vector2(s * w, 0), last = last }); flying.Add(new Fly { k = R.tiles[e.b].k, i = e.b, a = b, b = last ? new Vector2(LampX, LampY) : m - new Vector2(s * w, 0), last = last }); Snd.Play((int)Sfx.Pair, .6f); Dust(last ? m : m, 9); if (!last) { float y = m.y - V; Hud.PopHud("+" + e.n, Mathf.Min(m.x, Mathf.Abs(y - 11 - Hud.H * .62f) < 80 ? 304 : 370), y, 26, Gold, Dark, .9f, 22); } Sort(); break; }
                case MahjongRules.Ev.Lamp: if (e.b > 0) { lampT = 0; Snd.Play((int)Sfx.Lamp, .42f, Snd.Step5(Mathf.Min(11, e.a - 1))); } else Snd.Play((int)Sfx.Sink, .3f, Snd.Step5(Mathf.Min(11, e.a - 1))); break; case MahjongRules.Ev.Nod: nod[e.a] = nod[e.b] = 0; Snd.Play((int)Sfx.Nod, .4f); break;
                case MahjongRules.Ev.Shuffle: shufT = 0; Snd.Play((int)Sfx.Shuffle, .6f); Sort(); break; case MahjongRules.Ev.Clear: Snd.Play((int)Sfx.Gold, .8f); if (e.a > 0) Hud.PopHud("+" + e.a, 206, Hud.H * .42f, 44, Gold, Dark, 2.2f, 24); if (e.b > 0) Hud.PopHud("+" + e.b, 206, Hud.H * .42f + 52, 34, Gold, Dark, 2.2f, 24); break;
            }
            R.events.Clear();
        }
        void Lively(float dt)
        {
            sceneT += dt; setT += dt; lampT += dt; wrongT += dt; float was = shufT; shufT += dt; if (R.over) endT += dt; glow = Mathf.Lerp(glow, R.cleared ? 1.3f : R.step < 2 ? .07f : Bright(R.step - 1 + (float)R.Burns), Ease.K(5, dt)); shown = Mathf.MoveTowards(shown, R.score, Mathf.Max(60, (R.score - shown) * 7) * dt);
            for (int i = 0; i < 60; i++) { nod[i] += dt; shake[i] = Mathf.MoveTowards(shake[i], 0, dt * 3.4f); lift[i] = Mathf.Lerp(lift[i], R.picked == i ? 1 : 0, Ease.K(24, dt)); open[i] = Mathf.Lerp(open[i], R.IsFree(i) ? 1 : 0, Ease.K(9, dt)); if (shufT > .55f && (was <= .55f || shufT > 1.3f)) { from[i] = At(i); fromK[i] = R.tiles[i].k; } }
            for (int i = flying.Count - 1; i >= 0; i--) { var f = flying[i]; f.t += dt; if (f.t > (f.last ? .75f : .42f)) flying.RemoveAt(i); else flying[i] = f; } for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.t += dt; if (b.t > 0) { b.v *= Mathf.Exp(-dt * 3); b.v.y += 60 * dt; b.p += b.v * dt; } if (b.t > .8f) bits.RemoveAt(i); else bits[i] = b; }
            if (R.cleared && endT < 1.6f && dt > 0 && dice.NextDouble() < dt * 40) Dust(new Vector2(40 + 330 * Mathf.Clamp01(endT / 1.4f), Hud.H * (.3f + .5f * (float)dice.NextDouble())), 3, .5f);
        }
        void Ended() { Snd.Duck(.4f, 1, .6f); if (!R.cleared) Snd.Play((int)Sfx.End, .7f); }

        // ------------------------------------------------------------------ the picture
        const float LampX = 46; float LampY => Hud.Top + 32;
        void Tile(Material m, Vector2 p, int k, float free, float pick, float a, float turn = 0, float s = 1) => Page.Put(m, p.x, p.y, 2 * U + 20, 2 * V + 20, new Color(k, free, pick, a), 0, U, turn, s, s);
        protected override void Draw()
        {
            Page.Eye(); float done = R.cleared ? endT : 0; Shader.SetGlobalVector("_MjView", new Vector4(Hud.H, sceneT, U, V)); Shader.SetGlobalVector("_MjPic", new Vector4(R.mound, Mathf.Clamp01((done - .5f) / 1.1f), Mathf.Clamp01(done - .8f), glow)); Shader.SetGlobalVector("_MjBox", new Vector4(206, Top0 + 8 * V, 7 * U + 10, 8 * V + 9)); Page.Ground(ground, White);
            float dim = R.over && !R.cleared ? Ease.S(endT / .8f) : 0;
            foreach (var q in sorted)
            {
                if (q.gone) continue; int i = q.id, k = q.k; var p = At(i); float a = 1, free = open[i] * (1 - dim), turn = 0;
                if (setT < 1.3f) { float d = .16f * q.l + .035f * q.r + .012f * q.c, u = (setT - d) / .34f; if (u <= 0) continue; p.y -= 90 * (1 - Ease.Out(u)) * (1 - Ease.Out(u)); a = Mathf.Clamp01(u * 3); }
                if (shufT < 1.25f) { var mid = new Vector2(206 + 26 * Mathf.Sin(i * 2.4f), Top0 + 8 * V + 26 * Mathf.Cos(i * 2.4f)); if (shufT < .55f) { k = fromK[i]; p = Vector2.Lerp(from[i], mid, Ease.S(shufT / .5f)); turn = 50 * Mathf.Sin(i * 1.7f) * Ease.S(shufT / .5f); } else { float u = Ease.Out((shufT - .55f - .003f * i) / .5f); p = Vector2.Lerp(mid, p, u); turn = 50 * Mathf.Sin(i * 1.7f) * (1 - u); } free = Mathf.Max(free, .6f); }
                p.x += 4.5f * shake[i] * Mathf.Sin(shake[i] * 24) + (nod[i] < .6f ? 4.5f * Mathf.Sin(nod[i] * 21) * (1 - nod[i] / .6f) : 0); if (nod[i] < .6f) p.y -= 3 * Mathf.Abs(Mathf.Sin(nod[i] * 10.5f)) * (1 - nod[i] / .6f); float up = 7 * lift[i]; int L = Mathf.Min(3, q.l);
                Page.Put(cast[L], p.x + 7 + free * 3 + up * .8f, p.y + 9 + free * 3 + up, 2 * U + 22, 2 * V + 22, Shade.A(.55f * a), 1, 0, turn); p.y -= up; Tile(lay[L], p, k, free, lift[i], a, turn);
            }
            foreach (var f in flying) { float e = Ease.S(f.t / .16f), g = f.last ? Ease.S((f.t - .02f) / .7f) : 0; if (f.last) { var p = Vector2.Lerp(f.a, f.b, g); p.y -= 70 * Mathf.Sin(g * Mathf.PI); Tile(high, p, f.k, 1, 1, 1, g * 200, 1 - .8f * g); } else { var p = Vector2.Lerp(f.a, f.b, e); p.y -= 10 * e; Tile(high, p, f.k, 1, 0, 1 - Ease.S((f.t - .24f) / .17f), 0, 1 + .08f * Mathf.Sin(Mathf.Clamp01(f.t / .3f) * Mathf.PI)); } }
            foreach (var b in bits) if (b.t > 0) Page.Put(top, b.p.x, b.p.y, b.r * 4, b.r * 4, C("#FFD67A").A(1 - b.t / .8f), 2);
            /* the lamp, its step, the score, the shuffles that are left */
            { float pop = 1 + .16f * Mathf.Exp(-lampT * 7) * Mathf.Sin(Mathf.Min(3.1f, lampT * 12)), sway = 3 * Mathf.Sin(sceneT * 1.1f) + (wrongT < .8f ? 9 * Mathf.Sin(wrongT * 16) * (1 - wrongT / .8f) : 0); Page.Put(top, LampX, LampY, 150, 150, new Color(glow, sceneT, 0, 1), 3, 0, sway, pop, pop); Hud.Text("×" + R.step, R.step > 9 ? 96 : 98, LampY + 2, R.step > 9 ? 24 : 26, Gold, Dark); }
            Hud.Text(Mathf.RoundToInt(shown).ToString(), 214, LampY, 38, Gold, Dark); for (int i = 0; i < 2; i++) Page.Put(top, 330 + 34 * i, LampY, 44, 44, new Color(1, .82f, .45f, i < R.shuffles ? 1 : .25f), 4, 0, shufT < .8f && i == R.shuffles ? shufT * 450 : 0);
            if (Bot || Over || R.over || Hud.quiet || setT < 1.3f || paired || R.Waits || hint.a < 0) return; int to = R.picked < 0 ? hint.a : R.picked == hint.a ? hint.b : -1; if (to < 0) { foreach (var (a, b) in R.Free()) if (a == R.picked || b == R.picked) { to = a == R.picked ? b : a; break; } if (to < 0) to = R.picked; } var h = At(to); Teach.Tap(new Vector2(h.x + 4, h.y + V * .35f));
        }
    }
}
