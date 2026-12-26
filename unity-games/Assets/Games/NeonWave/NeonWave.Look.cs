using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Neon Wave looks and sounds like: a canyon between two curtains of light in black space, a white spark, and a tune that the thumb plays.</summary>
    public sealed partial class NeonWave
    {
        enum Sfx { Turn = 1, Mote, Ray, Hurt, Zone, Out, All, Fork } const int HUM = 20; const float BPM = 118;
        static readonly (Color wall, Color far)[] TONES = { (C("#16f2b4"), C("#0a58ff")), (C("#ffa41c"), C("#ff2a1a")), (C("#ff3a90"), C("#6a2cff")), (C("#aaff2a"), C("#009a7a")), (C("#7fd4ff"), C("#3a3cff")), (C("#ffe9a0"), C("#ff5ac0")) };
        static Color C(string h) => Gfx.Hex(h); static readonly Color White = C("#ffffff"), Dim = C("#9fb4c8"), Clear = new(0, 0, 0, 0), Night = new(0, 0, 0, .8f);
        Mesh glow; readonly List<Vector3> vv = new(); readonly List<Color> cc = new(); readonly List<Vector4> uu = new(); readonly List<int> tri = new(); readonly List<(Vector3 p, float t, float hot)> trail = new(); float camX, camZ, wordT, flash, lp, hum, shine; string word = "", sub_ = ""; bool runOn; int note; Vector3[] line = new Vector3[256]; float[] fade = new float[256];

        protected override void DefineSounds(Synth s)
        {
            float Glass(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .35f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 7) + .12f * Synth.Sin(t, hz * 5.02f) * Mathf.Exp(-t * 22)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 300);
            s.Sfx((int)Sfx.Turn, .55f, t => Glass(t, 440, .16f) * .40f + Glass(t - .17f, 440, .12f) * .09f);
            s.Sfx((int)Sfx.Mote, .4f, t => Glass(t, 1318, .10f) * .30f);
            s.Sfx((int)Sfx.Ray, .5f, t => { lp += (Synth.Noise() - lp) * (.05f + .5f * Mathf.Clamp01(t * 5)); return lp * Synth.Env(t, .05f, .09f) * .8f + Glass(t, 880, .2f) * .2f + Glass(t, 1320, .2f) * .14f; });
            s.Sfx((int)Sfx.Hurt, .7f, t => { float b = Mathf.Repeat(t * 55, 1) * 2 - 1; lp += (b - lp) * (.5f * Mathf.Exp(-t * 7) + .02f); return lp * Mathf.Exp(-t * 5) * .8f + Synth.Noise() * Mathf.Exp(-t * 26) * .4f; });
            s.Sfx((int)Sfx.Zone, 1.8f, t => { float o = 0; int[] k = { 57, 64, 69, 73, 76, 81 }; for (int i = 0; i < 6; i++) o += Glass(t - i * .06f, Synth.Hz(k[i]), .6f); return o * .15f; });
            s.Sfx((int)Sfx.Out, 1.6f, t => (Synth.Slide(t, 660, 55, 3.4f) * .5f + Synth.Slide(t, 663, 54, 3.3f) * .4f) * Mathf.Exp(-t * 2.2f));
            s.Sfx((int)Sfx.All, 2.6f, t => { float o = 0; int[] k = { 57, 61, 64, 69, 73, 76, 81, 85, 88 }; for (int i = 0; i < 9; i++) o += Glass(t - i * .09f, Synth.Hz(k[i]), 1.0f); return o * .13f; });
            s.Sfx((int)Sfx.Fork, .4f, t => (Glass(t, 740, .09f) + Glass(t - .1f, 1108, .12f)) * .22f);
            s.Sfx(HUM, 1f, t => Synth.Sin(t, 110) * .5f + Synth.Sin(t, 220) * .22f + Synth.Sin(t, 331) * .08f + Synth.Sin(t, 109) * .3f);
            // no lead: that is the player's part. A pulse, a low string and air, A major with a floor that moves.
            Song.Voice saw = (t, hz, len) => { float o = 0; for (int i = 1; i <= 6; i++) o += Synth.Sin(t, hz * i * (1 + .0012f * i)) / i * Mathf.Exp(-t * i * 2.2f); return o * Mathf.Min(1, t * 200); }, air = (t, hz, len) => (Synth.Sin(t, hz * 1.002f) + Synth.Sin(t, hz * .998f) + .3f * Synth.Sin(t, hz * 3)) * Mathf.Min(1, t * 1.4f) * .4f;
            var m = new Song { bpm = BPM, bars = 8, gain = .42f }; int[] root = { 33, 33, 30, 30, 26, 26, 28, 28 }; int[][] ch = { new[] { 57, 61, 64 }, new[] { 57, 61, 64 }, new[] { 57, 61, 66 }, new[] { 57, 61, 66 }, new[] { 57, 62, 66 }, new[] { 57, 62, 66 }, new[] { 56, 59, 64 }, new[] { 56, 59, 64 } };
            for (int b = 0; b < 8; b++) { for (int i = 0; i < 4; i++) { m.Add(Song.Kick, b * 4 + i, .2f, 40, .55f); m.Add(Song.Hat, b * 4 + i + .5f, .08f, 60, .16f); m.Add(saw, b * 4 + i + .5f, .22f, root[b] + 12, .30f, .1f); m.Add(saw, b * 4 + i + .75f, .15f, root[b] + 12, .20f, .08f); if (i % 2 == 1) m.Add(Song.Clap, b * 4 + i, .15f, 60, .16f, .1f); } if (b % 2 == 0) foreach (var k in ch[b]) m.Add(air, b * 4, 7.6f, k, .10f, .8f); }
            s.Music(Snd.MUSIC, m);
        }
        protected override void Build() { glow = new Mesh { name = "light", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 }; glow.MarkDynamic(); }
        /// <summary>Also at the start of a run: the first picture would otherwise be taken from where the last run ended.</summary>
        void Eye() { Rig.hfov = 34; float tall = Mathf.Clamp01((Hud.H - 520) / 350); var at = new Vector3(camX, 0, camZ + Mathf.Lerp(5.2f, 7.4f, tall)); Rig.Look(at + new Vector3(0, 19.5f, -9.5f), at, Vector3.forward); }
        void LookBegin() { trail.Clear(); wordT = flash = hum = shine = 0; word = sub_ = ""; camX = 0; camZ = z; note = 0; metres = 0; wasRight = false; Eye(); }

        // ------------------------------------------------------------------ what happens
        static readonly int[] SCALE = { 0, 4, 7, 12, 16, 19, 24 };
        void Lively(float dt)
        {
            if (dt <= 0) return; wordT -= dt; flash = Mathf.MoveTowards(flash, 0, dt * 2.2f); shine = Mathf.Lerp(shine, light, Ease.K(5, dt)); hum = Mathf.Lerp(hum, over ? 0 : wasRight ? 1 : .6f, Ease.K(14, dt)); if (!runOn && Snd.ready && !Snd.muted) { runOn = true; Snd.StartLoop(HUM); } if (runOn) Snd.Loop(HUM, .10f * hum, (wasRight ? 1.5f : 1.12f) * (1 + .05f * zone)); var row = At(z + 3); camX = Mathf.Lerp(camX, Mathf.Lerp((row.l + row.r) / 2, x, .25f), Ease.K(4.5f, dt)); camZ = z;
            if (!over) { var p = new Vector3(x, 0, z); /* the last point is the spark itself: it moves along until it is far from the last kept one or the way turns, then it stays as a corner */ if (trail.Count > 1) { var a = trail[^1].p; var b = trail[^2].p; if ((p - b).sqrMagnitude < .012f || Vector3.Cross((a - b).normalized, (p - a).normalized).sqrMagnitude < .0004f && Vector3.Dot(a - b, p - a) >= 0 && (p - b).sqrMagnitude < .8f) trail.RemoveAt(trail.Count - 1); } trail.Add((p, clock, narrow > 0 ? 1 : 0)); if (trail.Count > 200) trail.RemoveAt(0); if (narrow > 0 && Random.value < dt * 40) Fx.Add(new Fx.P { pos = p, vel = new Vector3(Random.Range(-2f, 2f), Random.Range(0, 3f), -2), drag = 1, life = .5f, s0 = .09f, s1 = 0, col = Tone(z).wall, kind = 0, add = 1, floor = -9999 }); }
        }
        (Color wall, Color far) Tone(float at) { var r = At(at); int q = r.zone; return TONES[q]; }
        void Say(string a, string b = "") { word = a; sub_ = b; wordT = 1.4f; }
        void Turned(bool right) { turns++; note += rng.I(3) - 1 + (right ? 1 : -1); note = Mathf.Clamp(note, 0, SCALE.Length - 1); Snd.Play((int)Sfx.Turn, .55f, Mathf.Pow(2, (SCALE[note] + ROOT[(int)(clock * BPM / 480) % 4]) / 12f), .02f, Mathf.Clamp(x / 9, -.5f, .5f)); Fx.Glow(new Vector3(x, 0, z), Tone(z).wall.A(.8f), .35f, .3f, 3); }
        static readonly int[] ROOT = { 0, 0, -3, -5 };
        void Threaded(Ray r, int pay) { Snd.Play((int)Sfx.Ray, .7f, 1 + .05f * Mathf.Min(8, chain)); Hud.PopWorld("+" + pay, new Vector3(x + 1.2f, 0, z + 1.5f), .55f, White, Clear, .7f, .8f); r.shift += 0; Fx.Burst(new Vector3(x, 0, z), 8, Tone(z).wall, 5, .16f, .4f, 0); }
        void Got(Mote m) { Snd.Play((int)Sfx.Mote, .5f, Snd.Step5((int)(narrow * 7) % 10), .02f); Fx.Burst(new Vector3(m.x, 0, m.z), 6, White, 4, .16f, .35f, 0); }
        void Hurt(bool free, Ray ray) { Snd.Play((int)Sfx.Hurt, free ? .35f : .9f); flash = free ? .25f : 1; Rig.Shake(free ? .15f : .45f); if (!free) { Freeze(.05f); Fx.Burst(new Vector3(x, 0, z), 34, Tone(z).wall, 11, .28f, .7f, 0); } if (ray != null) ray.half += .001f; }
        void NewZone(int pay) { Snd.Play((int)Sfx.Zone, .9f); Say("ZONE " + (zone + 1), "+" + pay); flash = .5f; Fx.Ring(new Vector3(x, 0, z), TONES[zone].wall, 1, 14, .8f); }
        void Lost() { Snd.Play((int)(bright ? Sfx.All : Sfx.Out), 1); var p = new Vector3(x, 0, z); if (bright) for (int i = 0; i < ZONES; i++) { Fx.Burst(p, 26, TONES[i].wall, 6 + i * 3, .4f, 1.6f, 0, 0, 1, default, 1, 1); Fx.Ring(p, TONES[i].wall, 1, 6 + i * 4, .7f + i * .2f); } else Fx.Burst(p, 60, White, 9, .24f, 1.2f, 0); }

        // ------------------------------------------------------------------ light
        void Tri(int o) { tri.Add(o); tri.Add(o + 1); tri.Add(o + 2); tri.Add(o + 1); tri.Add(o + 3); tri.Add(o + 2); }
        /// <summary>A ribbon along line[0..n): w half wide, lying on the ground; hot: how white its heart is.</summary>
        void Ribbon(int n, float w, Color c, float a, float hot, float kind = 0)
        {
            for (int i = 0; i < n; i++) { var d = (line[Mathf.Min(n - 1, i + 1)] - line[Mathf.Max(0, i - 1)]); d.y = 0; d.Normalize(); var r = new Vector3(d.z, 0, -d.x) * w; int o = vv.Count; vv.Add(line[i] - r); vv.Add(line[i] + r); var k = c.A(a * fade[i]); cc.Add(k); cc.Add(k); uu.Add(new Vector4(-1, i, kind, hot)); uu.Add(new Vector4(1, i, kind, hot)); if (i > 0) Tri(o - 2); }
        }
        void Curtain(int n, float h, Color c, float a, float lean) { for (int i = 0; i < n; i++) { int o = vv.Count; vv.Add(line[i]); vv.Add(line[i] + new Vector3(lean, h, 0)); var k = c.A(a * fade[i]); cc.Add(k); cc.Add(k); uu.Add(new Vector4(0, line[i].z, 1, 0)); uu.Add(new Vector4(1, line[i].z, 1, 0)); if (i > 0) Tri(o - 2); } }
        const float SEE = 34, BACK = 7;
        void Walls()
        {
            float z0 = Mathf.Max(first, Mathf.Floor((z - BACK) / DZ) * DZ), beat = Mathf.Exp(-Mathf.Repeat(clock * BPM / 60, 1) * 4); int n = Mathf.Min(Mathf.FloorToInt((SEE + BACK) / DZ), rows.Count - 2 - (int)((z0 - first) / DZ)); int i0 = (int)((z0 - first) / DZ); if (n < 2) return;
            // each zone keeps its colours: runs of rows of the same zone
            int a = 0; while (a < n) { int q = rows[i0 + a].zone, b = a; while (b < n && rows[i0 + b].zone == q) b++; Run(a, Mathf.Min(n, b + 1), q); a = b; }
            void Run(int a, int b, int q)
            {
                int m = b - a; if (m < 2) return; var (wall, far) = TONES[q]; float lift = 1 + .25f * beat; for (int s = -1; s <= 1; s += 2)
                {
                    void Path(float off) { for (int i = 0; i < m; i++) { var r = rows[i0 + a + i]; float at = z0 + (a + i) * DZ; line[i] = new Vector3((s < 0 ? r.l : r.r) + s * off, 0, at); fade[i] = Mathf.Clamp01((SEE - (at - z)) / 9) * Mathf.Clamp01((at - z + BACK) / 4); } }
                    Path(0); Ribbon(m, .42f, wall, lift, .55f); Curtain(m, 5.2f, Color.Lerp(wall, far, .35f), .62f, s * 1.6f);
                    // echoes of the wall, further and further out, breathing with the beat
                    for (int k = 1; k <= 5; k++) { Path(0); for (int i = 0; i < m; i++) { float at = line[i].z; line[i].x += s * (k * (.85f + .16f * k) + (.12f + .10f * k) * Mathf.Sin(at * .55f + k * 1.3f - clock * 2) * (1 + beat)); line[i].y = -.25f * k; } Ribbon(m, .15f + .02f * k, Color.Lerp(wall, far, k / 4f), .50f / (1 + k * .45f), 0); }
                }
                // islands
                int j = 0; while (j < m) { if (rows[i0 + a + j].slim == 0) { j++; continue; } int e = j; while (e < m && rows[i0 + a + e].slim != 0) e++; for (int s = -1; s <= 1; s += 2) { int c = 0; for (int i = j; i < e; i++) { var r = rows[i0 + a + i]; float at = z0 + (a + i) * DZ; line[c] = new Vector3(s < 0 ? r.il : r.ir, 0, at); fade[c++] = Mathf.Clamp01((SEE - (at - z)) / 9) * Mathf.Clamp01((at - z + BACK) / 4); } if (c > 1) { Ribbon(c, .40f, wall, lift, .55f); Curtain(c, 2.4f, Color.Lerp(wall, far, .35f), .55f, 0); } } j = e; }
            }
        }
        void Rays()
        {
            foreach (var r in rays)
            {
                float d = r.z - z; if (d > SEE - 2 || d < -4) continue; var row = At(r.z); var (wall, far) = TONES[row.zone]; float hole = Hole(r, clock), a = Mathf.Clamp01((SEE - d) / 9) * (r.passed ? Mathf.Clamp01(1 + d / 4) * .5f : 1); void Bar(float x0, float x1) { if (x1 - x0 < .1f) return; line[0] = new Vector3(x0, 0, r.z); line[1] = new Vector3(x1, 0, r.z); fade[0] = fade[1] = a; Ribbon(2, .46f, wall, 1.25f, .8f); Curtain(2, r.tooth ? 1.7f : 2.3f, wall, .8f, 0); }
                Bar(row.l, hole - r.half); Bar(hole + r.half, row.r); foreach (int s in new[] { -1, 1 }) { float e = hole + s * r.half; if (e > row.l + .2f && e < row.r - .2f) Fx.Quad(new Vector3(e, .1f, r.z), .55f, Color.Lerp(wall, White, .6f).A(a), 0); }
            }
        }
        protected override void Draw()
        {
            float beat = Mathf.Exp(-Mathf.Repeat(clock * BPM / 60, 1) * 4); Shader.SetGlobalVector("_NwP", new Vector4(Real, beat, 1 - 2 * (Hud.Top + 30) / Hud.H, 1 - 2 * (Hud.Top + 100) / Hud.H)); cam.backgroundColor = Color.black; Eye();
            vv.Clear(); cc.Clear(); uu.Clear(); tri.Clear(); Walls(); Rays(); var tone = Tone(z);
            // the spark's own line
            int n = Mathf.Min(trail.Count, line.Length); for (int i = 0; i < n; i++) { line[i] = trail[i].p; fade[i] = Mathf.Clamp01((trail[i].p.z - z + BACK) / BACK); } float full = .35f + .65f * shine; bool blink = safe > 0 && light > 0 && !over && Mathf.Repeat(safe * 9, 1) > .55f; if (n > 1 && !blink) { Ribbon(n, .55f * full, Color.Lerp(tone.wall, White, .35f), full, 1); }
            foreach (var m in motes) { float d = m.z - z; if (m.got || d > SEE - 3 || d < -3) continue; float k = Mathf.Clamp01((SEE - d) / 8); Fx.Quad(new Vector3(m.x, .1f, m.z), .17f + .05f * beat, White.A(k), 1); Fx.Quad(new Vector3(m.x, .1f, m.z), .62f, White.A(.5f * k), 0); }
            glow.Clear(); glow.SetVertices(vv); glow.SetColors(cc); glow.SetUVs(0, uu); glow.SetTriangles(tri, 0); glow.bounds = new Bounds(Vector3.zero, Vector3.one * 99999); Gfx.One(glow, Matrix4x4.identity, art.extra, false, false);
            if (!over && !blink) { var p = new Vector3(x, .1f, z); Fx.Quad(p, .30f, White, 1); Fx.Quad(p, 1.5f * full, Color.Lerp(tone.wall, White, .4f).A(.9f), 0); Fx.Quad(p, 3.4f * full, tone.wall.A(.35f), 0); } if (flash > 0) Fx.Quad(cam.transform.position + cam.transform.forward * 3, 7, tone.wall.A(flash * .28f), 0);
            if (!over) Forks(); HudDraw();
        }
        /// <summary>What each side of a fork pays, written on its floor of nothing.</summary>
        void Forks()
        {
            bool was = false; int i0 = Mathf.Clamp((int)((z - first) / DZ), 0, rows.Count - 1); for (int i = i0; i < rows.Count && i < i0 + 56; i++) { bool now = rows[i].slim != 0; if (now && !was && i + 7 < rows.Count) { var r = rows[i + 7]; float at = first + (i + 7) * DZ, k = Mathf.Clamp01((SEE - 9 - at + z) / 5); if (i > i0 && r.slim != 0) { float a = (r.l + r.il) / 2, b = (r.ir + r.r) / 2; Hud.On("×3", new Vector3(r.slim < 0 ? a : b, 0, at - 4.2f), Vector3.right, Vector3.forward, .85f, White.A(k), Clear); } } was = now; }
        }
        void HudDraw()
        {
            float hy = Hud.Top + 12; var tone = TONES[Mathf.Min(zone, ZONES - 1)]; Hud.Text(Score.ToString(), 206, hy, Mathf.Min(30, 170 / Hud.Width(Score.ToString(), 1)), White, Color.black.A(.4f)); Hud.Text("ZONE " + (zone + 1), 394, hy, 10.5f, White, Night, 1); if (Hud.quiet) return;
            if (over) { if (lone > .25f) { float k = Mathf.Clamp01((lone - .25f) * 3), mid = Hud.H * .30f; string end = bright ? "ALL LIGHT!" : "LIGHTS OUT"; Hud.Text(end, 206, mid, Mathf.Min(34, 350 / Hud.Width(end, 1)), White.A(k), Night); Hud.Text(Mathf.RoundToInt(far) + " UP  BEST ROW " + best, 206, mid + 38, 11.5f, tone.wall.A(k), Night); } return; }
            // its light: one line, as long as there is some
            float by = Hud.Top + 38, w = 150; Hud.Box(206, by, w, 1.5f, .7f, Dim.A(.35f), Clear); if (shine > .01f) Hud.Box(206, by, Mathf.Max(3, w * shine), 4, 2, light < .35f ? Color.Lerp(White, C("#ff3040"), .5f + .5f * Mathf.Sin(Real * 12)) : White, Clear); if (chain > 1) Hud.Text("ROW ×" + chain, 206, by + 18, 11, tone.wall, Night); if (narrow > .15f) Hud.Text("×3", 206, by + 42, 26, White, Night);
            float y0 = Mathf.Max(Hud.H * .27f, by + 70); if (wordT > 0 && !Bot) { float k = Mathf.Clamp01(wordT * 3); Hud.Text(word, 206, y0, 30, White.A(k), Night); if (sub_ != "") Hud.Text(sub_, 206, y0 + 34, 15, tone.wall.A(k), Night); return; } if (Bot) return;
            if (!begun) { Hud.Text("HOLD → RIGHT", 206, y0, 21, White, Night); Hud.Text("LET GO → LEFT", 206, y0 + 32, 21, Dim, Night); } else if (zone == 0 && z < start + 38 && turns < 9) { Hud.Text(wasRight ? "LET GO → LEFT" : "HOLD → RIGHT", 206, y0, 19, White, Night); } else if (zone == 0 && z < start + 60) Hud.Text("DON'T TOUCH THE LIGHT", 206, y0, 15, White, Night);
        }
    }
}
