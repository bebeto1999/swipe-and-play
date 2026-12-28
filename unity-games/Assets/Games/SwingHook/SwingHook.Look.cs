using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Swing Hook looks and sounds like: a woodblock print that moves. A frog with a red scarf, paper lanterns, drums, umbrellas, wooden gates in the sea, and the great wave. With every gate the next sheet is printed: morning, noon, evening, rain, night, winter.</summary>
    public sealed partial class SwingHook
    {
        // ------------------------------------------------------------------ sounds: every number is one clear sound
        /// <summary>1 the rope catches a lantern (a plucked string; higher the further one is). 2 it lets go. 3 a drum. 4 an umbrella. 5 against wood. 6 a whole turn in the air. 7 the fall into the sea. 8 a gate. 9 the carp throws one back up. 10 skimming the water. 11 the great wave closes. 12 the great wave is near, a low roll. 13 the run is over. 14 a catch after turns in the air.</summary>
        enum Sfx { Catch = 1, Loose, Drum, Umbrella, Wood, Turn, Splash, Gate, Carp, Skim, Swallow, Near, End, Landed }
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; float Str(float t, float hz, float d) { if (t < 0) return 0; float o = 0; for (int k = 1; k < 9; k++) o += Synth.Sin(t, hz * k * (1 + .0006f * k * k)) / k * Mathf.Exp(-t * (1.4f + k * 1.5f) / d) * (k % 3 == 0 ? .5f : 1); return (o * .6f + Synth.Noise() * Mathf.Exp(-t * 260) * .5f) * Mathf.Min(1, t * 900); }
            float Skin(float t, float hz) { float n = Synth.Noise(); a += (n - a) * .2f; return (Synth.Slide(t, hz * 1.7f, hz, 26) + .4f * Synth.Sin(t, hz * 1.59f) * Mathf.Exp(-t * 9)) * Mathf.Exp(-t * 6.5f) + a * Mathf.Exp(-t * 60) * 1.2f; } float Water(float t, float len, float open) { float n = Synth.Noise(); a += (n - a) * open; b += (a - b) * .05f; return (a - b) * Mathf.Sin(Mathf.PI * Mathf.Pow(Mathf.Clamp01(t / len), .45f)); } float Flute(float t, float hz) { if (t < 0) return 0; float v = t * hz + .010f * Mathf.Sin(t * 33) * Mathf.Min(1, t * 4) * hz / 33; return Mathf.Sin(6.2831853f * v) + .18f * Mathf.Sin(12.566371f * v) + Synth.Noise() * .05f; }
            s.Sfx((int)Sfx.Catch, .5f, t => Str(t, 293.7f, .9f) * .55f); s.Sfx((int)Sfx.Loose, .26f, t => Water(t, .26f, .30f) * .8f); s.Sfx((int)Sfx.Drum, .8f, t => Skin(t, 92) * .8f); s.Sfx((int)Sfx.Umbrella, .36f, t => { float n = Synth.Noise(); a += (n - a) * .5f; return a * Mathf.Exp(-t * 26) * .8f + Synth.Slide(t, 190, 420, 16) * Mathf.Exp(-t * 11) * .5f; }); s.Sfx((int)Sfx.Wood, .2f, t => (Synth.Sin(t, 820) + .6f * Synth.Sin(t, 1370) * Mathf.Exp(-t * 30)) * Mathf.Exp(-t * 34) * .55f);
            s.Sfx((int)Sfx.Turn, .5f, t => (Str(t, 587.3f, .7f) + Str(t - .06f, 880, .7f)) * .34f); s.Sfx((int)Sfx.Splash, 1.0f, t => Water(t, 1.0f, .42f) * 1.1f + Synth.Slide(t, 170, 60, 14) * Mathf.Exp(-t * 9) * .5f); s.Sfx((int)Sfx.Gate, 2.2f, t => (Synth.Sin(t, 146.8f) * .5f + Synth.Sin(t, 220.9f) * .42f * Mathf.Exp(-t * .8f) + Synth.Sin(t, 371) * .30f * Mathf.Exp(-t * 2) + Synth.Sin(t, 598) * .18f * Mathf.Exp(-t * 4)) * Mathf.Exp(-t * 1.5f) * Mathf.Min(1, t * 200) * .62f);
            s.Sfx((int)Sfx.Carp, 1.0f, t => Water(t, .8f, .45f) * .8f + (Str(t - .08f, 440, .6f) + Str(t - .16f, 587.3f, .6f) + Str(t - .24f, 880, .8f)) * .3f); s.Sfx((int)Sfx.Skim, .5f, t => Water(t, .5f, .65f) * .8f + Str(t - .05f, 784, .5f) * .2f); s.Sfx((int)Sfx.Swallow, 2.2f, t => Water(t, 2.2f, .14f + .1f * Mathf.Clamp01(t)) * 2.0f + Synth.Slide(t, 90, 38, 2) * Mathf.Exp(-t * 1.6f) * .5f); s.Sfx((int)Sfx.Near, 1.6f, t => Water(t, 1.6f, .06f) * 1.8f);
            s.Sfx((int)Sfx.End, 2.6f, t => { float o = 0; int[] k = { 50, 57, 62, 63, 69 }; for (int i = 0; i < 5; i++) o += Str(t - i * .09f, Synth.Hz(k[i]), 1.8f); return o * .28f; }); s.Sfx((int)Sfx.Landed, .7f, t => (Str(t, 587.3f, .8f) + Str(t - .05f, 784, .8f) + Str(t - .10f, 1174.7f, .9f)) * .32f);
            // plucked strings, a flute and drums in an old five note scale
            Song.Voice str = (t, hz, len) => Str(t, hz, .8f), low = (t, hz, len) => Str(t, hz, 1.3f), flute = (t, hz, len) => Flute(t, hz) * Mathf.Min(1, t * 12) * Mathf.Clamp01((len * .60f - t) * 8), big = (t, hz, len) => Synth.Slide(t, 140, 72, 24) * Mathf.Exp(-t * 7), rim = (t, hz, len) => (Synth.Sin(t, 1020) + .5f * Synth.Sin(t, 1580)) * Mathf.Exp(-t * 70);
            var m = new Song { bpm = 116, bars = 8, gain = .40f }; int[] bass = { 38, 38, 43, 38, 45, 43, 39, 38 }; int[][] pick = { new[] { 62, 69, 67, 69, 74, 69, 67, 63 }, new[] { 62, 69, 67, 69, 75, 74, 69, 67 }, new[] { 67, 74, 70, 74, 79, 74, 70, 69 }, new[] { 62, 69, 67, 69, 74, 70, 69, 67 }, new[] { 69, 74, 75, 74, 81, 79, 75, 74 }, new[] { 67, 70, 74, 79, 74, 70, 69, 67 }, new[] { 63, 67, 70, 75, 70, 67, 63, 67 }, new[] { 62, 69, 67, 63, 62, 63, 67, 69 } };
            for (int q = 0; q < 8; q++) { float o = q * 4; for (int i = 0; i < 8; i++) m.Add(str, o + i * .5f, .5f, pick[q][i], i % 4 == 0 ? .26f : .17f, .3f); m.Add(low, o, 2, bass[q], .40f, .2f); m.Add(low, o + 2.5f, 1.5f, bass[q] + (q == 6 ? 12 : 7), .26f, .2f); m.Add(big, o, .8f, 40, .55f, .1f); m.Add(big, o + 1.5f, .8f, 40, .30f, .1f); m.Add(big, o + 2.5f, .8f, 40, .42f, .1f); if (q % 2 == 1) { m.Add(big, o + 3.25f, .5f, 40, .26f, .1f); m.Add(big, o + 3.5f, .5f, 40, .34f, .1f); } foreach (float r in new[] { 1f, 2f, 3f, 3.75f }) m.Add(rim, o + r, .2f, 60, .10f, .1f); }
            (float, float, int)[] tune = { (0, 3, 81), (3, 1, 82), (4, 1.5f, 81), (5.5f, 2.5f, 79), (8, 2, 74), (10, 1, 79), (11, 1, 81), (12, 4, 74), (16, 2, 81), (18, 1, 82), (19, 1, 86), (20, 2, 82), (22, 2, 79), (24, 2.5f, 75), (26.5f, 1.5f, 79), (28, 4, 74) }; foreach (var (w, l, n) in tune) m.Add(flute, w, l, n, .11f, .2f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ six sheets, one print
        static Color C(string h) => Gfx.Hex(h); static readonly Color Cream = C("#fbeed0"), Ink = C("#141a35"), Red = C("#dc3a22"), Gold = C("#f6b52e"), Foam = C("#fff9ea"), Pink = C("#f4a6a4");
        struct Sheet { public Color top, mid, low, sun, seaA, seaB, hillA, hillB; public float rain, night, snow; public Sheet(string top, string mid, string low, string sun, string seaA, string seaB, string hillA, string hillB, float rain, float night, float snow) { this.top = C(top); this.mid = C(mid); this.low = C(low); this.sun = C(sun); this.seaA = C(seaA); this.seaB = C(seaB); this.hillA = C(hillA); this.hillB = C(hillB); this.rain = rain; this.night = night; this.snow = snow; } }
        static readonly Sheet[] DAY = { new("#2c6396", "#f3dcb0", "#f7b78e", "#e2482c", "#1b4a80", "#6fa6b4", "#3f7a8c", "#a9c6b4", 0, 0, 0), new("#175a9e", "#9fcbd2", "#f1e6c4", "#f8efd2", "#123f78", "#58a0b8", "#2c7a58", "#a8c98c", 0, 0, 0), new("#7c2f4e", "#f08a4a", "#f9cf78", "#c62318", "#23356e", "#c97a62", "#4a3c6c", "#c96a58", 0, .15f, 0), new("#39465c", "#8a9aa0", "#c4c4b2", "#d8d2ba", "#24405a", "#6f94a0", "#38525c", "#8ba49c", 1, .2f, 0), new("#0a1236", "#1f3c7c", "#5470a4", "#fbf0c4", "#0c1c48", "#3c64a0", "#182a5c", "#40609a", 0, 1, 0), new("#5f86a8", "#c9d8dc", "#f3ece0", "#e8664a", "#24517c", "#8fb8c8", "#8ea8b8", "#e8eef0", 0, 0, 1) };
        static Vector4 L(Color a, Color b, float k) { var l = Color.Lerp(a, b, k).linear; return new Vector4(l.r, l.g, l.b, 1); }
        struct Bit { public Vector2 p, v; public float t, life, size, g, rot; public Color c; public int kind; } readonly List<Bit> bits = new(); readonly List<Vector2> tail = new(); readonly Dictionary<int, float> squash = new(), lit = new(); readonly List<int> keys = new(); struct Fish { public float x, t; } readonly List<Fish> carps = new();
        Mesh sheet; Material back, water, folk; Rng eye = new(5); float sceneT, day, shown, endT, hang, blink, nearT, petalT, tailT, roll, camX, camY, wide, high, gateT = 9, waveX, savedT; Vector2 pos; float ang; bool swept;
        protected override void Build()
        {
            sheet = new Mesh { name = "sheet", vertices = new Vector3[] { new(-.5f, -.5f), new(.5f, -.5f), new(.5f, .5f), new(-.5f, .5f) }, triangles = new[] { 0, 2, 1, 0, 3, 2 } }; sheet.RecalculateBounds(); back = new Material(art.extra) { renderQueue = 2895 }; back.EnableKeyword("BACK"); folk = new Material(art.extra) { renderQueue = 2900 }; water = new Material(art.extra) { renderQueue = 2905 }; water.EnableKeyword("WATER");
        }
        void LookBegin() { letGo = false; keys.Clear(); bits.Clear(); tail.Clear(); squash.Clear(); lit.Clear(); carps.Clear(); sceneT = preview ? 3 : 0; day = R.stage + at; shown = R.Score; endT = hang = nearT = petalT = tailT = roll = savedT = 0; gateT = 9; blink = 2; swept = false; eye = new Rng(5); pos = new Vector2((float)R.x, (float)R.y); ang = (float)R.ang; waveX = Near((float)R.Lead); Look_(1); }
        /// <summary>The wave is drawn nearer than it is while it is far: its claws always reach into the picture, and what one sees at the frog is exact.</summary>
        static float Near(float lead) => lead < 2 ? lead : 2 + 1.75f * (1 - Mathf.Exp(-(lead - 2) / 6));
        void Look_(float k)
        {
            Rig.hfov = 24; Rig.rot = Quaternion.identity; float asp = Mathf.Min(.72f, 412f / Hud.H); wide = 9.4f / 2; high = wide / asp; float over_ = Mathf.Max(0, 412f / Hud.H / asp); float low = Mathf.Min(7.5f, high - 1.7f), head = (Hud.Top + 90) / Hud.H * 2 * high; float y = Mathf.Max(low, pos.y + 2.6f - high + head); { int i = R.hook >= 0 ? R.hook : R.Pick(); if (i >= 0) y = Mathf.Max(y, Mathf.Min(high - .2f, (float)R.L.hooks[i][1] + .7f - high + head)); } camX = pos.x + 2.25f; camY = Mathf.Lerp(camY, y, k); Rig.pos = new Vector3(camX, camY, -wide / Mathf.Tan(12 * Mathf.Deg2Rad)); wide *= over_;
        }
        void Drop(Vector2 p, int n, Color c, float speed, float up, float size, int kind = 0, float g = 14) { for (int i = 0; i < n && bits.Count < 110; i++) { var d = eye.Disc(); bits.Add(new Bit { p = p + d * .2f, v = new Vector2(d.x * speed, Mathf.Abs(d.y) * speed * .6f + up * eye.R(.4f, 1)), life = eye.R(.5f, 1.0f), size = size * eye.R(.6f, 1.2f), c = c, kind = kind, g = g, rot = eye.F() * 360 }); } }
        void Heard()
        {
            foreach (var e in R.events)
            {
                var p = new Vector2((float)e.x, (float)e.y); switch (e.e)
                {
                    case SwingRules.Ev.Hook: Snd.Play((int)Sfx.Catch, .55f, Snd.Step5(R.swings % 6) * .9f, .04f); lit[e.i] = 1; break;
                    case SwingRules.Ev.Release: Snd.Play((int)Sfx.Loose, .4f, .9f + eye.F() * .2f); break;
                    case SwingRules.Ev.Pad: Snd.Play((int)Sfx.Drum, .8f, .95f + eye.F() * .1f); squash[e.i] = 1; Drop(p + Vector2.down * .3f, 8, Foam, 3, 3, .11f); if (!Bridge.calm) Rig.Shake(.14f); break;
                    case SwingRules.Ev.Bump: Snd.Play((int)Sfx.Umbrella, .7f); Drop(p, 7, Pink, 4, 2, .20f, 9, 3); if (!Bridge.calm) Rig.Shake(.16f); break;
                    case SwingRules.Ev.Wall: Snd.Play((int)Sfx.Wood, Mathf.Clamp((float)e.speed * .08f, .2f, .7f)); break;
                    case SwingRules.Ev.Flip: Snd.Play((int)Sfx.Turn, .5f, Snd.Step5(Mathf.Min(8, e.i))); Hud.Unsay(turn); Hud.PopWorld(turn = (e.i == 1 ? "TURN +" : e.i == 2 ? "DOUBLE +" : e.i == 3 ? "TRIPLE +" : e.i + " TURNS +") + (int)e.speed, p + Vector2.up * 1.2f, .44f + .07f * Mathf.Min(4, e.i), e.i > 1 ? Gold : Cream, Ink, .9f, .7f); Drop(p, 4 + e.i * 3, e.i > 1 ? Gold : Pink, 3, 1, .20f, 9, 3); break;
                    case SwingRules.Ev.Landed: if (e.i > 1) { Snd.Play((int)Sfx.Landed, .6f); Drop(p, 10, Gold, 5, 1, .2f, 9, 3); } break;
                    case SwingRules.Ev.Skim: Snd.Play((int)Sfx.Skim, .7f); Hud.PopWorld("SKIM +10", p + Vector2.up * 1.1f, .48f, Cream, Ink, .9f, .7f); break;
                    case SwingRules.Ev.Gate: Snd.Play((int)Sfx.Gate, .7f); gateT = 0; Hud.PopHud("GATE " + e.i, 206, Hud.H * .27f, 44, Cream, Ink, 1.3f); if (e.i % 3 == 0 && R.rescues > 0) Hud.PopHud("THE CARP IS WITH YOU", 206, Hud.H * .27f + 48, 20, Gold, Ink, 1.6f); Drop(p, 14, Pink, 6, 2, .22f, 9, 2.5f); break;
                    case SwingRules.Ev.Saved: Snd.Play((int)Sfx.Carp, .85f); carps.Add(new Fish { x = p.x }); savedT = 1; Drop(new Vector2(p.x, .4f), 26, Foam, 6, 9, .17f); Hud.PopWorld("CARP LIFT!", new Vector2(p.x + 1, 5.4f), .56f, Gold, Ink, 1.2f, .8f); if (!Bridge.calm) Rig.Shake(.35f); Slow(.35f, 1.6f); break;
                    case SwingRules.Ev.Fall: Snd.Play((int)Sfx.Splash, .9f); Drop(new Vector2(p.x, .4f), 34, Foam, 6, 10, .19f); if (!Bridge.calm) Rig.Shake(.5f); break;
                    case SwingRules.Ev.Finish: if (!Bridge.calm) Rig.Shake(.6f); break;
                }
            }
            R.events.Clear();
        }
        void Ended() { Snd.Duck(.35f, 1, .3f); Snd.Play((int)Sfx.Swallow, .8f); Snd.Play((int)Sfx.End, .55f); }
        void Lively(float dt)
        {
            sceneT += dt; if (Over) endT += dt; float k = Mathf.Clamp01((float)(rest / SwingRules.DT)); if (R.over) k = 1; pos = Vector2.Lerp(was, new Vector2((float)R.x, (float)R.y), k); float da = Mathf.DeltaAngle(wasAng * Mathf.Rad2Deg, (float)R.ang * Mathf.Rad2Deg) * Mathf.Deg2Rad; ang = wasAng + da * k; if (!began) { pos = new Vector2((float)R.x, (float)R.y - .06f * Mathf.Abs(Mathf.Sin(sceneT * 2.6f))); ang = .05f * Mathf.Sin(sceneT * 1.7f); }
            Look_(Ease.K(4, dt)); shown = Mathf.MoveTowards(shown, R.Score, Mathf.Max(12, Mathf.Abs(R.Score - shown) * 8) * dt); day = Mathf.MoveTowards(day, R.stage + at, dt * .8f); hang = Mathf.MoveTowards(hang, R.hook >= 0 && !R.over ? 1 : 0, dt * 9); gateT += dt; savedT = Mathf.MoveTowards(savedT, 0, dt); if ((blink -= dt) < -.12f) blink = eye.R(1.2f, 3.6f); roll += dt * 40;
            float lead = (float)R.Lead; waveX = Mathf.Lerp(waveX, R.over ? -11 * Ease.S((endT - .1f) * .75f) + Near(Mathf.Max(0, lead)) * (1 - Mathf.Clamp01(endT * 1.4f)) : Near(Mathf.Max(0, lead)), Ease.K(9, dt)); if (began && !R.over && lead < 7) { if ((nearT -= dt) <= 0) { nearT = 1.1f; Snd.Play((int)Sfx.Near, Mathf.Clamp01((8 - lead) / 7) * .8f); } if (eye.Chance(dt * 9)) Drop(new Vector2(pos.x - waveX + 1.4f, eye.R(5, 7.6f)), 1, Foam, 2.4f, 1, .14f); }
            if ((petalT -= dt) <= 0) { petalT = .30f; int s = ((int)(day + .5f)) % DAY.Length; if (bits.Count < 70) bits.Add(new Bit { p = new Vector2(camX + eye.R(-5, 8), camY + high + .3f), v = new Vector2(-eye.R(.6f, 1.6f), -eye.R(.9f, 1.8f)), life = 9, size = s == 5 ? eye.R(.08f, .15f) : eye.R(.14f, .22f), c = s == 5 ? Foam : s == 2 ? C("#e8752a") : Pink, kind = s == 5 ? 0 : 9, g = 0, rot = eye.F() * 360 }); if (s == 5) petalT = .10f; }
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.t += dt; b.v.y -= b.g * dt; b.p += b.v * dt; b.rot += dt * 130; if (b.t > b.life || b.p.y < -.3f || b.p.x < camX - 7) bits.RemoveAt(i); else bits[i] = b; } for (int i = carps.Count - 1; i >= 0; i--) { var f = carps[i]; f.t += dt; if (f.t > 1.3f) carps.RemoveAt(i); else carps[i] = f; }
            Fade(squash, dt * 3.2f); Fade(lit, dt * .35f); if (dt > 0) { var neck = pos + Turn(new Vector2(-.24f, .06f)); if (tail.Count == 0) for (int i = 0; i < 9; i++) tail.Add(neck + new Vector2(-.13f * i, 0)); tail[0] = neck; for (int i = 1; i < tail.Count; i++) { var w = tail[i] + new Vector2(-1.5f, .25f * Mathf.Sin(sceneT * 9 - i * .9f) - .5f) * dt; var d = w - tail[i - 1]; float m = d.magnitude; tail[i] = tail[i - 1] + (m > .001f ? d / m : Vector2.left) * Mathf.Clamp(m, .10f, .145f); } }
        }
        void Fade(Dictionary<int, float> d, float by) { keys.Clear(); foreach (var q in d.Keys) keys.Add(q); foreach (int q in keys) if (!(d == lit && q == R.hook)) { float v = d[q] - by; if (v <= 0) d.Remove(q); else d[q] = v; } }
        Vector2 Turn(Vector2 v) { float c = Mathf.Cos(ang), s = Mathf.Sin(ang); return new Vector2(v.x * c - v.y * s, v.x * s + v.y * c); }

        // ------------------------------------------------------------------ the picture
        void Q(int kind, Vector2 p, float w, float h, float deg, Color c, float a = 0, float b = 0, float d = 0, Material m = null) => Gfx.Mesh(sheet, Matrix4x4.TRS(new Vector3(p.x, p.y, 0), Quaternion.Euler(0, 0, deg), new Vector3(w, h, 1)), c, new Vector4(a, b, kind, d), m ? m : folk, false);
        void Line(Vector2 a, Vector2 b, float w, Color c, float outline = 1, float twist = 0) { var d = b - a; float l = d.magnitude; if (l < .001f) return; Q(1, (a + b) / 2, w + .10f, l + .02f, Mathf.Atan2(-d.x, d.y) * Mathf.Rad2Deg, c, outline, 0, twist); }
        protected override void Draw()
        {
            int i0 = Mathf.FloorToInt(day) % DAY.Length; float k = Ease.S(day - Mathf.Floor(day)); var A = DAY[i0]; var B = DAY[(i0 + 1) % DAY.Length]; Shader.SetGlobalVector("_WbCam", new Vector4(camX, camY, wide, high)); Shader.SetGlobalVector("_WbNow", new Vector4(sceneT, Mathf.Lerp(A.rain, B.rain, k), Mathf.Lerp(A.night, B.night, k), Mathf.Lerp(A.snow, B.snow, k)));
            Shader.SetGlobalVector("_WbTop", L(A.top, B.top, k)); Shader.SetGlobalVector("_WbMid", L(A.mid, B.mid, k)); Shader.SetGlobalVector("_WbLow", L(A.low, B.low, k)); Shader.SetGlobalVector("_WbSun", L(A.sun, B.sun, k)); Shader.SetGlobalVector("_WbSeaA", L(A.seaA, B.seaA, k)); Shader.SetGlobalVector("_WbSeaB", L(A.seaB, B.seaB, k)); Shader.SetGlobalVector("_WbHillA", L(A.hillA, B.hillA, k)); Shader.SetGlobalVector("_WbHillB", L(A.hillB, B.hillB, k)); Shader.SetGlobalVector("_WbInk", L(Ink, Ink, 0));
            Q(0, new Vector2(camX, camY), wide * 2.3f, high * 2.2f, 0, Color.white, 0, 0, 0, back); float x0 = camX - wide - 3, x1 = camX + wide + 3; bool In(double x, double half = 0) => x + half > x0 && x - half < x1;
            for (int i = 0; i < R.gateAt.Count; i++) if (In(R.gateAt[i])) Q(7, new Vector2((float)R.gateAt[i], 5.6f), 7, 11.2f, 0, Color.white, i == R.gates - 1 ? Mathf.Clamp01(1.4f - gateT) : 0, 9.6f);
            foreach (var w in R.L.blocks) if (In((w[0] + w[2]) / 2, (w[2] - w[0]) / 2)) { bool roof = w[2] - w[0] > 3; float lo = (float)w[1] < .5f ? -1 : (float)w[1], hi = (float)w[3]; Q(6, new Vector2((float)(w[0] + w[2]) / 2, (lo + hi) / 2), (float)(w[2] - w[0]) + .16f, hi - lo + .16f, 0, Color.white, roof ? 1 : 0); }
            for (int i = 0; i < R.L.pads.Count; i++) { var d = R.L.pads[i]; if (!In(d[0], d[2] / 2)) continue; squash.TryGetValue(i, out float q); Q(4, new Vector2((float)d[0], (float)d[1] - .85f), (float)d[2] + .24f, 1.9f, 0, Color.white, q * Mathf.Cos(q * 9)); }
            if (R.x < 9) Q(4, new Vector2(0, 2.2f), 3.2f, 2.1f, 0, Color.white, began ? Mathf.Clamp01(1 - (float)R.t * 2) : 0); if (R.x < 9) { Line(new Vector2(-1, 1.2f), new Vector2(-1.2f, -1), .16f, C("#8a5a2c")); Line(new Vector2(1, 1.2f), new Vector2(1.2f, -1), .16f, C("#8a5a2c")); }
            for (int i = 0; i < R.L.bumpers.Count; i++) { var d = R.L.bumpers[i]; if (In(d[0], 1)) Q(5, new Vector2((float)d[0], (float)d[1]), (float)d[2] * 2 + .3f, (float)d[2] * 2 + .3f, roll * (i % 2 == 0 ? 1 : -1), i % 2 == 0 ? Red : C("#2f62a8"), (float)d[2]); }
            // the lantern a touch would catch now wears a ring
            int next = R.over ? -1 : R.hook >= 0 ? -1 : R.Pick(); if (R.hook >= 0 && !R.over) { var h = SwingRules.HookAt(R.L.hooks[R.hook], R.t); var hp = new Vector2((float)h.x, (float)h.y); Line(pos + Turn(new Vector2(.04f, .86f)), hp, .10f, C("#e9c98a"), 1, 1); }
            for (int i = 0; i < R.L.hooks.Count; i++) { var d = R.L.hooks[i]; if (!In(d[0], 2)) continue; var h = SwingRules.HookAt(d, R.t); var hp = new Vector2((float)h.x, (float)h.y); lit.TryGetValue(i, out float g); Q(2, hp, 3.4f, 3.4f, i == R.hook ? 0 : 3 * Mathf.Sin(sceneT * 1.3f + i), i % 3 == 0 ? C("#f0d9a4") : i % 3 == 1 ? C("#e4572e") : C("#efe3c2"), Mathf.Max(i == next ? .5f : 0, Mathf.Clamp01(g * 1.5f)), 0, i % 3 == 1 ? 0 : 1); if (i == next && (!preview || began)) Q(3, hp, 2.35f, 2.35f, 0, Cream); }
            foreach (var f in carps) { float u = f.t / 1.3f, y = -1.6f + 5.4f * Mathf.Sin(Mathf.PI * u); Q(10, new Vector2(f.x + (u - .3f) * 2.2f, y), 3.6f, 2.0f, Mathf.Lerp(74, -74, u), Red, 0, 0, 1); }
            for (int i = tail.Count - 1; i > 0; i--) Line(tail[i], tail[i - 1], .19f - i * .008f, Red); if (!(R.over && R.fell && endT > .05f) && !(R.over && endT > .5f)) Q(8, pos, 2.6f, 2.6f, ang * Mathf.Rad2Deg, Color.white, Ease.S(hang), blink < 0 ? 1 : 0, 1.35f);
            foreach (var b in bits) { float s = b.size * (b.kind == 9 ? 1 : Mathf.Clamp01((b.life - b.t) * 4)); Q(b.kind, b.p, s * 2, s * 2, b.rot, b.c, b.kind == 0 ? .025f : 0); }
            float px = pos.x; Q(0, new Vector2(px - waveX - 9.5f, 5.6f), 25, 11.2f, 0, Color.white, 9.5f, 0, 0, water); Q(1, new Vector2(camX, -3.6f), wide * 2.3f, 9.4f, 0, Color.white, 0, 0, 0, water); HudDraw();
        }
        string turn = ""; bool letGo;
        void HudDraw()
        {
            float y = Hud.Top + 24; Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, y, 52, Cream, Ink); if (preview) return; float u = 2 * wide / 412 * Mathf.Max(1, 1); Vector2 Glass(float x, float yy) => new(camX + (x - 206) * u, camY + high - yy * u);
            if (!Over && began) for (int i = 0; i < R.rescues; i++) Q(10, Glass(372 - i * 40, y), 56 * u, 34 * u, 12, Red, 0, 0, 56 * u / 3.4f);
            if (Bot) return; if (!began && !Over) { float p = .5f + .5f * Mathf.Sin(sceneT * 5); Hud.Text("HOLD TO SWING", 206, Hud.H * .81f, 34 + p * 2, Cream, Ink); Hud.Text("LET GO TO FLY", 206, Hud.H * .81f + 48, 26, Gold, Ink); }
            else if (!Over && R.swings == 1 && R.hook >= 0 && (letGo || R.t < 6)) { /* once said, it stays until the finger is lifted */ letGo |= !R.Steady(); if (letGo && !Hud.quiet) Hud.Text("LET GO!", 206, Hud.H * .81f, 36, Gold, Ink); } else if (!Over && !Hud.quiet && R.swings is > 0 and < 3 && R.hook < 0 && R.Pick() >= 0) Hud.Text("HOLD", 206, Hud.H * .81f, 36, Cream, Ink);
            if (Over) { float k = Ease.Back(Mathf.Clamp01((endT - .55f) * 3)); if (k > 0) { Hud.Text(Mathf.FloorToInt((float)R.farthest) + " METRES", 206, Hud.H * .40f, 44 * k, Cream, Ink); Hud.Text((R.gates == 1 ? "1 GATE" : R.gates + " GATES") + (R.bonus > 0 ? "   TRICKS +" + R.bonus : ""), 206, Hud.H * .40f + 54, 24 * k, Gold, Ink); } }
        }
    }
}
