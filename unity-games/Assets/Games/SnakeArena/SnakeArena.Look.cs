using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Snake Arena looks and sounds like: a mosaic floor in hard sun, snakes of coloured glass, stones that clink and shatter, a lyre and a drum.</summary>
    public sealed partial class SnakeArena
    {
        // ------------------------------------------------------------------ sounds: every number is one clear sound
        /// <summary>1 a small glass cube is eaten (played higher the quicker they follow). 2 a big one. 3 a rival shatters into its stones. 4 the player's snake shatters, the run is over. 5 the first crash: half the snake breaks off. 6 a dash begins. 7 the scrape of riding close: short, again and again. 8 the close ride pays: a bright chord. 9 stones drop out of the floor: a rumble, again and again while the arena closes. 10 a horn: the arena closes now. 11 the longest of all: a small fanfare on the lyre. 12 the last seconds, a tick. 13 the end, alive.</summary>
        enum Sfx { Eat = 1, Big, Shatter, Death, Skin, Dash, Scrape, Paid, Crumble, Horn, Crown, Tick, End }
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; float Clink(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .55f * Synth.Sin(t, hz * 2.76f) * Mathf.Exp(-t / d * 1.6f) + .30f * Synth.Sin(t, hz * 5.4f) * Mathf.Exp(-t / d * 3)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 2500);
            float Lyre(float t, float hz, float d) { if (t < 0) return 0; float o = 0; for (int k = 1; k < 7; k++) o += Synth.Sin(t, hz * k * (1 + .0006f * k * k)) / (k * .9f) * Mathf.Exp(-t / d * (.6f + .5f * k)); return o * Mathf.Min(1, t * 900); } float Crash(float t, int many, float len, int seed) { float o = 0; var r = new Rng(seed); for (int i = 0; i < many; i++) { float at = len * r.F() * r.F(), hz = r.R(900, 4200); o += Clink(t - at, hz, r.R(.02f, .07f)) * r.R(.3f, 1); } return o; }
            s.Sfx((int)Sfx.Eat, .14f, t => Clink(t, 1318.5f, .030f) * .5f); s.Sfx((int)Sfx.Big, .3f, t => (Clink(t, 988, .07f) + Clink(t - .045f, 1480, .06f)) * .45f);
            s.Sfx((int)Sfx.Shatter, .9f, t => { float n = Synth.Noise(); a += (n - a) * .6f; return Crash(t, 16, .55f, 5) * .30f + (n - a) * Mathf.Exp(-t * 22) * .5f + Synth.Slide(t, 210, 70, 24) * Mathf.Exp(-t * 14) * .5f; }); s.Sfx((int)Sfx.Death, 1.5f, t => { float n = Synth.Noise(); a += (n - a) * .5f; return Crash(t, 26, 1.1f, 9) * .28f + (n - a) * Mathf.Exp(-t * 12) * .5f + Synth.Slide(t, 180, 42, 9) * Mathf.Exp(-t * 5) * .8f; });
            s.Sfx((int)Sfx.Skin, .8f, t => { float n = Synth.Noise(); a += (n - a) * .5f; return Crash(t, 12, .5f, 3) * .28f + (n - a) * Mathf.Exp(-t * 18) * .45f + Synth.Slide(t, 420, 130, 10) * Mathf.Exp(-t * 7) * .45f; }); s.Sfx((int)Sfx.Dash, .4f, t => { float n = Synth.Noise(); a += (n - a) * (.08f + .5f * Mathf.Exp(-t * 7)); b += (a - b) * .05f; return (a - b) * Mathf.Sin(Mathf.PI * Mathf.Clamp01(t / .4f)) * .9f; });
            s.Sfx((int)Sfx.Scrape, .11f, t => { float n = Synth.Noise(); a += (n - a) * .7f; return ((n - a) * .35f + Synth.Sin(t, 2350) * .10f + Synth.Sin(t, 3120) * .07f) * Mathf.Sin(Mathf.PI * Mathf.Clamp01(t / .11f)); }); s.Sfx((int)Sfx.Paid, .9f, t => (Lyre(t, Synth.Hz(74), .35f) + Lyre(t - .05f, Synth.Hz(81), .35f) + Lyre(t - .10f, Synth.Hz(86), .4f)) * .30f);
            s.Sfx((int)Sfx.Crumble, .9f, t => { float n = Synth.Noise(); a += (n - a) * .06f; b += (a - b) * .02f; return (a - b) * Mathf.Sin(Mathf.PI * Mathf.Clamp01(t / .9f)) * 2.2f + Crash(t, 7, .8f, 14) * .07f; }); s.Sfx((int)Sfx.Horn, 1.9f, t => { float o = 0, hz = 146.83f * (1 + .012f * Mathf.Exp(-t * 9)), open = Mathf.Min(1, t * 5) * Mathf.Clamp01((1.9f - t) * 2.2f); for (int k = 1; k < 9; k++) o += Synth.Sin(t, hz * k) / k * Mathf.Pow(open, 1 + k * .25f); return o * .42f + Synth.Sin(t, hz * 1.5f) * open * .18f; });
            s.Sfx((int)Sfx.Crown, 1.3f, t => { float o = 0; int[] k = { 74, 78, 81, 86, 90 }; for (int i = 0; i < 5; i++) o += Lyre(t - i * .075f, Synth.Hz(k[i]), .4f); return o * .24f; }); s.Sfx((int)Sfx.Tick, .08f, t => Clink(t, 1760, .014f) * .45f); s.Sfx((int)Sfx.End, 2.8f, t => { float o = 0; int[] k = { 62, 69, 74, 78, 81, 86, 90 }; for (int i = 0; i < 7; i++) o += Lyre(t - i * .11f, Synth.Hz(k[i]), 1.0f); return o * .22f; });
            // lyre, reed and a hand drum: D with the raised fourth, the old Lydian way
            Song.Voice lyre = (t, hz, len) => Lyre(t, hz, .38f), low = (t, hz, len) => Lyre(t, hz, .7f), reed = (t, hz, len) => { float e = Mathf.Min(1, t * 16) * Mathf.Clamp01((len * .58f - t) * 9), v = t * hz * (1 + .005f * Mathf.Sin(t * 30) * Mathf.Min(1, t * 4)); return (Mathf.Sin(6.2831853f * v) + .5f * Mathf.Sin(6.2831853f * v * 3) + .22f * Mathf.Sin(6.2831853f * v * 5)) * e * .5f; }, dum = (t, hz, len) => Synth.Slide(t, 130, 74, 30) * Mathf.Exp(-t * 10), tak = (t, hz, len) => (Synth.Noise() * .45f + Synth.Sin(t, 640)) * Mathf.Exp(-t * 48), zill = (t, hz, len) => (Synth.Sin(t, 3910) + Synth.Sin(t, 5230)) * Mathf.Exp(-t * 15) * .4f;
            var m = new Song { bpm = 104, bars = 8, gain = .36f }; int[] bass = { 38, 38, 40, 40, 38, 45, 40, 38 }; int[][] run = { new[] { 62, 69, 74, 69, 66, 69, 74, 69 }, new[] { 62, 69, 74, 69, 66, 69, 73, 69 }, new[] { 64, 68, 71, 76, 71, 68, 71, 68 }, new[] { 64, 68, 71, 76, 71, 68, 66, 64 }, new[] { 62, 69, 74, 78, 74, 69, 66, 69 }, new[] { 61, 64, 69, 73, 69, 64, 69, 64 }, new[] { 64, 68, 71, 74, 71, 68, 66, 68 }, new[] { 62, 66, 69, 74, 69, 66, 62, 57 } };
            for (int q = 0; q < 8; q++) { m.Add(low, q * 4, 3, bass[q], .55f, .3f); m.Add(low, q * 4 + 2, 2, bass[q] + 7, .30f, .3f); for (int i = 0; i < 8; i++) m.Add(lyre, q * 4 + i * .5f, .5f, run[q][i], i % 4 == 0 ? .24f : .16f, .3f); foreach (float w in new[] { 0, 1.5f, 2.5f }) m.Add(dum, q * 4 + w, .5f, 40, w == 0 ? .55f : .36f, 0); foreach (float w in new[] { 1, 3, 3.5f }) m.Add(tak, q * 4 + w, .3f, 60, w == 3.5f ? .10f : .20f, .1f); m.Add(zill, q * 4 + 2, .3f, 60, .10f, .2f); }
            (float, float, int)[] tune = { (0, 1.5f, 78), (1.5f, .5f, 80), (2, 2, 81), (4, 1, 80), (5, 1, 78), (6, 2, 76), (8, 1.5f, 76), (9.5f, .5f, 78), (10, 2, 80), (12, 1, 78), (13, 1, 76), (14, 2, 73), (16, 1.5f, 78), (17.5f, .5f, 80), (18, 2, 81), (20, 1, 85), (21, 1, 83), (22, 2, 81), (24, 1, 80), (25, 1, 78), (26, 2, 76), (28, 3.5f, 74) }; foreach (var (w, l, n) in tune) m.Add(reed, w, l, n, .11f, .1f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ what happens
        static Color C(string h) => Gfx.Hex(h); static readonly Color White = C("#fff6e2"), Ink = C("#2a120a"), Gold = C("#ffc02e"), Red = C("#ff4326"); static readonly string[] NAME = { "", "YOU", "NOODLE", "ZIGGY", "SLINKY", "MAMBA", "WIGGLES", "PRETZEL" };
        static readonly Color[] GLASS = { default, C("#0fae5c"), C("#e2246a"), C("#1f5fe0"), C("#e8620c"), C("#7a35d8"), C("#0a93a6"), C("#c01818") }, FOOD = { C("#ffb012"), C("#ff5a2a"), C("#18a7d8"), C("#7a3ce0"), C("#12b46a"), C("#ff3d7c"), C("#ffb012") };
        /// <summary>A flat band along a path: a snake's body, two corners for every place of its path. uv: across from -1 to 1, along in units from the head.</summary>
        sealed class Band
        {
            const int CAP = 150; public readonly Mesh mesh = new() { name = "band" }; readonly Vector3[] v = new Vector3[CAP * 2]; readonly Vector2[] uv = new Vector2[CAP * 2]; public Band() { var t = new int[(CAP - 1) * 6]; for (int i = 0, k = 0; i < CAP - 1; i++) { int o = i * 2; t[k++] = o; t[k++] = o + 1; t[k++] = o + 2; t[k++] = o + 1; t[k++] = o + 3; t[k++] = o + 2; } mesh.MarkDynamic(); mesh.vertices = v; mesh.uv = uv; mesh.triangles = t; mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 4000); }
            public void Lay(SnakeRules.Snake s, float t)
            {
                int n = Mathf.Min(CAP, SnakeRules.CountOf(s.mass)); float r = (float)s.r, along = 0; Vector2 was = new((float)s.x, (float)s.y); Vector2 dir = new(Mathf.Cos((float)s.ang), Mathf.Sin((float)s.ang)); for (int i = 0; i < CAP; i++)
                {
                    int k = Mathf.Min(i, n - 1); Vector2 p = k == 0 || s.pts.Count == 0 ? new((float)s.x, (float)s.y) : At(s, k - 1); if (i > 0 && i < n) { var d = was - p; float m = d.magnitude; if (m > .001f) { Vector2 to = d / m; if (i + 1 < n && i < s.pts.Count) { var e = p - At(s, i); if (e.sqrMagnitude > 1e-5f) to = (to + e.normalized).normalized; } dir = to; } along += m; }
                    float tail = Mathf.Clamp01((n - 1 - k) / Mathf.Max(3f, n * .22f)), w = r * (i >= n ? 0 : Mathf.Pow(tail, .55f)) * (1 + .10f * (float)s.pulse * Mathf.Exp(-Mathf.Pow(along * 1.2f - (1 - (float)s.pulse) * 5, 2))); var side = new Vector2(-dir.y, dir.x) * w; v[i * 2] = p + side; v[i * 2 + 1] = p - side; uv[i * 2] = new Vector2(1, along); uv[i * 2 + 1] = new Vector2(-1, along); was = p;
                }
                mesh.SetVertices(v); mesh.SetUVs(0, uv);
            }
            static Vector2 At(SnakeRules.Snake s, int i) { var p = s.pts[Mathf.Min(i, s.pts.Count - 1)]; return new Vector2((float)p.x, (float)p.y); }
        }
        struct Bit { public Vector2 p, v; public float a, spin, t, life, size, id; public Color c; } readonly List<Bit> bits = new(); readonly Band[] band = new Band[SnakeRules.BOTS + 1]; Rng eye = new(3); Mesh sheet; Material under, orb_, snake_, head_, top_; float sceneT, endT, eatT, shown, scrape, rumble, wide = 11, minT, blow; int eats, tickWas; bool fastWas, sawDash; Vector2 look;
        protected override void Build()
        {
            sheet = new Mesh { name = "sheet", vertices = new Vector3[] { new(-.5f, -.5f), new(.5f, -.5f), new(.5f, .5f), new(-.5f, .5f) }, uv = new Vector2[4], triangles = new[] { 0, 2, 1, 0, 3, 2 } }; sheet.RecalculateBounds(); Material M(int q) { var m = new Material(art.extra) { renderQueue = q }; m.SetFloat("_Src", 5); m.SetFloat("_Dst", 10); m.SetFloat("_Zw", 0); return m; } under = M(2890); orb_ = M(2892); snake_ = M(2894); head_ = M(2896); top_ = M(2898); for (int i = 0; i < band.Length; i++) band[i] = new Band();
        }
        void LookBegin() { bits.Clear(); eye = new Rng(3); sceneT = endT = eatT = shown = scrape = rumble = minT = blow = 0; eats = tickWas = 0; fastWas = sawDash = false; shown = (float)SnakeRules.StartMass; }
        /// <summary>The camera hangs over the snake and climbs as it grows.</summary>
        void LookAt(bool now, float dt = 0)
        {
            float want_ = 10.2f + Mathf.Min(8.2f, 2.9f * Mathf.Log(1 + (float)R.me.mass / 28)); wide = now ? want_ : Mathf.Lerp(wide, want_, Ease.K(1.2f, dt)); var h = new Vector2((float)R.me.x, (float)R.me.y); look = h; Rig.hfov = 17; Rig.Look(new Vector3(look.x, look.y, -wide / 2 / Mathf.Tan(8.5f * Mathf.Deg2Rad)), new Vector3(look.x, look.y, 0), Vector3.up);
        }
        float Unit => wide / 412 / Mathf.Min(1, .72f * Hud.H / 412); Color Of(int kind) => kind > 0 ? Glass(kind, eye.F()) : FOOD[(-kind - 1) % 7]; static Color Glass(int id, float u) => u < .30f ? C("#fff0cf") : u < .42f ? C("#ffb524") : GLASS[id];
        void Scatter(Vector2 p, int id, int many, float hard) { for (int i = 0; i < many && bits.Count < 400; i++) { var d = eye.Disc(); bits.Add(new Bit { p = p + d * .4f, v = d.normalized * eye.R(1.5f, 7) * hard, a = eye.R(0, 360), spin = eye.R(-600, 600), life = eye.R(.5f, 1.1f), size = eye.R(.13f, .28f), id = eye.F(), c = Glass(id, eye.F()) }); } }
        void Heard()
        {
            foreach (var e in R.events)
            {
                var p = new Vector2((float)e.x, (float)e.y); var off = p - look; float near = Mathf.Clamp01(1.4f - off.magnitude / 14), pan = Mathf.Clamp(off.x / 12, -.8f, .8f); switch (e.e)
                {
                    case SnakeRules.Ev.Eat: eats = Real - eatT < .5f ? eats + 1 : 0; eatT = Real; Snd.Play((int)Sfx.Eat, .34f, Snd.Step5(Mathf.Min(14, eats / 2)), .035f); break;
                    case SnakeRules.Ev.Big: eats = Real - eatT < .5f ? eats + 1 : 0; eatT = Real; Snd.Play((int)Sfx.Big, .42f, Snd.Step5(Mathf.Min(12, eats / 2)), .045f); if (eats % 3 == 0) Hud.PopWorld("+" + (int)e.v, new Vector3(p.x, p.y + .5f, -.5f), 20 * Unit, Gold, Ink, .6f, 1); break;
                    case SnakeRules.Ev.Kill:
                        var s = R.snakes[e.id - 1]; for (int i = 0; i < s.pts.Count; i += 3) Scatter(new Vector2((float)s.pts[i].x, (float)s.pts[i].y), e.id, 2, .7f); if (near > 0) Snd.Play((int)Sfx.Shatter, .15f + .5f * near, 1, .05f, pan); if (e.by == 1) { Hud.PopHud(NAME[e.id] + " IS OUT!", 206, Hud.H * .27f, 36, Gold, Ink, 1.3f); if (!Bridge.calm) Rig.Shake(.35f); Slow(.45f, 2.2f); } break;
                    case SnakeRules.Ev.Skin: Scatter(p, 1, 26, 1.1f); Snd.Play((int)Sfx.Skin, .8f); if (!Bridge.calm) Rig.Shake(.55f); Slow(.25f, 1.1f); blow = 1; Hud.PopHud("LAST CHANCE", 206, Hud.H * .30f, 40, Red, Ink, 1.7f); break;
                    case SnakeRules.Ev.Death: foreach (var q in R.me.pts) Scatter(new Vector2((float)q.x, (float)q.y), 1, 2, 1); if (!Bridge.calm) Rig.Shake(.8f); blow = 1; break;
                    case SnakeRules.Ev.Charged: Snd.Play((int)Sfx.Paid, .55f); Hud.PopHud("CLOSE RIDE +" + (int)e.v, 206, Hud.H * .34f, 30, White, Ink, 1.1f); break;
                    case SnakeRules.Ev.Near: scrape -= Time.deltaTime > 0 ? 1 / 60f : 0; if (scrape <= 0) { scrape = .085f; Snd.Play((int)Sfx.Scrape, .22f, .9f + .4f * (float)e.v, .05f); var d = (p - look).normalized; bits.Add(new Bit { p = look + d * (float)R.me.r, v = eye.Disc() * 4 - new Vector2(Mathf.Cos((float)R.me.ang), Mathf.Sin((float)R.me.ang)) * 2, a = eye.R(0, 360), life = .35f, size = .15f, c = Gold, id = eye.F() }); } break;
                    case SnakeRules.Ev.Closing: Snd.Play((int)Sfx.Horn, .7f); Hud.PopHud("THE FLOOR GIVES WAY", 206, Hud.H * .71f, 35, Red, Ink, 2.2f); break;
                    case SnakeRules.Ev.Crown: Snd.Play((int)Sfx.Crown, .5f, 1, 2); Hud.PopHud("LONGEST OF ALL", 206, Hud.H * .22f, 28, Gold, Ink, 1.4f); break;
                }
            }
            R.events.Clear(); if (R.me.fast && !fastWas) Snd.Play((int)Sfx.Dash, .4f, 1, .2f); if (R.me.fast) sawDash = true; fastWas = R.me.fast; int left = Mathf.CeilToInt((float)(SnakeRules.RUN - R.t)); if (left <= 5 && left > 0 && left != tickWas) { tickWas = left; Snd.Play((int)Sfx.Tick, .6f); }
        }
        void Ended() { Snd.Duck(.35f, 1, .3f); Snd.Play((int)(R.won ? Sfx.End : Sfx.Death), .85f); if (!R.won) Slow(.3f, .8f); }
        void Lively(float dt)
        {
            sceneT += dt; if (Over) endT += dt; shown = Mathf.MoveTowards(shown, R.Length, Mathf.Max(12, Mathf.Abs(R.Length - shown) * 6) * dt); blow = Mathf.MoveTowards(blow, 0, dt * 2); if (R.t > SnakeRules.CLOSE && R.t < SnakeRules.SHUT && !Over && (rumble -= dt) <= 0) { rumble = .62f; float far = (float)(R.Rim - System.Math.Sqrt(R.me.x * R.me.x + R.me.y * R.me.y)); Snd.Play((int)Sfx.Crumble, Mathf.Clamp(.55f - far * .02f, .16f, .55f), 1, .1f); if (far < 5 && !Bridge.calm) Rig.Shake(.12f); }
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.t += dt; if (b.t >= b.life) { bits.RemoveAt(i); continue; } b.v *= 1 - Mathf.Min(1, dt * 3.2f); b.p += b.v * dt; b.a += b.spin * dt; b.spin *= 1 - Mathf.Min(1, dt * 2.5f); bits[i] = b; }
        }

        // ------------------------------------------------------------------ the picture
        void Put(Material m, Vector2 p, float turn, float w, float h, Color c, Vector4 fx) => Gfx.Mesh(sheet, Matrix4x4.TRS(new Vector3(p.x, p.y, 0), Quaternion.Euler(0, 0, turn), new Vector3(w, h, 1)), c, fx, m, false);
        static readonly Vector2 AWAY = new(.62f, -.74f); static float Id(int i) => (i * .61803f + .13f) % 1;
        protected override void Draw()
        {
            float tall = Hud.H * Unit; Shader.SetGlobalVector("_SaAt", new Vector4(look.x, look.y, Bridge.calm ? 0 : sceneT, Unit * 412 / Mathf.Max(200, cam.pixelWidth))); Shader.SetGlobalVector("_SaRim", new Vector4((float)R.Rim, R.t > SnakeRules.CLOSE ? 1 : 0, 0, 0)); Gfx.Mesh(sheet, Matrix4x4.TRS(new Vector3(look.x, look.y, .05f), Quaternion.identity, new Vector3(412 * Unit * 1.3f + 2, tall + 3, 1)), Color.white, new Vector4(0, 0, 1, 0), art.extra, false);
            float hw = 206 * Unit * 1.2f + 1, hh = tall / 2 + 1; int n = 0; foreach (var o in R.orbs)
            {
                n++; if (!o.on || Mathf.Abs((float)o.x - look.x) > hw || Mathf.Abs((float)o.y - look.y) > hh) continue; float grow = Ease.Back(Mathf.Clamp01(((float)R.t + endT - o.born) * 4)), v = (float)o.v, sz = (.46f + Mathf.Min(.40f, (v - 1) * .09f)) * grow, bob = .5f + .5f * Mathf.Sin(sceneT * 3 + n * 1.7f); if (o.drop && o.age > 36 && Mathf.Repeat((float)o.age, .3f) < .12f) continue; var p = new Vector2((float)o.x, (float)o.y); Put(under, p + AWAY * (.10f + .05f * bob), 0, sz * 1.7f, sz * 1.7f, C("#1c0f12").A(.55f), new Vector4(0, 0, 6, 0)); Put(orb_, p + Vector2.up * .05f * bob, n * 77 % 90 + Mathf.Sin(sceneT * 1.4f + n) * 9, sz, sz, o.kind > 0 ? Glass(o.kind, Id(n)) : FOOD[(-o.kind - 1) % 7], new Vector4(Id(n), 0, 5, 0));
            }
            foreach (var b in bits) { float u = b.t / b.life, up = Mathf.Sin(Mathf.Min(1, u * 1.2f) * Mathf.PI) * .5f; Put(under, b.p + AWAY * (.1f + up * .5f), 0, b.size * 1.5f, b.size * 1.5f, C("#1c0f12").A(.35f * (1 - u)), new Vector4(0, 0, 6, 0)); Put(top_, b.p + Vector2.up * up * .3f, b.a, b.size * (1 + up * .5f), b.size * (1 + up * .5f), b.c.A(Mathf.Clamp01((1 - u) * 3)), new Vector4(b.id, 0, 5, up)); }
            foreach (var s in R.snakes)
            {
                if (!s.alive) continue; int k = s.id - 1; var h = new Vector2((float)s.x, (float)s.y); float r = (float)s.r, far = SnakeRules.CountOf(s.mass) * r * .75f + 2; if (Mathf.Abs(h.x - look.x) > hw + far || Mathf.Abs(h.y - look.y) > hh + far) continue; band[k].Lay(s, sceneT); float fl = s.me && R.safe > 0 ? (Mathf.Repeat(sceneT * 7, 1) < .5f ? .6f : 0) : s.fast ? .06f + .06f * Mathf.Sin(sceneT * 30) : 0;
                Gfx.Mesh(band[k].mesh, Matrix4x4.Translate(AWAY * (.10f + r * .30f)), Color.white.A(.48f), new Vector4(k, r, 3, 0), under, false); Gfx.Mesh(band[k].mesh, Matrix4x4.identity, GLASS[s.id], new Vector4(k, r, 2, fl), snake_, false);
                float a = (float)s.ang, bite = 1 + .16f * (float)s.pulse, d = r * 3.7f * bite; var fwd = new Vector2(Mathf.Cos(a), Mathf.Sin(a)); float tg = Mathf.Repeat(sceneT * .7f + Id(s.id), 1) < .22f ? .6f + .4f * Mathf.Sin(sceneT * 40) : 0; Put(under, h + fwd * r * .3f + AWAY * (.10f + r * .30f), 0, d * .86f, d * .86f, C("#1c0f12").A(.45f), new Vector4(0, 0, 6, 0)); Put(head_, h + fwd * r * .30f, a * Mathf.Rad2Deg, d, d, GLASS[s.id], new Vector4(k, tg, 4, fl)); if (Leader() == s) Put(top_, h - fwd * r * .20f, a * Mathf.Rad2Deg - 90, r * 3.5f, r * 3.5f, Gold, new Vector4(0, 0, 9, 0));
            }
            if (!Over) { var h = look; float r = (float)R.me.r; if (R.charge > .02) Put(top_, h, 0, r * 5.6f, r * 5.6f, Gold, new Vector4((float)R.charge, 0, 7, 0)); else if (R.free > 0) Put(top_, h, 0, r * 5.4f, r * 5.4f, C("#6ff0ff"), new Vector4((float)(R.free / SnakeRules.FREE), 0, 7, 0)); }
            HudDraw();
        }
        SnakeRules.Snake Leader() { SnakeRules.Snake b = null; foreach (var s in R.snakes) if (s.alive && (b == null || s.mass > b.mass)) b = s; return b; }
        Vector2 Up(float x, float y) => look + new Vector2(x - 206, Hud.H / 2 - y) * Unit;
        void HudDraw()
        {
            float y = Hud.Top + 20; Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, y, 46, White, Ink); if (preview) return; int left = Mathf.CeilToInt((float)(SnakeRules.RUN - R.t)); if (!Over) Hud.Text(left / 60 + ":" + (left % 60).ToString("00"), 392, y, 26, left <= 40 ? C("#ff8a5a") : White, Ink, 1);
            // the little map: the floor that is left, and who is where
            { float px = 25, cx = 42, cy = y + 8, k = px / (float)SnakeRules.ArenaR; Put(top_, Up(cx, cy), 0, px * 2.16f * Unit, px * 2.16f * Unit, Ink.A(.75f), new Vector4(0, 0, 10, 0)); float rr = (float)R.Rim * k * 2 * Unit; Put(top_, Up(cx, cy), 0, rr, rr, C("#b58a52").A(.95f), new Vector4(0, 0, 10, 0)); foreach (var s in R.snakes) if (s.alive && !s.me) { float d = (4 + (float)s.r * 5) * Unit; Put(top_, Up(cx + (float)s.x * k, cy - (float)s.y * k), 0, d, d, GLASS[s.id], new Vector4(0, 0, 10, 0)); } float w = 9 * Unit; Put(top_, Up(cx + (float)R.me.x * k, cy - (float)R.me.y * k), 0, w, w, White, new Vector4(0, 0, 10, 0)); w = 6 * Unit; Put(top_, Up(cx + (float)R.me.x * k, cy - (float)R.me.y * k), 0, w, w, GLASS[1], new Vector4(0, 0, 10, 0)); }
            if (Bot) return; if (!Over && !R.waiting) { bool can = R.free > 0 || R.me.mass > SnakeRules.MinBoost; Put(top_, Up(Pad.x, Hud.H - Pad.y), 0, PADR * 2 * Unit, PADR * 2 * Unit, Color.white.A(can ? .92f : .35f), new Vector4(R.free > 0 ? (float)(R.free / SnakeRules.FREE) : can ? 1 : 0, dash && can ? 1 : 0, 8, 0)); if (!sawDash && R.t is > 7 and < 16 && R.me.mass > 16) Hud.Text("TAP TWICE AND HOLD TO DASH", 206, Hud.H - 160, 21, White, Ink); }
            if (R.waiting) { float u = Mathf.Sin(sceneT * 2.2f); Hud.Text("SLIDE TO STEER", 206, Hud.H * .70f, 32, White, Ink); Put(top_, Up(206 + 60 * u, Hud.H * .70f + 58), 0, 40 * Unit, 40 * Unit, White.A(.85f), new Vector4(0, 0, 10, 0)); Put(top_, Up(206, Hud.H * .70f + 58), 0, 0, 0, White, new Vector4(0, 0, 10, 0)); }
            if (Over) { float k = Ease.Back(Mathf.Clamp01((endT - .25f) * 3)); if (k > 0) { Hud.Text(R.won ? "STILL STANDING" : R.how == "rim" ? "OVER THE EDGE" : "SHATTERED", 206, Hud.H * .36f, 40 * k, R.won ? Gold : White, Ink); Hud.Text(R.kills + (R.kills == 1 ? " RIVAL OUT   " : " RIVALS OUT   ") + R.closes + (R.closes == 1 ? " CLOSE RIDE" : " CLOSE RIDES"), 206, Hud.H * .36f + 42, 20 * k, White, Ink); } }
        }
    }
}
