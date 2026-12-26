using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Topple Train looks and sounds like.</summary>
    public sealed partial class ToppleTrain
    {
        static readonly Color Ink = Gfx.Hex("#4a1030"), Green = Gfx.Hex("#5be08a"), Amber = Gfx.Hex("#ffcf3a"), Red = Gfx.Hex("#ff3d4e"), Wood = Gfx.Hex("#d9a066");
        static readonly string[] PROP = { "cake", "cup", "jelly", "gift", "candle", "muffin" }; static readonly float[] WIDE = { 3.6f, 1.6f, 1.5f, 1.6f, .5f, 1.1f };
        struct Prop { public int kind; public Vector3 p; public float s, yaw, at; public Color c; }
        readonly List<Prop> props = new(); int dressed; Mesh cloth, rails, sky; Material railMat; float clicks, puff;
        readonly List<Vector3> v3 = new(), nn = new(); readonly List<Color> cc = new(); readonly List<int> tri = new();

        protected override void DefineSounds(Synth s)
        {
            s.Sfx((int)Sfx.Join, .35f, t => Synth.Slide(t, 380, 820, 14) * Mathf.Exp(-t * 11) * .5f + Synth.Bell(t - .05f, 1320, 2, 1, .10f) * .25f);
            // a slide whistle, down and out of sight
            s.Sfx((int)Sfx.Lost, 1.0f, t => { float f = 1500 * Mathf.Exp(-t * 1.5f) * (1 + .03f * Mathf.Sin(t * 42)); ph += f / Synth.RATE; return Mathf.Sin(ph * 6.2832f) * Synth.Env(t, .03f, .42f) * .42f; });
            s.Sfx((int)Sfx.Chord, .9f, t => { float o = 0; for (int k = 1; k < 5; k++) o += Synth.Sin(t, 523.25f * k * (1 + .002f * Mathf.Sin(t * 30))) / (k * k); return o * Mathf.Min(1, t * 22) * Mathf.Exp(-t * 3.4f) * .4f; });
            s.Sfx((int)Sfx.Toot, .45f, t => { float e = Mathf.Min(1, t * 40) * Mathf.Clamp01((.42f - t) * 9) * (t is > .13f and < .18f ? .15f : 1); return (Synth.Sin(t, 740) + .7f * Synth.Sin(t, 932) + .3f * Synth.Sin(t, 1480)) * e * .28f + Synth.Noise() * e * .05f; });
            s.Sfx((int)Sfx.Creak, .22f, t => { float f = 520 + 260 * Mathf.Sin(t * 13); float p = t * f; p -= Mathf.Floor(p); return (p - .5f) * Synth.Env(t, .03f, .07f) * .5f * (1 + .6f * Synth.Sin(t, 61)); });
            s.Sfx((int)Sfx.Click, .06f, t => (Synth.Noise() * .5f + Synth.Sin(t, 1500) * .5f) * Mathf.Exp(-t * 130));
            s.Sfx((int)Sfx.Warn, .16f, t => Synth.Bell(t, 1046, 2.4f, 1.2f, .05f) * .6f);
            s.Sfx((int)Sfx.Out, 1.4f, t => { lp += (Synth.Noise() - lp) * .12f; return lp * Synth.Env(t, .06f, .25f) * 1.6f + (Synth.Bell(t - .25f, 392, 2, 1, .4f) + Synth.Bell(t - .5f, 311, 2, 1, .5f)) * .28f; });
            s.Sfx((int)Sfx.Brake, .35f, t => { float n = Synth.Noise(); lp += (n - lp) * .6f; return ((n - lp) * .3f + Synth.Sin(t, 2300 - t * 900) * .12f) * Synth.Env(t, .04f, .12f); });
            s.Sfx((int)Sfx.Spark, 1.1f, t => { float o = 0; for (int i = 0; i < 5; i++) o += Synth.Bell(t - i * .06f, Synth.Hz(72 + new[] { 0, 4, 7, 12, 16 }[i]), 2, 1.2f, .3f); return o * .18f; });
            s.Sfx(RUN, 1f, t => { lp += (Synth.Noise() - lp) * .06f; return lp * 1.6f + .10f * Synth.Sin(t, 62) + .06f * Synth.Sin(t, 124); });
            // A birthday march for toy piano, tuba and a small drum, in C with a skip.
            var m = new Song { bpm = 126, bars = 8, gain = .40f }; int[][] ch = { new[] { 60, 64, 67 }, new[] { 57, 60, 64 }, new[] { 62, 65, 69 }, new[] { 55, 59, 62 } };
            float[] on = { 0, .75f, 1, 2, 2.75f, 3 }; int[][] tune = { new[] { 79, 76, 79, 84, 83, 79 }, new[] { 76, 72, 76, 81, 79, 76 }, new[] { 77, 74, 77, 81, 79, 77 }, new[] { 79, 77, 74, 71, 74, 79 }, new[] { 84, 79, 84, 88, 86, 84 }, new[] { 81, 79, 76, 72, 76, 81 }, new[] { 77, 81, 86, 84, 81, 77 }, new[] { 79, 83, 86, 84, 83, 79 } };
            for (int b = 0; b < 8; b++)
            {
                var c = ch[b % 4]; for (int i = 0; i < 4; i++) { m.Add(Song.Bass, b * 4 + i, .4f, c[0] - 24 + (i % 2 == 0 ? 0 : 7), .5f); foreach (var k in c) m.Add(Song.Pluck, b * 4 + i + .5f, .12f, k, .13f, .1f); m.Add(i % 2 == 0 ? Song.Kick : Song.Snare, b * 4 + i, .2f, 40, i % 2 == 0 ? .5f : .22f); m.Add(Song.Hat, b * 4 + i + .75f, .1f, 60, .16f); }
                for (int i = 0; i < 6; i++) { m.Add(Song.Marimba, b * 4 + on[i], .4f, tune[b][i], .30f, .15f); m.Add(Song.Glass, b * 4 + on[i], .3f, tune[b][i] + 12, .045f, .2f); }
            }
            s.Music(Snd.MUSIC, m);
        }
        float ph, lp; bool runOn;
        void Rumble(float vol) { if (!runOn && Snd.ready && !Snd.muted) { runOn = true; Snd.StartLoop(RUN); } if (runOn) Snd.Loop(RUN, vol, .7f + v * .07f); }
        /// <summary>Animals under their umbrellas float on, after the end of the run too.</summary>
        void Floating(float dt)
        {
            gladT -= dt; for (int i = floaters.Count - 1; i >= 0; i--) { var f = floaters[i]; f.t += dt; f.v = Vector3.Lerp(f.v, new Vector3(Mathf.Sin(f.t * 2) * .7f, f.t > .3f ? -.55f : -3, 0), Ease.K(f.t > .3f ? 2.6f : .6f, dt)); f.p += f.v * dt; if (f.p.y < 0 || f.t > 8) floaters.RemoveAt(i); else floaters[i] = f; }
        }
        void Sounds(float dt)
        {
            Rumble(.10f + .16f * Mathf.InverseLerp(VMIN, VMAX, v)); clicks += v * dt; if (clicks > 2) { clicks -= 2; Snd.Play((int)Sfx.Click, .18f + .012f * v, .9f + v * .02f); }
            Floating(dt);
            puff += dt * (3 + v); while (puff > 3) { puff -= 3; var q = Turned(s + 1.75f); Fx.Add(new Fx.P { pos = At(s + 1.75f) + q * new Vector3(0, 1.75f, .45f), vel = new Vector3(Random.Range(-.3f, .3f), 1.6f, 0) - q * Vector3.forward * .8f, drag = .8f, life = 1.1f, s0 = .14f, s1 = .5f, col = new Color(1, .93f, .86f, .5f), kind = 7, floor = -9999 }); }
        }

        protected override void Build()
        {
            sky = Shapes.Sphere(24, 16); cloth = new Mesh { name = "cloth" }; const int N = 24; var a = new List<Vector3>(); var t = new List<int>(); var n = new List<Vector3>(); for (int y = 0; y <= N; y++) for (int x = 0; x <= N; x++) { a.Add(new Vector3((x / (float)N - .5f) * 260, 0, (y / (float)N - .5f) * 260)); n.Add(Vector3.up); if (x < N && y < N) { int o = y * (N + 1) + x; t.AddRange(new[] { o, o + N + 1, o + 1, o + 1, o + N + 1, o + N + 2 }); } }
            cloth.SetVertices(a); cloth.SetNormals(n); cloth.SetTriangles(t, 0); cloth.bounds = new Bounds(Vector3.zero, Vector3.one * 9999); rails = new Mesh { name = "rails" }; rails.MarkDynamic(); art.extra.SetFloat("_Mode", 0); railMat = new Material(art.extra); railMat.SetFloat("_Mode", 1);
        }
        static readonly string[] COL = { "#ff6f91", "#5fc8e8", "#ffd23a", "#9b7bff", "#6fd08a", "#ff9d52" };
        void Dress() { props.Clear(); dressed = 0; clicks = 0; }
        /// <summary>Birthday things stand along the track, never on it: a stretch is laid out once the track after it is known.</summary>
        void Deck()
        {
            while (dressed * DS < P.Count * DS - 62)
            {
                int i = dressed; dressed += 9; for (int side = -1; side <= 1; side += 2)
                {
                    int k = (dressed / 9 + side) % 11 == 0 ? 0 : 1 + rng.I(5); float w = WIDE[k] * rng.R(.85f, 1.15f), off = w + rng.R(2.2f, 6.5f); var p = P[i] + Quaternion.Euler(0, yawAt[i] * Mathf.Rad2Deg, 0) * Vector3.right * side * off; p.y = 0; bool ok = true; for (int q = Mathf.Max(0, i - 90); q < Mathf.Min(P.Count, i + 124); q += 2) { var d = P[q] - p; if (d.x * d.x + d.z * d.z < (w + 1.7f) * (w + 1.7f)) { ok = false; break; } }
                    if (ok) foreach (var o in props) { var d = o.p - p; if (d.sqrMagnitude < (w + o.s) * (w + o.s)) { ok = false; break; } } if (ok) foreach (var t in stops) { var d = At(t.s) - p; d.y = 0; if (d.magnitude < w + 3.2f) ok = false; } if (ok) props.Add(new Prop { kind = k, p = p, s = w, yaw = rng.R(0, 360), at = i * DS, c = Gfx.Hex(rng.Pick(COL)) });
                }
            }
            while (props.Count > 0 && props[0].at < s - 40) props.RemoveAt(0);
        }
        void Party(Station t) { gladT = 1.1f; var p = Place(t) + Vector3.up * 2; string[] c = COL; for (int i = 0; i < 34; i++) Fx.Add(new Fx.P { pos = p, vel = new Vector3(Random.Range(-3f, 3f), Random.Range(3f, 7f), Random.Range(-3f, 3f)), grav = 7, drag = 1.2f, life = Random.Range(.8f, 1.6f), s0 = .11f, s1 = .09f, rot = Random.value * 6, spin = Random.Range(-8f, 8f), col = Gfx.Hex(c[i % 6]), kind = 6, floor = .05f }); if (level % 3 == 0) Snd.Play((int)Sfx.Spark, .7f); }
        Vector3 Place(Station t) => At(t.s) + Turned(t.s) * Vector3.right * t.side * 2.1f;

        protected override void Draw()
        {
            Deck(); float low = preview ? 1 : Mathf.Clamp01(time / 8); Gfx.World(Gfx.Hex("#8a6f9c"), Gfx.Hex("#4a4a6a"), Gfx.Hex("#ffb27a"), Gfx.Hex("#35285a"), Gfx.Hex("#3a2a5a"), Gfx.Hex("#40234e"), 26, 78); Gfx.Sun(new Vector3(-.45f, -.72f, .42f), Gfx.Hex("#ffcf9a"), Mathf.Lerp(.95f, 1.45f, low), .9f);
            var c = At(s); Gfx.Lamp(c + Vector3.up * 4, 16, Gfx.Hex("#ffae5a"), .5f + .5f * low); Gfx.One(sky, Matrix4x4.identity, art.sky, false, false); Gfx.One(cloth, Matrix4x4.Translate(new Vector3(Mathf.Round(c.x / 6.4f) * 6.4f, 0, Mathf.Round(c.z / 6.4f) * 6.4f)), art.extra, false); Rails(); Room();
            foreach (var p in props) { if (p.at > s + 75) break; { float near = (p.p - Rig.pos).magnitude - p.s; Gfx.Mesh(PROP[p.kind], p.p, Quaternion.Euler(0, p.yaw, 0), Vector3.one * p.s, p.c, new Vector4(0, 0, .85f * Mathf.InverseLerp(4.2f, 2.2f, near), 0)); } if (p.kind == 4 || p.kind == 0) { var f = p.p + Vector3.up * p.s * (p.kind == 4 ? 4.9f : 1.72f); float fl = 1 + .1f * Mathf.Sin(T * 13 + p.yaw); Fx.Quad(f, .30f * fl, Gfx.Hex("#ffd060"), 4, .6f); Fx.Quad(f, 1.5f, new Color(1, .6f, .25f, .28f)); } }
            foreach (var t in stops) { if (t.s < s - 14 || t.s > s + 75) continue; var q = Turned(t.s); var p = Place(t); Gfx.Mesh("station", p, q * Quaternion.Euler(0, 180 + t.side * 28, 0), Vector3.one * 1.1f, Color.white); Fx.Flat(At(t.s) + Vector3.up * .30f, Vector3.up, 1.5f, (t.done ? Color.white : Amber).A(t.done ? .15f : .55f), 2); }
            Train(); foreach (var f in floaters) { if (f.t > 6) continue; var q = Quaternion.Euler(Mathf.Sin(f.t * 3) * 14, f.spin * f.t, Mathf.Cos(f.t * 2.4f) * 14); var fq = q * Quaternion.Euler(0, 180, 0); Gfx.Mesh("pal" + f.kind, f.p, fq, Vector3.one, Color.white); Face(f.kind, f.p, fq, 0, 1); if (f.t > .25f) { float o = Ease.Back((f.t - .25f) * 4); Gfx.Mesh("brolly", f.p + q * Vector3.up * HIGH[f.kind] * .8f, q, new Vector3(o, Mathf.Max(.3f, o), o), Gfx.Hex(COL[f.kind])); } }
            HudDraw();
        }
        /// <summary>The room behind the table: lamps out of focus, and balloons on strings.</summary>
        void Room()
        {
            var c = Rig.pos; for (int i = 0; i < 26; i++) { float a = (i * .618f % 1 - .5f) * 6.2832f, h = .05f + .42f * (i * .37f % 1); var d = new Vector3(Mathf.Sin(a), h, Mathf.Cos(a)); float z = 3.5f + 5 * (i * .73f % 1); Color k = Gfx.Hex(i % 4 == 0 ? "#ff7fa8" : i % 4 == 1 ? "#6fd0ff" : "#ffb050"); Fx.Quad(c + d * 95, z, k.A(.16f + .07f * Mathf.Sin(T * .9f + i)), 1); Fx.Quad(c + d * 95, z * 1.05f, k.A(.10f), 2); }
            for (int i = Mathf.Max(1, (int)(s / 13) - 1); i < (int)(s / 13) + 6; i++) { float d = i * 13 + 5; if (d > (P.Count - 2) * DS) break; int side = i * 7 % 5 < 2 ? 1 : -1; var p = At(d); p.y = 0; p += Turned(d) * Vector3.right * side * (5.5f + i * 3 % 4); p.y = 5.2f + i * 5 % 3 + Mathf.Sin(T * 1.1f + i) * .3f; Gfx.Mesh("balloon", p, Quaternion.Euler(Mathf.Sin(T + i) * 5, 0, Mathf.Cos(T * .8f + i) * 6), Vector3.one * 1.05f, Gfx.Hex(COL[i % 6])); }
        }
        void Rails()
        {
            v3.Clear(); nn.Clear(); cc.Clear(); tri.Clear(); int a = Mathf.Max(0, (int)((s - 16) / DS)), z = Mathf.Min(P.Count - 2, (int)((s + 62) / DS)); for (int i = a; i <= z; i++)
            {
                float d = i * DS; var q = Turned(d); var r = q * Vector3.right; var u = q * Vector3.up; float risk = d < s + .5f || ended ? 0 : Risk(d); Color c = risk < .72f ? Color.Lerp(Green, Amber, Mathf.InverseLerp(.55f, .72f, risk)) : Color.Lerp(Amber, Red, Mathf.InverseLerp(.86f, 1.0f, risk)); c = Color.Lerp(c, Gfx.Hex("#c9b7a8"), Mathf.InverseLerp(26, 58, d - s) + (d < s ? 1 : 0)); c.a = d < s ? .05f : Mathf.Lerp(.75f, .1f, (d - s) / 60);
                foreach (int side in new[] { -1, 1 }) { var m = P[i] + r * side * .55f + u * .24f; v3.Add(m - r * .12f); v3.Add(m + r * .12f); nn.Add(u); nn.Add(u); cc.Add(c); cc.Add(c); }
                if (i > a) for (int k = 0; k < 2; k++) { int o = (i - a) * 4 + k * 2; tri.Add(o - 4); tri.Add(o); tri.Add(o - 3); tri.Add(o - 3); tri.Add(o); tri.Add(o + 1); } if (i % 2 == 0) Gfx.Mesh("tie", P[i], q, Vector3.one, d < s ? Color.white : Color.Lerp(Color.white, c, .75f * Mathf.InverseLerp(60, 30, d - s)), new Vector4(0, risk > .55f ? .55f * c.a : 0, 0, 0)); if (P[i].y > .12f) Gfx.Mesh("block", new Vector3(P[i].x, 0, P[i].z), Quaternion.Euler(0, yawAt[i] * Mathf.Rad2Deg, 0), new Vector3(1, P[i].y, 1), Gfx.Hex(COL[i / 2 % 6]));
            }
            rails.Clear(); rails.SetVertices(v3); rails.SetNormals(nn); rails.SetColors(cc); rails.SetTriangles(tri, 0); rails.bounds = new Bounds(Vector3.zero, Vector3.one * 9999); Gfx.One(rails, Matrix4x4.identity, railMat, false);
        }
        void Train()
        {
            float bob = Mathf.Sin(s * 3.1f) * .015f; var up = Vector3.up * (.30f + bob); float roll = -lean * 5; Gfx.Mesh("loco", At(s + 1.75f) + up, Turned(s + 1.75f) * Quaternion.Euler(0, 0, roll * .5f), Vector3.one, Color.white); Gfx.Mesh("wagon", At(s - .2f) + up, Turned(s - .2f) * Quaternion.Euler(0, 0, roll), Vector3.one, Color.white);
            Gfx.Mesh("caboose", At(s - 1.95f) + up, Turned(s - 1.95f), Vector3.one, Color.white); for (int i = 0; i < tower.Count; i++) { var p = Top(i, out var q); var a = tower[i]; float born = T - a.born, sq = born < 1.2f ? 1 + .35f * Mathf.Exp(-born * 5) * Mathf.Sin(born * 22) : 1; if (born < .32f) { float u = born / .32f; p += (1 - u) * (Vector3.up * 2.2f * u + Turned(s) * Vector3.right * 2.4f); } float scare = Mathf.Clamp01(Mathf.Abs(lean) * 1.4f - .5f); q *= Quaternion.Euler(0, 180, 0); Gfx.Mesh("pal" + a.kind, p, q, new Vector3(1 / Mathf.Sqrt(sq), sq, 1 / Mathf.Sqrt(sq)), Color.white); Face(a.kind, p, q, i, scare); }
        }
        static readonly string[] COAT = { "#ff9fb6", "#ffd84f", "#7fd06a", "#9a9be0", "#ff9040", "#4a3a48" }; static readonly Vector3[] EYE = { new(0, .46f, .36f), new(0, .47f, .33f), new(0, .50f, .36f), new(0, .74f, .46f), new(0, .47f, .36f), new(0, .39f, .465f) }; static readonly float[] ARM = { .40f, .37f, .41f, .58f, .40f, .36f };
        /// <summary>They ride facing back, so one sees them blink, stare when it leans, and throw their arms up.</summary>
        void Face(int kind, Vector3 p, Quaternion q, int i, float scare)
        {
            float k = kind == 3 ? 1.35f : kind == 5 ? .72f : 1; bool shut = Mathf.Repeat(T * .37f + i * .31f, 1) < .045f, glad = stops.Count > 0 && gladT > 0; string m = scare > .35f ? "eyesO" : glad ? "happy" : "eyes"; Gfx.Mesh(m, p + q * EYE[kind], q, new Vector3(k, k * (shut && scare < .35f ? .15f : 1), k), Color.white);
            float up = Mathf.Max(scare, gladT > 0 ? .9f : 0); for (int s = -1; s <= 1; s += 2) { float a = Mathf.Lerp(-150, -28, up) + (up > .3f ? Mathf.Sin(T * 24 + i + s) * 14 * up : 0); Gfx.Mesh("mitt", p + q * new Vector3(s * ARM[kind], HIGH[kind] * .50f, .10f), q * Quaternion.Euler(0, 0, s * a), Vector3.one * k, Gfx.Hex(COAT[kind])); }
        }
        float gladT;

        void HudDraw()
        {
            float top = Hud.Top + 26; Hud.Text(Score.ToString(), 206, top, 40, Color.white, Ink);
            if (!preview) { float f = Mathf.Clamp01(time / CANDLE), y = top + 40, w = 190; bool hot = time < 5; float beat = hot ? 1 + .12f * Mathf.Abs(Mathf.Sin(T * 7)) : 1; Hud.Box(206, y, w + 8, 18, 9, Ink.A(.55f), Color.white.A(.6f)); Hud.Box(206 - w / 2 + w * f / 2, y, Mathf.Max(8, w * f), 11 * beat, 5.5f, hot ? Red : Gfx.Hex("#ffe9c9"), Color.clear); float fx = 206 - w / 2 + w * f, fl = 1 + .12f * Mathf.Sin(T * 17); Hud.Box(fx, y - 1, 13 * beat, 21 * fl * beat, 6.5f, Gfx.Hex("#ff9d2a"), Gfx.Hex("#ffe14a")); Hud.Text(Mathf.CeilToInt(Mathf.Max(0, time)).ToString(), 206 + w / 2 + 24, y, 20, hot ? Gfx.Hex("#ff8f98") : Color.white, Ink); }
            if (chain > 1) Hud.Text("x" + chain, 372, top, 26, Amber, Ink);
            if (!preview && level == 0 && !ended) { bool h = finger.held; Hud.Text(h ? "LET GO TO BRAKE" : "HOLD TO GO FASTER", 206, Hud.H - 70, 23, Color.white, Ink); }
            if (Over && !preview) { Hud.Text(why == "candle" ? "CANDLE OUT!" : "ALL FLOATED OFF!", 206, Hud.H * .34f, 34, Color.white, Ink); Hud.Text("TALLEST TOWER " + tallest, 206, Hud.H * .34f + 44, 24, Amber, Ink); }
        }
    }
}
