using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Hill Climber looks and sounds like.</summary>
    public sealed partial class HillClimber
    {
        enum Sfx { Star = 1, Can, Flip, Soft, Thud, Crash, Flag, Dry, Out, Low } const int MOTOR = 20;
        static readonly Color Ink = Gfx.Hex("#3a2436"), Gold = Gfx.Hex("#ffd23c"), Red = Gfx.Hex("#ff5a43"), Green = Gfx.Hex("#63cf5a"), Cream = Gfx.Hex("#fff3dc");
        static readonly string[] SKY_T = { "#4fb4ee", "#ff9d6e", "#6fa4ee", "#8a5cc4", "#1d1c4e" }, SKY_M = { "#aee4fb", "#ffd092", "#cfe9ff", "#ff9f8f", "#4a3f8f" }, SKY_L = { "#fff2cf", "#fff0c0", "#f5fcff", "#ffd9a0", "#a58ae0" }, FAR = { "#9ad6e4", "#f7b487", "#b9d8f6", "#b377b8", "#4b4390" }, NEAR = { "#7fcf8f", "#e8935f", "#97c4ee", "#8c5596", "#38316f" }, SUN = { "#fff0cc", "#ffe0a8", "#f2f6ff", "#ffcf9c", "#d8d4ff" }, LEAF = { "#58b552", "#d9a04a", "#d4efff", "#f0803c", "#9a86e8" };
        Mesh land, sky; Material skyMat; readonly List<Vector3> vv = new(), nn = new(); readonly List<Color> cc = new(); readonly List<int> tri = new(); Color top, mid, low, far, near, sun; Vector2 view; float camZ, headV, headY, motor, dust, wordT, blink; bool runOn; int airs; string word = "";
        float lp, ph;

        protected override void DefineSounds(Synth s)
        {
            s.Sfx((int)Sfx.Star, .35f, t => (Synth.Bell(t, 1318, 2, 1, .14f) + Synth.Bell(t - .06f, 1976, 2, 1, .16f)) * .28f);
            s.Sfx((int)Sfx.Can, .6f, t => { float o = 0; for (int i = 0; i < 4; i++) { float u = t - i * .085f; if (u > 0) o += Synth.Slide(u, 260 + 90 * i, 520 + 150 * i, 22) * Mathf.Exp(-u * 20); } return o * .42f; });
            s.Sfx((int)Sfx.Flip, .9f, t => { float o = 0; for (int i = 0; i < 5; i++) o += Synth.Bell(t - i * .07f, Synth.Hz(67 + new[] { 0, 4, 7, 12, 16 }[i]), 2, 1.2f, .26f); return o * .22f; });
            s.Sfx((int)Sfx.Soft, .4f, t => (Synth.Bell(t, 784, 2, .8f, .16f) + Synth.Bell(t - .07f, 1175, 2, .8f, .18f)) * .26f + Synth.Slide(t, 150, 70, 20) * Mathf.Exp(-t * 16) * .4f);
            s.Sfx((int)Sfx.Thud, .3f, t => { lp += (Synth.Noise() - lp) * .15f; return (Synth.Slide(t, 170, 58, 26) * .7f + lp * .8f) * Mathf.Exp(-t * 15); });
            s.Sfx((int)Sfx.Crash, .7f, t => { lp += (Synth.Noise() - lp) * .35f; return (lp * .7f + Synth.Slide(t, 210, 52, 16) * .5f) * Mathf.Exp(-t * 8) + (Synth.Bell(t - .03f, 523, 2.76f, 2, .14f) + Synth.Bell(t - .16f, 415, 2.76f, 2, .16f)) * .16f; });
            s.Sfx((int)Sfx.Flag, 1.2f, t => { float o = 0; int[] n = { 67, 71, 74, 79, 83 }; for (int i = 0; i < 5; i++) { float u = t - i * .09f; if (u > 0) { float f = Synth.Hz(n[i]); o += (Synth.Sin(u, f) + .4f * Synth.Sin(u, f * 2) + .2f * Synth.Sin(u, f * 3)) * Mathf.Min(1, u * 60) * Mathf.Exp(-u * 4.5f); } } return o * .20f; });
            s.Sfx((int)Sfx.Dry, .9f, t => { float g = Mathf.Repeat(t * (9 - 5 * t), 1); lp += (Synth.Noise() - lp) * .2f; return (Synth.Sin(g * .1f, 95) * .5f + lp * .6f) * Mathf.Exp(-g * 5) * Mathf.Clamp01((.85f - t) * 4); });
            s.Sfx((int)Sfx.Out, 1.3f, t => (Synth.Bell(t, 392, 2, 1, .35f) + Synth.Bell(t - .22f, 330, 2, 1, .4f) + Synth.Bell(t - .46f, 262, 2, 1, .6f)) * .32f);
            s.Sfx((int)Sfx.Low, .16f, t => Synth.Bell(t, 988, 2.4f, 1.2f, .05f) * .5f);
            // the motor: a loop of exactly one second, so whole numbers of cycles
            s.Sfx(MOTOR, 1f, t => { float g = Mathf.Repeat(t * 24, 1); return (Synth.Sin(t, 72) * .42f + Synth.Sin(t, 144) * .20f + Synth.Sin(t, 216) * .10f) * (.45f + .55f * Mathf.Exp(-g * 3.2f)); });
            // a country road for plucked strings, in G, with a walking bass
            var m = new Song { bpm = 116, bars = 8, gain = .36f }; int[][] ch = { new[] { 55, 59, 62 }, new[] { 60, 64, 67 }, new[] { 55, 59, 62 }, new[] { 57, 62, 66 }, new[] { 52, 59, 64 }, new[] { 60, 64, 67 }, new[] { 57, 62, 66 }, new[] { 55, 59, 62 } };
            int[][] tune = { new[] { 74, 71, 74, 79, 0, 78, 76, 74 }, new[] { 76, 72, 76, 79, 0, 76, 74, 72 }, new[] { 71, 74, 71, 67, 0, 69, 71, 74 }, new[] { 69, 0, 74, 78, 0, 76, 74, 69 }, new[] { 71, 76, 79, 76, 0, 74, 71, 67 }, new[] { 72, 76, 79, 84, 0, 83, 79, 76 }, new[] { 74, 78, 81, 78, 0, 74, 72, 69 }, new[] { 67, 71, 74, 79, 0, 0, 79, 0 } };
            for (int b = 0; b < 8; b++) { var c = ch[b]; for (int i = 0; i < 4; i++) { m.Add(Song.Bass, b * 4 + i, .4f, c[i % 2 == 0 ? 0 : 2] - 24 + (i % 2 == 0 ? 0 : 0), .42f); foreach (var k in c) m.Add(Song.Pluck, b * 4 + i + .5f, .12f, k + 12, .10f, .1f); m.Add(i % 2 == 0 ? Song.Kick : Song.Snap, b * 4 + i, .2f, 40, i % 2 == 0 ? .40f : .22f); m.Add(Song.Shaker, b * 4 + i + .5f, .1f, 60, .16f); } for (int i = 0; i < 8; i++) if (tune[b][i] > 0) m.Add(Song.Pluck, b * 4 + i * .5f, .4f, tune[b][i], i % 2 == 0 ? .30f : .22f, .15f); }
            s.Music(Snd.MUSIC, m);
        }

        protected override void Build() { sky = Shapes.Sphere(24, 16); skyMat = new Material(art.sky); land = new Mesh { name = "land" }; land.MarkDynamic(); }
        void LookBegin() { airs = 0; wordT = 0; word = ""; headV = headY = motor = dust = blink = 0; Colours(1); Camera(1); }
        void Colours(float k) { Color L(Color a, string[] b) => Color.Lerp(a, Gfx.Hex(b[Here]), k); top = L(top, SKY_T); mid = L(mid, SKY_M); low = L(low, SKY_L); far = L(far, FAR); near = L(near, NEAR); sun = L(sun, SUN); }
        void Camera(float k)
        {
            float fast = Mathf.Clamp01(v.x / 11), high = Mathf.Clamp(p.y - Ground(p.x) - 1, 0, 6); var to = new Vector2(p.x + 2.3f + 1.5f * fast, p.y * .75f + Ground(p.x + 3) * .25f + .5f); view = new Vector2(Mathf.Lerp(view.x, to.x, k >= 1 ? 1 : Mathf.Min(1, k * 1.9f)), Mathf.Lerp(view.y, to.y, k)); camZ = Mathf.Lerp(camZ, 17 + 1.8f * fast + high * .7f, k >= 1 ? 1 : k * .35f);
            Rig.hfov = 38; Rig.Look(new Vector3(view.x - 4.2f, view.y + 6.3f, -camZ), new Vector3(view.x + .5f, view.y + 1.5f, 0), Vector3.up);
        }
        void Lively(float dt)
        {
            if (dt <= 0) return; Colours(Ease.K(1.6f, dt)); Camera(Ease.K(7, dt)); wordT -= dt; bool gas = on && fuel > 0 && phase == Phase.Drive; motor = Mathf.Lerp(motor, phase == Phase.Out || fuel <= 0 ? 0 : gas ? 1 : .35f, Ease.K(9, dt)); if (!runOn && Snd.ready && !Snd.muted) { runOn = true; Snd.StartLoop(MOTOR); } if (runOn) Snd.Loop(MOTOR, .16f * motor, .62f + .055f * Mathf.Abs(v.x) + (gas && Air ? .45f : gas ? .12f : 0));
            headV += (-headY * 190 - headV * 12 - Mathf.Clamp(v.y, -6, 6) * 6) * dt; headY = Mathf.Clamp(headY + headV * dt, -.10f, .16f); dust -= dt * (gas ? 1 : 0);
            if (dust < 0 && !Air) { dust = .05f; var c = p + Turn(new Vector2(-AXLE, LOW - .3f), a); var k = Gfx.Hex(LEAF[Here]); Fx.Add(new Fx.P { pos = new Vector3(c.x, c.y, Random.Range(-.6f, .5f)), vel = new Vector3(Random.Range(-3f, -1f), Random.Range(.6f, 1.8f), 0), drag = 2, life = .55f, s0 = .12f, s1 = .42f, col = Color.Lerp(k, Color.white, .55f).A(.5f), kind = 7, floor = -9999 }); }
            if (fuel > 0 && fuel < .25f && phase != Phase.Out && begun) { blink += dt; if (blink > .6f) { blink = 0; Snd.Play((int)Sfx.Low, .4f, .8f + fuel); } }
        }
        void Say(string s) { word = s; wordT = 1.2f; }
        Vector3 At3(Vector2 q, float z = 0) => new(q.x, q.y, z);
        void Flipped(int n, int pay) { Snd.Play((int)Sfx.Flip, .9f, 1 + .12f * (n - 1)); Say(n == 1 ? "FLIP!" : n + " FLIPS!"); Hud.PopWorld("+" + pay, At3(p + Vector2.up * 1.8f), .95f, Gold, Ink); Fx.Ring(At3(p), Gold, .6f, 3.6f, .45f); Fx.Burst(At3(p), 16 + 10 * n, Gold, 6, .16f, .7f); Rig.Shake(.25f); headV += 3; }
        void Soft() { Snd.Play((int)Sfx.Soft, .75f); Hud.PopWorld("SMOOTH +40", At3(p + Vector2.up * 1.8f), .62f, Color.white, Ink); Fx.Burst(At3(p - Vector2.up * .6f), 8, Cream, 3, .12f, .45f); }
        void Thud(float off) { Snd.Play((int)Sfx.Thud, .35f + .5f * Mathf.Min(1, off)); Rig.Shake(.10f + .15f * off); }
        void Bump() { Snd.Play((int)Sfx.Crash, 1); Rig.Shake(.6f); Say("OUCH!"); Hud.PopWorld("-FUEL", At3(p + Vector2.up * 2), .75f, Red, Color.white); Fx.Burst(At3(p + Vector2.up * .5f), 18, Cream, 6, .18f, .6f, 3, 8, 0); }
        void Star(Vector2 q) { Snd.Play((int)Sfx.Star, .7f, 1 + .06f * (Mathf.FloorToInt(q.x) % 3)); Hud.PopWorld("+20", At3(q), .58f, Gold, Ink); Fx.Burst(At3(q), 9, Gold, 4, .13f, .45f); }
        void Can(Vector2 q) { Snd.Play((int)Sfx.Can, .9f); Hud.PopWorld("FUEL", At3(q + Vector2.up * .6f), .8f, Green, Ink); Fx.Ring(At3(q), Green, .4f, 2.6f, .4f); }
        void Flagged(int pay) { Snd.Play((int)Sfx.Flag, 1); Say("FLAG " + level); Hud.PopWorld("+" + pay, At3(p + Vector2.up * 2), .9f, Gold, Ink); for (int i = 0; i < 30; i++) Fx.Add(new Fx.P { pos = At3(p + Vector2.up * 1.5f), vel = new Vector3(Random.Range(-3f, 7f), Random.Range(3f, 8f), Random.Range(-2f, 2f)), grav = 8, drag = 1.1f, life = Random.Range(.7f, 1.4f), s0 = .13f, s1 = .10f, rot = Random.value * 6, spin = Random.Range(-8f, 8f), col = i % 3 == 0 ? Red : i % 3 == 1 ? Gold : Cream, kind = 6, floor = -9999 }); }
        void Dry() { Snd.Play((int)Sfx.Dry, .8f); Say("EMPTY!"); }
        void Lost() { Snd.Play((int)Sfx.Out, .9f); }

        int LandAt(float x) { int n = made - flags.Count; foreach (float f in flags) if (x > f) n++; return Land(n); }
        static float Rand(int i, int k) { float f = Mathf.Sin(i * 127.1f + k * 311.7f) * 43758.55f; return f - Mathf.Floor(f); }
        static readonly float[] ROW = { -1.75f, -1.5f, 1.7f, 3.6f, 6.4f, 9.6f }; static float Rise(float x, int r) => r < 3 ? r == 0 ? -.10f : 0 : (r - 2) * (.10f + .55f * Mathf.PerlinNoise(x * .13f + 40, r * 1.7f));
        void Vert(float x, float y, float z, Vector3 n, float r, float g, float a) { vv.Add(new Vector3(x, y, z)); nn.Add(n); cc.Add(new Color(r, g, 0, a)); }
        void Quads(int a, int b) { tri.Add(a); tri.Add(b); tri.Add(a + 1); tri.Add(a + 1); tri.Add(b); tri.Add(b + 1); }
        void Ground_()
        {
            vv.Clear(); nn.Clear(); cc.Clear(); tri.Clear(); int keep = seek; float x0 = Mathf.Floor(view.x - 13), foot = view.y - 8.6f;
            for (int m = 2; m < 4; m++) { float z = m == 2 ? 46 : 24, w = m == 2 ? 70 : 48, y = foot + (m == 2 ? 2 : 2.5f), ox = view.x + 9; int o = vv.Count; Vert(ox - w, y - 20, z, Vector3.back, m, -20, 0); Vert(ox - w, y + 16, z, Vector3.back, m, 16, 0); Vert(ox + w, y - 20, z, Vector3.back, m, -20, 0); Vert(ox + w, y + 16, z, Vector3.back, m, 16, 0); Quads(o, o + 2); }
            const int N = 170; const float D = .22f; int first = vv.Count, per = ROW.Length + 2;
            for (int i = 0; i <= N; i++)
            {
                float x = x0 + i * D, y = Ground(x), s = Slope(x); int l = LandAt(x); Vert(x, y - 26, ROW[0], Vector3.back, 1, 26, l); Vert(x, y - .10f, ROW[0], Vector3.back, 1, 0, l);
                for (int r = 0; r < ROW.Length; r++) { float dz = r < 2 ? .3f : r < 3 ? 0 : -(Rise(x, r) - Rise(x, r - 1)) / (ROW[r] - ROW[r - 1]); Vert(x, y + Rise(x, r), ROW[r], new Vector3(-s, 1, r == 0 ? -.8f : dz).normalized, 0, 0, l); }
                if (i > 0) { int b = first + i * per, c = b - per; Quads(c, b); for (int r = 0; r < ROW.Length - 1; r++) Quads(c + 2 + r, b + 2 + r); }
            }
            seek = keep; land.Clear(); land.SetVertices(vv); land.SetNormals(nn); land.SetColors(cc); land.SetTriangles(tri, 0); land.bounds = new Bounds(Vector3.zero, Vector3.one * 99999); Gfx.One(land, Matrix4x4.identity, art.extra, false);
        }
        void Props()
        {
            int keep = seek; for (int i = Mathf.FloorToInt((view.x - 12) / 2.7f); i < (view.x + 26) / 2.7f; i++)
            {
                if (Rand(i, 1) < .22f) continue; float x = i * 2.7f + Rand(i, 2) * 1.6f, u = Rand(i, 3), z = Mathf.Lerp(3.9f, 8.6f, u), s = .75f + .5f * Rand(i, 4); int l = LandAt(x), r = z < 6.4f ? 4 : 5; float t = Mathf.InverseLerp(ROW[r - 1], ROW[r], z), y = Ground(x) + Mathf.Lerp(Rise(x, r - 1), Rise(x, r), t) - .08f; bool alt = Rand(i, 5) < .38f;
                string n = l switch { 0 => alt ? "pine" : "oak", 1 => alt ? "rock" : "cactus", 2 => alt ? "pine" : "crystal", 3 => alt ? "pine" : "oak", _ => alt ? "rock" : "shroom" }; var c = n == "rock" ? l == 1 ? Gfx.Hex("#d98a5a") : Gfx.Hex("#8f86c4") : l == 4 ? Gfx.Hex(Rand(i, 6) < .5f ? "#ff7fc0" : "#6fe0e8") : Gfx.Hex(LEAF[l]); Gfx.Mesh(n, new Vector3(x, y, z), Quaternion.Euler(0, Rand(i, 7) * 360, Mathf.Sin(T * 1.3f + i) * (n is "rock" or "crystal" ? 0 : 1.4f)), Vector3.one * s, Color.Lerp(c, Color.white, .12f * Rand(i, 8)));
            }
            if (Here != 4) for (int i = Mathf.FloorToInt((view.x - 30) / 13); i < (view.x + 60) / 13; i++) Gfx.Mesh("cloud", new Vector3(i * 13 + 6 * Rand(i, 11), view.y + 8 + 6 * Rand(i, 12), 30), Quaternion.identity, Vector3.one * (1.3f + Rand(i, 13)), Color.white, default, false); seek = keep;
        }
        protected override void Draw()
        {
            skyMat.SetColor("_Top", top); skyMat.SetColor("_Mid", mid); skyMat.SetColor("_Low", low); skyMat.SetFloat("_Stars", Mathf.Clamp01(1 - top.g * 4)); Shader.SetGlobalColor("_HcFar", far.linear); Shader.SetGlobalColor("_HcNear", near.linear);
            Gfx.World(Color.Lerp(mid, Color.white, .15f), Color.Lerp(near, Color.white, .1f), low, Color.Lerp(top, Ink, .45f), low, mid, 34, 90); Gfx.Sun(new Vector3(.45f, -.80f, .50f), sun, 1.25f, .75f); Gfx.Lamp(Vector3.zero, 1, Color.black, 0); Gfx.One(sky, Matrix4x4.identity, skyMat, false, false); Ground_(); Props(); Jeep();
            foreach (var t in things) { if (Mathf.Abs(t.p.x - view.x) > 22 || t.got && t.t > .25f) continue; float s = t.got ? 1 - t.t * 4 : 1, bob = .10f * Mathf.Sin(Real * 3 + t.p.x); if (t.star) Gfx.Mesh("star", At3(t.p + Vector2.up * bob * .5f), Quaternion.Euler(0, Mathf.Sin(Real * 2.4f + t.p.x) * 40, 0), Vector3.one * 1.05f * s, Color.white); else { Gfx.Mesh("can", At3(t.p + Vector2.up * bob), Quaternion.Euler(0, Mathf.Sin(Real * 2) * 25, 8), Vector3.one * 1.35f * s, Color.white); Fx.Quad(At3(t.p, .5f), 2.6f, Gold.A(.22f * s), 0); } }
            for (int i = 0; i < flags.Count; i++) { float x = flags[i]; if (Mathf.Abs(x - view.x) > 26) continue; int n = made - flags.Count + i; bool past = n < level; float hop = past && n == level - 1 ? Mathf.Max(0, Mathf.Sin(flagT * 7)) * Mathf.Exp(-flagT * 2.2f) : 0; int keep = seek; var at = new Vector3(x, Ground(x) + hop * .9f, 2.1f); seek = keep; var q = Quaternion.Euler(0, Mathf.Sin(Real * 2.2f) * 7, 0); Gfx.Mesh("flag", at, Quaternion.identity, Vector3.one, Color.white); Gfx.Mesh("cloth", at, q, Vector3.one, past ? Green : Red); }
            HudDraw();
        }
        void Jeep()
        {
            var q = Quaternion.Euler(0, 0, a * Mathf.Rad2Deg); var b = At3(p); Gfx.Mesh("jeep", b, q, Vector3.one, Color.white); Gfx.Mesh("bear", b + q * new Vector3(-.28f, .22f + headY, 0), q * Quaternion.Euler(0, 0, -headY * 60 + (phase == Phase.Out ? -14 : 0)), Vector3.one * 1.08f, Color.white);
            for (int i = 0; i < 2; i++) { var c = p + Turn(new Vector2(i == 0 ? -AXLE : AXLE, LOW), a); if (down[i] && phase != Phase.Crash) { float s = Slope(c.x), k = 1 / Mathf.Sqrt(1 + s * s); c += new Vector2(-s * k, k) * press[i]; } for (int z = -1; z <= 1; z += 2) Gfx.Mesh("wheel", At3(c, z * .62f), Quaternion.Euler(0, 0, -roll * Mathf.Rad2Deg), Vector3.one, Color.white); }
        }
        void HudDraw()
        {
            float hy = Hud.Top + 14; Hud.Text(Score.ToString(), 206, hy, Mathf.Min(33, 150 / Hud.Width(Score.ToString(), 1)), Color.white, Ink); bool lowF = fuel < .25f && Mathf.Repeat(Real * 3, 1) < .5f;
            // the tank, and how far the next flag is
            float w = 104, x0 = 18; Hud.Box(x0 + w / 2, hy, w, 20, 10, Ink.A(.75f), lowF ? Red : Color.white); float f = Mathf.Max(0, (w - 8) * fuel); if (f > 2) Hud.Box(x0 + 4 + f / 2, hy, f, 12, Mathf.Min(6, f / 2), fuel > .5f ? Green : fuel > .25f ? Gold : Red, Color.clear); Hud.Text("FUEL", x0 + w / 2, hy + 20, 12, Color.white, Ink);
            float to = flags.Count > 0 ? flags[Mathf.Clamp(level - made + flags.Count, 0, flags.Count - 1)] - Mathf.Max(best, p.x) : 0; Hud.Text(Mathf.Max(0, Mathf.CeilToInt(to)) + " M", 352, hy, 18, Color.white, Ink); Hud.Text("TO FLAG " + (level + 1), 352, hy + 20, 12, Color.white, Ink); if (Hud.quiet) return; float up = Hud.H * .27f;
            if (phase == Phase.Out) { if (phaseT > .3f) { float k = Ease.Back((phaseT - .3f) * 3); Hud.Text("OUT OF FUEL", 206, up, 40 * k, Gold, Ink); Hud.Text(Mathf.FloorToInt(best) + " M", 206, up + 40, 26 * k, Color.white, Ink); } return; }
            if (wordT > 0) { float k = Ease.Back((1.2f - wordT) * 6) * Mathf.Clamp01(wordT * 5); Hud.Text(word, 206, up, 40 * k, word is "OUCH!" or "EMPTY!" ? Red : Gold, word is "OUCH!" or "EMPTY!" ? Color.white : Ink); return; }
            if (Bot) return; if (best < 4 && level == 0) Hud.Text("HOLD TO DRIVE", 206, up, 30 + 1.5f * Mathf.Sin(Real * 6), Color.white, Ink); else if (level == 0 && Air && airT > .1f && on && !Want(0)) Hud.Text("LET GO!", 206, up, 36, Color.white, Ink);
        }
    }
}
