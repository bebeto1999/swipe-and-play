using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Paint Grab looks and sounds like: a studio under skylights, an oak floor taped off with blue tape, thick wet enamel that mirrors the panes. The painters are tins with a brush in them. For the last seconds the evening sun comes in.</summary>
    public sealed partial class PaintGrab
    {
        // ------------------------------------------------------------------ sounds: every number is one clear sound
        /// <summary>1 paint pours over what one has closed in (deeper the more it is). 2 a big pour. 3 a huge one. 4 a rival cut off. 5 one is cut off oneself. 6 back again. 7 a rival comes for one's line. 8 a pot is put down. 9 the pot bursts. 10 the last seconds, everything counts double. 11 a tick. 12 the run is over. 13 the brush leaves one's own paint. 14 something far away closes.</summary>
        enum Sfx { Pour = 1, Big, Huge, Cut, Lost, Back, Hunt, Pot, Burst, Gold, Tick, End, Leave, Far }
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; float Glug(float t, float at, float f0, float f1, float d) { t -= at; return t < 0 || t > d ? 0 : Mathf.Sin(6.2831853f * (f0 * t + (f1 - f0) * t * t / (2 * d))) * Mathf.Sin(Mathf.PI * t / d); } float Wet(float t, float len, float open) { float n = Synth.Noise(); a += (n - a) * open; b += (a - b) * .08f; return (a - b) * Mathf.Sin(Mathf.PI * Mathf.Pow(Mathf.Clamp01(t / len), .4f)); } float Org(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .6f * Synth.Sin(t, hz * 2) + .35f * Synth.Sin(t, hz * 3) + .12f * Synth.Sin(t, hz * 6)) * Mathf.Min(1, t * 160) * Mathf.Exp(-t / d); float Tin(float t, float hz) => t < 0 ? 0 : (Synth.Sin(t, hz) + .7f * Synth.Sin(t, hz * 1.52f) * Mathf.Exp(-t * 6) + .5f * Synth.Sin(t, hz * 2.71f) * Mathf.Exp(-t * 14)) * Mathf.Exp(-t * 7);
            s.Sfx((int)Sfx.Pour, .55f, t => (Glug(t, 0, 190, 420, .13f) + Glug(t, .10f, 230, 520, .12f) + Glug(t, .20f, 280, 640, .11f)) * .42f + Wet(t, .55f, .25f) * .6f); s.Sfx((int)Sfx.Big, .95f, t => (Glug(t, 0, 130, 320, .17f) + Glug(t, .13f, 170, 420, .15f) + Glug(t, .26f, 220, 560, .13f) + Glug(t, .37f, 290, 720, .12f)) * .45f + Wet(t, .9f, .2f) * .7f + (Org(t - .20f, 523.3f, .3f) + Org(t - .27f, 784, .35f)) * .10f); s.Sfx((int)Sfx.Huge, 1.5f, t => (Glug(t, 0, 90, 240, .22f) + Glug(t, .17f, 120, 330, .2f) + Glug(t, .33f, 170, 460, .17f) + Glug(t, .47f, 230, 640, .15f)) * .5f + Wet(t, 1.3f, .16f) * .9f + (Org(t - .25f, 392, .5f) + Org(t - .32f, 523.3f, .5f) + Org(t - .39f, 659.3f, .5f) + Org(t - .46f, 784, .6f)) * .10f);
            s.Sfx((int)Sfx.Cut, .7f, t => Wet(t, .4f, .5f) * .9f + Tin(t - .04f, 620) * .4f + Tin(t - .22f, 740) * .22f + Synth.Slide(t, 300, 90, 18) * Mathf.Exp(-t * 12) * .5f); s.Sfx((int)Sfx.Lost, 1.0f, t => Wet(t, .6f, .3f) * .9f + Tin(t, 310) * .5f + (Org(t - .1f, 330, .25f) + Org(t - .28f, 262, .4f)) * .18f); s.Sfx((int)Sfx.Back, .4f, t => (Tin(t, 880) + Tin(t - .09f, 1175)) * .3f); s.Sfx((int)Sfx.Hunt, .42f, t => (Org(t, 415, .09f) + Org(t - .13f, 466, .12f)) * .28f);
            s.Sfx((int)Sfx.Pot, .5f, t => Tin(t, 523) * .35f + Glug(t, .1f, 400, 700, .1f) * .3f); s.Sfx((int)Sfx.Burst, 1.0f, t => Wet(t, .8f, .4f) * 1.1f + Synth.Slide(t, 210, 60, 20) * Mathf.Exp(-t * 9) * .7f + (Org(t - .06f, 659.3f, .3f) + Org(t - .12f, 988, .35f)) * .12f); s.Sfx((int)Sfx.Gold, 1.6f, t => { float o = 0; int[] k = { 60, 64, 67, 71, 74, 79 }; for (int i = 0; i < 6; i++) o += Org(t - i * .06f, Synth.Hz(k[i]), .7f); return o * .11f; }); s.Sfx((int)Sfx.Tick, .1f, t => Tin(t, 1320) * Mathf.Exp(-t * 20) * .5f);
            s.Sfx((int)Sfx.End, 2.4f, t => { float o = 0; int[] k = { 48, 55, 64, 67, 71, 74 }; for (int i = 0; i < 6; i++) o += Org(t - i * .05f, Synth.Hz(k[i]), 1.1f); return o * .12f; }); s.Sfx((int)Sfx.Leave, .3f, t => Wet(t, .3f, .6f) * .5f); s.Sfx((int)Sfx.Far, .4f, t => (Glug(t, 0, 160, 300, .12f) + Glug(t, .1f, 190, 380, .11f)) * .4f);
            // an organ, a walking bass, tins and lids for drums: work goes easy with a radio on
            Song.Voice org = (t, hz, len) => Org(t, hz, .9f) * Mathf.Clamp01((len * .60f - t) * 30), bass = (t, hz, len) => (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 9) + .2f * Synth.Sin(t, hz * 3) * Mathf.Exp(-t * 16)) * Mathf.Min(1, t * 220) * Mathf.Exp(-t * 3) * Mathf.Clamp01((len * .57f - t) * 30), tin = (t, hz, len) => Tin(t, hz), lid = (t, hz, len) => Synth.Noise() * Mathf.Exp(-t * 48) * .6f, kick = (t, hz, len) => Synth.Slide(t, 130, 50, 30) * Mathf.Exp(-t * 11), slap = (t, hz, len) => Synth.Noise() * Mathf.Exp(-t * 24) * .6f + Synth.Sin(t, 196) * Mathf.Exp(-t * 26);
            var m = new Song { bpm = 104, bars = 8, gain = .38f }; int[] root = { 36, 36, 41, 36, 43, 41, 36, 43 }; int[][] ch = { new[] { 58, 64, 67 }, new[] { 58, 64, 69 }, new[] { 57, 63, 65 }, new[] { 58, 64, 67 }, new[] { 59, 65, 67 }, new[] { 57, 63, 65 }, new[] { 58, 64, 67 }, new[] { 59, 65, 69 } };
            for (int q = 0; q < 8; q++) { float o = q * 4; int r = root[q]; foreach (var (w, l, n) in new[] { (0f, .7f, 0), (.75f, .25f, 12), (1f, .5f, 10), (1.75f, .25f, 0), (2f, .5f, 7), (2.5f, .5f, 9), (3f, .5f, 10), (3.5f, .5f, 11) }) m.Add(bass, o + w, l, r + n, .46f, .05f); foreach (float w in new[] { .5f, 1.75f, 2.5f }) foreach (int n in ch[q]) m.Add(org, o + w, w > 1 ? .45f : .3f, n, .085f, .05f); m.Add(kick, o, .5f, 36, .55f, 0); m.Add(kick, o + 1.75f, .5f, 36, .34f, 0); m.Add(kick, o + 2, .5f, 36, .48f, 0); m.Add(slap, o + 1, .3f, 50, .34f, .2f); m.Add(slap, o + 3, .3f, 50, .36f, .2f); for (int i = 0; i < 8; i++) m.Add(lid, o + i * .5f + (i % 2 == 1 ? .06f : 0), .1f, 60, i % 2 == 1 ? .16f : .09f, .1f); m.Add(tin, o + 3.75f, .3f, q % 2 == 0 ? 74 : 79, .07f, .3f); }
            (float, float, int)[] tune = { (0, .5f, 72), (.75f, .25f, 75), (1, 1, 76), (2.5f, .5f, 79), (3, .75f, 76), (4, .5f, 72), (4.75f, .25f, 75), (5, 1.5f, 76), (8, .5f, 77), (8.75f, .25f, 76), (9, 1, 75), (10.5f, .5f, 72), (11, 1, 70), (12, 2, 72), (16, .5f, 79), (16.75f, .25f, 82), (17, 1, 83), (18.5f, .5f, 79), (19, .75f, 77), (20, .5f, 77), (20.75f, .25f, 76), (21, 1.5f, 75), (24, .5f, 72), (24.75f, .25f, 75), (25, 1, 76), (26.5f, 1, 72), (29, .5f, 71), (29.5f, .5f, 74), (30, 1.5f, 77) }; foreach (var (w, l, n) in tune) m.Add(org, w, l, n, .12f, .08f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours
        static Color C(string h) => Gfx.Hex(h); static readonly Color White = C("#fffaf0"), Ink = C("#1d1030"), Gold = C("#ffc93a"), Warn = C("#ff5a3c"); static readonly Color[] PAINT = { C("#ff2f6a"), C("#1f5bff"), C("#ffc21f"), C("#0fae6c"), C("#8b3df5"), C("#16bfd8") }; static Color Of(int id) => PAINT[(id - 1) % 6]; const int N = PaintRules.N;
        Mesh sheet; Material floor, flat; Texture2D cells; readonly Color32[] px = new Color32[N * N]; readonly byte[] now = new byte[N * N], to = new byte[N * N]; readonly float[] thick = new float[N * N], due = new float[N * N]; readonly Vector4[] tins = new Vector4[8]; Vector2 from_; float sceneT, endT, shown, golden, wideT, outT, hurt, lean; bool wasOut; Vector2 eye; readonly float[] pop = new float[8], hunted = new float[8]; Rng dice = new(3);
        struct Drop { public Vector3 p, v; public float t, size; public Color c; } readonly List<Drop> drops = new();
        protected override void Build()
        {
            var w = Color.white; var g = new Vector4(0, 0, 0, 0); sheet = new Mesh { name = "sheet", vertices = new Vector3[] { new(-.5f, -.5f), new(.5f, -.5f), new(.5f, .5f), new(-.5f, .5f) }, normals = new[] { Vector3.back, Vector3.back, Vector3.back, Vector3.back }, colors = new[] { w, w, w, w }, triangles = new[] { 0, 2, 1, 0, 3, 2 } }; sheet.SetUVs(0, new[] { g, g, g, g }); sheet.RecalculateBounds();
            floor = new Material(art.extra) { renderQueue = 1990 }; floor.EnableKeyword("FLOOR"); flat = new Material(art.extra) { renderQueue = 2950 }; flat.EnableKeyword("FLAT"); flat.SetFloat("_Src", 5); flat.SetFloat("_Dst", 10); flat.SetFloat("_Zw", 0); cells = new Texture2D(N, N, TextureFormat.RGBA32, false, true) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
        }
        void LookBegin() { ban = ""; banAt = -9; System.Array.Clear(said, 0, 4); System.Array.Clear(saidS, 0, 4); saidN = 0; for (int i = 0; i < now.Length; i++) { now[i] = to[i] = R.cells[i]; thick[i] = now[i] == 0 ? 0 : 1; due[i] = 0; px[i] = new Color32(now[i], (byte)(thick[i] * 255), 0, 255); } System.Array.Clear(tins, 0, 8); sceneT = endT = wideT = outT = hurt = lean = 0; golden = R.Late ? 1 : 0; shown = R.score; drops.Clear(); wasOut = false; for (int i = 0; i < 8; i++) { pop[i] = 1; hunted[i] = 0; } dice = new Rng(3); eye = new Vector2((float)R.me.x, (float)R.me.y); from_ = eye; View(0, true); }
        static Vector3 W(double x, double y, float up = 0) => new((float)x, up, (float)y);
        void Splash(Vector3 p, Color c, int n, float speed, float size) { for (int i = 0; i < n && drops.Count < 90; i++) { var d = dice.Disc(); drops.Add(new Drop { p = p + Vector3.up * .5f, v = new Vector3(d.x * speed, dice.R(4, 9), d.y * speed), size = size * dice.R(.5f, 1.2f), c = c }); } }
        void Heard()
        {
            foreach (var e in R.events)
            {
                bool mine = e.who == 1; var p = W(e.x, e.y); var u = e.who > 0 ? R.units[e.who - 1] : R.me; switch (e.e)
                {
                    case PaintRules.Ev.Claim: from_ = new Vector2((float)e.x, (float)e.y); if (!mine) { if ((p - W(R.me.x, R.me.y)).magnitude < 14) Snd.Play((int)Sfx.Far, .25f); break; } { int k = R.size; int got = (int)System.Math.Round(e.gain * 10 * (1 + k * .5) * (R.Late ? 2 : 1)); if (got < 1) break; if (got < 4) { Snd.Play((int)Sfx.Pour, .3f, 1.2f, .06f); break; } Snd.Play((int)(k == 2 ? Sfx.Huge : k == 1 ? Sfx.Big : Sfx.Pour), .75f, 1, .06f); Score_("+" + got, p + Vector3.up * 2.4f, 1.3f + .35f * k, k > 0 || R.Late ? Gold : White, 1.1f); if (k > 0) { Banner(k == 2 ? "HUGE POUR" : "BIG POUR", k == 2 ? 46 : 36, Gold, 1.2f); if (!Bridge.calm) Rig.Shake(.12f + .14f * k); } Splash(p, Of(1), 5 + k * 6, 3 + k * 2, .34f); pop[0] = 0; } break;
                    case PaintRules.Ev.Cut: case PaintRules.Ev.Boxed: case PaintRules.Ev.Wiped: case PaintRules.Ev.Self: if (mine) break; Splash(p, Of(e.who), 16, 5, .42f); if (e.by == 1) { Snd.Play((int)Sfx.Cut, .8f); Score_("CUT OFF +" + (R.Late ? 50 : 25), p + Vector3.up * 3, 1.4f, Gold, 1.2f); if (!Bridge.calm) Rig.Shake(.3f); Slow(.5f, 2.5f); } break;
                    case PaintRules.Ev.Saved: Snd.Play((int)Sfx.Lost, .9f); hurt = 1; Splash(p, Of(1), 24, 6, .46f); if (!Bridge.calm) Rig.Shake(.5f); Banner(R.lives == 1 ? "LAST BRUSH" : R.lives + " BRUSHES LEFT", 34, White, 1.5f); Slow(.35f, 1.8f); break;
                    case PaintRules.Ev.Back: pop[e.who - 1] = 0; if (mine) { Snd.Play((int)Sfx.Back, .6f); Again(); } break;
                    case PaintRules.Ev.Hunt: hunted[e.who - 1] = 1.6f; Snd.Play((int)Sfx.Hunt, .5f, 1, .5f); break;
                    case PaintRules.Ev.Pot: Snd.Play((int)Sfx.Pot, .35f); break;
                    case PaintRules.Ev.PotIn: from_ = new Vector2((float)e.x, (float)e.y); Snd.Play((int)Sfx.Burst, .8f); Splash(p, Of(1), 26, 7, .44f); if (!Bridge.calm) Rig.Shake(.25f); if (sceneT - banAt > .3f || !ban.EndsWith("POUR")) Banner("PAINT POT", 32, White, .9f); break;
                    case PaintRules.Ev.Late: Snd.Play((int)Sfx.Gold, .8f); for (int i = 0; i < 4; i++) if (said[i].y < Ban + 100) Hud.Unsay(saidS[i]); Banner("GOLDEN HOUR", 44, Gold, 1.8f); Hud.PopHud("EVERYTHING COUNTS X2", 206, Ban + 44, 24, White, Ink, 1.8f); break;
                    case PaintRules.Ev.Tick: Snd.Play((int)Sfx.Tick, .6f, 1 + .06f * (5 - (float)e.gain)); break;
                }
            }
            R.events.Clear();
        }
        void Ended() { Snd.Duck(.4f, 1, .3f); Snd.Play((int)Sfx.End, .75f); if (!R.won) { Splash(W(R.me.x, R.me.y), Of(1), 30, 7, .5f); Snd.Play((int)Sfx.Lost, .8f); } }
        void View(float dt, bool at = false)
        {
            float e = Ease.S((endT - .45f) / 1.1f); var me = new Vector2(Mathf.Clamp((float)R.me.x, 7, N - 7), Mathf.Clamp((float)R.me.y, 9, N - 9)); eye = at ? me : Vector2.Lerp(eye, me, Ease.K(7, dt)); var q = Vector2.Lerp(eye + new Vector2(0, -1.4f), new Vector2(N / 2f, N / 2f - 1 + Mathf.Max(0, (Hud.Top + 150) * .5f - Mathf.Max(0, Hud.H * .5f - 190 - (Hud.Top + 150) * .5f)) * 54 / 412), e); float half = Mathf.Lerp(9.6f, 27 * Mathf.Max(1, 378 / (Hud.H - Hud.Top - 154)), e), tilt = Mathf.Lerp(TILT, 80, e); Rig.hfov = 30; float d = half / Mathf.Tan(15 * Mathf.Deg2Rad), c = Mathf.Cos(tilt * Mathf.Deg2Rad), s = Mathf.Sin(tilt * Mathf.Deg2Rad); Rig.pos = new Vector3(q.x, d * s, q.y - d * c); Rig.rot = Quaternion.Euler(tilt, 0, 0);
        }
        void Lively(float dt)
        {
            sceneT += dt; if (Over) endT += dt; View(dt); shown = Mathf.MoveTowards(shown, R.score, Mathf.Max(30, Mathf.Abs(R.score - shown) * 6) * dt); golden = Mathf.MoveTowards(golden, R.Late ? 1 : 0, dt * .8f); hurt = Mathf.MoveTowards(hurt, 0, dt * 1.2f); for (int i = 0; i < 8; i++) { pop[i] = Mathf.MoveTowards(pop[i], 1, dt * 3.5f); hunted[i] = Mathf.Max(0, hunted[i] - dt); } if (R.me.isOut && !wasOut && began) Snd.Play((int)Sfx.Leave, .4f, 1, .2f); wasOut = R.me.isOut; outT = R.me.isOut ? outT + dt : 0; float d = Mathf.DeltaAngle((float)R.me.ang * Mathf.Rad2Deg, (float)R.me.want * Mathf.Rad2Deg); lean = Mathf.Lerp(lean, Mathf.Clamp(d, -40, 40) * .5f, Ease.K(8, dt));
            // the paint runs over what was closed in, from where the loop was closed
            for (int i = 0; i < now.Length; i++)
            {
                byte c = R.cells[i]; if (c != to[i]) { to[i] = c; float dx = i % N + .5f - from_.x, dy = i / N + .5f - from_.y; due[i] = c is 0 or > 8 ? 0 : Mathf.Min(.75f, Mathf.Sqrt(dx * dx + dy * dy) * .032f); }
                if (now[i] != to[i]) { if ((due[i] -= dt) <= 0) { if (to[i] == 0) { if ((thick[i] -= dt * 4) <= 0) { now[i] = 0; thick[i] = 0; } } else { thick[i] = now[i] > 0 && now[i] % 8 == to[i] % 8 ? .7f : .35f; now[i] = to[i]; } } } else if (now[i] != 0) thick[i] = Mathf.Min(1, thick[i] + dt * 4.5f); px[i] = new Color32(now[i], (byte)(thick[i] * 255), 0, 255);
            }
            for (int i = drops.Count - 1; i >= 0; i--) { var q = drops[i]; q.t += dt; q.v.y -= 24 * dt; q.p += q.v * dt; if (q.p.y < .05f) { q.p.y = .05f; q.v = Vector3.zero; q.size -= dt * 1.2f; } if (q.size <= .02f || q.t > 3) drops.RemoveAt(i); else drops[i] = q; }
        }

        // ------------------------------------------------------------------ the picture
        void Solid(string m, Vector3 p, Quaternion r, Vector3 s, Color c, float glow = 0) => Gfx.Mesh(art[m], Matrix4x4.TRS(p, r, s), c, new Vector4(0, glow, 0, 0), art.extra, false); void Lying(Vector3 p, float w, Color c, int kind, float a = 0) => Gfx.Mesh(sheet, Matrix4x4.TRS(p, Quaternion.Euler(90, 0, 0), new Vector3(w, w, 1)), c, new Vector4(a, 0, kind, 0), flat, false);
        static Vector4 L(Color c) { var l = c.linear; return new Vector4(l.r, l.g, l.b, 1); }
        protected override void Draw()
        {
            cells.SetPixels32(px); cells.Apply(false); Shader.SetGlobalTexture("_PgCells", cells); Shader.SetGlobalVector("_PgNow", new Vector4(sceneT, Ease.S(golden), .5f + .5f * Mathf.Sin(outT * 7), 0)); Shader.SetGlobalVector("_PgA", L(PAINT[0])); Shader.SetGlobalVector("_PgB", L(PAINT[1])); Shader.SetGlobalVector("_PgC", L(PAINT[2])); Shader.SetGlobalVector("_PgD", L(PAINT[3])); Shader.SetGlobalVector("_PgE", L(PAINT[4])); Shader.SetGlobalVector("_PgF", L(PAINT[5]));
            int k = 0; for (int i = 0; i < 8; i++) tins[i] = Vector4.zero; foreach (var u in R.units) if (u.alive && k < 6) tins[k++] = new Vector4((float)u.x, (float)u.y, 1.05f * Ease.Back(pop[u.id - 1]), 1); foreach (var c in R.cans) if (k < 8) tins[k++] = new Vector4((float)c.x, (float)c.y, 1.25f * Ease.Back(Mathf.Clamp01((float)c.age * 3)), 1); Shader.SetGlobalVectorArray("_PgTin", tins);
            Gfx.Mesh(sheet, Matrix4x4.TRS(new Vector3(N / 2f, 0, N / 2f), Quaternion.Euler(90, 0, 0), new Vector3(260, 260, 1)), Color.white, default, floor, false);
            foreach (var u in R.units)
            {
                if (!u.alive) continue; float s = 1.75f * Ease.Back(pop[u.id - 1]) * (u == R.me ? 1.1f : 1); bool go = began && !Over; float bob = go ? Mathf.Abs(Mathf.Sin(sceneT * 11 + u.id * 2)) * .10f : 0; var at = W(u.x, u.y, .06f + bob); float roll = u == R.me ? lean : 0; Solid("tin", at, Quaternion.Euler(0, 90 - (float)u.ang * Mathf.Rad2Deg, 0) * Quaternion.Euler(go ? 7 : 0, 0, roll), new Vector3(s, s * (1 + bob * .5f), s), Of(u.id));
                if (u == R.me && !preview) Lying(W(u.x, u.y, .05f), 3.6f + .2f * Mathf.Sin(sceneT * 5), White.A(began ? .55f : .95f), 1, .05f); if (hunted[u.id - 1] > 0 && u != R.me) Hud.World("!", at + Vector3.up * 3.6f, 1.9f + .3f * Mathf.Sin(sceneT * 20), Warn, White);
            }
            foreach (var c in R.cans) { float a = (float)c.age, s = 1.35f * Ease.Back(Mathf.Clamp01(a * 3)), h = Mathf.Abs(Mathf.Sin(a * 3)) * .35f; Solid("pot", W(c.x, c.y, h), Quaternion.Euler(0, a * 60, 6 * Mathf.Sin(a * 6)), Vector3.one * s, Of(1), .10f); float w = Mathf.Repeat(a * .8f, 1); Lying(W(c.x, c.y, .05f), 2 + 4 * w, Gold.A(.9f * (1 - w)), 1, .06f); }
            foreach (var d in drops) { float stretch = Mathf.Clamp(d.v.magnitude * .05f, 0, .8f); Solid("drop", d.p, d.v.sqrMagnitude > .1f ? Quaternion.LookRotation(d.v) : Quaternion.identity, d.v.sqrMagnitude > .1f ? new Vector3(d.size, d.size, d.size * (1 + stretch)) : new Vector3(d.size * 1.5f, d.size * .3f, d.size * 1.5f), d.c); }
            // the way to a pot that is not in the picture
            if (!Over && began && !preview) foreach (var c in R.cans) { var v = Seen(W(c.x, c.y)); var m = new Vector2(206, Hud.H * .5f); if (v.x > 14 && v.x < 398 && v.y > Hud.Top + 40 && v.y < Hud.H - 30) continue; var o = (v - m).normalized; float r = Mathf.Min(176 / Mathf.Max(.01f, Mathf.Abs(o.x)), (Hud.H * .34f) / Mathf.Max(.01f, Mathf.Abs(o.y))); var g = m + o * r; /* under the brushes, and beside the app's Skip tab */ g.y = Mathf.Max(g.y, Hud.Top + 172); if (g.y > Hud.H * .53f && g.y < Hud.H * .72f) g.x = Mathf.Min(g.x, 322); Disc(g, 21 + 2 * Mathf.Sin(sceneT * 6), White); Disc(g, 16, Of(1)); Disc(g + o * 25, 6, White); }
            HudDraw();
        }
        /// <summary>A place of the 412 wide picture, one step before the camera; and how wide one of its points is there.</summary>
        float Unit => 2 * Mathf.Tan(15 * Mathf.Deg2Rad) / 412 / Mathf.Min(1, .72f * Hud.H / 412); Vector3 Glass(Vector2 p, float z = 1) => Rig.pos + Rig.rot * new Vector3((p.x - 206) * Unit * z, (Hud.H / 2 - p.y) * Unit * z, z);
        void Pane(Vector2 p, float w, float h, Color c, int kind, float a = 0, float turn = 0) => Gfx.Mesh(sheet, Matrix4x4.TRS(Glass(p), Rig.rot * Quaternion.Euler(0, 0, turn), new Vector3(w * Unit, h * Unit, 1)), c, new Vector4(a, 0, kind, 0), flat, false); void Disc(Vector2 p, float r, Color c) { Hud.Box(p.x, p.y, r * 2, r * 2, r, c, Ink); }
        readonly Vector3[] said = new Vector3[4]; readonly string[] saidS = new string[4]; int saidN;
        /// <summary>A score of the land: it stays on the glass where the land was, below the big words, left of the feed's tab, and lower when another of the last second has the place.</summary>
        void Score_(string s, Vector3 at, float size, Color c, float life)
        {
            var q = Seen(at); size *= Mathf.Abs(Seen(at + cam.transform.right).x - q.x); size = Mathf.Min(size, 250 / Hud.Width(s, 1)); float half = Hud.Width(s, size) * .66f; q.y = Mathf.Max(q.y, Ban + (ban == "GOLDEN HOUR" && sceneT - banAt < 1.8f ? 104 : 64));
            for (int go = 0; go < 4; go++) { bool hit = false; foreach (var o in said) if (o.z > 0 && sceneT - o.z < 1.1f && Mathf.Abs(o.y - q.y) < 46 && Mathf.Abs(o.x - q.x) < 170) { q.y = o.y + 48; hit = true; } if (!hit) break; }
            q.x = Mathf.Clamp(q.x, half + 8, (Mathf.Abs(q.y - 14 - Hud.H * .62f) < 66 ? 352 : 404) - half); saidS[saidN & 3] = s; said[saidN++ & 3] = new Vector3(q.x, q.y, sceneT); Hud.PopHud(s, q.x, q.y, size, c, Ink, life);
        }
        string ban = ""; float banAt = -9; /** <summary>One line for the big words: a new one takes the place of the last. A pour says more than the pot that was fetched on the way.</summary> */ void Banner(string s, float size, Color c, float life) { if (ban == "GOLDEN HOUR" && sceneT - banAt < 1.8f) { /* its two lines are read to the end: a pour has its number, a lost brush its own line */ if (s.Contains("BRUSH")) Hud.PopHud(s, 206, Ban + 86, 28, c, Ink, life); return; } Hud.Unsay(ban); Hud.Unsay("EVERYTHING COUNTS X2"); banAt = sceneT; Hud.PopHud(ban = s, 206, Ban, size, c, Ink, life); }
        static float Ban => Mathf.Max(Hud.H * .25f, Hud.Top + 153);
        void HudDraw()
        {
            float y = Hud.Top + 24; Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, y, 52, White, Ink); if (preview) return; if (!Over) { Pane(new Vector2(48, Hud.Top + 44), 74, 74, White, 2); Hud.Text(R.pct.ToString("0", System.Globalization.CultureInfo.InvariantCulture) + "%", 48, Hud.Top + 98, 22, White, Ink); int l = Mathf.CeilToInt((float)R.left); Hud.Text(l.ToString(), 364, y, R.Late ? 42 + 5 * Mathf.Repeat((float)R.left, 1) : 38, R.Late ? Gold : White, Ink); for (int i = 0; i < PaintRules.LIVES; i++) Pane(new Vector2(338 + i * 26, y + 44), 34, 34, i < R.lives ? Of(1) : C("#6a6470"), 3, 0, 14); if (R.Late) Hud.Text("X2", 206, y + 42, 26, Gold, Ink); }
            if (hurt > 0) Hud.Box(206, Hud.H / 2, 440, Hud.H + 40, 1, Of(1).A(.30f * hurt), Color.clear); if (steers && !Over && !Bot) { var h = new Vector2(hub.x, Hud.H - hub.y); var q = new Vector2(at.x, Hud.H - at.y); Pane(h, 104, 104, White.A(.35f), 1, .05f); Pane(q, 60, 60, White.A(.55f), 0); }
            if (Hud.quiet) { } else if (!Bot && !began) { Hud.Text("DRAW A LOOP", 206, Hud.H * .74f, 38, White, Ink); Hud.Text("AND COME HOME TO FILL IT", 206, Hud.H * .74f + 38, 22, Gold, Ink); } else if (!Bot && !Over && R.claims == 0 && R.t < 25) Hud.Text(R.me.isOut ? outT > 1.1f ? "NOW TURN BACK HOME" : "GO ROUND" : "LEAVE YOUR PAINT", 206, Hud.H * .74f, 26, White, Ink);
            if (Over) { float k = Ease.Back(Mathf.Clamp01((endT - 1.3f) * 3)); if (k > 0) { float top = Hud.Top + 82; Hud.Text("YOU PAINTED " + Mathf.RoundToInt((float)R.pct) + "%", 206, top, 36 * k, Gold, Ink); Hud.Text((R.kills == 1 ? "1 CUT" : R.kills + " CUTS") + "   " + (R.pots == 1 ? "1 POT" : R.pots + " POTS"), 206, top + 40, 24 * k, White, Ink); } }
        }
    }
}
