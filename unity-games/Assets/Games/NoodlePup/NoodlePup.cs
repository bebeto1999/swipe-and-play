using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A dog that is as long as its walk: one swipe and it stretches until something stops it, its own back included. Fill every
    /// tile of the garden and it springs on to the next one; get stuck and it snaps back to the start, three times in a run.
    /// </summary>
    public sealed class NoodlePup : Game
    {
        enum Sfx { Crunch = 1, Bop, Woof, Whine, Win, Over, Jump, Stretch, No }
        enum St { Play, Win, Back, Jump, Lost }
        sealed class Board { public int w, h, open, look; public bool[] wall; public Vector2Int start; public List<int> sol; public float z; public List<Prop> props = new(); public float born; public int I(int x, int y) => y * w + x; public Vector3 At(float x, float y) => new Vector3(x - (w - 1) * .5f, 0, z + y); }
        struct Prop { public string m; public Vector3 p; public float r, s; public Color c; }
        struct Theme { public string lawnA, lawnB, tileA, tileB, lit, bush, coat, sky, gnd, fog, sun; }
        static readonly Theme[] looks =
        {
            new Theme { lawnA = "#8ad86a", lawnB = "#7ccd60", tileA = "#fff0cf", tileB = "#ffe3b5", lit = "#ffb35c", bush = "#4dbb58", coat = "#c9743a", sky = "#dff2ff", gnd = "#8a9a5a", fog = "#a6e08f", sun = "#fff0cc" },
            new Theme { lawnA = "#ffb08a", lawnB = "#fca47f", tileA = "#fff3e0", tileB = "#ffe0cf", lit = "#7fd8d0", bush = "#ff6f8d", coat = "#5a4048", sky = "#ffeede", gnd = "#b0706a", fog = "#ffc0a0", sun = "#ffeccf" },
            new Theme { lawnA = "#7fd8e6", lawnB = "#70cddd", tileA = "#fff7de", tileB = "#ffecb8", lit = "#ff9ab0", bush = "#2f9fb8", coat = "#f0b860", sky = "#e4f8ff", gnd = "#4a8aa0", fog = "#9be0ea", sun = "#fff6dc" },
            new Theme { lawnA = "#bfa6f2", lawnB = "#b299ea", tileA = "#fff0fb", tileB = "#f3dcf8", lit = "#ffd05a", bush = "#e88ac0", coat = "#8a94b8", sky = "#f0e4ff", gnd = "#6a4a9a", fog = "#c9b0f0", sun = "#ffeae0" },
        };
        static readonly Vector2Int[] D = { new(0, 1), new(1, 0), new(0, -1), new(-1, 0) };
        const float BODY = .335f, FLOOR = .46f, GAP = 5;

        Board b, next, prev; St st; float stT; int level, hearts, tries, filled; bool[] done; float[] doneT; readonly List<Vector2Int> cells = new(); readonly List<int> turns = new();
        Vector3 facing, headAt; float slide, slideV; int moveDir = -1, moveTo, queued = -1; bool moving; float camZ, camD, camH, wag, blink, wave = 9, earV, earA, shake, tail, noT, botT; int botI; Tube tube; Mesh lawn; Vector2 anchor; bool anchored; Vector3 jumpA, jumpB; Quaternion headQ; float hurt; int fresh;
        readonly List<(Vector3 p, Vector3 d, float s)> line = new(); float total;

        protected override void DefineSounds(Synth s)
        {
            s.Sfx((int)Sfx.Crunch, .14f, t => Synth.Bell(t, 620, 2.4f, 1.1f, .05f) * .5f + Synth.Noise() * Mathf.Exp(-t * 90) * .22f);
            s.Sfx((int)Sfx.Bop, .25f, t => Synth.Slide(t, 260, 120, 40) * Mathf.Exp(-t * 20) * .8f + Synth.Noise() * Mathf.Exp(-t * 120) * .25f);
            s.Sfx((int)Sfx.Stretch, .3f, t => Synth.Slide(t, 190, 420, 6) * Synth.Env(t, .03f, .08f) * .4f + Synth.Noise() * Synth.Env(t, .04f, .05f) * .12f);
            float Bark(float t, float f) { if (t < 0) return 0; float e = Mathf.Min(1, t * 90) * Mathf.Exp(-t * 19), ph = f * t + 26 * (1 - Mathf.Exp(-t * 16)) / 16 * 6; float o = 0; for (int k = 1; k < 9; k++) { float form = Mathf.Exp(-Mathf.Pow((k * f - 780) / 420, 2)) + .5f * Mathf.Exp(-Mathf.Pow((k * f - 1500) / 500, 2)) + .12f; o += Mathf.Sin(6.2832f * ph * k) * form / Mathf.Sqrt(k); } return (o * .5f + Synth.Noise() * .16f) * e; }
            s.Sfx((int)Sfx.Woof, .5f, t => Mathf.Clamp(Bark(t, 250) + Bark(t - .17f, 290), -1, 1));
            s.Sfx((int)Sfx.Whine, .8f, t => { float f = 620 + 260 * Mathf.Sin(Mathf.Clamp01(t / .7f) * 3.14f); return (Synth.Sin(t, f) + .4f * Synth.Sin(t, f * 2)) * Mathf.Sin(Mathf.Clamp01(t / .75f) * 3.14f) * .28f; });
            s.Sfx((int)Sfx.Win, 1.6f, t => { int[] n = { 65, 69, 72, 77, 81, 84 }; float o = 0; for (int i = 0; i < 6; i++) o += Synth.Bell(t - i * .075f, Synth.Hz(n[i]), 2, 1.4f, .42f) * .27f; return o; });
            s.Sfx((int)Sfx.Over, 1.3f, t => { int[] n = { 65, 63, 60, 53 }; float o = 0; for (int i = 0; i < 4; i++) o += Synth.Bell(t - i * .2f, Synth.Hz(n[i]), 1, 1.6f, .3f) * .35f; return o; });
            s.Sfx((int)Sfx.Jump, .4f, t => Synth.Slide(t, 240, 860, 5) * Synth.Env(t, .02f, .12f) * .45f);
            s.Sfx((int)Sfx.No, .16f, t => Synth.Slide(t, 170, 120, 20) * Mathf.Exp(-t * 24) * .6f);
            // A walk in the sun: plucked chords off the beat, a round bass, a whistled tune.
            var m = new Song { bpm = 112, bars = 8, gain = .6f }; int[][] ch = { new[] { 53, 57, 60, 65 }, new[] { 50, 57, 62, 65 }, new[] { 58, 62, 65, 70 }, new[] { 48, 55, 60, 64 } };
            int[] mel = { 77, 0, 81, 0, 84, 81, 77, 0, 74, 0, 77, 0, 81, 0, 77, 0, 82, 0, 81, 79, 77, 0, 74, 0, 72, 0, 76, 79, 76, 0, 0, 0 };
            for (int k = 0; k < 8; k++)
            {
                var c = ch[k % 4]; m.Add(Song.Bass, k * 4, .9f, c[0] - 12, .5f); m.Add(Song.Bass, k * 4 + 2, .9f, c[0] - 5, .42f); if (k % 2 == 1) m.Add(Song.Bass, k * 4 + 3.5f, .4f, c[0] - 10, .3f);
                for (int i = 0; i < 4; i++) { foreach (var n in c) m.Add(Song.Pluck, k * 4 + i + .5f, .22f, n + 12, .085f, .2f); m.Add(Song.Shaker, k * 4 + i, .1f, 60, .13f); m.Add(Song.Shaker, k * 4 + i + .5f, .1f, 60, .22f); if (i % 2 == 1) m.Add(Song.Clap, k * 4 + i, .1f, 60, .16f); else m.Add(Song.Kick, k * 4 + i, .2f, 40, .4f); }
                for (int i = 0; i < 8; i++) { int n = mel[(k * 8 + i) % 32]; if (n > 0) m.Add(k >= 4 ? Song.Lead : Song.Marimba, k * 4 + i * .5f, .42f, n, k >= 4 ? .085f : .24f, .15f); }
            }
            s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ gardens: walked first, then built around the walk, so each one has a way through
        static readonly Vector2Int[] sizes = { new(4, 4), new(4, 5), new(5, 5), new(5, 6), new(5, 7), new(6, 7), new(6, 8), new(6, 8), new(7, 8), new(7, 9) };
        Board Make(int lv, float z)
        {
            var sz = sizes[Mathf.Min(lv, sizes.Length - 1)]; int w = sz.x, h = sz.y; Board best = null; float bestV = 1e9f; float want = Mathf.Lerp(.85f, .02f, Mathf.Clamp01(lv / 11f)); var c = new byte[w * h]; int tries = lv < 3 ? 60 : 110;
            for (int t = 0; t < tries; t++)
            {
                System.Array.Clear(c, 0, c.Length); var s = new Vector2Int(rng.I(w), rng.I(h)); var p = s; c[p.y * w + p.x] = 1; int n = 1, last = -1; var sol = new List<int>();
                while (true)
                {
                    int dir = -1, run = 0, seen = 0; for (int k = 0; k < 4; k++) { if (last >= 0 && (k == last || k == (last + 2) % 4)) continue; int r = Run(c, w, h, p, k, 0); if (r > 0 && rng.F() < 1f / ++seen) { dir = k; run = r; } }
                    if (dir < 0) break; int go = rng.Chance(.62f) ? run : 1 + rng.I(run); if (go == 1 && run > 1) go = 2; if (go < run) { var e = p + D[dir] * (go + 1); c[e.y * w + e.x] = 2; }
                    for (int i = 0; i < go; i++) { p += D[dir]; c[p.y * w + p.x] = 1; n++; } sol.Add(dir); last = dir;
                }
                float cover = n / (float)(w * h); if (cover < .55f || sol.Count < 3 + Mathf.Min(lv, 7)) continue;
                var q = new Board { w = w, h = h, open = n, wall = new bool[w * h], start = s, sol = sol }; for (int i = 0; i < c.Length; i++) q.wall[i] = c[i] != 1;
                float luck = Luck(q, 36), v = Mathf.Abs(luck - want) * 1.6f + (1 - cover) * 1.3f; if (lv > 2 && luck > .9f) v += 1; v += Mathf.Max(0, Mathf.Min(lv, 6) - (w * h - n)) * .07f; if (v < bestV) { bestV = v; best = q; }
            }
            if (best == null) return Make(Mathf.Max(0, lv - 1), z); best.z = z; best.look = lv / 2 % looks.Length; if (preview) best.look = lv % looks.Length; Dress(best); return best;
        }
        /// <summary>How many free tiles lie ahead (value of a free tile: free).</summary>
        static int Run(byte[] c, int w, int h, Vector2Int p, int dir, byte free) { int r = 0; while (true) { p += D[dir]; if (p.x < 0 || p.y < 0 || p.x >= w || p.y >= h || c[p.y * w + p.x] != free) return r; r++; } }
        /// <summary>How often blind swiping solves it: the measure of how hard a garden is.</summary>
        float Luck(Board q, int n)
        {
            int won = 0; var c = new byte[q.wall.Length]; for (int t = 0; t < n; t++)
            {
                for (int i = 0; i < c.Length; i++) c[i] = (byte)(q.wall[i] ? 2 : 0); var p = q.start; c[q.I(p.x, p.y)] = 1; int f = 1;
                while (true) { int dir = -1, run = 0, seen = 0; for (int k = 0; k < 4; k++) { int r = Run(c, q.w, q.h, p, k, 0); if (r > 0 && rng.F() < 1f / ++seen) { dir = k; run = r; } } if (dir < 0) break; for (int i = 0; i < run; i++) { p += D[dir]; c[q.I(p.x, p.y)] = 1; f++; } }
                if (f == q.open) won++;
            }
            return won / (float)n;
        }
        void Dress(Board q)
        {
            var th = looks[q.look]; var bush = Gfx.Hex(th.bush); var white = Color.white; string[] small = { "daisy", "rose", "shroom", "bush", "berry", "pebble", "daisy", "bush" };
            for (int x = -7; x < 8; x++) q.props.Add(new Prop { m = (x & 3) == 1 ? "berry" : "bush", p = new Vector3(x * .82f + rng.R(-.1f, .1f), FLOOR - .04f, q.z - .5f - GAP * .5f + rng.R(-.1f, .1f)), r = rng.R(0, 360), s = rng.R(1.35f, 1.7f), c = bush });
            for (int y = -2; y < q.h + 2; y++) for (int x = -4; x < q.w + 4; x++)
            {
                bool inside = x >= 0 && y >= 0 && x < q.w && y < q.h; if (inside && !q.wall[q.I(x, y)]) continue; float r = rng.F(); var at = q.At(x, y) + new Vector3(rng.R(-.12f, .12f), FLOOR, rng.R(-.12f, .12f));
                if (r < (inside ? .85f : .34f)) { var m = small[rng.I(small.Length)]; q.props.Add(new Prop { m = m, p = at, r = rng.R(0, 360), s = m == "bush" || m == "berry" ? rng.R(.95f, 1.2f) : rng.R(1.0f, 1.3f), c = m == "pebble" ? Gfx.Hex("#e8dccb") : m is "bush" or "berry" ? bush : white }); if (m is "daisy" or "rose" or "shroom") q.props.Add(new Prop { m = m, p = at + new Vector3(rng.R(.18f, .28f), 0, rng.R(-.25f, .2f)), r = rng.R(0, 360), s = rng.R(.65f, .85f), c = white }); }
            }
            q.props.Add(new Prop { m = "kennel", p = new Vector3(rng.Chance(.5f) ? -1.6f : 1.6f, FLOOR, q.z + q.h + .75f), r = rng.R(-24, 24), s = 1.3f, c = white }); q.props.Add(new Prop { m = "bowl", p = new Vector3(rng.R(-.6f, .6f), FLOOR, q.z - 1.5f), r = 0, s = 1.1f, c = white }); q.props.Add(new Prop { m = "ball", p = new Vector3(rng.Chance(.5f) ? -1.9f : 1.9f, FLOOR, q.z - 1.55f), r = rng.R(0, 360), s = 1.15f, c = white });
            for (int i = 0; i < 2; i++) foreach (int side in new[] { -1, 1 }) q.props.Add(new Prop { m = "tree", p = new Vector3(side * (q.w * .5f + rng.R(1.3f, 1.8f)), FLOOR, q.z + q.h * (i * .7f + .15f) + rng.R(-.6f, .6f)), r = rng.R(0, 360), s = rng.R(1.0f, 1.3f), c = bush });
        }

        protected override void Build() { tube = new Tube(16, 260); lawn = new Mesh { name = "lawn" }; lawn.vertices = new[] { new Vector3(-.5f, 0, -.5f), new Vector3(-.5f, 0, .5f), new Vector3(.5f, 0, .5f), new Vector3(.5f, 0, -.5f) }; lawn.normals = new[] { Vector3.up, Vector3.up, Vector3.up, Vector3.up }; lawn.colors = new[] { Color.white, Color.white, Color.white, Color.white }; lawn.uv = new[] { new Vector2(.2f, 0), new Vector2(.2f, 0), new Vector2(.2f, 0), new Vector2(.2f, 0) }; lawn.triangles = new[] { 0, 1, 2, 0, 2, 3 }; }

        protected override void Begin()
        {
            level = preview ? 3 : 0; hearts = 3; prev = next = null; hurt = 0; botT = .6f; b = Make(level, 0); b.born = -9; next = Make(level + 1, b.z + b.h + GAP); Enter(); camZ = Mid(b); Frame(b, out camD); headQ = Quaternion.LookRotation(facing); World(b.look, b.look, 1);
        }
        float Mid(Board q) => q.z + (q.h - 1) * .5f;
        void Enter() { st = St.Play; stT = 0; tries = 0; Reset(); }
        void Reset() { done = new bool[b.w * b.h]; doneT = new float[b.w * b.h]; for (int i = 0; i < doneT.Length; i++) doneT[i] = -9; cells.Clear(); cells.Add(b.start); done[b.I(b.start.x, b.start.y)] = true; filled = 1; moving = false; moveDir = queued = -1; facing = Vector3.back; tail = 0; botI = 0; line.Clear(); total = 0; }
        void World(int from, int to, float k)
        {
            var p = looks[from]; var q = looks[to]; Color M(string x, string y) => Color.Lerp(Gfx.Hex(x), Gfx.Hex(y), k);
            Gfx.World(M(p.sky, q.sky).Mul(.56f), M(p.gnd, q.gnd).Mul(.6f), Color.white.Mul(.42f), Gfx.Hex("#6a4a8a").Mul(.32f), M(p.fog, q.fog), M(p.fog, q.fog), 60, 160); sun = M(p.sun, q.sun);
        }
        Color sun;
        /// <summary>How far the camera must stand so that a whole garden fits between the score and the thumb.</summary>
        void Frame(Board q, out float d) { float asp = 412 / Hud.H, tw = Mathf.Tan(17 * Mathf.Deg2Rad), th = tw / Mathf.Min(asp, .72f); d = Mathf.Max((q.w + 1.15f) * .5f / tw + 1.2f, (q.h + 1.6f) * .5f * .93f / (th * .80f) + 1); }

        // ------------------------------------------------------------------ the walk
        bool Free(Vector2Int p) => p.x >= 0 && p.y >= 0 && p.x < b.w && p.y < b.h && !b.wall[b.I(p.x, p.y)] && !done[b.I(p.x, p.y)];
        int Ahead(int dir) { int r = 0; var p = cells[cells.Count - 1]; while (Free(p += D[dir])) r++; return r; }
        void Go(int dir)
        {
            if (moving) { queued = dir; return; } int n = Ahead(dir);
            if (n == 0) { if (noT <= 0 && dir != (moveDir + 2) % 4) { noT = .25f; shake = 1; facing = new Vector3(D[dir].x, 0, D[dir].y); Snd.Play((int)Sfx.No, .7f); } return; }
            moving = true; moveDir = dir; moveTo = n; slide = 0; slideV = 9; facing = new Vector3(D[dir].x, 0, D[dir].y); fresh = 0; wave = 9; Snd.Play((int)Sfx.Stretch, .5f, rng.R(.92f, 1.1f));
        }
        void Read()
        {
            if (finger.down) { anchor = finger.pos; anchored = true; }
            if (finger.held && anchored) { var d = finger.pos - anchor; if (d.magnitude > 24) { int dir = Mathf.Abs(d.x) > Mathf.Abs(d.y) ? (d.x > 0 ? 1 : 3) : (d.y > 0 ? 0 : 2); if (Mathf.Max(Mathf.Abs(d.x), Mathf.Abs(d.y)) > 1.25f * Mathf.Min(Mathf.Abs(d.x), Mathf.Abs(d.y))) { anchor = finger.pos; if (st == St.Play && (dir != lastSwipe || !moving || finger.pos == finger.start)) Go(dir); lastSwipe = dir; } } }
            if (!finger.held) lastSwipe = -1;
        }
        int lastSwipe = -1;

        protected override void Step(float dt)
        {
            stT += dt; wag += dt * (st == St.Win || st == St.Jump ? 26 : st is St.Back or St.Lost ? 0 : 11); blink -= dt; if (blink < -.12f) blink = rng.R(1.4f, 3.6f); wave += dt * 16; shake = Mathf.Max(0, shake - dt * 5); noT -= dt; hurt = Mathf.Max(0, hurt - dt);
            if (Bot) Bot_(dt); else Read();
            if (st == St.Play)
            {
                if (moving)
                {
                    slideV = Mathf.Min(slideV + 90 * dt, 21); float was = slide; slide = Mathf.Min(slide + slideV * dt, moveTo);
                    for (int k = Mathf.FloorToInt(was + .55f); k < Mathf.FloorToInt(slide + .55f) && cells.Count > 0; k++) Eat();
                    if (slide >= moveTo) Stop();
                }
                else if (queued >= 0) { int q = queued; queued = -1; Go(q); }
            }
            else if (st == St.Win)
            {
                if (stT > .75f) { float k = Mathf.Clamp01((stT - .75f) / .45f); tail = Ease.S(k) * total; if (k >= 1) Leap(); }
            }
            else if (st == St.Jump)
            {
                float k = Mathf.Clamp01(stT / .62f); World(b.look, next.look, k); if (k >= 1) { prev = b; b = next; next = Make(level + 1, b.z + b.h + GAP); Enter(); headAt = b.At(b.start.x, b.start.y); wave = 0; Snd.Play((int)Sfx.Bop); Rig.Kick(Vector3.down * 1.2f); Fx.Burst(headAt + Vector3.up * .1f, 10, Gfx.Hex("#fff3d8"), 3.5f, .16f, .5f, 7, 0, 0, Vector3.up * .3f); World(b.look, b.look, 1); }
            }
            else if (st == St.Back)
            {
                float k = Mathf.Clamp01((stT - .55f) / .5f); if (stT > .55f) { headBack = 1 - Ease.S(k); int keep = Mathf.Max(1, Mathf.CeilToInt(headBack * cells.Count)); for (int i = cells.Count - 1; i >= keep; i--) done[b.I(cells[i].x, cells[i].y)] = false; } if (k >= 1) { headBack = 1; Reset(); st = St.Play; stT = 0; botT = .5f; wave = 0; Snd.Play((int)Sfx.Bop); }
            }
            Pose(dt); Cam(dt);
        }
        float headBack = 1;

        void Eat()
        {
            var p = cells[cells.Count - 1] + D[moveDir]; if (!Free(p)) return; cells.Add(p); int i = b.I(p.x, p.y); done[i] = true; doneT[i] = T; filled++; fresh++; var at = b.At(p.x, p.y); var th = looks[b.look];
            Fx.Burst(at + Vector3.up * .3f, 4, Gfx.Hex("#ffe2a8"), 3.4f, .10f, .4f, 1, 10, 0, Vector3.up, .8f); Snd.Play((int)Sfx.Crunch, .42f, Snd.Step5(Mathf.Min(filled * 15 / Mathf.Max(8, b.open), 14)), .02f); AddScore(5);
        }
        void Stop()
        {
            moving = false; wave = 0; var h = b.At(cells[cells.Count - 1].x, cells[cells.Count - 1].y); Snd.Play((int)Sfx.Bop, .75f, rng.R(.94f, 1.08f)); Rig.Kick(facing * .9f); Fx.Burst(h + facing * .4f + Vector3.up * .25f, 6, Color.white, 2.6f, .13f, .32f, 7, 0, 0, -facing * .3f);
            if (filled == b.open) { Won(); return; } for (int k = 0; k < 4; k++) if (Ahead(k) > 0) return; Stuck();
        }
        void Won()
        {
            st = St.Win; stT = 0; queued = -1; int bonus = 50 + 10 * b.open + (tries == 0 ? 50 + 10 * level : 0); AddScore(bonus); level++; Snd.Play((int)Sfx.Win, .8f); Snd.Play((int)Sfx.Woof, .8f, rng.R(.95f, 1.1f)); string[] say = { "GOOD DOG!", "WHAT A NOODLE!", "FULL HOUSE!", "WOOF WOOF!", "SO LONG!" };
            Hud.PopHud(tries == 0 ? say[rng.I(say.Length)] : "GOOD DOG!", 206, 170, 36, Gfx.Hex("#fff6e0"), Gfx.Hex("#7a3b2a"), 1.25f); Hud.PopHud("+" + bonus, 206, 214, 26, Gfx.Hex("#ffe14a"), Gfx.Hex("#7a3b2a"), 1.2f);
            string[] cs = { "#ffd23a", "#ff5d73", "#5fd0c0", "#a86bff", "#ffffff" }; for (int i = 0; i < cells.Count * 2; i++) { var c = cells[i / 2]; Fx.Add(new Fx.P { pos = b.At(c.x, c.y) + Vector3.up * .5f, vel = new Vector3(Random.Range(-2.2f, 2.2f), Random.Range(4f, 9f), Random.Range(-2f, 2f)), grav = 11, drag = .8f, life = Random.Range(.9f, 1.5f), s0 = Random.Range(.09f, .15f), s1 = .08f, rot = Random.value * 6, spin = Random.Range(-9f, 9f), col = Gfx.Hex(cs[i % 5]), kind = 6, add = 0, floor = FLOOR }); }

        }
        void Leap() { st = St.Jump; stT = 0; jumpA = headAt; jumpB = next.At(next.start.x, next.start.y); Snd.Play((int)Sfx.Jump, .7f); facing = (jumpB - jumpA).normalized; Hud.PopHud("GARDEN " + (level + 1), 206, 170, 32, Color.white, Gfx.Hex("#7a3b2a"), 1.1f); botT = .55f; }
        void Stuck()
        {
            queued = -1; hurt = .8f; tries++; Snd.Play((int)Sfx.Whine, .7f); Rig.Shake(.2f); stT = 0; if (!preview) hearts--; Hud.PopWorld("STUCK!", headAt + Vector3.up * 1.1f, .62f, Color.white, Gfx.Hex("#7a3b2a"), 1, .5f);
            if (hearts <= 0) { st = St.Lost; EndRun(); Snd.Play((int)Sfx.Over, .8f); Snd.Duck(.25f, .8f, .6f); } else st = St.Back;
        }

        void Bot_(float dt)
        {
            if (st != St.Play || moving || Over) return; botT -= dt; if (botT > 0) return; botT = rng.R(.12f, .30f); if (seedOverride >= 100 && !preview) botI = 99; if (autoplay && !preview && botI == 2 && rng.Chance(.75f)) { int k = rng.I(4); if (Ahead(k) > 0) { Go(k); botI = 99; return; } }
            if (botI < b.sol.Count) { if (Ahead(b.sol[botI]) > 0) Go(b.sol[botI++]); else botI = 99; } else for (int k = 0; k < 4; k++) if (Ahead(k) > 0) { Go(k); return; }
        }

        // ------------------------------------------------------------------ the body: a rounded line through the tiles
        void Pose(float dt)
        {
            line.Clear(); total = 0;
            if (st == St.Jump)
            {
                float k = Mathf.Clamp01(stT / .62f), e = Ease.S(k); var p = Vector3.Lerp(jumpA, jumpB, e) + Vector3.up * Mathf.Sin(k * Mathf.PI) * 2.4f; headAt = p; var q = Quaternion.LookRotation(facing) * Quaternion.Euler(Mathf.Lerp(-34, 30, k), 0, 0); headQ = Quaternion.Slerp(headQ, q, Ease.K(16, dt)); Ears(dt, 1); if (k < 1) facing = Vector3.Slerp(facing, k > .75f ? Vector3.back : facing, Ease.K(10, dt)); return;
            }
            var pts = new List<Vector3> { b.At(cells[0].x, cells[0].y) }; for (int i = 1; i < cells.Count; i++) { var d0 = cells[i] - cells[i - 1]; if (i + 1 < cells.Count ? cells[i + 1] - cells[i] != d0 : moving && D[moveDir] != d0 || !moving) pts.Add(b.At(cells[i].x, cells[i].y)); }
            if (moving) { int first = cells.Count - fresh - 1; var from = cells[Mathf.Clamp(first, 0, cells.Count - 1)]; while (pts.Count > 0 && (pts[pts.Count - 1] - b.At(from.x, from.y)).sqrMagnitude > .01f) pts.RemoveAt(pts.Count - 1); var hp = b.At(from.x, from.y) + facing * slide; if (slide > .01f) pts.Add(hp); }
            for (int i = 0; i + 1 < pts.Count; i++)
            {
                var a = pts[i]; var c = pts[i + 1]; var d = c - a; float l = d.magnitude; if (l < 1e-3f) continue; d /= l; float r0 = i > 0 ? Mathf.Min(.42f, l * .5f) : 0, r1 = i + 2 < pts.Count ? Mathf.Min(.42f, Mathf.Min(l, (pts[i + 2] - c).magnitude) * .5f) : 0; if (i > 0) r0 = Mathf.Min(r0, (a - pts[i - 1]).magnitude * .5f);
                int n = Mathf.Max(1, Mathf.CeilToInt((l - r0 - r1) / .22f)); for (int k = i == 0 ? 0 : 1; k <= n; k++) Put(a + d * Mathf.Lerp(r0, l - r1, k / (float)n), d);
                if (r1 > 0) { var e = (pts[i + 2] - c).normalized; var p0 = c - d * r1; var p2 = c + e * r1; for (int k = 1; k <= 6; k++) { float t = k / 6f; Put((1 - t) * (1 - t) * p0 + 2 * t * (1 - t) * c + t * t * p2, ((1 - t) * d + t * e).normalized); } }
            }
            float hs = total * headBack; if (line.Count == 0) { headAt = pts[0]; } else { At(hs, out headAt, out var hd); if (st == St.Back && headBack < 1) facing = hd; }
            var want = Quaternion.LookRotation(facing + Vector3.up * (st == St.Lost ? -.5f : st is St.Back ? -.25f : st == St.Win ? .45f + .2f * Mathf.Sin(stT * 22) : .08f)); headQ = Quaternion.Slerp(headQ, want, Ease.K(moving ? 26 : 13, dt)); Ears(dt, moving ? 1 : 0);
        }
        void Ears(float dt, float fly) { earV += ((fly * 62 - earA) * 190 - earV * 13) * dt; earA += earV * dt; earA = Mathf.Clamp(earA, -30, 110); }
        void Put(Vector3 p, Vector3 d) { if (line.Count > 0) { float l = (p - line[line.Count - 1].p).magnitude; if (l < 1e-3f) return; total += l; } line.Add((p, d, total)); }
        void At(float s, out Vector3 p, out Vector3 d) { for (int i = 1; i < line.Count; i++) if (line[i].s >= s) { var a = line[i - 1]; var c = line[i]; float t = Mathf.InverseLerp(a.s, c.s, s); p = Vector3.Lerp(a.p, c.p, t); d = Vector3.Slerp(a.d, c.d, t); return; } var e = line[line.Count - 1]; p = e.p; d = e.d; }

        void Cam(float dt)
        {
            var t = st == St.Jump ? next : b; Frame(t, out float d); float k = Ease.K(st == St.Jump ? 4.6f : 6, dt); camZ = Mathf.Lerp(camZ, Mid(t), k); camD = Mathf.Lerp(camD, d - (st == St.Win ? .8f : 0), Ease.K(4, dt)); Rig.hfov = 34;
            var look = new Vector3(0, 0, camZ + .15f); var dir = new Vector3(Mathf.Sin(T * .25f) * .03f, 1, -.52f).normalized; Rig.Look(look + dir * camD, look, Vector3.forward);
        }

        // ------------------------------------------------------------------ the picture
        protected override void Draw()
        {
            Gfx.Sun(new Vector3(.48f, -.82f, .42f), sun, .95f, .8f); if (prev != null) Garden(prev); Garden(b); Garden(next); Pup();
            if (preview) return; float y = Hud.Top + 20; var ink = Gfx.Hex("#7a3b2a"); Hud.Text("GARDEN " + (st == St.Win || st == St.Jump ? level : level + 1), 18, y, 18, Color.white, ink, 0);
            for (int i = 0; i < 3; i++) { bool on = i < hearts; float s = (on ? 15 : 9) + (i == hearts && hurt > 0 ? hurt * 16 : 0); Hud.Box(25 + i * 22, y + 26, s, s, s / 2, on ? Gfx.Hex("#ff4d6d") : ink.A(.45f), Color.white.A(on ? .95f : .3f)); }
            if (level == 0 && cells.Count == 1 && !moving && T > .35f) Hint();
        }
        void Hint()
        {
            if (b.sol.Count == 0) return; int dir = b.sol[0]; float k = Mathf.Repeat(T, 1.25f) / 1.25f; var a = b.At(cells[0].x, cells[0].y); var d = new Vector3(D[dir].x, 0, D[dir].y); float run = Mathf.Min(Ahead(dir), 3); for (int i = 0; i < 4; i++) { float q = Mathf.Clamp01(k * 1.5f - i * .07f); var p = a + d * (.3f + Ease.S(q) * run) + Vector3.up * .55f; Fx.Flat(p, Vector3.up, .30f - i * .05f, Color.white.A((.95f - i * .22f) * Mathf.Clamp01((1 - k) * 4)), 1, 0); }
            Hud.Text("SWIPE TO STRETCH", 206, Hud.H * .84f, 28, Color.white, Gfx.Hex("#7a3b2a"), .5f, 0, .05f);
        }
        void Garden(Board q)
        {
            var th = looks[q.look]; Color la = Gfx.Hex(th.lawnA), lb = Gfx.Hex(th.lawnB), ta = Gfx.Hex(th.tileA), tb = Gfx.Hex(th.tileB), lit = Gfx.Hex(th.lit); var id = Quaternion.identity; bool cur = q == b, old = q == prev; var soil = Color.Lerp(la, Gfx.Hex("#4a2f5a"), .34f); var grout = Color.Lerp(tb, Gfx.Hex("#c07a5a"), .42f);
            // under everything: earth below the lawn, a warm joint below the tiles
            float zc = q.z + (q.h - 1) * .5f; Gfx.Mesh(lawn, Matrix4x4.TRS(new Vector3(0, -.14f, zc), id, new Vector3(40, 1, q.h + GAP)), soil, default, null, false); Gfx.Mesh(lawn, Matrix4x4.TRS(new Vector3(0, -.045f, zc), id, new Vector3(q.w, 1, q.h)), grout, default, null, false);
            Gfx.Mesh(lawn, Matrix4x4.TRS(new Vector3(0, FLOOR - .1f, q.z - .5f - GAP * .25f - .5f), id, new Vector3(40, 1, GAP * .5f - 1)), soil, default, null, false);
            int y0 = prev == null && cur ? -10 : -3, y1 = q.h + 3; for (int y = y0; y < y1; y++) for (int x = -5; x < q.w + 5; x++)
            {
                bool inside = x >= 0 && y >= 0 && x < q.w && y < q.h; var at = q.At(x, y); if (Mathf.Abs(at.x) > camD * .42f + 1 || at.z - camZ > camD * 1.25f || camZ - at.z > camD * .75f + 1) continue;
                if (inside && !q.wall[q.I(x, y)])
                {
                    int i = q.I(x, y); bool on = old || cur && done[i]; float since = cur ? T - doneT[i] : 9; float pop = on && since < .4f ? Mathf.Sin(since / .4f * 3.14f) * .06f : 0; float party = cur && st == St.Win ? Mathf.Max(0, Mathf.Sin(stT * 14 - (x + y) * .7f)) * .35f : 0;
                    var c = (x + y & 1) == 0 ? ta : tb; if (on) c = Color.Lerp(c, lit, .72f); Gfx.Mesh("tile", at + Vector3.up * (-pop), id, Vector3.one, c, new Vector4(0, party + (on && since < .3f ? (.3f - since) : 0), 0, 0), false);
                    if (!on) { float s = 1 + .08f * Mathf.Sin(T * 3 + x * 1.3f + y); Gfx.Mesh("biscuit", at + Vector3.up * .06f, Quaternion.Euler(0, 40 + (x * 71 + y * 37) % 90, 0), Vector3.one * 1.12f * s, Gfx.Hex("#d99a52"), default, false); }
                    continue;
                }
                var g = (x + y & 1) == 0 ? la : lb; bool edge = false; for (int dy = -1; dy <= 1 && !edge; dy++) for (int dx = -1; dx <= 1; dx++) { int u = x + dx, v = y + dy; if (u >= 0 && v >= 0 && u < q.w && v < q.h && !q.wall[q.I(u, v)]) { edge = true; break; } }
                if (edge) Gfx.Mesh("block", at, id, Vector3.one, g); else Gfx.Mesh(lawn, Matrix4x4.TRS(at + Vector3.up * FLOOR, id, Vector3.one), g, default, null, false);
            }
            foreach (var p in q.props) { if (p.p.z - camZ > camD * 1.2f || camZ - p.p.z > camD * .75f + 1 || Mathf.Abs(p.p.x) > camD * .42f + 1.5f) continue; float sw = p.m is "daisy" or "rose" ? Mathf.Sin(T * 2 + p.p.x * 2 + p.p.z) * 5 : 0; Gfx.Mesh(p.m, p.p, Quaternion.Euler(sw, 0, sw) * Quaternion.Euler(0, p.r, 0), Vector3.one * p.s, p.c); }
        }

        void Pup()
        {
            var coat = Gfx.Hex(looks[(st == St.Jump && stT > .31f ? next : b).look].coat); var dark = coat.Mul(.80f); dark.a = 1; var up = Vector3.up; float squash = shake > 0 ? Mathf.Sin(shake * 18) * .07f * shake : 0; var headUp = up * .40f; float s0 = tail, s1 = total * headBack; bool shortDog = st == St.Jump || line.Count < 2 || s1 - s0 < .4f;
            Vector3 rumpAt, rumpD;
            if (shortDog)
            {
                var f = headQ * Vector3.forward; if (st != St.Jump) { f.y = 0; f.Normalize(); } rumpAt = headAt - f * (st == St.Jump ? .55f : .20f); rumpD = f; float sp = st == St.Jump ? .55f : .3f; tube.Begin(8); for (int i = 0; i < 6; i++) { float t = i / 5f; var p = Vector3.Lerp(rumpAt, headAt + f * (sp - .3f), t); tube.Ring(p + up * (BODY + .02f), f, st == St.Jump ? headQ * up : up, BODY, BODY, 0, coat, .45f, 0, u => Coat(u, coat, dark)); } tube.End();
            }
            else
            {
                At(s0, out rumpAt, out rumpD); int n = 0; for (int i = 0; i < line.Count; i++) if (line[i].s > s0 && line[i].s < s1) n++; tube.Begin(n + 4); Ring(s0, rumpAt, rumpD); for (int i = 0; i < line.Count; i++) if (line[i].s > s0 + .02f && line[i].s < s1 - .02f) Ring(line[i].s, line[i].p, line[i].d); At(s1, out var hp, out var hd); Ring(s1, hp, hd); tube.End();
            }
            void Ring(float s, Vector3 p, Vector3 d)
            {
                float fromHead = s1 - s, r = BODY; if (moving) r *= 1 - .10f * Mathf.Exp(-fromHead * .7f); r *= 1 + .17f * Mathf.Exp(-Mathf.Pow(fromHead - wave, 2) * 1.6f) * Mathf.Exp(-wave * .16f) + .012f * Mathf.Sin(T * 3 - s * .8f); if (st == St.Win) { r *= 1 + .09f * Mathf.Sin(stT * 24 - s * 2.2f); }
                var side = Vector3.Cross(up, d); float wig = st == St.Win ? Mathf.Sin(stT * 24 - s * 1.7f) * .05f : 0; tube.Ring(p + side * wig + up * (r + .02f), d, up, r, r, 0, coat, .45f, 0, u => Coat(u, coat, dark));
            }
            Gfx.One(tube.mesh, Matrix4x4.identity, Gfx.art.clay, true, true);
            // behind: rump, tail, paws
            var air = st == St.Jump ? headQ : Quaternion.LookRotation(rumpD.sqrMagnitude > .01f ? rumpD : Vector3.forward); Gfx.Mesh("rump", rumpAt + up * (BODY + .03f), air, Vector3.one * .93f, coat); Gfx.Mesh("tail", rumpAt + up * .52f - air * Vector3.forward * .26f, air * Quaternion.Euler(st is St.Back or St.Lost ? -50 : 0, Mathf.Sin(wag) * (st == St.Win ? 48 : 30), 0), Vector3.one * 1.1f, coat); foreach (int sd in new[] { -1, 1 }) Gfx.Mesh("paw", rumpAt + air * new Vector3(sd * .33f, 0, -.02f) + up * .08f, air * Quaternion.Euler(0, sd * 14, 0), Vector3.one, Color.white);
            // in front: paws, head, ears
            float bob = st == St.Win ? Mathf.Abs(Mathf.Sin(stT * 11)) * .16f : .02f * Mathf.Sin(T * 3.2f); var h = headAt + headUp + up * (bob + .05f) + facing * (shortDog && st != St.Jump ? .14f : .06f) + facing * (shake > 0 ? Mathf.Sin(shake * 12) * .08f : 0); var hq = headQ * Quaternion.Euler(0, 0, st is St.Back or St.Lost ? Mathf.Sin(T * 14) * 6 : Mathf.Sin(T * 1.3f) * 4); float hsz = 1.12f * (1 + squash);
            var fq = Quaternion.LookRotation(new Vector3(facing.x, 0, facing.z).sqrMagnitude > .01f ? new Vector3(facing.x, 0, facing.z) : Vector3.forward); if (st != St.Jump) foreach (int sd in new[] { -1, 1 }) Gfx.Mesh("paw", headAt + fq * new Vector3(sd * .30f, 0, moving ? .16f : -.02f) + up * .08f, fq * Quaternion.Euler(0, sd * 10, 0), Vector3.one, Color.white); else foreach (int sd in new[] { -1, 1 }) Gfx.Mesh("paw", h + hq * new Vector3(sd * .26f, -.32f, .16f), hq * Quaternion.Euler(-50, 0, 0), Vector3.one, Color.white);
            Gfx.Mesh("head", h, hq, Vector3.one * hsz, coat); bool glad = st == St.Win || st == St.Jump, shut = blink < 0 && !glad || st is St.Lost or St.Back; if (shut) Gfx.Mesh("lids", h, hq, Vector3.one * hsz * 1.005f, coat); if (glad || moving) Gfx.Mesh("tongue", h, hq * Quaternion.Euler(Mathf.Sin(T * 26) * 5, 0, 0), Vector3.one * hsz, Color.white);
            float ea = earA + Mathf.Sin(T * 2.6f) * 3; Gfx.Mesh("earR", h + hq * (new Vector3(.33f, .20f, -.03f) * hsz), hq * Quaternion.Euler(-ea * .25f, ea * .3f, ea), Vector3.one * hsz * 1.05f, coat); Gfx.Mesh("earL", h + hq * (new Vector3(-.33f, .20f, -.03f) * hsz), hq * Quaternion.Euler(-ea * .25f, -ea * .3f, -ea), Vector3.one * hsz * 1.05f, coat);
        }
        static Color Coat(float u, Color a, Color dark) { float t = Mathf.Abs(Mathf.Repeat(u - .25f + .5f, 1) - .5f) * 2; var c = Color.Lerp(dark, a, Mathf.SmoothStep(0, 1, Mathf.InverseLerp(.10f, .24f, t))); if (t > .52f) c = Color.Lerp(c, new Color(1, .92f, .82f), Mathf.InverseLerp(.52f, .64f, t)); c.a = Mathf.Lerp(1, .72f, Mathf.InverseLerp(.45f, .9f, t)); return c; }
    }
}
