using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A serpent of light on a little night planet. It eats sparks and grows; crossing its own body is not the end but the
    /// trick: a closed loop gathers all that is inside and wakes the ground. Dark things hunt the head; a loop catches them too.
    /// </summary>
    public sealed class Glowcoil : Game
    {
        const float R = 7.6f, STEP = .1f, BODY = .36f;
        enum Sfx { Eat = 1, Loop, Gather, Hit, Dash, Bloom, Over, Grow }

        struct Lumen { public Vector3 p, v; public float phase, born, pull; public int kind; public Vector3 from; }
        struct Foe { public Vector3 p, f; public float speed, t, born, caught; public int kind, state; public float phase; }
        struct Plant { public Vector3 p; public Quaternion q; public int kind, vert; public float size, grow, v; }

        Vector3 head, dir, camUp, camP; float hop, hopV, len, lenTo, hurt, near, blink, chew, look; int hearts, world, combo; float comboT, progress, wave = -1; Vector3 waveAt; bool boom;
        readonly List<Vector3> path = new(); int pathBase, fresh; float pathCarry;
        readonly List<Lumen> lumens = new(); readonly List<Foe> foes = new(); Plant[] plants;
        readonly List<(Vector3 p, float t, int kind, int n)> gathers = new(); float spawnFoe, spawnLumen; int gatherN; float gatherMul;
        Tube tube; Mesh planet; Vector3[] vert; float[] glow, glowTo, delay; Color32[] vcol; Mesh skyMesh; bool dirty; float steer;
        Vector2 stick; Vector3 want; float botSide = 1, pulseT = 9; Vector3 pulseAt; Color pulseCol; float shownScore;

        struct Look { public string na, nb, da, db, edge, top, mid, low, sky, gnd, rim, sun, bodyA, bodyB; }
        static readonly Look[] looks =
        {
            new Look { na = "#1b1f58", nb = "#2a2f7a", da = "#0c9e86", db = "#35d6a0", edge = "#59ffd0", top = "#0a0a2e", mid = "#3b1d78", low = "#0d3a5c", sky = "#5a62d8", gnd = "#2a1a5e", rim = "#8f7bff", sun = "#cfd6ff", bodyA = "#19d9c4", bodyB = "#8a5bff" },
            new Look { na = "#3a1650", nb = "#54206b", da = "#d2467f", db = "#ff9a6b", edge = "#ffd27a", top = "#1a0730", mid = "#7a1f6b", low = "#f0705a", sky = "#c060c8", gnd = "#4a1550", rim = "#ff9ad0", sun = "#ffd9c2", bodyA = "#ffb23d", bodyB = "#ff4f9a" },
            new Look { na = "#0f3550", nb = "#164c66", da = "#2f7fe0", db = "#62d8ff", edge = "#c8f6ff", top = "#031a33", mid = "#0f5a86", low = "#1f9c9a", sky = "#4aa0e0", gnd = "#0d3352", rim = "#a8f0ff", sun = "#e2f6ff", bodyA = "#7dffcf", bodyB = "#3d8bff" },
            new Look { na = "#33331c", nb = "#4a4a26", da = "#7fae2a", db = "#e2dc4a", edge = "#fff08a", top = "#121a10", mid = "#3f6a2f", low = "#d9a13d", sky = "#8fbf6a", gnd = "#3a3a1a", rim = "#e8ff9a", sun = "#fff2c8", bodyA = "#ff8a3d", bodyB = "#ffe14a" },
        };
        Look L => looks[world % looks.Length];
        static readonly string[] plantMesh = { "flower", "fern", "shroom", "crystal" };

        protected override void DefineSounds(Synth s)
        {
            s.Sfx((int)Sfx.Eat, .3f, t => Synth.Bell(t, 880, 2.76f, 1.2f, .11f) * .6f);
            s.Sfx((int)Sfx.Loop, .9f, t => (Synth.Bell(t, 523, 2, 2, .35f) + Synth.Bell(t - .06f, 784, 2, 2, .35f) + Synth.Bell(t - .12f, 1047, 2, 2, .4f)) * .33f + Synth.Slide(t, 180, 900, 7) * Synth.Env(t, .05f, .12f) * .25f);
            s.Sfx((int)Sfx.Gather, .35f, t => (Synth.Bell(t, 660, 3.5f, 1.4f, .14f) + .4f * Synth.Sin(t, 1320) * Synth.Env(t, .002f, .05f)) * .5f);
            s.Sfx((int)Sfx.Hit, .6f, t => Mathf.Clamp(Synth.Slide(t, 320, 48, 14) * Mathf.Exp(-t * 7) * 1.3f + Synth.Noise() * Mathf.Exp(-t * 18) * .5f, -1, 1));
            s.Sfx((int)Sfx.Dash, .5f, t => Synth.Noise() * Synth.Env(t, .12f, .1f) * .3f + Synth.Slide(t, 200, 720, 5) * Synth.Env(t, .1f, .09f) * .35f);
            s.Sfx((int)Sfx.Bloom, 2.2f, t => { float o = 0; int[] n = { 60, 64, 67, 72, 76, 79, 84 }; for (int i = 0; i < 7; i++) o += Synth.Bell(t - i * .085f, Synth.Hz(n[i]), 2, 1.6f, .7f) * .2f; return o; });
            s.Sfx((int)Sfx.Over, 1.3f, t => (Synth.Slide(t, 440, 110, 2.6f) + .4f * Synth.Slide(t, 446, 108, 2.6f)) * Mathf.Exp(-t * 2.4f) * .5f);
            s.Sfx((int)Sfx.Grow, .25f, t => Synth.Slide(t, 260, 620, 18) * Synth.Env(t, .01f, .06f) * .4f);
            // Slow, wide and curious: A minor to F and back up, glass over a soft pulse.
            var m = new Song { bpm = 96, bars = 8, gain = .6f }; int[][] ch = { new[] { 57, 60, 64, 71 }, new[] { 53, 57, 60, 67 }, new[] { 48, 55, 60, 64 }, new[] { 55, 59, 62, 69 } }; int[] arp = { 0, 2, 1, 3, 2, 1, 3, 2 };
            for (int b = 0; b < 8; b++)
            {
                var c = ch[b / 2 % 4]; if (b % 2 == 0) foreach (var n in c) m.Add(Song.Pad, b * 4, 7.6f, n, .11f, .9f);
                for (int i = 0; i < 8; i++) m.Add(Song.Glass, b * 4 + i * .5f, .4f, c[arp[(i + b) % 8]] + 12 + (i % 3 == 2 ? 12 : 0), .10f + (i % 4 == 0 ? .05f : 0), .6f);
                m.Add(Song.Bass, b * 4, 1.4f, c[0] - 12, .4f); m.Add(Song.Bass, b * 4 + 2.5f, 1, c[0] - 12, .3f);
                for (int i = 0; i < 4; i++) { m.Add(Song.Kick, b * 4 + i, .2f, 40, i % 2 == 0 ? .5f : .28f); m.Add(Song.Shaker, b * 4 + i + .5f, .1f, 60, .22f); m.Add(Song.Shaker, b * 4 + i + .75f, .1f, 60, .1f); } m.Add(Song.Snap, b * 4 + 1, .1f, 60, .16f); m.Add(Song.Snap, b * 4 + 3, .1f, 60, .2f);
            }
            s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ the world
        protected override void Build()
        {
            tube = new Tube(14, 260); skyMesh = Shapes.Sphere(24, 16); Shapes.Ico(5, out vert, out var tris); planet = new Mesh { name = "planet", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            int n = vert.Length; glow = new float[n]; glowTo = new float[n]; delay = new float[n]; vcol = new Color32[n]; var pos = new Vector3[n]; for (int i = 0; i < n; i++) pos[i] = vert[i] * R;
            planet.vertices = pos; planet.normals = vert; planet.triangles = tris; planet.MarkDynamic(); planet.colors32 = vcol; planet.bounds = new Bounds(Vector3.zero, Vector3.one * R * 3);
            var r = new Rng(11); var list = new List<Plant>(); const int COUNT = 620;
            for (int i = 0; i < COUNT; i++)
            {
                float y = 1 - (i + .5f) / COUNT * 2, a = i * 2.39996f, s = Mathf.Sqrt(1 - y * y); var p = (new Vector3(Mathf.Cos(a) * s, y, Mathf.Sin(a) * s) + r.Dir() * .045f).normalized;
                int best = 0; float bd = -1; for (int k = 0; k < n; k++) { float d = Vector3.Dot(vert[k], p); if (d > bd) { bd = d; best = k; } }
                float pick = r.F(); list.Add(new Plant { p = p, q = Quaternion.FromToRotation(Vector3.up, p) * Quaternion.Euler(r.R(-9, 9), r.R(0, 360), r.R(-9, 9)), kind = pick < .42f ? 0 : pick < .74f ? 1 : pick < .92f ? 2 : 3, vert = best, size = r.R(.55f, 1.15f) * (pick >= .74f && pick < .92f ? .72f : 1) });
            }
            plants = list.ToArray();
        }

        protected override void Begin()
        {
            head = Vector3.up; dir = Vector3.forward; camUp = Vector3.forward; camP = head; hop = hopV = 0; len = 3; lenTo = 11f; hurt = 0; hearts = 3; botRing = false; botWait = 0; world = 0; combo = 0; comboT = 0; progress = 0; wave = -1; blink = 2; chew = 0; stick = Vector2.zero; want = dir; shownScore = 0;
            path.Clear(); pathBase = 0; fresh = 0; pathCarry = 0; lumens.Clear(); foes.Clear(); gathers.Clear(); spawnFoe = 5; spawnLumen = 0; pulseT = 9;
            for (int i = 0; i < glow.Length; i++) { glow[i] = glowTo[i] = 0; delay[i] = 0; } for (int i = 0; i < plants.Length; i++) { plants[i].grow = 0; plants[i].v = 0; } dirty = true;
            var back = Quaternion.AngleAxis(-1, Vector3.right); var p = head; var pts = new List<Vector3>(); for (int i = 0; i < 34; i++) { p = Quaternion.AngleAxis(-STEP / R * Mathf.Rad2Deg, Vector3.right) * p; pts.Add(p); } pts.Reverse(); path.AddRange(pts);
            for (int i = 0; i < 5; i++) Swarm(i == 0 ? Around(head, dir, 3.6f, .35f) : Around(head, dir, rng.R(4.5f, 11), rng.R(-3.1f, 3.1f)), rng.I(3) + 5);
            Palette();
        }
        void Palette()
        {
            var l = L; var m = art.extra; m.SetColor("_NightA", Gfx.Hex(l.na)); m.SetColor("_NightB", Gfx.Hex(l.nb)); m.SetColor("_DayA", Gfx.Hex(l.da)); m.SetColor("_DayB", Gfx.Hex(l.db)); m.SetColor("_EdgeCol", Gfx.Hex(l.edge));
            art.sky.SetColor("_Top", Gfx.Hex(l.top)); art.sky.SetColor("_Mid", Gfx.Hex(l.mid)); art.sky.SetColor("_Low", Gfx.Hex(l.low));
            Gfx.World(Gfx.Hex(l.sky).Mul(.62f), Gfx.Hex(l.gnd).Mul(.7f), Gfx.Hex(l.rim).Mul(.75f), Gfx.Hex(l.gnd).Mul(.35f), Gfx.Hex(l.mid), Gfx.Hex(l.mid), 13, 75);
        }

        static Vector3 Move(Vector3 p, ref Vector3 f, float d) { float a = d / R; var q = p * Mathf.Cos(a) + f * Mathf.Sin(a); f = (f * Mathf.Cos(a) - p * Mathf.Sin(a)).normalized; return q.normalized; }
        static Vector3 Tan(Vector3 p, Vector3 v) { v -= p * Vector3.Dot(p, v); return v.sqrMagnitude < 1e-9f ? Vector3.Cross(p, Mathf.Abs(p.y) < .9f ? Vector3.up : Vector3.right).normalized : v.normalized; }
        static float Arc(Vector3 a, Vector3 b) => Mathf.Acos(Mathf.Clamp(Vector3.Dot(a, b), -1, 1)) * R;
        static Vector3 Around(Vector3 p, Vector3 f, float dist, float ang) { f = Quaternion.AngleAxis(ang * Mathf.Rad2Deg, p) * f; return Move(p, ref f, dist); }

        void Swarm(Vector3 at, int n)
        {
            int gold = rng.Chance(.16f) ? 1 : 0;
            for (int i = 0; i < n; i++) { var f = Tan(at, rng.Dir()); var g = f; lumens.Add(new Lumen { p = Move(at, ref f, rng.R(.1f, 1.15f)), v = g, phase = rng.R(0, 6), born = T + i * .05f, kind = i == 0 ? gold : 0 }); }
        }
        void SpawnFoe()
        {
            float hard = T; int kind = hard > 38 && rng.Chance(.34f) ? 1 : 0; var p = Around(head, dir, rng.R(8, 12.5f), rng.R(-2.4f, 2.4f)); var f = Tan(p, head - p);
            foes.Add(new Foe { p = p, f = f, kind = kind, speed = kind == 0 ? Mathf.Min(1.5f + hard * .012f, 3.1f) * rng.R(.85f, 1.15f) : 1.7f, born = T, phase = rng.R(0, 6), t = rng.R(1.5f, 3) });
        }

        // ------------------------------------------------------------------ the run
        protected override void Step(float dt)
        {
            if (dt <= 0) return;
            float sp = Mathf.Min(4.9f + T * .008f, 6.1f) * (Over ? Mathf.Max(0, 1 - (T - overT) * 1.6f) : 1);
            // Steering: the finger's pull, seen from the camera, is where the serpent turns to.
            Vector3 r = Vector3.Cross(head, camUp).normalized, u = Vector3.Cross(r, head).normalized;
            if (Bot) want = BotWant(dt);
            else if (finger.held)
            {
                if (finger.down) stick = Vector2.zero; stick += finger.delta; if (stick.magnitude > 46) stick = stick.normalized * 46; if (stick.magnitude > 7) want = r * stick.x + u * stick.y;
            }
            else want = dir;
            want = Tan(head, want); float ang = Vector3.SignedAngle(dir, want, head), turn = Mathf.Clamp(ang * 11, -270, 270) * dt; if (Mathf.Abs(turn) > Mathf.Abs(ang)) turn = ang; if (!Over) dir = Tan(head, Quaternion.AngleAxis(turn, head) * dir); steer = Mathf.Lerp(steer, Mathf.Clamp(ang / 60, -1, 1), Ease.K(9, dt));
            float go = sp * dt; pathCarry += go;
            while (pathCarry >= STEP) { pathCarry -= STEP; head = Move(head, ref dir, STEP); path.Add(head); if (!Over) Paint(head, .8f, .8f, 0); }
            len = Mathf.MoveTowards(len, Over ? 0.5f : lenTo, dt * (Over ? 14 : 7)); int keep = Mathf.CeilToInt(len / STEP) + 4; if (path.Count > keep + 60) { int cut = path.Count - keep; path.RemoveRange(0, cut); pathBase += cut; }
            hopV += (-hop * 160 - hopV * 13) * dt; hop += hopV * dt; hurt -= dt; chew = Mathf.Max(0, chew - dt * 5); comboT -= dt; if (comboT < 0) combo = 0; if ((blink -= dt) < -.13f) blink = rng.R(1.5f, 4);
            // The camera floats along without turning: up on the glass is always up for the thumb.
            var ahead = (head * R + dir * 1.5f).normalized; var np = Vector3.Slerp(camP, ahead, Ease.K(4.5f, dt)); camUp = Tan(np, Quaternion.FromToRotation(camP, np) * camUp); camP = np;
            if (!Over) { Loops(); Eat(dt); Foes(dt); }
            Gathering(dt); Grow(dt); pulseT += dt;
            if (!Over)
            {
                if ((spawnLumen -= dt) <= 0) { spawnLumen = .5f; if (lumens.Count < 34) Swarm(Around(head, dir, rng.R(6, 12), rng.R(-2.6f, 2.6f)), 5 + rng.I(4)); }
                int most = Mathf.Min(2 + (int)(T / 13), 9); if ((spawnFoe -= dt) <= 0) { spawnFoe = Mathf.Max(1.2f, 3.6f - T * .02f); if (foes.Count < most) SpawnFoe(); }
            }
            SetCamera();
        }
        float overT;

        void SetCamera()
        {
            float back = 4.7f, up = 8.9f + Mathf.Clamp(lenTo - 11, 0, 30) * .07f; var c = camP * (R + up) - camUp * back; var to = camP * R + camUp * (1.0f + .4f * Mathf.InverseLerp(560, 900, Hud.H));
            Rig.hfov = 41; Rig.Look(c, to, camUp);
        }

        Vector3 botC; float botTurn, botWait; bool botRing;
        Vector3 BotWant(float dt)
        {
            // The demo player: goes to the best swarm, draws a ring round it, and gives the dark ones room unless they are inside the ring.
            float ring = Mathf.Clamp((lenTo - 1.4f) / 6.283f, 1.3f, 2.5f); botWait -= dt; Vector3 w;
            if (!botRing)
            {
                float score = -99; Vector3 best = Move(head, ref dir, 0);
                for (int i = 0; i < lumens.Count; i++)
                {
                    if (lumens[i].pull > 0) continue; var p = lumens[i].p; float d = Arc(head, p); if (d > 11) continue; int near = 0; var c = Vector3.zero; for (int k = 0; k < lumens.Count; k++) if (Arc(p, lumens[k].p) < ring) { near++; c += lumens[k].p; }
                    float s = near * 1.2f - d * .6f + Vector3.Dot(dir, Tan(head, p - head)) * 1.6f; foreach (var f in foes) if (Arc(f.p, p) < 1.2f) s += .8f; if (s > score) { score = s; best = c.normalized; }
                }
                botC = score > -90 ? best : (head + dir * .5f).normalized; var to = Tan(head, botC - head); float dist = Arc(head, botC); float off = Mathf.Asin(Mathf.Clamp(ring / Mathf.Max(dist, ring), 0, 1)) * Mathf.Rad2Deg; float side = Vector3.Dot(Vector3.Cross(dir, to), head) > 0 ? 1 : -1; botSide = side;
                w = Quaternion.AngleAxis(-side * off, head) * to; if (dist < ring * 1.12f && botWait < 0) { botRing = true; botTurn = 0; }
            }
            else
            {
                var to = Tan(head, botC - head); float dist = Arc(head, botC); var side = Vector3.Cross(head, to) * -botSide; w = side + to * Mathf.Clamp((dist - ring) * 1.8f, -1.2f, 1.2f); botTurn += 4.9f * dt; if (botTurn > ring * 6.283f * 1.2f || hopV > 3) { botRing = false; botWait = .5f; }
            }
            foreach (var f in foes) { if (f.caught > 0) continue; float d = Arc(head, f.p); if (d < 2.3f) { var away = -Tan(head, f.p - head); w += away * (2.3f - d) * 1.9f + Vector3.Cross(head, away) * (Vector3.Dot(Vector3.Cross(head, away), dir) > 0 ? .8f : -.8f); } }
            return w;
        }

        void Paint(Vector3 at, float radius, float to, float wait)
        {
            float c = Mathf.Cos(radius / R);
            for (int i = 0; i < vert.Length; i++) { float d = Vector3.Dot(vert[i], at); if (d > c && glowTo[i] < to) { float e = Mathf.Lerp(to * .45f, to, (d - c) / (1 - c) * 2.4f); if (glowTo[i] < e) { glowTo[i] = e; if (wait > 0) delay[i] = wait; } } }
        }

        void Loops()
        {
            int newest = path.Count - 1, from = Mathf.Max(0, Mathf.Max(fresh - pathBase, newest - (int)(len / STEP))); int hit = -1; float c = Mathf.Cos(.5f / R);
            for (int i = newest - (int)(3.6f / STEP); i >= from; i--) if (Vector3.Dot(path[i], head) > c) { hit = i; break; }
            if (hit < 0) return;
            // Close: flatten the loop round its middle and ask what lies inside.
            var mid = Vector3.zero; for (int i = hit; i <= newest; i++) mid += path[i]; mid.Normalize(); var x = Tan(mid, Vector3.up); var y = Vector3.Cross(mid, x); var poly = new List<Vector2>(); for (int i = hit; i <= newest; i += 2) poly.Add(Flat(path[i], mid, x, y));
            fresh = pathBase + newest; hopV = 5.5f; int got = 0; float far = 0;
            var at = path[newest];
            for (int i = 0; i < vert.Length; i++) { if (Vector3.Dot(vert[i], mid) < .25f) continue; if (!In(poly, Flat(vert[i], mid, x, y))) continue; float d = Arc(vert[i], mid); far = Mathf.Max(far, d); if (glowTo[i] < 1) { glowTo[i] = 1; delay[i] = d * .07f; } }
            for (int i = 0; i < lumens.Count; i++) { var l = lumens[i]; if (l.pull > 0 || Vector3.Dot(l.p, mid) < .25f || !In(poly, Flat(l.p, mid, x, y))) continue; l.pull = .001f + got * .035f; l.from = l.p; lumens[i] = l; gathers.Add((l.p, .22f + got * .055f, l.kind, got)); got++; }
            int caught = 0; for (int i = 0; i < foes.Count; i++) { var f = foes[i]; if (f.caught > 0 || Vector3.Dot(f.p, mid) < .25f || !In(poly, Flat(f.p, mid, x, y))) continue; f.caught = .001f; foes[i] = f; caught++; gathers.Add((f.p, .3f + got * .055f, 2, got)); got++; }
            pulseT = 0; pulseAt = mid * R; pulseCol = Gfx.Hex(caught > 0 ? "#ff7ad9" : L.edge); Fx.Ring(mid * (R + .6f), pulseCol, .5f, far * 1.5f + 1, .5f);
            Snd.Play((int)Sfx.Loop, .8f, 1 + Mathf.Min(got, 10) * .02f); combo = got > 0 ? combo + 1 : 0; comboT = 7; gatherMul = Mathf.Max(1, Mathf.Min(got, 12)); gatherN = got;
            if (got >= 2) { Hud.PopWorld(caught > 0 ? "CAUGHT!" : got >= 9 ? "HUGE LOOP!" : got >= 5 ? "BIG LOOP!" : "LOOP!", mid * (R + 1.6f), .55f + Mathf.Min(got, 10) * .035f, Gfx.Hex("#fff6c9"), Gfx.Hex("#3a1670"), 1.0f, 1.3f); Rig.Shake(.12f + got * .02f); if (got > 4) Slow(.35f, 2.4f); }
        }
        static Vector2 Flat(Vector3 p, Vector3 m, Vector3 x, Vector3 y) { float d = Mathf.Max(.05f, Vector3.Dot(p, m)); return new Vector2(Vector3.Dot(p, x), Vector3.Dot(p, y)) / d; }
        static bool In(List<Vector2> q, Vector2 p) { bool o = false; for (int i = 0, j = q.Count - 1; i < q.Count; j = i++) if (q[i].y > p.y != q[j].y > p.y && p.x < (q[j].x - q[i].x) * (p.y - q[i].y) / (q[j].y - q[i].y) + q[i].x) o = !o; return o; }

        void Eat(float dt)
        {
            float c = Mathf.Cos(.72f / R), pullc = Mathf.Cos(1.5f / R);
            for (int i = lumens.Count - 1; i >= 0; i--)
            {
                var l = lumens[i]; float d = Vector3.Dot(l.p, head);
                if (l.pull <= 0)
                {
                    l.v = Tan(l.p, Quaternion.AngleAxis(Mathf.Sin(T * 1.7f + l.phase) * 90 * dt, l.p) * l.v); l.p = Move(l.p, ref l.v, .32f * dt);
                    if (d > pullc) { var f = Tan(l.p, head - l.p); l.p = Move(l.p, ref f, dt * 3.4f); }
                    if (d > c) { Score1(l.p, l.kind == 1 ? 50 : 10, l.kind); lumens.RemoveAt(i); near = .3f; chew = 1; combo++; comboT = 2; Snd.Play((int)Sfx.Eat, .5f, Snd.Step5(combo % 12) * .75f); continue; }
                    if (Arc(l.p, head) > 15) { lumens.RemoveAt(i); continue; }
                }
                lumens[i] = l;
            }
        }
        void Score1(Vector3 p, int n, int kind)
        {
            AddScore(n); lenTo = Mathf.Min(lenTo + (kind == 2 ? .6f : kind == 1 ? .5f : .16f), 46);
            Fx.Burst(p * (R + .4f), kind == 0 ? 5 : 12, Gfx.Hex(kind == 2 ? "#ff7ad9" : "#ffe27a"), 3.2f, kind == 0 ? .14f : .2f, .5f, 3); Fx.Glow(p * (R + .4f), Gfx.Hex(kind == 2 ? "#ff7ad9" : "#ffe27a").A(.5f), .8f, .3f);
        }

        void Gathering(float dt)
        {
            for (int i = gathers.Count - 1; i >= 0; i--)
            {
                var g = gathers[i]; g.t -= dt; gathers[i] = g; if (g.t > 0) continue; gathers.RemoveAt(i);
                int b = g.kind == 2 ? 60 : g.kind == 1 ? 50 : 10; int pts = Mathf.RoundToInt(b * (1 + (gatherMul - 1) * .5f)); Score1(g.p, pts, g.kind); Snd.Play((int)Sfx.Gather, .55f, Snd.Step5(g.n) * .8f, .02f); if (g.n % 2 == 0 || g.kind > 0) Hud.PopWorld("+" + pts, g.p * (R + .9f), g.kind > 0 ? .5f : .34f, Gfx.Hex(g.kind == 2 ? "#ffb3ec" : "#fff0a0"), Gfx.Hex("#2a1458"), .7f, .9f);
                for (int k = lumens.Count - 1; k >= 0; k--) if (lumens[k].pull > 0 && lumens[k].from == g.p) { lumens.RemoveAt(k); break; }
                for (int k = foes.Count - 1; k >= 0; k--) if (foes[k].caught > 0 && foes[k].p == g.p) { foes.RemoveAt(k); Fx.Burst(g.p * (R + .5f), 16, Gfx.Hex("#ff5fa8"), 5, .2f, .7f, 3); break; }
                chew = 1;
            }
            for (int i = 0; i < lumens.Count; i++) if (lumens[i].pull > 0) { var l = lumens[i]; l.pull += dt; lumens[i] = l; }
        }

        void Foes(float dt)
        {
            foes.RemoveAll(f => f.caught > 2); // a caught one leaves with its points; none may stay behind unseen
            for (int i = 0; i < foes.Count; i++)
            {
                var f = foes[i]; if (f.caught > 0) { f.caught += dt; foes[i] = f; continue; }
                float d = Arc(f.p, head); var to = Tan(f.p, head - f.p); f.t -= dt; float sp = f.speed;
                if (f.kind == 0) { f.f = Tan(f.p, Vector3.Slerp(Tan(f.p, f.f), to, Ease.K(1.6f, dt))); sp *= .75f + .35f * Mathf.Sin(T * 5 + f.phase); }
                else
                {
                    if (f.state == 0) { f.f = Tan(f.p, Vector3.Slerp(Tan(f.p, f.f), to, Ease.K(3, dt))); if (f.t < 0 && d < 7.5f) { f.state = 1; f.t = .75f; } }
                    else if (f.state == 1) { sp = -.5f; f.f = Tan(f.p, Vector3.Slerp(Tan(f.p, f.f), to, Ease.K(6, dt))); if (f.t < 0) { f.state = 2; f.t = .62f; Snd.Play((int)Sfx.Dash, .5f); } }
                    else { sp = 10.5f; if (f.t < 0) { f.state = 0; f.t = rng.R(1.8f, 3.2f); } }
                }
                for (int k = 0; k < foes.Count; k++) if (k != i) { float e = Arc(f.p, foes[k].p); if (e < 1.4f) { var a = -Tan(f.p, foes[k].p - f.p); f.p = Move(f.p, ref a, (1.4f - e) * dt * 3); } }
                f.p = Move(f.p, ref f.f, sp * dt); f.f = Tan(f.p, f.f); if (Arc(f.p, head) > 17) f.p = Around(head, dir, 11, rng.R(-2, 2)); foes[i] = f;
                if (d < .92f && hurt <= 0 && T - f.born > .6f) { Hurt(i); break; }
            }
        }
        void Hurt(int i)
        {
            hearts--; hurt = 1.6f; var at = head * (R + .5f); Fx.Burst(at, 26, Gfx.Hex("#ff4f7d"), 7, .24f, .8f, 3); Fx.Glow(at, Gfx.Hex("#ff4f7d"), 3.4f, .4f); Rig.Shake(.75f); Freeze(.09f); Slow(.3f, 1.8f); Snd.Play((int)Sfx.Hit); Snd.Duck(.4f, .92f, .1f); lenTo = Mathf.Max(10f, lenTo * .8f); combo = 0;
            for (int k = 0; k < foes.Count; k++) { var f = foes[k]; if (f.caught > 0) continue; float d = Arc(f.p, head); if (d < 6) { var a = -Tan(f.p, head - f.p); f.p = Move(f.p, ref a, (6 - d) * .8f); f.state = 0; f.t = 2; foes[k] = f; } }
            if (hearts <= 0) { overT = T; EndRun(); Snd.Play((int)Sfx.Over, .8f); Snd.Duck(.25f, .7f, .8f); for (int k = path.Count - 1; k >= 0 && k > path.Count - len / STEP; k -= 5) Fx.Burst(path[k] * (R + .4f), 3, Color.Lerp(Gfx.Hex(L.bodyA), Gfx.Hex(L.bodyB), (path.Count - k) * STEP / Mathf.Max(1, len)), 2.4f, .22f, 1.4f, 3); if (preview) { } }
            else Snd.Duck(1, 1, 1.2f);
        }

        void Grow(float dt)
        {
            float sum = 0; bool any = false;
            for (int i = 0; i < glow.Length; i++)
            {
                if (delay[i] > 0) { delay[i] -= dt; sum += Mathf.Clamp01(glow[i] * 1.6f - .5f); continue; } float g = glow[i]; if (g != glowTo[i]) { g = Mathf.MoveTowards(g, glowTo[i], dt * 2.6f); glow[i] = g; any = true; } sum += Mathf.Clamp01(g * 1.6f - .5f);
            }
            float p = Mathf.Clamp01(sum / glow.Length / .55f); progress = Mathf.Lerp(progress, p, Ease.K(5, dt)); dirty |= any;
            for (int i = 0; i < plants.Length; i++) { float to = Ease.S((glow[plants[i].vert] - .45f) / .45f); if (to == plants[i].grow && plants[i].v == 0) continue; plants[i].v += ((to - plants[i].grow) * 130 - plants[i].v * 9) * Mathf.Min(dt, .03f); plants[i].grow += plants[i].v * Mathf.Min(dt, .03f); if (Mathf.Abs(to - plants[i].grow) < .002f && Mathf.Abs(plants[i].v) < .02f) { plants[i].grow = to; plants[i].v = 0; } }
            if (wave < 0 && p >= .995f && !Over) { wave = 0; waveAt = head; Snd.Play((int)Sfx.Bloom); Slow(.3f, .8f); Hud.PopHud("WORLD IN BLOOM!", 206, 330, 30, Gfx.Hex("#fff6c9"), Gfx.Hex("#3a1670"), 2.2f, 40); AddScore(500); Rig.Shake(.5f); for (int i = 0; i < foes.Count; i++) { Fx.Burst(foes[i].p * (R + .5f), 14, Gfx.Hex("#ffb3ec"), 5, .2f, .8f); } foes.Clear(); spawnFoe = 5; hearts = Mathf.Min(3, hearts + 1); Paint(head, 99, 1, 0); for (int i = 0; i < vert.Length; i++) { glowTo[i] = 1; delay[i] = Arc(vert[i], head) * .035f; } }
            if (wave >= 0)
            {
                wave += dt; if (wave > 2.4f) { wave = -1; world++; for (int i = 0; i < glow.Length; i++) { glow[i] = glowTo[i] = 0; delay[i] = 0; } dirty = true; Palette(); pulseT = 0; pulseAt = head * R; pulseCol = Color.white; Fx.Glow(head * (R + 1), Color.white, 9, .5f); progress = 0; }
                else if (Random.value < dt * 40) { var q = Around(head, dir, Random.Range(1, 8f), Random.Range(-3f, 3f)); Fx.Burst(q * (R + .3f), 3, Color.HSVToRGB(Random.value, .5f, 1), 3, .16f, 1.1f, 5, 0, .2f, q, .6f); }
            }
        }

        // ------------------------------------------------------------------ the picture
        protected override void Draw()
        {
            var l = L; var sunDir = (-(camP * .9f) + Vector3.Cross(camP, camUp) * .55f - camUp * .35f).normalized; Gfx.Sun(sunDir, Gfx.Hex(l.sun), .62f, .85f); Color ca = Gfx.Hex(l.bodyA), cb = Gfx.Hex(l.bodyB);
            Gfx.Lamp(head * (R + 1.1f), 5.2f, Color.Lerp(ca, Color.white, .35f), hurt > 0 ? 1.2f + .8f * Mathf.Sin(T * 40) : 1.9f); if (dirty) { for (int i = 0; i < glow.Length; i++) vcol[i] = new Color32((byte)(Mathf.Clamp01(glow[i]) * 255), 0, 0, 255); planet.colors32 = vcol; dirty = false; }
            float pt = pulseT; art.extra.SetVector("_Pulse", new Vector4(pulseAt.x, pulseAt.y, pulseAt.z, pt * 7)); art.extra.SetColor("_PulseCol", pulseCol.linear * Mathf.Clamp01(1 - pt * 1.4f));
            Gfx.One(skyMesh, Matrix4x4.identity, art.sky, false, false); Gfx.One(planet, Matrix4x4.identity, art.extra, false);
            var camPos = cam.transform.position; var moonAt = camP * -2 + camUp * 25 + Vector3.Cross(camP, camUp) * 9; Gfx.Mesh("moon", moonAt, Quaternion.LookRotation(camUp, camP) * Quaternion.Euler(20, 30, 0), Vector3.one * 3.1f, Color.white, default, false);

            foreach (var p in plants)
            {
                float d = Vector3.Dot(p.p, camP); if (d < .28f) continue; float sway = Mathf.Sin(T * 1.6f + p.p.x * 9) * 3; float push = Mathf.Clamp01(1 - Arc(p.p, head) / 1.1f); var q = p.q * Quaternion.Euler(sway, 0, sway); if (push > 0) q = Quaternion.AngleAxis(push * 55, Vector3.Cross(p.p, Tan(p.p, p.p - head))) * q;
                float g = p.grow; if (g > .03f) Gfx.Mesh(plantMesh[p.kind], p.p * R, q, Vector3.one * (p.size * g), Color.white, new Vector4(0, .15f * push, 0, 0), p.kind != 1); else if (p.kind != 3) Gfx.Mesh("sprout", p.p * R, q, Vector3.one * p.size, Color.white, default, false); else Gfx.Mesh("rock", p.p * (R - .05f), q, Vector3.one * p.size * .6f, Color.white);
            }

            // The body, tail first.
            float bodyR = BODY + Mathf.Clamp(lenTo - 10, 0, 36) * .0035f; int newest = path.Count - 1, rings = Mathf.Min(230, Mathf.Max(3, (int)(len / STEP / 1.0f))); float gap = Mathf.Max(1, len / STEP / rings); tube.Begin(rings + 2); bool flash = hurt > 0 && Mathf.Repeat(T * 14, 1) < .5f;
            for (int i = rings; i >= 0; i--)
            {
                float k = i * gap, at = newest - k; Vector3 p = P(at), q = P(at + 1.5f), o = P(at - 1.5f); var f = (q - o).normalized; float s = k * STEP, u = s / Mathf.Max(.01f, len); float taper = Mathf.Clamp01((1 - u) * 5.5f); taper = Mathf.Sqrt(taper * (2 - taper)); float rad = bodyR * (.1f + .9f * taper) * (1 + .055f * Mathf.Sin(s * 5.2f)) * (1 + .2f * Pulse(s));
                var c = Color.Lerp(ca, cb, u); float band = Mathf.Repeat(s * .62f, 1); bool stripe = band < .26f; float glowK = stripe ? 1.15f : .14f; glowK += Pulse(s) * 1.6f; if (stripe) c = Color.Lerp(c, Color.white, .45f); if (flash) { c = Color.Lerp(c, Color.white, .7f); glowK = .8f; }
                float lift = Mathf.Clamp01(1 - s / 1.6f) * hop * .5f; var cc = c; tube.Ring(p * (R + rad * .72f + lift), f, p, rad, rad * .9f, 0, cc, .75f, glowK);
                if (i % 7 == 0) Fx.Flat(p * (R + .05f), p, bodyR * 4.6f, c.A(.15f * taper), 0);
            }
            tube.End(); if (len > .6f) Gfx.One(tube.mesh, Matrix4x4.identity, art.clay);
            // The head: eyes that look where it goes, a bite that squashes.
            float hs = bodyR * 1.32f * (Over ? Mathf.Clamp01(1 - (T - overT) * 1.2f) : 1); var hr = Quaternion.LookRotation(dir, head) * Quaternion.Euler(-hop * 26, 0, -steer * 16); var hp = head * (R + bodyR * .9f + hop * .55f) + dir * .12f; var sc = new Vector3(hs * (1 + chew * .16f), hs * (1 - chew * .12f), hs * (1 + chew * .1f));
            if (hs > .02f) { var fx = new Vector4(flash ? .6f : 0, 0, 0, 0); Gfx.Mesh("head", hp, hr, sc, flash ? Color.white : Color.Lerp(Color.white, ca, .15f), fx); float lid = blink < 0 ? .12f : 1; for (int s = -1; s <= 1; s += 2) Gfx.Mesh("eye", hp + hr * new Vector3(s * .66f * sc.x, .74f * sc.y, .86f * sc.z), hr * Quaternion.Euler(-52, s * 12 + steer * 26, 0), new Vector3(1, lid, 1) * hs, Color.white, fx); Fx.Quad(hp, 1.5f, ca.A(.3f)); }

            foreach (var m in lumens)
            {
                float b = Ease.Back((T - m.born) * 3); if (b <= 0 || Vector3.Dot(m.p, camP) < .2f) continue; var p = m.p * (R + .55f + .12f * Mathf.Sin(T * 3 + m.phase)); float s = b * (m.kind == 1 ? 1.5f : 1.05f);
                if (m.pull > 0) { float k = Mathf.Clamp01(m.pull * 3.2f); p = Vector3.Lerp(p, hp, k * k) + m.p * Mathf.Sin(k * Mathf.PI) * 1.4f; s *= 1.25f - .5f * k; }
                var col = Gfx.Hex(m.kind == 1 ? "#ff9ad8" : "#ffd84a"); Gfx.Mesh("lumen", p, Quaternion.LookRotation(Tan(m.p, m.v), m.p) * Quaternion.Euler(0, 0, Mathf.Sin(T * 22 + m.phase) * 8), Vector3.one * s, m.kind == 1 ? col : Color.white, default, false); Fx.Quad(p, s * .62f, col.A(.5f)); Fx.Flat(m.p * (R + .06f), m.p, s * .75f, col.A(.22f));
            }
            foreach (var f in foes)
            {
                if (Vector3.Dot(f.p, camP) < .1f) continue; float b = Ease.Back((T - f.born) * 1.8f), k = f.caught > 0 ? Mathf.Clamp01(1 - f.caught * 1.6f) : 1; var q = Quaternion.LookRotation(Tan(f.p, f.f), f.p); float s = .78f * b * k; float bob = Mathf.Abs(Mathf.Sin(T * 5 + f.phase)) * .16f; var p = f.p * (R + .5f + bob + (1 - k) * 1.2f); var fx = new Vector4(0, .1f, 0, 0);
                if (f.kind == 0) { var sq = new Vector3(1 + .1f * Mathf.Cos(T * 10 + f.phase), 1 - .1f * Mathf.Cos(T * 10 + f.phase), 1) * s; Gfx.Mesh("gloom", p, q * Quaternion.Euler(0, 0, Mathf.Sin(T * 5 + f.phase) * 10) * Quaternion.Euler(0, f.caught * 700, 0), sq, Color.white, fx); Gfx.Mesh("gloomeye", p, q * Quaternion.Euler(-28, 0, 0), sq, Color.white); }
                else { float w = f.state == 1 ? Mathf.Sin(T * 60) * 5 : 0; Gfx.Mesh("dart", p, q * Quaternion.Euler(0, w + f.caught * 700, 0), new Vector3(1, 1, f.state == 2 ? 1.35f : f.state == 1 ? .8f : 1) * s, Color.white, new Vector4(f.state == 1 ? .25f + .25f * Mathf.Sin(T * 40) : 0, .2f, 0, 0)); if (f.state == 1) Fx.Line(p, p + Tan(f.p, f.f) * 5, .16f, Gfx.Hex("#ff7a3d").A(.5f)); if (f.state == 2) Fx.Quad(p, 1.1f, Gfx.Hex("#ff7a3d").A(.6f)); }
                Fx.Flat(f.p * (R + .05f), f.p, 1.5f * s, Gfx.Hex("#ff2d6f").A(.32f * k)); Fx.Flat(f.p * (R + .04f), f.p, .9f * s, new Color(.02f, 0, .08f, .7f), 0, 0);
            }
            if (!preview) DrawHud();
        }
        float Pulse(float s) { float o = 0; if (chew > 0) { } float w = (T * 9) % 14; o = Mathf.Exp(-(s - w) * (s - w) * 1.6f); return o * (combo > 2 ? 1 : .35f); }
        Vector3 P(float at) { at = Mathf.Clamp(at, 0, path.Count - 1); int i = Mathf.Min((int)at, path.Count - 2); return Vector3.LerpUnclamped(path[i], path[i + 1], at - i); }

        void DrawHud()
        {
            float y = Hud.Top + 22; var ink = Gfx.Hex("#1c0f45"); Hud.Box(96, y, 148, 16, 8, ink.A(.62f), ink.A(.35f)); float w = Mathf.Max(12, 142 * progress); Hud.Box(25 + w / 2, y, w, 10, 5, Gfx.Hex(L.edge), Gfx.Hex(L.edge).A(0));
            for (int i = 0; i < 3; i++) { bool on = i < hearts; float s = on ? 15 + (hurt > 0 ? Mathf.Sin(T * 20) * 2 : 0) : 10; Hud.Box(34 + i * 23, y + 24, s, s, s / 2, on ? Gfx.Hex("#ff6fae") : ink.A(.5f), ink.A(.5f)); }
            if (finger.held && stick.magnitude > 4) { var c = finger.pos; }
            if (T < 5 && !finger.held && Score == 0) { Hud.Text("DRAG TO STEER", 206, Hud.H * .74f, 24, Color.white, ink); }
            else if (T > 5 && T < 14 && gatherN == 0 && !Over) Hud.Text("CIRCLE THE SPARKS", 206, Hud.H * .76f, 22, Gfx.Hex("#fff0a0"), ink);
        }
    }
}
