using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Foil Fiesta looks and sounds like: mirror foil under a deep blue sky between painted houses, a brass band down the street, balloons that crumple and fly to strips.</summary>
    public sealed partial class FoilFiesta
    {
        // ------------------------------------------------------------------ sounds: every number is one clear sound
        /// <summary>1 a tapped foil balloon bursts. 2 two that met burst: the same, brighter, played higher with every link of a chain. 3 one clear brass note, played along with 2, up a scale. 4 the ribbon snaps shut. 5 two that do not match knock together. 6 a whole ribbon is gone: a short flourish. 7 the party goes a step up. 8 it goes a step down. 9 a balloon gets away over the roofs. 10 the great garland comes. 11 the last seconds, a tick. 12 the end. 13 a touch on nothing.</summary>
        enum Sfx { Pop = 1, Pair, Note, Snap, Knock, Clear, Up, Down, Away, Grand, Tick, End, Air }
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; float Horn(float t, float hz, float d) { if (t < 0) return 0; float open = Mathf.Min(1, t * 26) * Mathf.Exp(-t / d), vib = t * hz * (1 + .004f * Mathf.Sin(t * 33) * Mathf.Min(1, t * 5)); float o = 0; for (int k = 1; k < 7; k++) o += Mathf.Sin(6.2831853f * vib * k) / k * Mathf.Pow(open, k * .55f); return o * .5f * Mathf.Min(1, t * 90) * Mathf.Exp(-t / d * .7f); }
            float Foil(float t, float high) { if (t < 0) return 0; float n = Synth.Noise(); a += (n - a) * high; b += (a - b) * .16f; float crack = (n - a) * Mathf.Exp(-t * 34) * .8f, rustle = (a - b) * Mathf.Exp(-t * 11) * (.55f + .45f * Mathf.Sin(t * 190 + 3 * Mathf.Sin(t * 71))) * .7f; return crack + rustle + Synth.Slide(t, 320, 90, 40) * Mathf.Exp(-t * 26) * .8f; }
            s.Sfx((int)Sfx.Pop, .34f, t => Foil(t, .55f) * .8f); s.Sfx((int)Sfx.Pair, .40f, t => Foil(t, .75f) * .75f + Synth.Bell(t, 1660, 2.4f, 1.2f, .12f) * .16f); s.Sfx((int)Sfx.Note, .5f, t => Horn(t, 349.23f, .20f) * .55f);
            s.Sfx((int)Sfx.Snap, .16f, t => { float n = Synth.Noise(); a += (n - a) * (.2f + 3 * t); return (n - a) * Mathf.Sin(Mathf.PI * Mathf.Clamp01(t / .16f)) * .28f + Synth.Slide(t, 500, 1500, 12) * Mathf.Sin(Mathf.PI * Mathf.Clamp01(t / .16f)) * .16f; });
            s.Sfx((int)Sfx.Knock, .22f, t => Synth.Slide(t, 260, 170, 20) * Mathf.Exp(-t * 20) * .7f + Synth.Noise() * Mathf.Exp(-t * 70) * .2f); s.Sfx((int)Sfx.Clear, .9f, t => { float o = 0; int[] k = { 65, 69, 72, 77 }; for (int i = 0; i < 4; i++) o += Horn(t - i * .07f, Synth.Hz(k[i]), i == 3 ? .30f : .14f); return o * .34f; });
            s.Sfx((int)Sfx.Up, 1.2f, t => { float o = 0; int[] k = { 72, 77, 81, 84 }; for (int i = 0; i < 4; i++) o += Horn(t - i * .09f, Synth.Hz(k[i]), i == 3 ? .42f : .16f) + Horn(t - i * .09f, Synth.Hz(k[i] - 12), .16f) * .5f; return o * .30f; }); s.Sfx((int)Sfx.Down, .7f, t => (Horn(t, Synth.Hz(60), .16f) + Horn(t - .16f, Synth.Hz(56) * (1 - .06f * Mathf.Clamp01((t - .16f) * 3)), .24f)) * .4f);
            s.Sfx((int)Sfx.Away, .7f, t => Synth.Slide(t, 620, 1250, 3) * Mathf.Sin(Mathf.PI * Mathf.Clamp01(t / .7f)) * .22f); s.Sfx((int)Sfx.Grand, 1.8f, t => { float o = 0; int[] k = { 53, 60, 65, 69, 72, 77 }; for (int i = 0; i < 6; i++) o += Horn(t - i * .12f, Synth.Hz(k[i]), .5f); float roll = Synth.Noise() * (.4f + .4f * Mathf.Sin(t * 150)) * Mathf.Min(1, t) * Mathf.Exp(-Mathf.Max(0, t - .9f) * 5); return o * .24f + roll * .2f; });
            s.Sfx((int)Sfx.Tick, .08f, t => Synth.Sin(t, 1480) * Mathf.Exp(-t * 60) * .4f); s.Sfx((int)Sfx.End, 2.4f, t => { float o = 0; int[] k = { 65, 65, 65, 69, 72, 77 }; float[] w = { 0, .14f, .28f, .42f, .42f, .42f }; for (int i = 0; i < 6; i++) o += Horn(t - w[i], Synth.Hz(k[i]), w[i] > .3f ? .75f : .10f); return o * .28f; }); s.Sfx((int)Sfx.Air, .14f, t => { float n = Synth.Noise(); a += (n - a) * .3f; return a * Mathf.Sin(Mathf.PI * Mathf.Clamp01(t / .14f)) * .3f; });
            // a brass band on foot: tuba and horns, snare and bass drum, a tune in F
            Song.Voice tuba = (t, hz, len) => { float e = Mathf.Min(1, t * 60) * Mathf.Exp(-t * 4.5f); return (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2) + .28f * Synth.Sin(t, hz * 3) + .1f * Synth.Sin(t, hz * 4)) * e * .7f; }, horn = (t, hz, len) => Horn(t, hz, len * .35f), chop = (t, hz, len) => Horn(t, hz, .07f);
            var m = new Song { bpm = 126, bars = 8, gain = .36f }; int[] root = { 41, 41, 46, 48, 41, 38, 43, 48 }; int[][] ch = { new[] { 60, 65, 69 }, new[] { 60, 65, 69 }, new[] { 62, 65, 70 }, new[] { 60, 64, 70 }, new[] { 60, 65, 69 }, new[] { 62, 65, 69 }, new[] { 62, 65, 71 }, new[] { 60, 64, 70 } };
            (float, float, int)[] tune = { (0, 1, 72), (1, .5f, 72), (1.5f, .5f, 74), (2, 1.5f, 77), (4, 1, 76), (5, .5f, 74), (5.5f, .5f, 72), (6, 1.5f, 69), (8, 1, 70), (9, .5f, 70), (9.5f, .5f, 72), (10, 1, 74), (11, 1, 70), (12, 3, 72), (16, 1, 72), (17, .5f, 72), (17.5f, .5f, 74), (18, 1.5f, 77), (20, 1, 81), (21, .5f, 79), (21.5f, .5f, 77), (22, 1.5f, 74), (24, 1, 77), (25, .5f, 76), (25.5f, .5f, 74), (26, 1, 71), (27, 1, 74), (28, 1.5f, 72), (30, .5f, 72), (30.5f, .5f, 74), (31, .5f, 76) };
            foreach (var (w, l, n) in tune) { m.Add(horn, w, l, n, .22f, .15f); m.Add(horn, w, l, n - 5 + (n % 2 == 0 ? 1 : 0) - 1, .08f, .15f); }
            for (int q = 0; q < 8; q++) { m.Add(tuba, q * 4, 1, root[q], .55f, .1f); m.Add(tuba, q * 4 + 2, 1, root[q] + (q is 3 or 7 ? -5 : 7) - (root[q] > 43 ? 12 : 0) + (root[q] > 43 && q is 3 or 7 ? 12 : 0), .45f, .1f); for (int i = 0; i < 4; i++) { foreach (int n in ch[q]) m.Add(chop, q * 4 + i + .5f, .3f, n, .075f, .05f); m.Add(Song.Snare, q * 4 + i + .5f, .3f, 60, .10f, .1f); if (i % 2 == 1) { m.Add(Song.Snare, q * 4 + i, .3f, 60, .16f, .1f); m.Add(Song.Snare, q * 4 + i + .75f, .2f, 60, .07f, .1f); } m.Add(Song.Hat, q * 4 + i, .2f, 60, .16f, .1f); } m.Add(Song.Kick, q * 4, .5f, 40, .5f, 0); m.Add(Song.Kick, q * 4 + 2, .5f, 40, .4f, 0); } s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ what happens
        static Color C(string h) => Gfx.Hex(h); static readonly Color White = C("#ffffff"), Ink = C("#5a0f3c"), Gold = C("#ffd23e"), Night = C("#12306e"); static readonly Color[] FOIL = { C("#ffb114"), C("#ff2a78"), C("#17c97a"), C("#b9a4ff") };
        struct Strip { public Vector2 p, v; public float a, spin, turn, flip, life, len, id; public Color c; } struct Husk { public Vector2 p, v; public float t, a, id; public int k; } struct Flash { public Vector2 p; public float t, size, id; public Color c; }
        readonly List<Strip> strips = new(); readonly List<Husk> husks = new(); readonly List<Flash> flashes = new(); readonly float[] lamp = new float[FoilRules.MAXPARTY]; Rng eye = new(3); Mesh sheet; Material over_; bool touched; float idle, sceneT, endT, shown, bump, grandT, partyT; int tickWas;
        protected override void Build() { sheet = new Mesh { name = "sheet", vertices = new Vector3[] { new(-.5f, -.5f), new(.5f, -.5f), new(.5f, .5f), new(-.5f, .5f) }, triangles = new[] { 0, 2, 1, 0, 3, 2 } }; sheet.RecalculateBounds(); over_ = new Material(art.extra) { renderQueue = 2900 }; over_.SetFloat("_Src", 5); over_.SetFloat("_Dst", 10); over_.SetFloat("_Zw", 0); }
        bool middle; readonly List<int> kinds_ = new();
        /// <summary>The balloon to begin with, for somebody who has not touched yet: the one that sets off the longest chain.</summary>
        FoilRules.Balloon Ringed(FoilRules.Row w) { kinds_.Clear(); foreach (var b in w.b) kinds_.Add(b.kind); int at = -1, top = 0; for (int i = 0; i < w.b.Count; i++) { int n = FoilHand.Links(kinds_, i); if (n > top) { top = n; at = i; } } middle = at >= 0 && at == w.b.Count / 2 && w.b.Count % 2 == 1 && !w.grand; return at < 0 ? null : w.b[at]; }
        void LookBegin() { strips.Clear(); husks.Clear(); flashes.Clear(); System.Array.Clear(lamp, 0, lamp.Length); eye = new Rng(3); touched = false; idle = sceneT = endT = shown = bump = partyT = 0; grandT = -1; tickWas = 0; pair = 0; Eye(); }
        void Eye() { Rig.hfov = 17; float a = Mathf.Min(cam.aspect, .72f); Rig.Look(new Vector3(0, 0, -(Hud.H / PerUnit * a) / 2 / Mathf.Tan(8.5f * Mathf.Deg2Rad)), Vector3.zero, Vector3.up); }
        void Burst(Vector2 p, int k, float hard, int many)
        {
            husks.Add(new Husk { p = p, k = k, a = eye.R(-20, 20), id = eye.F(), v = new Vector2(eye.R(-1, 1), 1) }); flashes.Add(new Flash { p = p, size = 2.6f + hard, c = Color.Lerp(FOIL[k], White, .55f), id = eye.F() });
            for (int i = 0; i < many && strips.Count < 420; i++) { var d = eye.Disc(); float sp = eye.R(3, 9) * (1 + hard * .25f); strips.Add(new Strip { p = p + d * .6f, v = d.normalized * sp + Vector2.up * 2, a = eye.R(0, 360), spin = eye.R(-400, 400), turn = eye.R(0, 6.28f), flip = eye.R(7, 17), life = eye.R(1.3f, 2.5f), len = eye.R(.26f, .62f), id = eye.F(), c = eye.Chance(.18f) ? C("#e8f2ff") : FOIL[k] }); }
        }
        void Heard()
        {
            foreach (var e in R.events) switch (e.e)
            {
                case FoilRules.Ev.Tap: Burst(e.at, e.kind, 0, 15); Snd.Play((int)Sfx.Pop, .62f, 1, .05f, e.at.x / 9); break;
                case FoilRules.Ev.Link:
                    Burst(e.at, e.kind, Mathf.Min(4, e.n), 12 + 2 * Mathf.Min(4, e.n)); { float up = Snd.Step5(Mathf.Min(12, e.n - 1)); Snd.Play((int)Sfx.Pair, .6f, 1 + .05f * Mathf.Min(6, e.n), .05f, e.at.x / 9); Snd.Play((int)Sfx.Note, .5f, up, .05f); Snd.Play((int)Sfx.Snap, .4f, 1, .05f); bump = 1; if (!Bridge.calm) Rig.Shake(.05f + .03f * Mathf.Min(6, e.n)); if (e.n > 1) flashes.Add(new Flash { p = e.at, size = 4 + e.n, c = Gold, id = eye.F() }); }
                    if (e.kind >= 0 && ++pair % 2 == 0) Hud.PopWorld("+" + e.pts * 2, new Vector3(e.at.x, e.at.y + .3f, -.5f), .74f + .13f * Mathf.Min(6, e.n), e.n > 2 ? Gold : White, Ink, .8f, 1.2f); break;
                case FoilRules.Ev.Bump: Snd.Play((int)Sfx.Knock, .5f, 1, .05f, e.at.x / 9); break;
                case FoilRules.Ev.Clear: Snd.Play((int)Sfx.Clear, .42f, 1, .1f); if (e.n >= 5) Hud.PopHud(e.n >= 13 ? "THE WHOLE GARLAND!" : e.n >= 7 ? "FANTASTICO!" : "BRAVO!", 206, Mathf.Max(Hud.H * .305f, Hud.Top + 184), e.n >= 13 ? 34 : 38, Gold, Ink, 1.1f); break;
                case FoilRules.Ev.Party: partyT = 0; if (e.n > 0) { Snd.Play((int)Sfx.Up, .55f); Hud.PopHud("PARTY X" + e.n, 206, Mathf.Max(Hud.H * .24f, Hud.Top + 134), 38, White, Ink, 1.2f); for (int i = 0; i < 26; i++) Fall(); } else Snd.Play((int)Sfx.Down, .5f); break;
                case FoilRules.Ev.Away: Snd.Play((int)Sfx.Away, .35f, 1, .1f); break;
                case FoilRules.Ev.Grand: grandT = 0; Snd.Play((int)Sfx.Grand, .6f); break;
            }
            R.events.Clear();
        }
        int pair; void Fall() { float h = Tall / 2; strips.Add(new Strip { p = new Vector2(eye.R(-5, 5), h + eye.R(.2f, 3)), v = new Vector2(eye.R(-1, 1), -2), a = eye.R(0, 360), spin = eye.R(-200, 200), turn = eye.R(0, 6.28f), flip = eye.R(6, 13), life = eye.R(2.5f, 5), len = eye.R(.2f, .45f), id = eye.F(), c = FOIL[eye.I(4)] }); }
        void Missed(Vector2 q) { Snd.Play((int)Sfx.Air, .35f, 1, .05f); }
        void Ended() { Snd.Duck(.35f, 1, .3f); Snd.Play((int)Sfx.End, .8f); }
        void Lively(float dt)
        {
            sceneT += dt; partyT += dt; shown = Mathf.MoveTowards(shown, R.points, Mathf.Max(40, Mathf.Abs(R.points - shown) * 9) * dt); bump = Mathf.MoveTowards(bump, 0, dt * 5); idle = touched ? 0 : idle + dt; if (grandT >= 0) grandT += dt; if (Over) { endT += dt; if (eye.Chance(dt * 30) && strips.Count < 300) Fall(); }
            for (int i = 0; i < lamp.Length; i++) lamp[i] = Mathf.MoveTowards(lamp[i], i < R.party ? 1 : i == R.party ? .55f * R.lamps / R.Need : 0, dt * 5);
            for (int i = strips.Count - 1; i >= 0; i--) { var s = strips[i]; s.life -= dt; if (s.life <= 0 || s.p.y < -Tall / 2 - 1) { strips.RemoveAt(i); continue; } s.v += (new Vector2(Mathf.Sin(s.turn * .5f) * 1.2f, -2.6f) - s.v) * Mathf.Min(1, dt * 2.6f); s.p += s.v * dt; s.turn += s.flip * dt; s.a += s.spin * dt; s.spin *= 1 - Mathf.Min(1, dt * .8f); strips[i] = s; }
            for (int i = husks.Count - 1; i >= 0; i--) { var h = husks[i]; h.t += dt / .20f; h.p += h.v * dt; if (h.t >= 1) husks.RemoveAt(i); else husks[i] = h; } for (int i = flashes.Count - 1; i >= 0; i--) { var f = flashes[i]; f.t += dt / .24f; if (f.t >= 1) flashes.RemoveAt(i); else flashes[i] = f; }
            int left = Mathf.CeilToInt(R.Left); if (!Over && left <= 5 && left > 0 && left != tickWas) { tickWas = left; Snd.Play((int)Sfx.Tick, .5f); }
        }

        // ------------------------------------------------------------------ the picture
        void Put(Vector2 p, float turn, float w, float h, Color c, Vector4 fx, bool top = true) => Gfx.Mesh(sheet, Matrix4x4.TRS(new Vector3(p.x, p.y, top ? 0 : .1f), Quaternion.Euler(0, 0, turn), new Vector3(w, h, 1)), c, fx, top ? over_ : art.extra, false);
        void Ribbon(Vector2 a, Vector2 b, float w, Color c, float since, float id) { var d = b - a; float m = d.magnitude; if (m < .02f) return; Put((a + b) / 2, Mathf.Atan2(d.y, d.x) * Mathf.Rad2Deg, m, w, c, new Vector4(m / w * 2, since, 4, id)); }
        protected override void Draw()
        {
            Eye(); float hh = Tall / 2; Shader.SetGlobalVector("_FoAt", new Vector4(hh, Bridge.calm ? 0 : sceneT, 0, 0)); Put(Vector2.zero, 0, 412 / PerUnit * 1.4f + 2, hh * 2 + 2, White, new Vector4(0, 0, 1, 0), false);
            var satin = C("#fff1d0"); foreach (var w in R.rows)
            {
                for (int i = 0; i + 1 < w.b.Count; i++) Ribbon(w.b[i].p, w.b[i + 1].p, w.pull[i] > 0 ? .22f : .16f, satin, w.pull[i], i * .37f + w.sway); if (!w.grand && w.b.Count > 0) { var e = w.b[^1].p + Vector2.down * FoilRules.R * .8f; Ribbon(e, e + new Vector2(Mathf.Sin(sceneT * 2 + w.sway) * .16f, -1.1f), .15f, satin, 0, w.sway); }
            }
            foreach (var w in R.rows) for (int i = 0; i < w.b.Count; i++)
            {
                var b = w.b[i]; float tilt = Mathf.Clamp(-b.v.x * 5, -24, 24) + Mathf.Sin(sceneT * 1.3f + b.id) * 5, q = b.squash * Mathf.Sin(b.squash * 9) * .10f, s = FoilRules.R * 2.32f; Put(b.p, tilt, s * (1 + q), s * (1 - q), FOIL[b.kind], new Vector4(b.kind, Id(b.id), 2, b.squash * .12f));
            }
            foreach (var h in husks) { float s = FoilRules.R * 2.32f * (1.06f - .62f * h.t); Put(h.p, h.a + h.t * 40, s, s * (1 - .3f * h.t), FOIL[h.k].A(1 - h.t * h.t), new Vector4(h.k, h.id, 2, .35f + h.t)); }
            foreach (var f in flashes) { float s = f.size * (.5f + .7f * Ease.Out(f.t)); Put(f.p, f.id * 360, s, s, f.c.A(.85f * (1 - f.t)), new Vector4(f.id, 0, 7, 0)); }
            foreach (var s in strips) Put(s.p, s.a, s.len, .13f * Mathf.Max(.12f, Mathf.Abs(Mathf.Cos(s.turn))), s.c.A(Mathf.Clamp01(s.life * 3)), new Vector4(s.turn, s.id, 3, 0));
            middle = false; if (!Bot && !Over && !touched && idle > .7f && R.rows.Count > 0 && Ringed(R.rows[0]) is { } first) { float u = idle * 1.4f % 1; Put(first.p, 0, FoilRules.R * (2.3f + 1.0f * u), FoilRules.R * (2.3f + 1.0f * u), White.A(1 - u), new Vector4(0, 0, 6, 0)); }
            HudDraw();
        }
        static float Id(int i) => (i * .61803f + .13f) % 1;
        void HudDraw()
        {
            float y = Hud.Top + 22; Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, y, 46 + 5 * bump, White, Ink);
            // the party: a string of lamps under the number, one lit for every step
            float px = PerUnit; Vector2 P(float x, float up) => new((x - 206) / px, (Hud.H / 2 - up) / px); for (int i = 0; i < 5; i++) { float u = (i - 2) * 34, sag = 40 - Mathf.Abs(i - 2) * 4; if (i < 4) { float u2 = (i - 1) * 34, sag2 = 40 - Mathf.Abs(i - 1) * 4; Ribbon(P(206 + u, y + sag - 9), P(206 + u2, y + sag2 - 9), .05f, C("#3a2030"), 0, 0); } float s = (24 + 9 * Mathf.Max(0, .3f - partyT) * (i == R.party - 1 ? 3 : 0)) / px * 2.1f; Put(P(206 + u, y + sag), 0, s, s, Color.Lerp(C("#ff9a2e"), Gold, i / 4f), new Vector4(lamp[i], 0, 5, 0)); } if (R.party > 1) Hud.Text("X" + R.party, 206 + 106, y + 34, 24, Gold, Ink);
            if (preview) return; if (!Over) { int left = Mathf.CeilToInt(R.Left); Hud.Text(left.ToString(), 392, y, 27, left <= 14 ? Gold : White, Ink, 1); }
            if (grandT is >= 0 and < 1.9f) Hud.Text("THE GREAT GARLAND", 206, Hud.H * .5f + 4, 33 * Ease.Back(Mathf.Clamp01(grandT * 4)) * Mathf.Clamp01((1.9f - grandT) * 5), White, Ink);
            if (!Over && !touched && !Bot && idle > .7f && middle) Hud.Text("POP THE MIDDLE ONE", 206, Hud.H - 60, 26, White.A(Mathf.Clamp01((idle - .7f) * 3)), Ink);
            if (Over) { float k = Ease.Back(Mathf.Clamp01((endT - .3f) * 3)); if (k > 0) { if (R.longest > 0) Hud.Text(R.longest * 2 + 1 + " IN ONE TAP", 206, Hud.H * .44f, 40 * k, Gold, Ink); Hud.Text(R.clears + " RIBBONS   " + R.popped + " BALLOONS", 206, Hud.H * .44f + 44, 23 * k, White, Ink); } }
        }
    }
}
