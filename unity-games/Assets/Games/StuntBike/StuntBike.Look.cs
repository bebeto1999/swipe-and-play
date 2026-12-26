using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Stunt Bike looks and sounds like.</summary>
    public sealed partial class StuntBike
    {
        enum Sfx { Off = 1, Land, Flip, Nice, Crash, Cluck, Cheer, Boo, Out, Tick } const int MOTOR = 20;
        static readonly Color Ink = Gfx.Hex("#33204e"), Gold = Gfx.Hex("#ffd23c"), Red = Gfx.Hex("#ff4d5e"), Green = Gfx.Hex("#4fdc7c"), Cream = Gfx.Hex("#fff3dc");
        static readonly string[] MIX = { "#ffd23c", "#ff4d5e", "#5fc8f0", "#5fe08a", "#ff9ec4" };
        Mesh ground, sky; readonly List<Vector3> vv = new(), nn = new(); readonly List<Color> cc = new(); readonly List<int> tri = new(); Vector2 view, seen; float zoom, loud, motor, wheel, flash, wordT, beat, turnedShown; bool runOn, inBand; string word = "", sub_ = ""; Color wordC; float lp;

        protected override void DefineSounds(Synth s)
        {
            s.Sfx((int)Sfx.Off, .8f, t => { lp += (Synth.Noise() - lp) * (.08f + .25f * Mathf.Exp(-t * 4)); return lp * Synth.Env(t, .05f, .28f) * 1.3f + Synth.Slide(t, 180, 520, 5) * Mathf.Exp(-t * 6) * .25f; });
            s.Sfx((int)Sfx.Land, .4f, t => { lp += (Synth.Noise() - lp) * .15f; return (Synth.Slide(t, 180, 52, 22) * .8f + lp * .7f) * Mathf.Exp(-t * 12); });
            s.Sfx((int)Sfx.Flip, .3f, t => (Synth.Bell(t, 784, 2, 1.1f, .14f) + Synth.Bell(t - .05f, 1175, 2, 1.1f, .16f)) * .32f);
            s.Sfx((int)Sfx.Nice, 1.0f, t => { float o = 0; int[] k = { 72, 76, 79, 84, 88 }; for (int i = 0; i < 5; i++) o += Synth.Bell(t - i * .06f, Synth.Hz(k[i]), 2, 1.2f, .32f); return o * .19f; });
            s.Sfx((int)Sfx.Crash, .9f, t => { lp += (Synth.Noise() - lp) * .4f; return (lp * .7f + Synth.Slide(t, 220, 48, 14) * .5f) * Mathf.Exp(-t * 7) + (Synth.Bell(t - .05f, 466, 2.76f, 2, .14f) + Synth.Bell(t - .2f, 370, 2.76f, 2, .18f) + Synth.Bell(t - .38f, 554, 2.76f, 2, .12f)) * .15f; });
            // a cluck: a short rise with a crack in it, three times
            s.Sfx((int)Sfx.Cluck, .7f, t => { float o = 0; for (int i = 0; i < 3; i++) { float u = t - (i == 2 ? .34f : i * .14f), d = i == 2 ? .26f : .09f; if (u < 0 || u > d) continue; float f = i == 2 ? 620 + 620 * Mathf.Sin(u / d * 3.14f) : 560 + 260 * u / d, e = Mathf.Sin(u / d * 3.14f); o += (Synth.Sin(u, f) + .5f * Synth.Sin(u, f * 2) + .3f * Synth.Sin(u, f * 3)) * e * (.75f + .25f * Mathf.Sin(u * 380)); } return o * .26f; });
            s.Sfx((int)Sfx.Cheer, 1.6f, t => { lp += (Synth.Noise() - lp) * .30f; return lp * Synth.Env(t, .18f, .5f) * (1 + .25f * Mathf.Sin(t * 31) * Mathf.Sin(t * 7)) * .75f; });
            s.Sfx((int)Sfx.Boo, 1.0f, t => { float f = 196 - 60 * t; return (Synth.Sin(t, f) + .5f * Synth.Sin(t, f * 1.5f) + .35f * Synth.Sin(t, f * 2)) * Synth.Env(t, .12f, .4f) * .25f; });
            s.Sfx((int)Sfx.Out, 1.4f, t => (Synth.Bell(t, 440, 2, 1, .35f) + Synth.Bell(t - .22f, 370, 2, 1, .4f) + Synth.Bell(t - .46f, 294, 2, 1, .6f)) * .32f);
            s.Sfx((int)Sfx.Tick, .1f, t => Synth.Bell(t, 1568, 2, .8f, .05f) * .5f);
            s.Sfx(MOTOR, 1f, t => { float g = Mathf.Repeat(t * 32, 1); return (Synth.Sin(t, 96) * .38f + Synth.Sin(t, 192) * .24f + Synth.Sin(t, 288) * .14f) * (.4f + .6f * Mathf.Exp(-g * 3.6f)); });
            // a show march: tuba, snare and a surf guitar in E minor
            var m = new Song { bpm = 138, bars = 8, gain = .36f }; int[][] ch = { new[] { 52, 55, 59 }, new[] { 52, 55, 59 }, new[] { 57, 60, 64 }, new[] { 52, 55, 59 }, new[] { 48, 52, 55 }, new[] { 50, 54, 57 }, new[] { 47, 51, 54 }, new[] { 52, 55, 59 } };
            int[][] tune = { new[] { 76, 0, 79, 76, 83, 0, 82, 83 }, new[] { 79, 0, 76, 0, 71, 0, 74, 75 }, new[] { 76, 0, 81, 0, 84, 83, 81, 79 }, new[] { 83, 0, 79, 0, 76, 0, 0, 0 }, new[] { 72, 0, 76, 79, 84, 0, 83, 84 }, new[] { 86, 0, 84, 81, 78, 0, 81, 0 }, new[] { 83, 0, 81, 78, 75, 0, 78, 81 }, new[] { 76, 0, 71, 0, 76, 0, 0, 0 } };
            for (int b = 0; b < 8; b++) { var c = ch[b]; for (int i = 0; i < 4; i++) { m.Add(Song.Bass, b * 4 + i, .4f, c[i % 2 == 0 ? 0 : 2] - 24 + (i == 3 ? 12 : 0), .46f); foreach (var k in c) m.Add(Song.Pluck, b * 4 + i + .5f, .12f, k + 12, .10f, .1f); m.Add(i % 2 == 0 ? Song.Kick : Song.Snare, b * 4 + i, .2f, 40, i % 2 == 0 ? .5f : .26f); m.Add(Song.Hat, b * 4 + i + .5f, .1f, 60, .15f); } for (int i = 0; i < 8; i++) if (tune[b][i] > 0) m.Add(Song.Pluck, b * 4 + i * .5f, .4f, tune[b][i], .26f, .18f); m.Add(Song.Snare, b * 4 + 3.75f, .1f, 40, .15f); }
            s.Music(Snd.MUSIC, m);
        }

        protected override void Build() { sky = Shapes.Sphere(24, 16); ground = new Mesh { name = "arena" }; ground.MarkDynamic(); }
        void LookBegin() { again = false; was = j; wasX = -9999; loud = motor = wheel = flash = wordT = beat = 0; inBand = false; word = sub_ = ""; Eye(1); }
        void Dressed() { inBand = false; if (again) Eye(1); }
        void Eye(float k)
        {
            float wx = x0 + x, land = x0 + j.gap + j.wide * .45f, up = Mathf.Max(0, y - High(j, x)); Vector2 to; float z; if (phase == Phase.Air) { float u = Mathf.Clamp01(x / j.gap); to = new Vector2(Mathf.Lerp(wx + 3.5f, Mathf.Lerp(wx, land, .55f), u), y * .62f + 1.2f); z = 19 + up * .75f + j.gap * .12f; } else { float near = Mathf.Clamp01(1 + x / 14); to = new Vector2(wx + 3.4f + (phase == Phase.Run ? 2 * near : phase == Phase.Roll ? 1 : -2.5f), y * .7f + 1.8f); z = 18 + (phase == Phase.Run ? 2 * near : 0); }
            view = Vector2.Lerp(view, to, k); if (k < 1) view.x = Mathf.Clamp(view.x, wx - 3.5f, wx + 6.5f + zoom * .1f); zoom = Mathf.Lerp(zoom, z, k >= 1 ? 1 : k * .6f); Rig.hfov = 38; Rig.Look(new Vector3(view.x - 2.2f, view.y + 3.6f, -zoom), new Vector3(view.x, view.y + 2.7f, 0), Vector3.up);
        }
        void Lively(float dt)
        {
            if (dt <= 0) return; Eye(Ease.K(phase == Phase.Air ? 5 : 7, dt)); wordT -= dt; loud = Mathf.MoveTowards(loud, phase == Phase.Air ? .35f : 0, dt * .6f); wheel += v / .44f * dt; bool gas = phase == Phase.Run && (Bot ? botGas : held); motor = Mathf.Lerp(motor, phase is Phase.Out or Phase.Crash ? 0 : gas ? 1 : phase == Phase.Air ? .7f : .45f, Ease.K(9, dt));
            if (!runOn && Snd.ready && !Snd.muted) { runOn = true; Snd.StartLoop(MOTOR); } if (runOn) Snd.Loop(MOTOR, .15f * motor, .55f + .75f * v / Mathf.Max(1, j.mid) + (phase == Phase.Air ? .25f + .05f * Mathf.Abs(w) : 0));
            if (phase == Phase.Run) { bool now = v >= j.v0 && v <= j.v1; if (now && !inBand) Snd.Play((int)Sfx.Tick, .5f); inBand = now; beat -= dt; if (gas && beat < 0) { beat = .05f; Fx.Add(new Fx.P { pos = new Vector3(x0 + x - .9f, y + .15f, Random.Range(-.3f, .3f)), vel = new Vector3(Random.Range(-1f, 2f), Random.Range(.5f, 1.6f), 0), drag = 2, life = .5f, s0 = .14f, s1 = .45f, col = Gfx.Hex("#ffd9b8").A(.55f), kind = 7, floor = -9999 }); } }
            if (phase == Phase.Air) { int now = Mathf.FloorToInt(Mathf.Max(most, -least) / 6.2832f + .12f); if (now > turnedShown) Snd.Play((int)Sfx.Flip, .7f, 1 + .12f * now); turnedShown = now; } flash -= dt; if (flash < 0) { flash = Mathf.Lerp(.5f, .06f, loud); Fx.Glow(new Vector3(view.x + Random.Range(-16f, 16f), Random.Range(3f, 9f), 15.5f), Color.white.A(.8f), 1.1f, .14f); }
        }
        void Say(string s, Color c, string under = "") { word = s; wordC = c; sub_ = under; wordT = 1.35f; }
        Vector3 Me(float up = .8f) => new(x0 + x, y + up, 0);
        void Off() { Snd.Play((int)Sfx.Off, .7f); turnedShown = 0; Rig.Shake(.12f); Fx.Burst(Me(.2f), 10, Cream, 5, .14f, .5f); }
        void Landed(int all, bool back, bool wished, bool good, int pay)
        {
            Snd.Play((int)Sfx.Land, .8f); if (all > 0 || good) Snd.Play((int)Sfx.Nice, .8f, 1 + .06f * Mathf.Min(6, all + streak)); Snd.Play((int)Sfx.Cheer, Mathf.Min(1, .35f + .25f * all)); loud = Mathf.Min(1, .5f + .25f * all); Rig.Shake(.25f + .1f * all); if (all > 0) Slow(.35f, 1.6f);
            string name = all == 0 ? good ? "PERFECT!" : "LANDED!" : all == 1 ? back ? "BACKFLIP!" : "FRONT FLIP!" : all == 2 ? "DOUBLE FLIP!" : all + " FLIPS!"; Say(name, all > 0 ? Gold : Cream, wished ? good ? "PERFECT  WISH x2" : "WISH x2" : good && all > 0 ? "PERFECT" : ""); Hud.PopWorld("+" + pay, Me(2.2f), .95f, Gold, Ink); Fx.Ring(Me(.3f), good ? Gold : Cream, .5f, 3.6f, .45f); Fx.Burst(Me(.2f), 14, Cream, 5, .18f, .6f);
            for (int i = 0; i < 14 + 16 * all; i++) Fx.Add(new Fx.P { pos = Me(.5f), vel = new Vector3(Random.Range(-4f, 8f), Random.Range(4f, 10f), Random.Range(-2f, 3f)), grav = 9, drag = 1.1f, life = Random.Range(.8f, 1.6f), s0 = .15f, s1 = .11f, rot = Random.value * 6, spin = Random.Range(-8f, 8f), col = Gfx.Hex(MIX[i % 5]), kind = 6, floor = -9999 });
        }
        void Bump() { Snd.Play((int)Sfx.Crash, 1); Snd.Play((int)Sfx.Cluck, .9f); Snd.Play((int)Sfx.Boo, .4f); Rig.Shake(.7f); Say(how, Red); for (int i = 0; i < 26; i++) Fx.Add(new Fx.P { pos = Me(), vel = new Vector3(Random.Range(-4f, 5f), Random.Range(2f, 7f), Random.Range(-2f, 2f)), grav = 2.2f, drag = 2.2f, life = Random.Range(1f, 1.9f), s0 = .16f, s1 = .12f, rot = Random.value * 6, spin = Random.Range(-4f, 4f), col = i % 4 == 0 ? Gold : Color.white, kind = 6, floor = .05f }); }
        void Finale() { Snd.Play((int)Sfx.Nice, 1); Snd.Play((int)Sfx.Cheer, 1); loud = 1; } void Lost() { Snd.Play((int)Sfx.Out, .9f); }

        // ------------------------------------------------------------------ the arena
        void Vert(float x, float y, float z, Vector3 n, float r, float g, float b, float s = 0) { vv.Add(new Vector3(x, y, z)); nn.Add(n); cc.Add(new Color(r, g, b, s)); }
        void Quad() { int o = vv.Count - 4; tri.Add(o); tri.Add(o + 1); tri.Add(o + 2); tri.Add(o + 1); tri.Add(o + 3); tri.Add(o + 2); }
        void Sheet(float z0, float y0, float z1, float y1, Vector3 n, float r, float scale, float high) { float a = view.x - 60, b = view.x + 70; Vert(a, y0, z0, n, r, a * scale, 0); Vert(a, y1, z1, n, r, a * scale, high); Vert(b, y0, z0, n, r, b * scale, 0); Vert(b, y1, z1, n, r, b * scale, high); Quad(); }
        void Ramp(in Jump q, float at, float a, float b, float seed)
        {
            const int N = 20; const float Z = 1.7f; for (int i = 0; i < N; i++) { float u = Mathf.Lerp(a, b, i / (float)N), w = Mathf.Lerp(a, b, (i + 1f) / N), h = H_(q, u, a > 0), k = H_(q, w, a > 0); var up = new Vector3(-(k - h) / (w - u), 1, 0).normalized; Vert(at + u, h, -Z, up, 1, u, 0, seed); Vert(at + u, h, Z, up, 1, u, 0, seed); Vert(at + w, k, -Z, up, 1, w, 0, seed); Vert(at + w, k, Z, up, 1, w, 0, seed); Quad(); Vert(at + u, 0, -Z, Vector3.back, 1, u, h, seed); Vert(at + u, h, -Z, Vector3.back, 1, u, 0, seed); Vert(at + w, 0, -Z, Vector3.back, 1, w, k, seed); Vert(at + w, k, -Z, Vector3.back, 1, w, 0, seed); Quad(); }
            float e = a > 0 ? a : b, t = H_(q, e, a > 0); var side = a > 0 ? Vector3.left : Vector3.right; Vert(at + e, 0, -Z, side, 1, 0, t, seed); Vert(at + e, t, -Z, side, 1, 0, 0, seed); Vert(at + e, 0, Z, side, 1, 0, t, seed); Vert(at + e, t, Z, side, 1, 0, 0, seed); Quad();
        }
        static float H_(in Jump q, float x, bool land) => land ? High(q, Mathf.Max(x, q.gap)) : High(q, Mathf.Min(0, x));
        void Arena()
        {
            vv.Clear(); nn.Clear(); cc.Clear(); tri.Clear(); Sheet(-34, 0, 13, 0, Vector3.up, 0, 1, 0); Sheet(13, 0, 13, 1.5f, Vector3.back, 4, 1, 1); Sheet(13.6f, 1.2f, 25, 11.5f, new Vector3(0, .6f, -.8f), 2, 1.05f, 12);
            { float d = 3, half = d * Mathf.Tan(19 * Mathf.Deg2Rad) * Mathf.Min(Hud.H / 412, 2.4f), cy = Rig.pos.y - d * (view.y + 3.6f - view.y - 2.7f) / zoom - half, high = half * .30f, cx = Rig.pos.x + 2.2f * d / zoom, w = 2.6f; float o = view.x * .10f; Vert(cx - w, cy - .5f, -zoom + d, Vector3.back, 5, o - w, -.5f / high); Vert(cx - w, cy + high, -zoom + d, Vector3.back, 5, o - w, 1); Vert(cx + w, cy - .5f, -zoom + d, Vector3.back, 5, o + w, -.5f / high); Vert(cx + w, cy + high, -zoom + d, Vector3.back, 5, o + w, 1); Quad(); } One(j, x0); if (wasX > -9000 && !again) One(was, wasX); ground.Clear(); ground.SetVertices(vv); ground.SetNormals(nn); ground.SetColors(cc); ground.SetTriangles(tri, 0); ground.bounds = new Bounds(Vector3.zero, Vector3.one * 99999); Gfx.One(ground, Matrix4x4.identity, art.extra, true);
            for (int i = Mathf.FloorToInt((view.x - 34) / 17); i < (view.x + 44) / 17; i++) { var p = new Vector3(i * 17 + 6, 0, 26); Gfx.Mesh("post", p, Quaternion.Euler(0, 0, 0), Vector3.one * 1.25f, Color.white, default, false); Fx.Quad(p + new Vector3(0, 14.7f, -1), 9, Gfx.Hex("#ffe9a8").A(.28f), 0); }
        }
        void One(in Jump q, float at)
        {
            Ramp(q, at, -RAMP, 0, 0); Ramp(q, at, q.gap, q.gap + q.wide, 1); float a = at + 1.0f, b = at + q.gap - .6f; if (q.thing is 1 or 4) { Vert(a, .06f, -3, Vector3.up, 3, 0, 0); Vert(a, .06f, 3, Vector3.up, 3, 0, 0); Vert(b, .06f, -3, Vector3.up, 3, 0, 0); Vert(b, .06f, 3, Vector3.up, 3, 0, 0); Quad(); }
            float step = q.thing switch { 0 => 2.35f, 1 => 3.1f, 2 => 2.8f, 3 => 1.1f, _ => 2.9f }; int many = Mathf.Max(1, Mathf.FloorToInt((b - a) / step)); float pad = (b - a - many * step) / 2; string[] name = { "bus", "fin", "cake", "barrel", "duck" };
            for (int i = 0; i < many; i++) { float wx = a + pad + (i + .5f) * step, s = Mathf.Sin(T * 1.7f + i * 1.9f); if (q.thing == 3) { for (int k = 0; k < (i % 2 == 0 ? 2 : 1); k++) Gfx.Mesh("barrel", new Vector3(wx, k * 1.2f, -.4f + .5f * (i % 3)), Quaternion.Euler(0, i * 50, 0), Vector3.one, Gfx.Hex("#ffffff")); continue; } var p = new Vector3(wx, q.thing == 1 ? -.15f + .14f * s : q.thing == 4 ? -.12f + .07f * s : 0, q.thing is 1 ? i % 2 * 1.6f - .8f : 0); Gfx.Mesh(name[q.thing], p, Quaternion.Euler(0, q.thing == 1 ? i % 2 * 180 + 12 * s : q.thing == 4 ? 14 * s : 0, q.thing is 1 or 4 ? 5 * s : 0), Vector3.one, Color.white); }
            // flags on both sides of the hole
            Fx.Flat(new Vector3(at + q.gap + q.wide * .5f, High(q, q.gap + q.wide * .5f) + .06f, 0), new Vector3(2 * Top(q) / q.wide * .5f, 1, 0).normalized, 2.6f, Gold.A(.30f + .15f * Mathf.Sin(Real * 5)), 2);
        }
        protected override void Draw()
        {
            Shader.SetGlobalVector("_SbP", new Vector4(T, loud, 0, 0)); Gfx.World(Gfx.Hex("#b08ad8"), Gfx.Hex("#a85a78"), Gfx.Hex("#ffb27a"), Gfx.Hex("#4a2a78"), Gfx.Hex("#8a4a98"), Gfx.Hex("#4a2f86"), 34, 95); Gfx.Sun(new Vector3(.35f, -.85f, .42f), Gfx.Hex("#ffe0b8"), 1.25f, .8f); Gfx.Lamp(Me(3), 10, Gfx.Hex("#ffd9a0"), .35f); Gfx.One(sky, Matrix4x4.identity, art.sky, false, false); Arena(); Hen(); HudDraw();
        }
        void Hen()
        {
            bool crash = phase == Phase.Crash || phase == Phase.Out && lives == 0; var q = Quaternion.Euler(0, 0, a * Mathf.Rad2Deg); var mid = Vector3.up * .8f; var p = new Vector3(x0 + x, y, 0); Vector3 On(Vector3 o) => p + mid + q * (o - mid); if (phase is Phase.Run or Phase.Roll) { var f = Quaternion.Euler(0, 0, Mathf.Atan(Lean(j, x)) * Mathf.Rad2Deg); p += f * Vector3.up * .8f - mid; }
            float squat = phase == Phase.Roll ? .14f * Mathf.Exp(-phaseT * 6) * Mathf.Cos(phaseT * 22) : 0; if (phase != Phase.Out || lives > 0) { Gfx.Mesh("bike", On(new Vector3(0, -squat, 0)), q, Vector3.one, Color.white); for (int i = -1; i <= 1; i += 2) Gfx.Mesh("wheel", On(new Vector3(i * .82f, .44f, 0)), q * Quaternion.Euler(0, 0, -wheel * Mathf.Rad2Deg), Vector3.one, Color.white); }
            var hq = q; var hp = On(new Vector3(-.12f, 1.20f - squat * 1.6f, 0)); if (crash) { float u = phase == Phase.Out ? 1.5f + phaseT : phaseT, h = Mathf.Max(.1f, 2 + 7 * u - 6 * u * u); hp = new Vector3(x0 + x + 1.6f * Mathf.Min(1, u), h > .1f ? h : .1f, -1.2f); hq = Quaternion.Euler(0, 0, h > .1f ? u * 420 : 0) * Quaternion.Euler(0, h > .1f ? 0 : Mathf.Sin(Real * 3) * 30 + 40, 0); } else if (phase == Phase.Air) hq = q * Quaternion.Euler(0, 0, Mathf.Clamp(w * 3, -20, 20)); Gfx.Mesh("hen", hp, hq, Vector3.one * 1.12f, Color.white);
            float wave = Mathf.Sin(T * 13) * 8; Gfx.Mesh("cape", hp + hq * new Vector3(-.02f, .55f, 0), hq * Quaternion.Euler(0, 0, crash ? 60 : -8 + wave + (phase == Phase.Air ? -10 : 0)), Vector3.one * 1.1f, Color.white);
        }
        static readonly string[] WISH = { "", "BACKFLIP", "FRONT FLIP", "DOUBLE FLIP" };
        void HudDraw()
        {
            float hy = Hud.Top + 14; Hud.Text(Score.ToString(), 206, hy, Mathf.Min(33, 150 / Hud.Width(Score.ToString(), 1)), Color.white, Ink); for (int i = 0; i < LIVES; i++) { bool on = i < lives; Hud.Box(26 + i * 26, hy, 20, 20, 10, on ? Red : Ink.A(.6f), Color.white); if (on) Hud.Box(26 + i * 26, hy, 7, 7, 3.5f, Cream, Color.clear); } Hud.Text("JUMP " + (n + 1), 345, hy, 16, Color.white, Ink); float shut = phase == Phase.Crash && lives > 0 ? Mathf.Clamp01((phaseT - 1.25f) * 5) : phase == Phase.Run && again ? Mathf.Clamp01(1 - phaseT * 4) : 0; if (shut > .01f) Hud.Box(206, Hud.H / 2, 440, Hud.H + 40, 1, Gfx.Hex("#3b2a78").A(shut), Color.clear); if (Hud.quiet) return; float up = Hud.Top + 58;
            if (phase == Phase.Out) { float mid = Hud.H * .27f; if (phaseT > .3f) { float k = Ease.Back((phaseT - .3f) * 3); string end = how == "GRAND FINALE" ? "GRAND FINALE!" : "SHOW OVER"; Hud.Text(end, 206, mid, Mathf.Min(42, 370 / Hud.Width(end, 1)) * k, Gold, Ink); Hud.Text(landed + (landed == 1 ? " JUMP  " : " JUMPS  ") + flips + (flips == 1 ? " FLIP" : " FLIPS"), 206, mid + 42, 22 * k, Color.white, Ink); } return; }
            if (phase is Phase.Run or Phase.Air) { if (j.wish != Wish.None) Hud.Text("CROWD WANTS " + WISH[(int)j.wish] + "  x2", 206, up, 15, Gold, Ink); }
            float by = up + 34; if (phase == Phase.Run)
            {
                // the speed: a green band to leave the ramp in
                const float W = 270; float At(float s) => 206 - W / 2 + W * Mathf.InverseLerp(j.mid * (SLOWEST - .02f), j.mid * (FASTEST + .02f), s); float a0 = At(j.v0), a1 = At(j.v1), ne = At(v); bool ok = v >= j.v0 && v <= j.v1; Hud.Box(206, by, W + 10, 26, 13, Ink.A(.85f), Color.white); Hud.Box((a0 + a1) / 2, by, Mathf.Max(8, a1 - a0), 18, 5, ok ? Color.Lerp(Green, Color.white, .3f + .3f * Mathf.Sin(Real * 14)) : Green, Color.clear); Hud.Box(ne, by, 9, 34, 4.5f, ok ? Color.white : Gold, Ink); Hud.Text("SPEED", 206, by + 26, 12, Color.white, Ink);
            }
            else if (phase == Phase.Air) { float d = Bot ? botLean : Slide(); Hud.Box(206, by, 150, 16, 8, Ink.A(.7f), Color.white.A(.8f)); Hud.Box(206, by, 4, 22, 2, Color.white, Color.clear); Hud.Box(206 + d * 64, by, 26, 26, 13, Gold, Ink); }
            float y0 = Mathf.Max(Hud.H * .27f, by + 62); if (wordT > 0) { float k = Ease.Back((1.35f - wordT) * 6) * Mathf.Clamp01(wordT * 5); bool bad = wordC == Red; Hud.Text(word, 206, y0, Mathf.Min(42, 370 / Hud.Width(word, 1)) * k, wordC, bad ? Color.white : Ink); if (sub_ != "") Hud.Text(sub_, 206, y0 + 34, 20 * k, Green, Ink); return; } if (Bot) return;
            string tip = ""; if (phase == Phase.Run && landed == 0) tip = v > j.v1 ? "LET GO!" : v >= j.v0 ? "STAY IN THE GREEN" : "HOLD FOR SPEED"; else if (phase == Phase.Air && flips == 0 && n is 1 or 2 && phase == Phase.Air) { float done = Mathf.Max(most, -least); tip = done > 4.6f ? "BACK TO THE MIDDLE" : Left() > 1.1f || done > .5f ? n == 1 ? "SLIDE LEFT TO FLIP" : "SLIDE RIGHT TO FLIP" : ""; } if (tip != "") Hud.Text(tip, 206, y0, Mathf.Min(30, 360 / Hud.Width(tip, 1)), Color.white, Ink);
        }
    }
}
