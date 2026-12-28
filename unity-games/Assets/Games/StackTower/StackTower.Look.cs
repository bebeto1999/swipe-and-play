using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Stack Tower looks and sounds like: polished stones on a pier high over a sea of clouds, each ten stones another kind, molten gold in the joint of a perfect one. It gets later with the height: morning, noon, evening, night. At the end one walks once round the whole tower.</summary>
    public sealed partial class StackTower
    {
        // ------------------------------------------------------------------ sounds: every number is one clear sound
        /// <summary>1 a stone set down and cut (stone on stone, a chip). 2 a perfect one: a bowl that sings, higher with every one in a row. 3 the tower widens under gold. 4 a perfect keystone, a full chord. 5 past the tower, one may miss once. 6 that chance comes back. 7 the stone will soon fall by itself. 8 the run is over: stones tumble far away. 9 the keystone comes.</summary>
        enum Sfx { Cut = 1, Perfect, Grow, Key, Miss, Back, Wait, End, Comes }
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; float Bowl(float t, float hz, float d) { if (t < 0) return 0; float o = Synth.Sin(t, hz) + .55f * Synth.Sin(t, hz * 2.76f) * Mathf.Exp(-t * 2.2f) + .30f * Synth.Sin(t, hz * 5.40f) * Mathf.Exp(-t * 5) + .3f * Synth.Sin(t, hz * 1.003f); return o * Mathf.Exp(-t * d) * Mathf.Min(1, t * 260); } float Stone(float t, float hz) => (Synth.Sin(t, hz) + .7f * Synth.Sin(t, hz * 1.83f) * Mathf.Exp(-t * 20) + .5f * Synth.Sin(t, hz * 3.1f) * Mathf.Exp(-t * 45)) * Mathf.Exp(-t * 24); float Grit(float t, float open, float d) { float n = Synth.Noise(); a += (n - a) * open; b += (a - b) * .07f; return (a - b) * Mathf.Exp(-t * d); }
            s.Sfx((int)Sfx.Cut, .4f, t => Stone(t, 196) * .55f + Synth.Slide(t, 120, 62, 24) * Mathf.Exp(-t * 16) * .6f + Grit(t, .45f, 15) * .55f); s.Sfx((int)Sfx.Perfect, 1.4f, t => Bowl(t, 392, 3.0f) * .30f + Stone(t, 260) * .35f); s.Sfx((int)Sfx.Grow, .9f, t => { float n = Synth.Noise(); a += (n - a) * .7f; b += (a - b) * .35f; return (a - b) * Mathf.Sin(Mathf.PI * Mathf.Clamp01(t / .9f)) * .22f + (Bowl(t - .05f, 1174.7f, 6) + Bowl(t - .13f, 1568, 6)) * .10f; });
            s.Sfx((int)Sfx.Key, 2.6f, t => (Bowl(t, 196, 1.5f) + Bowl(t - .03f, 293.7f, 1.6f) + Bowl(t - .06f, 392, 1.7f) + Bowl(t - .10f, 493.9f, 1.8f) + Bowl(t - .15f, 784, 2.2f) * .7f) * .20f + Synth.Slide(t, 110, 48, 14) * Mathf.Exp(-t * 7) * .7f); s.Sfx((int)Sfx.Miss, .9f, t => { float n = Synth.Noise(), u = t / .9f; a += (n - a) * Mathf.Lerp(.30f, .05f, u); b += (a - b) * .04f; return (a - b) * Mathf.Sin(Mathf.PI * Mathf.Pow(u, .5f)) * .9f + Synth.Slide(t, 330, 120, 3) * Mathf.Exp(-t * 4) * .28f; }); s.Sfx((int)Sfx.Back, 1.3f, t => (Bowl(t, 587.3f, 3) + Bowl(t - .10f, 784, 3) + Bowl(t - .20f, 987.8f, 2.6f)) * .22f);
            s.Sfx((int)Sfx.Wait, .3f, t => Stone(t, 420) * .4f); s.Sfx((int)Sfx.End, 3.0f, t => { float o = 0; float[] w = { 0, .13f, .31f, .52f, .70f, 1.02f, 1.3f, 1.75f }; for (int i = 0; i < w.Length; i++) if (t >= w[i]) o += Stone(t - w[i], 150 + i * 37 % 90) * (.8f - i * .08f); return o * .5f + Grit(t, .12f, 1.5f) * .8f + (Bowl(t, 196, 1.4f) + Bowl(t - .3f, 233.1f, 1.3f) + Bowl(t - .6f, 146.8f, 1.1f)) * .18f; }); s.Sfx((int)Sfx.Comes, .9f, t => (Bowl(t, 293.7f, 4) + Bowl(t - .08f, 440, 4)) * .20f);
            // a harp over long strings, with much air
            Song.Voice harp = (t, hz, len) => { float o = 0; for (int k = 1; k < 7; k++) o += Synth.Sin(t, hz * k) / (k * k) * Mathf.Exp(-t * (1.1f + k * .9f)) * (k == 2 ? 1.6f : 1); return o * Mathf.Min(1, t * 400); }, strings = (t, hz, len) => { float o = 0; for (int k = 1; k < 7; k++) o += (Synth.Sin(t, hz * k * 1.0015f) + Synth.Sin(t, hz * k * .9985f)) / (k * 1.6f) * Mathf.Exp(-k * .25f); return o * .5f * Mathf.Min(1, t * 1.6f) * Mathf.Clamp01((len * .75f - t) * 1.8f); }, low = (t, hz, len) => (Synth.Sin(t, hz) + .4f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 2)) * Mathf.Exp(-t * 1.1f) * Mathf.Min(1, t * 60);
            var m = new Song { bpm = 80, bars = 8, gain = .42f }; int[] root = { 43, 40, 48, 50, 43, 47, 45, 50 }; int[][] arp = { new[] { 55, 62, 67, 71, 74, 71, 67, 62 }, new[] { 52, 59, 64, 67, 71, 67, 64, 59 }, new[] { 55, 60, 64, 71, 76, 71, 64, 60 }, new[] { 54, 57, 62, 69, 74, 69, 62, 57 }, new[] { 55, 62, 67, 71, 78, 74, 71, 67 }, new[] { 54, 59, 62, 66, 74, 71, 66, 62 }, new[] { 57, 60, 64, 67, 72, 71, 67, 64 }, new[] { 57, 62, 64, 69, 74, 72, 69, 66 } };
            for (int q = 0; q < 8; q++) { float o = q * 4; for (int i = 0; i < 8; i++) m.Add(harp, o + i * .5f, 1, arp[q][i], i == 0 ? .30f : .20f, .8f); m.Add(low, o, 4, root[q] - 12, .34f, .4f); foreach (int n in new[] { arp[q][1], arp[q][2], arp[q][3] }) m.Add(strings, o, 4, n, .055f, .6f); }
            (float, float, int)[] tune = { (0, 3, 79), (3, 1, 78), (4, 4, 76), (8, 2, 79), (10, 2, 83), (12, 4, 81), (16, 3, 86), (19, 1, 83), (20, 4, 78), (24, 2, 79), (26, 2, 76), (28, 4, 74) }; foreach (var (w, l, n) in tune) m.Add(strings, w, l, n, .085f, .7f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ stones and hours
        static Color C(string h) => Gfx.Hex(h); static readonly Color Cream = C("#fff6e4"), Ink = C("#2a2c44"), Gold = C("#ffd27a"), Rose = C("#ffb3a0");
        struct Stone { public Color c; public int kind; public Stone(string h, int k) { c = C(h); kind = k; } } static readonly Stone[] STONES = { new("#f1ece4", 0), new("#d98a7a", 5), new("#1e8a64", 1), new("#f3dcb4", 0), new("#23459f", 2), new("#e8a350", 4), new("#1a1a20", 3), new("#7fb7a4", 5), new("#8a5fb0", 2), new("#e9e4ee", 0) };
        struct Hour { public Color top, low, sun, cloud, shade; public float stars; public Hour(string t, string l, string s, float si, string c, string sh, float st) { top = C(t).linear; low = C(l).linear; sun = C(s).linear * si; cloud = C(c).linear; shade = C(sh).linear; stars = st; } }
        static readonly Hour[] HOURS = { new("#5b8fd0", "#ffd9a6", "#ffd9a0", 1.35f, "#fff0dc", "#a9a3c8", 0), new("#2f7fd6", "#cfe8fb", "#fff4dc", 1.35f, "#ffffff", "#9db8dc", 0), new("#4a4a9c", "#ff9d72", "#ffa566", 1.45f, "#ffc4a4", "#7a5a94", .1f), new("#0c1a4c", "#3f5fa8", "#b9cdff", .95f, "#7d97d8", "#1e2c66", 1) };
        struct Eye { public float ox, oz, flash; public Color c; public int kind; public float seed; } readonly List<Eye> eyes = new(); Eye now; struct Piece { public Vector3 p, v, size; public Quaternion q; public Vector3 w; public Eye e; public float t; } readonly List<Piece> pieces = new();
        Mesh cube; Material clouds; float sceneT, endT, shown, camY, turn, hour, back, drop, dim, waitT, far; Rng rnd = new(3); bool tight;
        protected override void Build() { var g = GameObject.CreatePrimitive(PrimitiveType.Cube); cube = g.GetComponent<MeshFilter>().sharedMesh; DestroyImmediate(g); clouds = new Material(art.extra) { renderQueue = 1990 }; clouds.EnableKeyword("CLOUDS"); }
        void LookBegin() { eyes.Clear(); pieces.Clear(); eyes.Add(NewEye(0)); now = NewEye(1); sceneT = endT = turn = back = drop = waitT = far = 0; shown = R.score; camY = (float)R.Height; hour = 0; rnd = new Rng(3); said = said2 = ""; }
        void Settle() { camY = (float)R.Height; hour = R.Count / 20f; shown = R.score; pieces.Clear(); for (int i = 0; i < eyes.Count; i++) { var e = eyes[i]; e.flash = 0; eyes[i] = e; } }
        Eye NewEye(int i) { bool key = i > 0 && i % 10 == 0; int n = key ? 6 : (i / 10) % STONES.Length; if (!key && n == 6) n = 9; var s = STONES[n]; float k = .5f + .5f * Mathf.Sin(i * 2.4f); return new Eye { c = key ? C("#17171d") : Color.Lerp(s.c, s.c.Mul(.80f), k * .6f), kind = s.kind, seed = i * 37 % 97 / 100f }; }
        string said = "", said2 = ""; /** <summary>One message at a time: the new one takes the place of the last.</summary> */ void Quiet() { Hud.Unsay(said); Hud.Unsay(said2); }
        void Heard(bool quiet)
        {
            foreach (var e in R.events)
            {
                var top = new Vector3((float)e.s.x, (float)e.s.y, (float)e.s.z); float w = (float)e.s.w, d = (float)e.s.d, off = (float)e.off; if (e.e is StackRules.Ev.Perfect or StackRules.Ev.Key or StackRules.Ev.Cut) { var q = now; if (e.e == StackRules.Ev.Cut) { if (e.alongX) q.ox = -off / 2; else q.oz = -off / 2; var c = now; float ps = (float)(e.alongX ? e.piece.w : e.piece.d), ss = (float)(e.alongX ? e.s.w : e.s.d), sg = Mathf.Sign(off); if (e.alongX) c.ox = sg * ss / 2; else c.oz = sg * ss / 2; var dir = (e.alongX ? Vector3.right : Vector3.forward) * sg; pieces.Add(new Piece { p = new Vector3((float)e.piece.x, (float)(e.piece.y + e.piece.h / 2), (float)e.piece.z), size = new Vector3((float)e.piece.w, (float)e.piece.h, (float)e.piece.d), q = Quaternion.identity, v = dir * 1.6f, w = Vector3.Cross(Vector3.up, dir) * (120 + 60 * rnd.F()), e = c }); } else q.flash = 1; eyes.Add(q); now = NewEye(R.Count + 1); drop = 1; }
                if (quiet) continue; Vector3 rim = top + Vector3.up * .02f; switch (e.e)
                {
                    case StackRules.Ev.Perfect: Snd.Play((int)Sfx.Perfect, .55f, Snd.Step5(Mathf.Min(10, R.combo - 1))); if (R.combo >= 3 && w < 3.19f) Snd.Play((int)Sfx.Grow, .5f); Quiet(); Hud.PopHud(said = "PERFECT +" + e.i, 206, Hud.H * .27f, 32 + Mathf.Min(8, R.combo * 1.3f), Gold, Ink, .9f, 22); if (R.combo > 1) Hud.PopHud(said2 = R.combo + " IN A ROW", 206, Hud.H * .27f + 47, 22, Cream, Ink, .9f, 22); Sparks(rim, w, d, 14 + 3 * Mathf.Min(6, R.combo)); if (!Bridge.calm) Rig.Kick(Vector3.down * .7f); break;
                    case StackRules.Ev.Key: Snd.Play((int)Sfx.Key, .8f); Quiet(); Hud.PopHud(said = "GOLDEN KEYSTONE", 206, Hud.H * .27f, 34, Gold, Ink, 1.5f, 18); Hud.PopHud(said2 = "+" + e.i, 206, Hud.H * .27f + 44, 40, Cream, Ink, 1.5f, 18); Sparks(rim, w, d, 46); Slow(.5f, 1.8f); if (!Bridge.calm) { Rig.Shake(.3f); Rig.Kick(Vector3.down * 1.4f); } break;
                    case StackRules.Ev.Cut: Snd.Play((int)Sfx.Cut, .65f, 1.12f - .1f * Mathf.Clamp01(w * d / 10) + rnd.F() * .06f); for (int i = 0; i < 6; i++) Fx.Burst(rim + new Vector3((rnd.F() - .5f) * w, 0, (rnd.F() - .5f) * d), 1, now.c, 1.4f, .07f, .6f, 0, 5, 0); if (!Bridge.calm) Rig.Kick(Vector3.down * .5f); break;
                    case StackRules.Ev.Miss: case StackRules.Ev.Over: Snd.Play((int)Sfx.Miss, .8f); { var dir = (e.alongX ? Vector3.right : Vector3.forward) * Mathf.Sign(off); pieces.Add(new Piece { p = top + Vector3.up * (float)e.s.h / 2, size = new Vector3(w, (float)e.s.h, d), q = Quaternion.identity, v = dir * .8f, w = Vector3.Cross(Vector3.up, dir) * 70, e = now }); now = NewEye(R.Count + 1); if (e.e == StackRules.Ev.Miss) { Quiet(); Hud.PopHud(said = "MISSED!", 206, Hud.H * .27f, 36, Rose, Ink, 1.3f, 18); Hud.PopHud(said2 = "ONE MORE CHANCE", 206, Hud.H * .27f + 40, 22, Cream, Ink, 1.5f, 18); } } break;
                    case StackRules.Ev.Back: Snd.Play((int)Sfx.Back, .6f); Hud.PopHud("YOUR CHANCE IS BACK", 206, Hud.H * .27f + 84, 22, Rose, Ink, 1.6f, 18); break;
                    case StackRules.Ev.Wait: Snd.Play((int)Sfx.Wait, .6f); waitT = 1; break;
                }
                if (e.e != StackRules.Ev.Over && e.e != StackRules.Ev.Wait && e.e != StackRules.Ev.Back && !R.over && R.cur.key) { Snd.Play((int)Sfx.Comes, .5f); }
            }
            R.events.Clear();
        }
        void Sparks(Vector3 p, float w, float d, int n) { for (int i = 0; i < n; i++) { float u = rnd.F() * 2 * (w + d); Vector3 q, o; if (u < w) { q = new Vector3(u - w / 2, 0, -d / 2); o = Vector3.back; } else if ((u -= w) < d) { q = new Vector3(w / 2, 0, u - d / 2); o = Vector3.right; } else if ((u -= d) < w) { q = new Vector3(u - w / 2, 0, d / 2); o = Vector3.forward; } else { q = new Vector3(-w / 2, 0, u - w - d / 2); o = Vector3.left; } Fx.Burst(p + q, 1, C("#ffc65a"), 2.6f, .085f, .7f, 0, 5, 1, (o + Vector3.up * .5f).normalized, .5f); } }
        void Ended() { Snd.Duck(.35f, 1, .4f); Snd.Play((int)Sfx.End, .8f); }
        void Lively(float dt)
        {
            sceneT += dt; if (Over || R.over) endT += dt; shown = Mathf.MoveTowards(shown, R.score, Mathf.Max(14, Mathf.Abs(R.score - shown) * 8) * dt); camY = Mathf.Lerp(camY, (float)R.Height, Ease.K(4.5f, dt)); hour = Mathf.MoveTowards(hour, R.Count / 20f, dt * .15f); drop = Mathf.MoveTowards(drop, 0, dt * 5); waitT = Mathf.MoveTowards(waitT, 0, dt * .5f);
            for (int i = Mathf.Max(0, eyes.Count - 14); i < eyes.Count; i++) { var e = eyes[i]; e.flash = Mathf.MoveTowards(e.flash, 0, dt * 1.5f); eyes[i] = e; } for (int i = pieces.Count - 1; i >= 0; i--) { var q = pieces[i]; q.t += dt; q.v += Vector3.down * 14 * dt; q.p += q.v * dt; q.q = Quaternion.AngleAxis(q.w.magnitude * dt, q.w) * q.q; if (q.t > 2.4f) pieces.RemoveAt(i); else pieces[i] = q; } Eyes();
        }
        /// <summary>The camera looks down on the tower's corner; at the end it steps back until the whole tower stands in the picture, and walks round it.</summary>
        void Eyes()
        {
            Rig.hfov = 20; float asp = Mathf.Min(.72f, 412f / Hud.H), half = 4.35f, th = Mathf.Tan(10 * Mathf.Deg2Rad); float u = Ease.S((endT - .5f) / 1.6f); far = u; float H = (float)R.Height, tall = Mathf.Max(3, H + 1.5f); float need = Mathf.Max(half, tall * asp / .92f); float w = Mathf.Lerp(half, need, u); turn = 45 + (endT > .5f ? (endT - .5f) * 9 : 0); float pitch = Mathf.Lerp(31, 14, u); var look = Quaternion.Euler(pitch, -turn, 0); float dist = w / th; var at_ = new Vector3(0, Mathf.Lerp(camY + .15f, H + .3f - w / asp * Mathf.Min(.30f, 1 - 2 * (Hud.Top + 172) / Hud.H), u), 0); Rig.rot = look; float up = Mathf.Lerp(w / asp * .10f, 0, u); Rig.pos = at_ - look * Vector3.forward * dist + look * Vector3.up * up;
        }

        // ------------------------------------------------------------------ the picture
        static Vector4 L(Color a, Color b, float k) { var c = Color.Lerp(a, b, k); return new Vector4(c.r, c.g, c.b, 1); }
        void Block(Vector3 p, Quaternion q, Vector3 s, in Eye e, float gold, float kind = 0) => Gfx.Mesh(cube, Matrix4x4.TRS(p, q, s), new Color(e.c.r, e.c.g, e.c.b, gold), new Vector4(e.ox, e.oz, kind >= 1 ? 1 : Mathf.Min(.98f, e.flash), e.kind + e.seed), art.extra, false);
        protected override void Draw()
        {
            int i0 = Mathf.FloorToInt(hour) % HOURS.Length; float k = Ease.S(hour - Mathf.Floor(hour)); var A = HOURS[i0]; var B = HOURS[(i0 + 1) % HOURS.Length]; Shader.SetGlobalVector("_StTop", L(A.top, B.top, k)); Shader.SetGlobalVector("_StLow", L(A.low, B.low, k)); Shader.SetGlobalVector("_StSun", L(A.sun, B.sun, k)); Shader.SetGlobalVector("_StCloud", L(A.cloud, B.cloud, k)); Shader.SetGlobalVector("_StShade", L(A.shade, B.shade, k));
            var dir = Quaternion.Euler(0, 45 - turn, 0) * new Vector3(-.34f, .80f, -.42f).normalized; Shader.SetGlobalVector("_StDir", dir); bool moving = !R.over; var c = R.cur; Shader.SetGlobalVector("_StCur", moving ? new Vector4((float)c.x, (float)c.z, (float)c.w / 2, (float)c.d / 2) : Vector4.zero); float H = (float)R.Height; Shader.SetGlobalVector("_StNow", new Vector4(sceneT, (float)c.y + .16f, Mathf.Lerp(camY - 4.2f, -1.2f, far), Mathf.Lerp(A.stars, B.stars, k)));
            var fwd = Rig.rot * Vector3.forward; Gfx.One(cube, Matrix4x4.TRS(Rig.pos + fwd * 130, Rig.rot, new Vector3(90, 170, .1f)), clouds, false, false); Block(new Vector3(0, -15, 0), Quaternion.identity, new Vector3(3.2f, 30, 3.2f), eyes[0], 0, 1);
            float low = far > .01f ? -99 : camY - 13; for (int i = 0; i < R.slabs.Count; i++) { var s = R.slabs[i]; if (s.y < low) continue; float gap = i == R.slabs.Count - 1 ? drop * .16f : 0; Block(new Vector3((float)s.x, (float)(s.y + s.h / 2) + gap, (float)s.z), Quaternion.identity, new Vector3((float)s.w, (float)s.h, (float)s.d), eyes[i], s.gold ? 1 : 0); }
            if (moving) { float sh = waitT > 0 ? .04f * Mathf.Sin(sceneT * 60) * waitT : 0; Block(new Vector3((float)c.x + sh, (float)(c.y + c.h / 2) + .16f, (float)c.z), Quaternion.identity, new Vector3((float)c.w, (float)c.h, (float)c.d), now, 0); } foreach (var q in pieces) Block(q.p, q.q, q.size, q.e, 0); HudDraw();
        }
        void HudDraw()
        {
            float y = Hud.Top + 28; Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, y, 58, Cream, Ink); if (preview) return; if (!Over && R.spare > 0) { Hud.Box(362, y - 8, 46, 18, 3, C("#1e8a64"), Ink); Hud.Text("SPARE", 362, y + 16, 16, Cream, Ink); } if (!Over && !Bot && R.Count > 0 && !Hud.quiet) { int to = 10 - R.Count % 10; if (to == 10) to = 0; if (R.cur.key) Hud.Text("KEYSTONE", 206, y + 46, 20, Gold, Ink); }
            if (Bot) return; if (R.Count == 0 && !Over) { float p = .5f + .5f * Mathf.Sin(sceneT * 5); Hud.Text("TAP TO SET IT DOWN", 206, Hud.H * .85f, 29 + p * 1.5f, Cream, Ink); }
            if (Over) { float k = Ease.Back(Mathf.Clamp01((endT - 1.1f) * 3)); if (k > 0) { Hud.Text(R.Count + (R.Count == 1 ? " STONE HIGH" : " STONES HIGH"), 206, Hud.Top + 92, 32 * k, Cream, Ink); if (R.perfects > 0) Hud.Text(R.perfects + " IN GOLD" + (R.keys > 0 ? ", " + R.keys + (R.keys == 1 ? " KEYSTONE" : " KEYSTONES") : ""), 206, Hud.Top + 130, 22 * k, Gold, Ink); } }
        }
    }
}
