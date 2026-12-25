using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Ten animals in swim rings race down a giant water slide. One thumb steers across the half pipe; over the lip you fly,
    /// and whoever lands on a lower bend has cut the corner. Bumps knock rivals off. At the end a jump into the lagoon.
    /// </summary>
    public sealed class SlippyDerby : Game
    {
        const float RAD = 3.1f, TM = 1.28f, DS = 1f, SEA = 0; const int RACERS = 10;
        enum Sfx { Splash = 1, Bump, Boost, Fly, Land, Place, Win, Over, Tick }
        const int WIND = 20;
        enum St { Slide, Air, Sunk, Final, Done }

        struct Racer
        {
            public St st; public float s, a, va, v, boost, stun, airT, fromS, aim, aimT, skill, tilt, spin, born, finishD; public Vector3 p, vel; public Quaternion q; public int kind, place; public Color ring; public Vector3 fwd; public float arms;
        }
        struct Item { public float s, a; public int kind; public bool used; public float t; }

        // the track
        int n; Vector3[] C, F, Rt, U; float length; readonly List<Item> items = new(); Mesh trackMesh, seaMesh, sky; Material sea; readonly Racer[] rs = new Racer[RACERS]; readonly List<(Vector3 p, float h)> pillars = new(); readonly List<(Vector3 p, float s, float r, int k)> isles = new(); readonly List<float> arches = new();
        int race, done, place, shownPlace; float placeT, countIn, endT, raceT, wake; Vector3 camPos, camAt; float fov; bool ended; int combo; float finalX; int mult; Color[] pal; float dragA;
        static readonly string[] beasts = { "otter", "frog", "pig", "duck", "hippo" }; static readonly string[] skins = { "#a8683a", "#4fc24a", "#ff9fb6", "#ffd23a", "#8f86d8" }; static readonly string[] rings = { "#ff4d4d", "#3d8bff", "#ffffff", "#ff7ad9", "#ffd23a", "#22c7a9", "#ff9040", "#9b6bff", "#7bd84a", "#48c9ff" };
        static readonly string[][] palettes = { new[] { "#ff3d5e", "#ffd9a8", "#ffffff" }, new[] { "#ff9d14", "#ffe27a", "#ffffff" }, new[] { "#7a4bff", "#ff9ae0", "#ffffff" }, new[] { "#0aa891", "#c8f06a", "#ffffff" }, new[] { "#2d62ff", "#7fe0ff", "#ffe14a" } };

        protected override void DefineSounds(Synth s)
        {
            s.Sfx((int)Sfx.Splash, .9f, t => Synth.Noise() * (Synth.Env(t, .01f, .16f) * .7f + Synth.Env(t, .12f, .22f) * .25f) + Synth.Slide(t, 420, 90, 16) * Mathf.Exp(-t * 14) * .5f);
            s.Sfx((int)Sfx.Bump, .3f, t => Synth.Slide(t, 230, 420, 26) * Mathf.Exp(-t * 12) * .8f + Synth.Noise() * Mathf.Exp(-t * 60) * .3f);
            s.Sfx((int)Sfx.Boost, .6f, t => Synth.Slide(t, 300, 1300, 5) * Synth.Env(t, .03f, .16f) * .35f + Synth.Noise() * Synth.Env(t, .06f, .14f) * .3f);
            s.Sfx((int)Sfx.Fly, .8f, t => Synth.Slide(t, 380, 900, 3) * Synth.Env(t, .08f, .22f) * .3f * (1 + .3f * Synth.Sin(t, 11)));
            s.Sfx((int)Sfx.Land, .5f, t => Synth.Noise() * Synth.Env(t, .005f, .09f) * .6f + (Synth.Bell(t, 784, 2, 1.5f, .2f) + Synth.Bell(t - .07f, 1175, 2, 1.5f, .25f)) * .3f);
            s.Sfx((int)Sfx.Place, .3f, t => (Synth.Bell(t, 660, 2, 1.4f, .12f) + Synth.Bell(t - .05f, 990, 2, 1.4f, .14f)) * .35f);
            s.Sfx((int)Sfx.Win, 1.8f, t => { int[] m = { 60, 64, 67, 72, 67, 72, 76 }; float o = 0; for (int i = 0; i < 7; i++) o += Song.Lead(Mathf.Max(0, t - i * .11f), Synth.Hz(m[i] + 12), .1f) * (t > i * .11f ? Mathf.Exp(-(t - i * .11f) * 5) : 0) * .35f; return o; });
            s.Sfx((int)Sfx.Over, 1.1f, t => (Synth.Slide(t, 520, 130, 3) * (1 + .4f * Synth.Sin(t, 7))) * Mathf.Exp(-t * 2.6f) * .45f);
            s.Sfx((int)Sfx.Tick, .12f, t => Synth.Sin(t, 880) * Mathf.Exp(-t * 40) * .5f);
            s.Sfx(WIND, 2f, t => { w1 += (Synth.Noise() - w1) * .12f; w2 += (w1 - w2) * .2f; return w2 * 1.7f * Mathf.Min(1, Mathf.Min(t, 2 - t) * 8 + .5f); });
            // Sunny ska-pop: offbeat chords, a walking bass, a whistling tune.
            var m = new Song { bpm = 152, bars = 8, gain = .4f }; int[][] ch = { new[] { 60, 64, 67 }, new[] { 57, 60, 64 }, new[] { 53, 57, 60 }, new[] { 55, 59, 62 } }; int[] walk = { 0, 7, 12, 7 };
            int[] tune = { 76, -1, 79, 76, 74, 72, -1, 74, 76, -1, 72, -1, 69, 72, -1, -1, 72, -1, 74, 72, 69, 67, -1, 69, 74, -1, 71, -1, 67, 71, 74, -1 };
            for (int b = 0; b < 8; b++)
            {
                var c = ch[b % 4]; for (int i = 0; i < 4; i++) { foreach (var k in c) m.Add(Song.Pluck, b * 4 + i + .5f, .16f, k + 12, .15f, .12f); m.Add(Song.Bass, b * 4 + i, .8f, c[0] - 24 + walk[i], .5f); m.Add(Song.Hat, b * 4 + i + .5f, .1f, 60, .28f); m.Add(i % 2 == 0 ? Song.Kick : Song.Snare, b * 4 + i, .2f, 40, i % 2 == 0 ? .6f : .34f); }
                for (int i = 0; i < 8; i++) { int k = tune[(b * 8 + i) % 32]; if (k > 0) m.Add(b < 4 ? Song.Marimba : Song.Lead, b * 4 + i * .5f, .42f, k, b < 4 ? .32f : .13f, .14f); }
            }
            s.Music(Snd.MUSIC, m);
        }
        float w1, w2;

        protected override void Build()
        {
            trackMesh = new Mesh { name = "slide", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 }; sky = Shapes.Sphere(24, 16); sea = new Material(art.extra); sea.SetFloat("_Mode", 1); art.extra.SetFloat("_Mode", 0);
            const int G = 64; var v = new List<Vector3>(); var t = new List<int>(); for (int y = 0; y <= G; y++) for (int x = 0; x <= G; x++) { float fx = (x / (float)G - .5f) * 2, fy = (y / (float)G - .5f) * 2; v.Add(new Vector3(fx * Mathf.Abs(fx) * 380, 0, fy * Mathf.Abs(fy) * 380)); if (x < G && y < G) { int o = y * (G + 1) + x; t.AddRange(new[] { o, o + G + 1, o + 1, o + 1, o + G + 1, o + G + 2 }); } }
            seaMesh = new Mesh { name = "sea" }; seaMesh.SetVertices(v); var nn = new Vector3[v.Count]; for (int i = 0; i < nn.Length; i++) nn[i] = Vector3.up; seaMesh.SetNormals(nn); seaMesh.SetTriangles(t, 0); seaMesh.bounds = new Bounds(Vector3.zero, Vector3.one * 9999);
        }

        // ------------------------------------------------------------------ making a slide
        void MakeTrack()
        {
            length = Mathf.Min(430 + race * 45, 640); n = (int)(length / DS) + 1; C = new Vector3[n]; F = new Vector3[n]; Rt = new Vector3[n]; U = new Vector3[n]; float slope = .185f, y0 = length * slope + 7; var p = new Vector3(0, y0, 0); float side = rng.Chance(.5f) ? 1 : -1; float bend = 0; float next = 34; float swing = 0, len = 1; float yaw = 0;
            for (int i = 0; i < n; i++)
            {
                float s = i * DS; if (s >= next) { swing = side * rng.R(1.55f, 2.05f) * (bend == 0 ? .55f : 1); side = -side; len = rng.R(74, 96); next = s + len; if (s + len > length - 60) { next = 99999; len = Mathf.Clamp(length - s - 36, 40, 96); } bend = s; from = yaw; }
                if (bend > 0) { float k = Mathf.Clamp01((s - bend) / len); float target = next > 9999 ? 0 : swing; yaw = Mathf.Lerp(from, target, Ease.S(k)); }
                float sl = slope * (s < 22 ? .5f + s / 44 : 1) * (1 + .35f * Mathf.Sin(s * .12f)); if (s > length - 30) sl = Mathf.Lerp(sl, -.42f, Ease.S((s - length + 30) / 26)); var d = new Vector3(Mathf.Sin(yaw), -sl, Mathf.Cos(yaw)).normalized; C[i] = p; F[i] = d; p += d * DS;
            }
            for (int i = 0; i < n; i++) { float turn = 0; for (int k = -5; k <= 5; k++) { int a = Mathf.Clamp(i + k, 1, n - 1); turn += Vector3.Cross(F[a - 1], F[a]).y; } var r = Vector3.Cross(Vector3.up, F[i]).normalized; U[i] = Quaternion.AngleAxis(-Mathf.Clamp(turn * 60, -24, 24), F[i]) * Vector3.Cross(F[i], r).normalized; Rt[i] = Vector3.Cross(U[i], F[i]).normalized; }
            BuildMesh(); items.Clear(); pillars.Clear(); isles.Clear(); arches.Clear();
            for (float s = 46; s < length - 60; s += rng.R(19, 31)) { float k = rng.F(); items.Add(new Item { s = s, a = rng.R(-.75f, .75f), kind = k < .56f ? 0 : 1 }); if (k < .56f && rng.Chance(.5f)) items.Add(new Item { s = s + 4, a = items[items.Count - 1].a, kind = 0 }); }
            items.Add(new Item { s = length - 46, a = -.5f }); items.Add(new Item { s = length - 40, a = .5f });
            for (int i = 8; i < n - 34; i += 15) { var b = C[i] - U[i] * .4f; bool ok = true; for (int k = 0; k < n; k++) if (Mathf.Abs(k - i) > 12 && C[k].y < b.y && new Vector2(C[k].x - b.x, C[k].z - b.z).sqrMagnitude < 26) { ok = false; break; } if (ok) pillars.Add((b, b.y + 4)); }
            for (float s = 60; s < length - 50; s += rng.R(60, 95)) arches.Add(s);
            for (int i = 0; i < 26; i++) { int k = rng.I(n); var q = C[k] + Rt[k] * (rng.R(16, 60) * (rng.Chance(.5f) ? 1 : -1)); q.y = 0; bool ok = true; for (int j = 0; j < n; j += 3) if (new Vector2(C[j].x - q.x, C[j].z - q.z).sqrMagnitude < 90) { ok = false; break; } if (ok) isles.Add((q, rng.R(1.1f, 2.3f), rng.R(0, 360), rng.I(3))); }
            pal = System.Array.ConvertAll(palettes[race % palettes.Length], Gfx.Hex); art.extra.SetColor("_ColA", pal[0]); art.extra.SetColor("_ColB", pal[1]); art.extra.SetColor("_ColC", pal[2]); art.extra.SetColor("_Foam", Color.white); sea.SetColor("_SeaA", Gfx.Hex("#0fb3cf")); sea.SetColor("_SeaB", Gfx.Hex("#0a86c4")); sea.SetColor("_Foam", Gfx.Hex("#d8fff8"));
        }
        float from;
        void BuildMesh()
        {
            var v = new List<Vector3>(); var no = new List<Vector3>(); var uv = new List<Vector4>(); var t = new List<int>(); const int A = 13; int row = A + 3 + 9 + 3;
            for (int i = 0; i < n; i++)
            {
                float s = i * DS; void Put(float a, float r, float inner, Vector3 nor) { v.Add(C[i] + Rt[i] * (Mathf.Sin(a) * r) + U[i] * (RAD - Mathf.Cos(a) * r)); no.Add(nor); uv.Add(new Vector4(Mathf.Clamp(a / TM, -1, 1), s, inner, 0)); }
                Vector3 In(float a) => -Rt[i] * Mathf.Sin(a) + U[i] * Mathf.Cos(a); Vector3 Al(float a) => Rt[i] * Mathf.Cos(a) + U[i] * Mathf.Sin(a);
                for (int k = 0; k < A; k++) { float a = Mathf.Lerp(-TM, TM, k / (A - 1f)); Put(a, RAD, 1, In(a)); }
                Put(TM + .02f, RAD - .1f, 0, (In(TM) + Al(TM)).normalized); Put(TM + .1f, RAD + .08f, 0, Al(TM)); Put(TM + .06f, RAD + .3f, 0, (-In(TM) + Al(TM)).normalized);
                for (int k = 0; k < 9; k++) { float a = Mathf.Lerp(TM, -TM, k / 8f); Put(a, RAD + .3f, 0, -In(a)); }
                Put(-TM - .06f, RAD + .3f, 0, (-In(-TM) - Al(-TM)).normalized); Put(-TM - .1f, RAD + .08f, 0, -Al(-TM)); Put(-TM - .02f, RAD - .1f, 0, (In(-TM) - Al(-TM)).normalized);
                if (i > 0) for (int k = 0; k < row; k++) { int a = i * row + k, b = i * row + (k + 1) % row, c = a - row, d = b - row; t.AddRange(new[] { a, b, c, b, d, c }); }
            }
            trackMesh.Clear(); trackMesh.SetVertices(v); trackMesh.SetNormals(no); trackMesh.SetUVs(0, uv); trackMesh.SetTriangles(t, 0); trackMesh.bounds = new Bounds(Vector3.zero, Vector3.one * 9999);
        }
        void At(float s, out Vector3 c, out Vector3 f, out Vector3 r, out Vector3 u) { s = Mathf.Clamp(s / DS, 0, n - 1.001f); int i = (int)s; float k = s - i; c = Vector3.LerpUnclamped(C[i], C[i + 1], k); f = Vector3.LerpUnclamped(F[i], F[i + 1], k).normalized; r = Vector3.LerpUnclamped(Rt[i], Rt[i + 1], k).normalized; u = Vector3.LerpUnclamped(U[i], U[i + 1], k).normalized; }
        Vector3 On(float s, float a, out Vector3 f, out Vector3 up) { At(s, out var c, out f, out var r, out var u); up = -r * Mathf.Sin(a) + u * Mathf.Cos(a); return c + r * (Mathf.Sin(a) * RAD) + u * (RAD - Mathf.Cos(a) * RAD); }
        float Curve(float s) { int i = Mathf.Clamp((int)s, 2, n - 3); return Vector3.Cross(F[i - 2], F[i + 2]).y / 4; }

        // ------------------------------------------------------------------ a race
        protected override void Begin()
        {
            race = 0; Gfx.World(Gfx.Hex("#9ccfff").Mul(.60f), Gfx.Hex("#3fb0d0").Mul(.48f), Gfx.Hex("#fff3d6").Mul(.42f), Gfx.Hex("#2a62b8").Mul(.30f), Gfx.Hex("#bfefff"), Gfx.Hex("#aee6fb"), 60, 330); Gfx.Lamp(Vector3.zero, 1, Color.black, 0); StartRace();
        }
        void StartRace()
        {
            MakeTrack(); done = 0; ended = false; endT = 0; raceT = 0; countIn = preview ? 0 : .01f; place = shownPlace = RACERS / 2; placeT = 0; mult = 1; dragA = 0; combo = 0;
            for (int i = 0; i < RACERS; i++)
            {
                int row = i == 0 ? 2 : i <= 5 ? 0 : 1; rs[i] = new Racer { st = St.Slide, s = i == 0 ? 7 : 13 - row * 3.4f + rng.R(-.8f, .8f) + (i == 5 || i == 9 ? 3 : 0), a = i == 0 ? 0 : ((i - 1) % 5 - 2) * .34f, v = 13, kind = i == 0 ? 0 : 1 + (i - 1) % 4, ring = Gfx.Hex(rings[i]), skill = i == 0 ? 1 : rng.R(.90f, 1.0f) + Mathf.Min(race, 6) * .008f, q = Quaternion.identity, fwd = Vector3.forward, aimT = rng.R(.3f, 2) };
            }
            var me = On(rs[0].s, 0, out var f, out var up); camPos = me - f * 7 + Vector3.up * 5; camAt = me + f * 5; fov = 46; rs[0].p = me;
        }

        protected override void Step(float dt)
        {
            if (dt <= 0) return; raceT += dt; placeT += dt; float px = 0;
            if (!Bot) { if (finger.held) px = finger.delta.x; }
            dragA = Mathf.Lerp(dragA, px / Mathf.Max(dt, .005f) * .0055f, Ease.K(20, dt));
            for (int i = 0; i < RACERS; i++) Move(ref rs[i], i, dt);
            Bumps(dt);
            ref var me = ref rs[0]; int pl = 1; for (int i = 1; i < RACERS; i++) if (rs[i].st != St.Sunk && (rs[i].st == St.Done && me.st != St.Done || Prog(rs[i]) > Prog(me) && me.st != St.Done)) pl++;
            if (me.st != St.Done && me.st != St.Sunk && me.st != St.Final) { if (pl < place && raceT > 1.5f) { placeT = 0; AddScore(10 * (place - pl)); Snd.Play((int)Sfx.Place, .5f, 1 + (RACERS - pl) * .05f, .08f); } else if (pl > place) placeT = 0; place = pl; }
            Cam(dt); Snd.Loop(WIND, me.st == St.Air || me.st == St.Final ? .36f : .09f + .15f * Mathf.InverseLerp(14, 30, me.v), .8f + me.v * .015f);
            if (ended && (endT += dt) > (preview ? 1.2f : 2.4f) && !Over) { if (place <= 3 || preview) { race = preview ? 0 : race + 1; Hud.Clear(); Fx.Clear(); if (preview) rng = new Rng(7); StartRace(); if (!preview) Hud.PopHud("RACE " + (race + 1), 206, 250, 40, Color.white, Gfx.Hex("#0b3a6b"), 1.4f); } else { EndRun(); Snd.Play((int)Sfx.Over); Snd.Duck(.3f, .8f, .6f); } }
        }
        float Prog(in Racer r) => r.st == St.Air ? r.s : r.st == St.Final ? length + 5 : r.s;

        void Move(ref Racer r, int i, float dt)
        {
            bool me = i == 0; r.stun -= dt; r.tilt = Mathf.Lerp(r.tilt, 0, Ease.K(4, dt)); bool bot = !me || Bot;
            if (r.st == St.Slide)
            {
                float top = 20.5f * r.skill + Mathf.Min(race, 8) * .35f; if (!me) { float lead = r.s - rs[0].s; top *= 1 - Mathf.Clamp(lead * .0045f, -.10f, .17f); if (rs[0].st == St.Sunk) top *= 1; } else top *= 1.035f;
                r.boost -= dt; if (r.boost > 0) top += 9.5f; r.v = Mathf.Lerp(r.v, top, Ease.K(r.boost > 0 ? 4 : .9f, dt)); float curve = Curve(r.s);
                // The finger pushes it up the wall; the bend pushes outwards; the pipe pulls it back down.
                float push = me && !Bot ? dragA * 9.5f : 0; if (bot) push = Steer(ref r, i, dt, curve); if (Over) push = 0;
                r.va += (push * 7.5f - r.va * 3.1f - Mathf.Sin(r.a) * 4.2f - curve * r.v * r.v * .5f / RAD) * dt; r.a += r.va * dt; r.s += r.v * dt; r.tilt = Mathf.Lerp(r.tilt, r.va * 9, Ease.K(8, dt));
                r.p = On(r.s, r.a, out r.fwd, out var up); r.q = Quaternion.Slerp(r.q, Quaternion.LookRotation(Quaternion.AngleAxis(r.va * 9, up) * r.fwd, up), Ease.K(14, dt)); r.arms = Mathf.Lerp(r.arms, r.boost > 0 ? .9f : .15f, Ease.K(8, dt));
                if (me || (r.p - rs[0].p).sqrMagnitude < 900) Spray(r, me, dt);
                for (int k = 0; k < items.Count; k++) { var it = items[k]; it.t -= i == 0 ? dt : 0; if (Mathf.Abs(it.s - r.s) < 1.1f && Mathf.Abs(it.a - r.a) < (it.kind == 0 ? .42f : .36f)) { if (it.kind == 0) { if (r.boost < .7f) { r.boost = 1.15f; if (me) { Snd.Play((int)Sfx.Boost, .7f); Rig.Kick(-Vector3.forward * 3); AddScore(5); Fx.Glow(r.p, Gfx.Hex("#fff3a0"), 2, .3f); } } } else if (it.t < 0) { it.t = 1.2f; r.va = (r.a > it.a ? 1 : -1) * 4.6f; r.v *= .72f; if (me) { Snd.Play((int)Sfx.Bump, .8f); Rig.Shake(.35f); } } } items[k] = it; }
                if (Mathf.Abs(r.a) > TM + .12f && !(r.s > length - 40)) { if (!bot ? race > 0 || r.s > 95 : r.aim == 9 || Mathf.Abs(r.va) > 2.1f) Launch(ref r, i, up); else { r.a = Mathf.Sign(r.a) * (TM + .1f); r.va *= -.3f; } }
                else if (r.s > length - 40) { r.a = Mathf.Clamp(r.a, -TM, TM); }
                if (r.s >= length - 1.2f) { r.st = St.Final; { float far = Mathf.Lerp(26, 69, Mathf.InverseLerp(19, 30.5f, r.v)), vy = 6.5f, air = (vy + Mathf.Sqrt(vy * vy + 2 * FINALG * Mathf.Max(1, r.p.y))) / FINALG; r.vel = new Vector3(F[n - 2].x * 6, vy, far / air); } r.airT = 0; r.finishD = 0; if (me) { Snd.Play((int)Sfx.Fly, .9f); Slow(.35f, .9f); Hud.PopHud(Ord(place), 206, 230, 64, Gfx.Hex("#ffe14a"), Gfx.Hex("#0b3a6b"), 1.8f); r.place = place; AddScore(new[] { 0, 500, 350, 250, 150, 120, 100, 80, 60, 40, 20 }[place]); Fx.Burst(r.p, 40, Gfx.Hex("#ffe14a"), 11, .3f, 1.4f, 6, 9, 0); } }
            }
            else if (r.st == St.Air)
            {
                r.airT += dt; var h = new Vector3(r.vel.x, 0, r.vel.z); float turn = me && !Bot ? dragA * 62 : AirSteer(ref r, dt); h = Quaternion.AngleAxis(Mathf.Clamp(turn, -110, 110) * dt, Vector3.up) * h; float sp = Mathf.Lerp(h.magnitude, 21, Ease.K(.8f, dt)); h = h.normalized * sp; r.vel = new Vector3(h.x, Mathf.Max(r.vel.y - 10.5f * dt, -13), h.z); r.p += r.vel * dt; r.fwd = h.normalized;
                r.tilt = Mathf.Lerp(r.tilt, -turn * .35f, Ease.K(6, dt)); r.q = Quaternion.Slerp(r.q, Quaternion.LookRotation((h.normalized + Vector3.up * r.vel.y * .02f).normalized) * Quaternion.Euler(0, 0, r.tilt), Ease.K(9, dt)); r.arms = Mathf.Lerp(r.arms, 1, Ease.K(10, dt));
                if (r.airT > .18f && r.vel.y < 2) TryLand(ref r, i);
                if (r.st == St.Air && r.p.y < SEA + .2f) Sink(ref r, i);
            }
            else if (r.st == St.Final)
            {
                r.airT += dt; r.vel.y -= FINALG * dt; if (me && !Bot) r.vel.x += dragA * 16 * dt; r.p += r.vel * dt; r.fwd = Vector3.forward; r.q = Quaternion.Slerp(r.q, Quaternion.LookRotation(new Vector3(r.vel.x * .4f, r.vel.y * .3f, r.vel.z).normalized) * Quaternion.Euler(-r.airT * 200 * (r.airT < 1.8f ? 1 : 0), 0, 0), Ease.K(12, dt)); r.arms = 1; r.finishD = r.p.z - C[n - 1].z;
                if (r.p.y < SEA + .1f) { r.st = St.Done; r.place = ++done; Splash(r.p, me ? 1.6f : .8f); r.p.y = 0; if (me) { mult = Mathf.Clamp(1 + (int)(r.finishD / 7f), 1, 10); r.place = place; int b = 50 * mult; AddScore(b); Hud.PopWorld("x" + mult, r.p + Vector3.up * 3.4f, 2.0f, Gfx.Hex("#ffe14a"), Gfx.Hex("#0b3a6b"), 1.7f, 2.4f); ended = true; Rig.Shake(.5f); Snd.Play(place <= 3 ? (int)Sfx.Win : (int)Sfx.Place, .9f); if (place > 3 && !preview) Hud.PopHud("TOP 3 GO ON", 206, 300, 24, Color.white, Gfx.Hex("#0b3a6b"), 2.2f); } }
            }
            else if (r.st == St.Done || r.st == St.Sunk) { r.airT += dt; r.p += new Vector3(r.vel.x, 0, r.vel.z) * dt * Mathf.Exp(-r.airT * 1.8f) * .5f; r.p.y = .02f + Mathf.Sin(T * 2.4f + i) * .12f - (r.st == St.Sunk ? .2f : 0); r.q = Quaternion.Slerp(r.q, Quaternion.Euler(Mathf.Sin(T * 2 + i) * 6, r.st == St.Done && i == 0 ? 180 : i * 40, 0), Ease.K(3, dt)); r.arms = r.st == St.Done ? .6f + .4f * Mathf.Sin(T * 10 + i) : .2f; }
        }

        float Steer(ref Racer r, int i, float dt, float curve)
        {
            // Rivals wander between lines and like the boosters; now and then a brave one jumps a bend.
            if ((r.aimT -= dt) < 0) { r.aimT = rng.R(.7f, 1.8f); r.aim = rng.R(-.55f, .55f); foreach (var it in items) if (it.kind == 0 && it.s > r.s + 4 && it.s < r.s + 26 && rng.Chance(i == 0 ? .95f : .5f)) { r.aim = it.a; r.aimT = (it.s - r.s) / r.v; break; } float cut = Cut(r.s, out int side); if (cut > 40 && r.s < length - 130 && raceT > 2.5f && rng.Chance(i == 0 ? .75f : .10f)) { r.aim = 9; r.aimT = 1.7f; cutSide[i] = side; } }
            if (r.aim == 9) return cutSide[i] * 2.4f + curve * r.v * r.v * .5f / RAD / 7.5f;
            float want = r.aim; foreach (var it in items) if (it.kind == 1 && it.s > r.s && it.s < r.s + 9 && Mathf.Abs(it.a - r.a) < .5f) want = it.a > 0 ? it.a - .7f : it.a + .7f;
            return Mathf.Clamp((want - r.a) * 2.4f - r.va * .35f, -1.4f, 1.4f) + curve * r.v * r.v * .4f / RAD / 7.5f;
        }
        readonly int[] cutSide = new int[RACERS];
        /// <summary>How much slide a jump from here would skip, straight over the next bend.</summary>
        float Cut(float s, out int side)
        {
            side = 0; int i = Mathf.Clamp((int)s + 14, 0, n - 2); var p = C[i] + U[i] * RAD; float best = 0;
            for (int k = i + 40; k < Mathf.Min(n - 60, i + 150); k += 3) { var d = C[k] - p; float flat = new Vector2(d.x, d.z).magnitude, t = flat / 20f; float drop = -3 * t + 5.25f * t * t; if (flat > 62 || -d.y < drop - 1 || t < .6f) continue; var dir = new Vector3(d.x, 0, d.z).normalized; float ang = Vector3.Dot(dir, F[i]); if (ang < .1f) continue; if (k - i > best) { best = k - i; side = Vector3.Dot(dir, Rt[i]) > 0 ? 1 : -1; } }
            return best;
        }
        float AirSteer(ref Racer r, float dt)
        {
            // Turns towards the best place it can still reach.
            float t0 = 99; Vector3 to = default; bool any = false; for (int k = (int)r.fromS + 8; k < n - 45; k += 2) { var d = C[k] + U[k] * 1.2f - r.p; if (d.y > -1) continue; float flat = new Vector2(d.x, d.z).magnitude, t = flat / 20f; float y = r.vel.y * t - 5.25f * t * t; float miss = Mathf.Abs(y - d.y) - (k - r.fromS) * .05f; if (y > d.y - 1.5f && miss < t0) { t0 = miss; to = d; any = true; } }
            if (!any) { for (int k = (int)r.fromS; k < n - 45; k += 2) { var d = C[k] - r.p; if (d.y > 0) continue; float m = new Vector2(d.x, d.z).magnitude; if (m < t0 + 99) { t0 = m - 99; to = d; } } }
            return Mathf.Clamp(Vector3.SignedAngle(new Vector3(r.vel.x, 0, r.vel.z), new Vector3(to.x, 0, to.z), Vector3.up) * 3.5f, -100, 100);
        }
        const float FINALG = 13; // the speed at the lip decides the flight: 26 m (x4) for a slow one, 69 m (x10) with a booster
        void Launch(ref Racer r, int i, Vector3 up)
        {
            r.st = St.Air; r.airT = 0; r.fromS = r.s; r.aim = 0; r.aimT = .5f; At(r.s, out _, out var f, out var rt, out var u); var outw = rt * Mathf.Sign(r.a); r.vel = f * r.v * .92f + outw * (5.5f + Mathf.Abs(r.va) * 1.3f) + Vector3.up * (5.4f - f.y * r.v * .55f);
            if (i == 0) { Snd.Play((int)Sfx.Fly, .7f); Splash(r.p, .5f); }
        }
        void TryLand(ref Racer r, int i)
        {
            int best = -1; float bd = 999; for (int k = 2; k < n - 3; k++) { var d = r.p - C[k]; float dy = d.y; if (dy > 3.2f || dy < -1.2f) continue; float q = d.x * d.x + d.z * d.z; if (q < bd) { bd = q; best = k; } }
            if (best < 0 || bd > RAD * RAD * 1.25f) return; var o = r.p - C[best]; float x = Vector3.Dot(o, Rt[best]), y = Vector3.Dot(o, U[best]); if (Mathf.Abs(x) > RAD * .99f) return; float a = Mathf.Asin(Mathf.Clamp(x / RAD, -1, 1)); float floor = RAD - Mathf.Cos(a) * RAD; if (y > floor + .35f) return;
            r.st = St.Slide; r.a = Mathf.Clamp(a, -TM + .1f, TM - .1f); r.s = best * DS; r.va = 0; r.v = Mathf.Max(r.v, 22); r.boost = .35f; Splash(r.p, i == 0 ? 1 : .6f);
            if (i == 0) { float cut = r.s - r.fromS; Rig.Shake(.3f); Snd.Play((int)Sfx.Land, .9f); if (cut > 30) { int pts = Mathf.RoundToInt(cut); AddScore(pts); Hud.PopHud(cut > 75 ? "HUGE SHORTCUT!" : "SHORTCUT!", 206, 300, cut > 75 ? 34 : 30, Gfx.Hex("#ffe14a"), Gfx.Hex("#0b3a6b"), 1.2f); Hud.PopHud("+" + pts, 206, 336, 24, Color.white, Gfx.Hex("#0b3a6b"), 1.1f); } }
        }
        void Sink(ref Racer r, int i)
        {
            Splash(r.p, i == 0 ? 1.8f : 1); r.st = St.Sunk; r.airT = 0; if (i != 0) return; Snd.Play((int)Sfx.Splash); Rig.Shake(.6f); place = RACERS; if (preview) { ended = true; endT = 0; return; } Hud.PopHud("SPLASH!", 206, 300, 44, Color.white, Gfx.Hex("#0b3a6b"), 1.5f); Snd.Play((int)Sfx.Over, .7f); Snd.Duck(.3f, .8f, .6f); EndRun();
        }

        void Bumps(float dt)
        {
            for (int i = 0; i < RACERS; i++) for (int j = i + 1; j < RACERS; j++)
            {
                ref var a = ref rs[i]; ref var b = ref rs[j]; if (a.st != St.Slide || b.st != St.Slide) continue; float ds = b.s - a.s, da = (b.a - a.a) * RAD; if (Mathf.Abs(ds) > 1.75f || Mathf.Abs(da) > 1.55f) continue; float gap = Mathf.Sqrt(ds * ds + da * da); if (gap > 1.7f) continue;
                float side = da >= 0 ? 1 : -1; float push = (1.7f - gap); b.a += side * push * .2f; a.a -= side * push * .2f; if (a.stun > 0 && b.stun > 0) continue; a.stun = b.stun = .55f; float dv = Mathf.Abs(a.v - b.v) + Mathf.Abs(a.va - b.va) * RAD * .6f; float k = Mathf.Clamp(1.6f + dv * .34f, 1.6f, 5.2f); bool front = ds > 0;
                if (i == 0)
                {
                    // Hit from behind or from the side with speed: the other one goes.
                    bool strong = front && a.v > b.v + 1.0f || Mathf.Abs(a.va) > 1.6f || a.boost > 0; b.va += side * k * (strong ? 1.75f : .8f); a.va -= side * k * .3f; Snd.Play((int)Sfx.Bump, .7f, 1 + rng.R(-.1f, .15f)); Fx.Burst((a.p + b.p) / 2 + Vector3.up * .8f, 9, Color.white, 6, .22f, .45f, 3); Rig.Shake(.18f);
                    if (strong && Mathf.Abs(b.a) > .25f || a.boost > 0) { b.aim = 9; b.aimT = .8f; cutSide[j] = (int)side; b.va = side * 5.6f; AddScore(50); Hud.PopWorld("BUMP!", b.p + Vector3.up * 2.4f, .5f, Gfx.Hex("#ffe14a"), Gfx.Hex("#0b3a6b"), .8f); a.v += 2; }
                }
                else { a.va -= side * k * .5f; b.va += side * k * .5f; }
            }
        }

        void Splash(Vector3 p, float k) { for (int i = 0; i < 26 * k; i++) { var d = Random.insideUnitCircle; Fx.Add(new Fx.P { pos = p + Vector3.up * .3f, vel = new Vector3(d.x * 6, Random.Range(3f, 9f), d.y * 6) * Mathf.Sqrt(k), grav = 16, drag = .6f, life = Random.Range(.5f, 1f), s0 = Random.Range(.10f, .26f) * Mathf.Sqrt(k), s1 = .04f, col = Color.Lerp(Color.white, Gfx.Hex("#9defff"), Random.value), kind = 4, add = 0, floor = -99 }); } Fx.Add(new Fx.P { pos = p + Vector3.up * (.4f + .5f * k), vel = Vector3.up * 4.2f * k, life = .5f, s0 = .8f * k, s1 = 2.8f * k, col = Color.white.A(.5f), kind = 7, add = 0, floor = -99 }); if (k > .9f) Snd.Play((int)Sfx.Splash, .6f, 1.1f); }
        void Spray(in Racer r, bool me, float dt)
        {
            float rate = (me ? 42 : 12) * Mathf.Clamp01(r.v / 18) + (r.boost > 0 ? 40 : 0); if (Random.value > rate * dt) return; var rt = Vector3.Cross(r.q * Vector3.up, r.fwd); float sd = Random.value < .5f ? -1 : 1; var up = r.q * Vector3.up;
            for (int i = 0; i < (me ? 2 : 1); i++) Fx.Add(new Fx.P { pos = r.p + rt * sd * .75f - r.fwd * .5f + up * .15f, vel = r.fwd * r.v * .55f + rt * sd * Random.Range(1f, 3.6f) + up * Random.Range(1.5f, 4.5f), grav = 13, drag = .5f, life = Random.Range(.3f, .6f), s0 = Random.Range(.08f, .2f), s1 = .02f, col = Color.Lerp(Color.white, Gfx.Hex("#b8f4ff"), Random.value), kind = 4, add = 0, floor = -99 });
            if (r.boost > 0 && me) Fx.Add(new Fx.P { pos = r.p + up * Random.Range(.2f, 1.8f) + rt * Random.Range(-1.4f, 1.4f), vel = -r.fwd * 4, life = .3f, s0 = .05f, s1 = .02f, stretch = .5f, col = Gfx.Hex("#fff6c0"), kind = 0, add = 1, floor = -99 });
        }

        void Cam(float dt)
        {
            ref var me = ref rs[0]; Vector3 want, look; float f = 46 + Mathf.Clamp(me.v - 18, 0, 14) * .8f;
            if (me.st == St.Slide) { At(me.s - 7.8f, out var c, out _, out _, out var u); At(me.s + 7, out var c2, out _, out _, out _); var lat = me.p - (Mid(me.s)); want = c + Vector3.up * 5.5f + lat * .5f; look = c2 + Vector3.up * .9f + lat * .3f; }
            else if (me.st == St.Air || me.st == St.Final) { want = me.p - me.fwd * 8.6f + Vector3.up * 4.8f; look = me.p + me.fwd * 6 + Vector3.up * (-2.2f); f = 53; }
            else if (me.st == St.Done) { want = me.p + new Vector3(2.6f, 3.2f, 8.5f); look = me.p + new Vector3(0, 2.6f, -2); f = 50; } else { want = me.p + new Vector3(0, 3.4f, -7.5f); look = me.p + Vector3.up * 1.6f; f = 44; }
            camPos = Vector3.Lerp(camPos, want, Ease.K(me.st == St.Slide ? 9 : 5.5f, dt)); camAt = Vector3.Lerp(camAt, look, Ease.K(me.st == St.Slide ? 11 : 7, dt)); if (camPos.y < 1.4f) camPos.y = 1.4f; fov = Mathf.Lerp(fov, f, Ease.K(4, dt)); Rig.hfov = fov; Rig.Look(camPos, camAt, Vector3.up);
        }
        Vector3 Mid(float s) { At(s, out var c, out _, out _, out _); return c; }

        // ------------------------------------------------------------------ the picture
        protected override void Draw()
        {
            Gfx.Sun(new Vector3(-.45f, -1, .5f), Gfx.Hex("#fff2d6"), .82f, .85f); Shader.SetGlobalFloat("_T", T); var cp = cam.transform.position; var fw = cam.transform.forward;
            Gfx.One(sky, Matrix4x4.identity, art.sky, false, false); Gfx.One(seaMesh, Matrix4x4.Translate(new Vector3(Mathf.Round(cp.x / 4) * 4, SEA - .3f, Mathf.Round(cp.z / 4) * 4)), sea, false); Gfx.One(trackMesh, Matrix4x4.identity, art.extra);
            bool Seen(Vector3 p, float r) => Vector3.Dot(p - cp, fw) > -r && (p - cp).sqrMagnitude < 210 * 210;
            foreach (var p in pillars) if (Seen(p.p, 8)) Gfx.Mesh("pillar", new Vector3(p.p.x, -4, p.p.z), Quaternion.identity, new Vector3(.95f, p.h, .95f), Color.Lerp(Color.white, pal[0], .25f));
            foreach (var i in isles) { if (!Seen(i.p, 14)) continue; var q = Quaternion.Euler(0, i.r, 0); Gfx.Mesh("isle", i.p, q, i.s); Gfx.Mesh("palm", i.p + q * new Vector3(-.5f, .8f, .2f) * i.s, q, i.s * .95f); if (i.k > 0) Gfx.Mesh("palm", i.p + q * new Vector3(.5f, .62f, .9f) * i.s, q * Quaternion.Euler(0, 130, 0), i.s * .7f); if (i.k == 2) Gfx.Mesh("parasol", i.p + q * new Vector3(2.0f, .35f, .9f) * i.s, q, i.s * .5f); }
            foreach (var s in arches) { At(s, out var c, out var f, out _, out var u); if (Seen(c, 6)) Gfx.Mesh("arch", c + u * 2.1f, Quaternion.LookRotation(f, u) * Quaternion.Euler(0, 0, T * 20), new Vector3(4.6f, 4.6f, 3.4f), Color.HSVToRGB(Mathf.Repeat(s * .013f, 1), .45f, 1)); }
            foreach (var it in items) { var p = On(it.s, it.a, out var f, out var up); if (!Seen(p, 4)) continue; if (it.kind == 0) { for (int k = 0; k < 2; k++) { float g = Mathf.Repeat(T * 2.4f - k * .3f, 1); Gfx.Mesh("pad", p + up * .1f + f * (k * 1.05f - .5f), Quaternion.LookRotation(f, up), Vector3.one * .95f, Gfx.Hex("#ffd21f"), new Vector4(0, (1 - g) * 1.6f, 0, 0), false); } } else { float b = it.t > 0 ? 1 + .25f * Mathf.Sin(it.t * 30) * it.t : 1; Gfx.Mesh("ball", p + up * .78f, Quaternion.LookRotation(f, up) * Quaternion.Euler(T * 150, 0, 20), Vector3.one * b, Color.white); } }
            for (int i = 0; i < 9; i++) { var p = new Vector3(Mathf.Sin(i * 2.4f) * 120, 34 + i * 7 % 40, i * 62 - 50); Gfx.Mesh("cloud", p + C[0] * .0f + Vector3.up * 8, Quaternion.Euler(0, i * 50, 0), Vector3.one * (6 + i % 3 * 3), Color.white, new Vector4(0, .25f, 0, 0), false); }
            // the lagoon with its zones
            var end = C[n - 1]; for (int k = 1; k <= 10; k++) { float z = end.z + (k - 1) * 7; var col = Color.HSVToRGB(.12f + k * .083f, .62f, 1); for (int x = -7; x <= 7; x++) Gfx.Mesh("buoy", new Vector3(end.x + x * 1.5f, .1f + .12f * Mathf.Sin(T * 2 + x + k), z), Quaternion.identity, Vector3.one * (Mathf.Abs(x) == 7 ? 1.5f : .75f), x % 2 == 0 ? col : Color.white); if (Seen(new Vector3(end.x, 0, z), 1) && (end - cp).magnitude < 90) { Hud.On("x" + k, new Vector3(end.x, .4f, z + 3.4f), Vector3.right, Vector3.forward, 2.6f, col, Gfx.Hex("#0b3a6b").A(.55f)); } }

            for (int i = 0; i < RACERS; i++)
            {
                var r = rs[i]; if (!Seen(r.p, 3)) continue; float bob = r.st == St.Slide ? Mathf.Sin(T * 17 + i * 2) * .035f : 0; var p = r.p + r.q * new Vector3(0, .02f + bob, 0); var q = r.q * Quaternion.Euler(0, 0, -r.tilt * .35f); float k = 1.08f; var skin = Gfx.Hex(skins[r.kind]); var sq = new Vector3(1 + bob, 1 - bob * 2, 1) * k;
                Gfx.Mesh("ring", p, q, sq * 1.05f, r.ring); Gfx.Mesh(beasts[r.kind], p + q * Vector3.up * .06f, q, sq, Color.white);
                for (int s = -1; s <= 1; s += 2) { float up = r.arms; float wave = Mathf.Sin(T * 16 + s + i) * 16 * up; Gfx.Mesh("arm", p + q * (new Vector3(s * .4f, 1.0f, .04f) * k), q * Quaternion.Euler(Mathf.Lerp(28, -8, up), 0, -s * (Mathf.Lerp(118, 28, up) + wave)), Vector3.one * k, skin); }
                if (i == 0) { Fx.Flat(r.p + r.q * Vector3.up * .12f, r.q * Vector3.up, 1.9f, Gfx.Hex("#fff6b0").A(.28f), 2); if (place == 1 && r.st != St.Sunk) Gfx.Mesh("crown", p + q * new Vector3(0, 1.88f * k, .04f), q * Quaternion.Euler(-8, T * 40, 0), Vector3.one * 1.25f, Color.white); }
                if (r.st == St.Air || r.st == St.Final) { float h = Mathf.Max(0, r.p.y); Fx.Flat(new Vector3(r.p.x, .1f, r.p.z), Vector3.up, 1.4f + h * .03f, new Color(0, .1f, .25f, .35f), 0, 0); }
            }
            if (!preview) DrawHud();
        }
        static string Ord(int p) => p + (p == 1 ? "st" : p == 2 ? "nd" : p == 3 ? "rd" : "th");
        void DrawHud()
        {
            float y = Hud.Top + 18; var ink = Gfx.Hex("#0b3a6b"); ref var me = ref rs[0]; float k = Mathf.Clamp01(me.s / length); Hud.Box(206, y, 250, 12, 6, ink.A(.5f), ink.A(.25f)); Hud.Box(81 + Mathf.Max(12, 250 * k) / 2, y, Mathf.Max(12, 250 * k), 8, 4, Gfx.Hex("#ffe14a"), Color.clear);
            for (int i = 1; i < RACERS; i++) if (rs[i].st != St.Sunk) Hud.Box(81 + 250 * Mathf.Clamp01(rs[i].s / length), y, 8, 8, 4, Gfx.Hex(skins[rs[i].kind]), ink.A(.8f)); Hud.Box(81 + 250 * k, y, 16, 16, 8, Gfx.Hex("#ff5d73"), Color.white);
            if (me.st == St.Slide || me.st == St.Air) { float s = 40 + 26 * Mathf.Exp(-placeT * 7); Hud.Text(Ord(place), 18, y + 48, s, place == 1 ? Gfx.Hex("#ffe14a") : Color.white, ink, 0); }
            if (raceT < 3.4f && race == 0 && !finger.held) Hud.Text("DRAG LEFT OR RIGHT", 206, Hud.H * .8f, 24, Color.white, ink); else if (race == 0 && raceT > 5 && raceT < 11 && me.st == St.Slide) { Hud.Text("GO OVER THE EDGE TO FLY", 206, Hud.H * .82f, 20, Gfx.Hex("#ffe14a"), ink); }
        }
    }
}
