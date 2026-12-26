using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Crown Swap: swap two neighbouring sweets so that three or more of a kind meet. Short stages with one goal and a number of moves;
    /// moves that are left turn into specials. The run ends when the moves run out. The board runs in real time: whatever lies still can be
    /// swapped while the rest still falls.
    /// </summary>
    public sealed partial class CrownSwap : Game
    {
        public enum Sfx { Swap = 1, Bad, Pop, Land, Line, Bomb, Crown, Fly, Made, Ice, Cream, Cake, Win, Out, Coin, Pick, Low }
        const int W = 7, H = 8, CREAM = 6, CAKE = 7, CROWN = 8, NONE = 0, ROW = 1, COL = 2, BOMB = 3, FLYER = 4, STAR = 5;

        /// <summary>One thing on the board: k 0 to 5 a sweet, then cream, a cake or the crown; sp what it does when it goes.</summary>
        sealed class P { public int k, sp; public float x, y, v, sq = 0, sqv, born = -9, wig, mt = 1, dur; public bool fall, busy; public Vector2 from, to; public float arc; }
        readonly P[,] g = new P[W, H]; readonly float[,] hold = new float[W, H]; readonly int[] ice = new int[W * H];

        enum Phase { Play, Won, Bonus, Fire, Sweep, Lost }
        Phase phase; int level, colours, goal, goalK, need, got, moves, chain, best, stages; float phaseT, idle, endT, calm; bool deadSoon; string why = ""; public string how => why;
        // the finger
        int px, py; bool picked, spent; int selX, selY; bool sel; int wantDx, wantDy; float wantT; P want; Vector2 down;

        public override string Hand => "swipe";
        /// <summary>Nothing moves by itself here, so nobody has to be called back after a pause.</summary>
        protected override bool WaitsBack => false;
        protected override float OverDelay => 2.2f;

        protected override void Begin()
        {
            level = preview ? 2 : 0; stages = 0;
#if UNITY_EDITOR
            if (from > 0) level = (int)from - 1;
#endif
             chain = best = 0; why = ""; endT = 0; picked = spent = sel = false; wantT = 0; botT = 1.0f; hits.Clear(); flights.Clear(); swaps.Clear(); settling.Clear(); bonus = 0; calm = 0; lastT = landT = -9; lastX = lastY = lastX2 = lastY2 = 0; aims.Clear(); creamed.Clear(); found.Clear(); Dress(); NextStage(); SetCamera();
        }

        // ------------------------------------------------------------------ the stages: one plain goal each, harder every time
        void NextStage()
        {
            level++; colours = level < 5 ? 5 : 6; int lap = (level - 1) / 4; goal = (level - 1) % 4; got = 0; for (int i = 0; i < ice.Length; i++) ice[i] = 0; for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) { g[c, r] = null; hold[c, r] = 0; }
            goalK = rng.I(colours); moves = 12; hintAt = -1; wantT = 0; want = null;
            if (goal == 0) { need = 18 + 4 * lap; }
            else if (goal == 1) { int a = Mathf.Max(0, 1 - lap), b = W - 1 - a, lo = 1, hi = 3 + Mathf.Min(2, lap); need = 0; for (int c = a; c <= b; c++) for (int r = lo; r <= hi; r++) { ice[c + r * W] = 1; need++; } }
            else if (goal == 2) { need = 0; int rows = 2 + Mathf.Min(2, lap); for (int c = 0; c < W; c++) for (int r = 0; r < rows; r++) if (r < rows - 1 || c % 2 == 0 || lap > 1) { g[c, r] = new P { k = CREAM }; need++; } }
            else { need = 2 + Mathf.Min(2, lap); for (int i = 0; i < need; i++) { int c = need == 2 ? 1 + i * 4 : need == 3 ? 1 + i * 2 : i * 2; g[c, H - 1 - i % 2] = new P { k = CAKE }; } }
            moves = (goal == 0 ? 12 : goal == 1 ? 13 : goal == 2 ? 14 : 15) + (lap == 0 ? 0 : goal == 0 ? 2 : goal == 2 ? 5 : 4) - Mathf.Max(0, lap - 1); Fill(); phase = Phase.Play; phaseT = 0; idle = 0; stageT = 0; chain = 0; sel = false; wantT = 0;
            for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) { var p = g[c, r]; p.x = c; p.y = r + 8.5f + c * .22f; p.v = 0; p.fall = true; }
        }
        /// <summary>New sweets in every empty place: no line yet, and at least one move.</summary>
        void Fill()
        {
            var fresh = new List<(int c, int r)>(); for (int r = 0; r < H; r++) for (int c = 0; c < W; c++) if (g[c, r] == null) fresh.Add((c, r));
            for (int go = 0; go < 60; go++)
            {
                foreach (var (c, r) in fresh) g[c, r] = null;
                foreach (var (c, r) in fresh) { int k = 0; for (int i = 0; i < 20; i++) { k = rng.I(colours); if (!(K(c - 1, r) == k && K(c - 2, r) == k || K(c, r - 1) == k && K(c, r - 2) == k || K(c - 1, r) == k && K(c, r - 1) == k && K(c - 1, r - 1) == k)) break; } g[c, r] = new P { k = k }; }
                if (Any()) return;
            }
        }
        int K(int c, int r) { if (c < 0 || r < 0 || c >= W || r >= H) return -1; var p = g[c, r]; return p == null || p.k > 5 ? -1 : p.k; }

        // ------------------------------------------------------------------ what lies still, and what makes a line
        bool Still(int c, int r) { if (c < 0 || r < 0 || c >= W || r >= H) return false; var p = g[c, r]; return p != null && !p.fall && !p.busy; }
        int KS(int c, int r) => Still(c, r) ? K(c, r) : -1;
        bool Quiet { get { if (hits.Count > 0 || flights.Count > 0 || swaps.Count > 0) return false; for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) if (!Still(c, r) || g[c, r] == null) return false; return true; } }

        sealed class Group { public readonly List<(int c, int r)> cells = new(); public int run; public bool across, up, square; public int k; public int Makes => run >= 5 ? STAR : across && up ? BOMB : run == 4 ? (across ? COL : ROW) : square ? FLYER : NONE; }
        readonly int[] mark = new int[W * H]; readonly List<Group> found = new();
        List<Group> Groups()
        {
            found.Clear(); for (int i = 0; i < mark.Length; i++) mark[i] = -1;
            for (int r = 0; r < H; r++) for (int c = 0; c < W;) { int k = KS(c, r), n = 1; while (k >= 0 && KS(c + n, r) == k) n++; if (n >= 3) Join(c, r, 1, 0, n, k); c += n; }
            for (int c = 0; c < W; c++) for (int r = 0; r < H;) { int k = KS(c, r), n = 1; while (k >= 0 && KS(c, r + n) == k) n++; if (n >= 3) Join(c, r, 0, 1, n, k); r += n; }
            for (int c = 0; c < W - 1; c++) for (int r = 0; r < H - 1; r++) { int k = KS(c, r); if (k >= 0 && KS(c + 1, r) == k && KS(c, r + 1) == k && KS(c + 1, r + 1) == k) { Join(c, r, 1, 0, 2, k, true); Join(c, r + 1, 1, 0, 2, k, true); Join(c, r, 0, 1, 2, k, true); } }
            found.RemoveAll(o => o.cells.Count == 0); return found;
        }
        void Join(int c, int r, int dx, int dy, int n, int k, bool square = false)
        {
            Group into = null; for (int i = 0; i < n; i++) { int m = mark[c + dx * i + (r + dy * i) * W]; if (m < 0) continue; var o = found[m]; if (o == into) continue; if (into == null) into = o; else { foreach (var q in o.cells) { into.cells.Add(q); mark[q.c + q.r * W] = found.IndexOf(into); } into.run = Mathf.Max(into.run, o.run); into.across |= o.across; into.up |= o.up; into.square |= o.square; o.cells.Clear(); } }
            if (into == null) { into = new Group { k = k }; found.Add(into); } int at = found.IndexOf(into); for (int i = 0; i < n; i++) { int j = c + dx * i + (r + dy * i) * W; if (mark[j] != at) { mark[j] = at; into.cells.Add((c + dx * i, r + dy * i)); } }
            if (square) into.square = true; else { into.run = Mathf.Max(into.run, n); if (dx > 0) into.across = true; else into.up = true; }
        }
        static bool Special(P p) => p != null && p.sp != NONE;
        /// <summary>What a swap would do: nothing (0), or how good it is.</summary>
        float Worth(int c, int r, int dx, int dy)
        {
            int c2 = c + dx, r2 = r + dy; if (!Still(c, r) || !Still(c2, r2)) return 0; P a = g[c, r], b = g[c2, r2]; if (a.k == CREAM || b.k == CREAM) return 0; float w = 0;
            if (a.sp == STAR || b.sp == STAR) { var o = a.sp == STAR ? b : a; if (o.k == CAKE) return 0; return o.sp == STAR ? 60 : o.sp != NONE ? 40 : 22 + (goal == 0 && o.k == goalK ? 12 : 0); }
            if (Special(a) && Special(b)) return 26;
            g[c, r] = b; g[c2, r2] = a; foreach (var q in Groups()) { bool mine = false; foreach (var e in q.cells) if (e.c == c && e.r == r || e.c == c2 && e.r == r2) mine = true; if (!mine) continue; w += q.cells.Count + q.Makes switch { STAR => 14, BOMB => 8, FLYER => 5, NONE => 0, _ => 6 }; foreach (var e in q.cells) { w += Use(e.c, e.r, q.k); if (Special(g[e.c, e.r])) w += 7; } }
            g[c, r] = a; g[c2, r2] = b; return w > 0 ? w + (H - r) * .08f : 0;
        }
        float Use(int c, int r, int k)
        {
            if (goal == 0) return k == goalK ? 3 : 0; if (goal == 1) return ice[c + r * W] > 0 ? 3 : 0;
            if (goal == 2) { float w = 0; for (int i = 0; i < 4; i++) { int x = c + DX[i], y = r + DY[i]; if (x >= 0 && y >= 0 && x < W && y < H && g[x, y]?.k == CREAM) w += 2; } return w; }
            for (int y = r + 1; y < H; y++) if (g[c, y]?.k == CAKE) return 3; return 0;
        }
        static readonly int[] DX = { 1, 0, -1, 0 }, DY = { 0, 1, 0, -1 };
        bool Any() { for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) for (int d = 0; d < 2; d++) if (c + DX[d] < W && r + DY[d] < H && Worth(c, r, DX[d], DY[d]) > 0) return true; return false; }

        // ------------------------------------------------------------------ the step
        protected override void Step(float dt)
        {
            stageT += dt; phaseT += dt; idle += dt; SetCamera(); if (Over) endT += dt; else if (Bot) BotStep(dt); else Touch(dt);
            Swaps(dt); Hits(); Flights(dt); if (hits.Count == 0) Fall(dt); Squash(dt); if (hits.Count == 0 && phase != Phase.Sweep) Matches(); Cakes(); Stages(dt); Lively(dt);
        }

        // ------------------------------------------------------------------ swiping, and tapping two neighbours
        void Touch(float dt)
        {
            if (wantT > 0) { wantT -= dt; if (!Find(want, out int c, out int r) || Try(c, r, wantDx, wantDy, false)) wantT = 0; }
            // every touch in its order: a quick flick puts the thumb down, moves it and lifts it within one frame
            foreach (var e in touches)
            {
                var at = new Vector2(e.x, e.y); if (e.type == Bridge.Ev.Down)
                {
                    var q = Cell(at); down = at; px = q.x; py = q.y; picked = px >= 0; spent = false; if (picked && phase == Phase.Play) { idle = 0; var p = g[px, py]; if (p != null) p.sqv -= 2.5f; } else if (!picked) sel = false; continue;
                }
                if (e.type == Bridge.Ev.Cancel) { picked = false; continue; } if (e.type > Bridge.Ev.Cancel || !picked || phase != Phase.Play) continue;
                var d = (at - down) / PX; if (!spent && Mathf.Max(Mathf.Abs(d.x), Mathf.Abs(d.y)) > .36f) { spent = true; sel = false; int dx = Mathf.Abs(d.x) > Mathf.Abs(d.y) ? (int)Mathf.Sign(d.x) : 0, dy = dx == 0 ? (int)Mathf.Sign(d.y) : 0; Want(px, py, dx, dy); }
                if (e.type != Bridge.Ev.Up) continue; picked = false; if (spent) continue;
                if (sel && Mathf.Abs(selX - px) + Mathf.Abs(selY - py) == 1) { sel = false; Want(selX, selY, px - selX, py - selY); } else if (sel && selX == px && selY == py) sel = false; else if (g[px, py] != null && g[px, py].k != CREAM) { sel = true; selX = px; selY = py; Snd.Play((int)Sfx.Pick, .35f); }
            }
            if (phase != Phase.Play) sel = false;
        }
        bool Find(P p, out int c, out int r) { r = 0; for (c = 0; c < W; c++) for (r = 0; r < H; r++) if (p != null && g[c, r] == p) return true; return false; }
        /// <summary>A swipe on something that still falls waits a moment for it, and follows it wherever it lands.</summary>
        void Want(int c, int r, int dx, int dy) { idle = 0; wantT = 0; if (!Try(c, r, dx, dy, false) && g[c, r] != null) { want = g[c, r]; wantDx = dx; wantDy = dy; wantT = .7f; } }
        /// <summary>Nothing below is missing or still on its way: what lies here stays here.</summary>
        bool Firm(int c, int r) { for (int y = r - 1; y >= 0; y--) if (g[c, y] == null || g[c, y].fall) return false; return true; }
        struct Swap { public P a, b; public int c, r, c2, r2; public float t; public bool bad; }
        readonly List<Swap> swaps = new();
        /// <summary>True when the swipe has been answered: with a swap, or with a shake of the head.</summary>
        bool Try(int c, int r, int dx, int dy, bool quiet)
        {
            int c2 = c + dx, r2 = r + dy; if (c2 < 0 || r2 < 0 || c2 >= W || r2 >= H) return true; if (phase != Phase.Play || moves <= 0) return true; if (!Still(c, r) || !Still(c2, r2) || hits.Count > 0 || !Firm(c, r) || !Firm(c2, r2)) return false;
            P a = g[c, r], b = g[c2, r2]; bool ok = Worth(c, r, dx, dy) > 0; if (!ok && (a.k == CREAM || b.k == CREAM)) { a.sqv += 5; b.sqv += 5; Snd.Play((int)Sfx.Bad, .4f); return true; }
            Go(a, new Vector2(c2, r2), ok ? .15f : .26f, 1); Go(b, new Vector2(c, r), ok ? .15f : .26f, -1); if (!ok) { a.from = new Vector2(c, r); b.from = new Vector2(c2, r2); }
            if (ok) { g[c, r] = b; g[c2, r2] = a; moves--; idle = 0; Snd.Play((int)Sfx.Swap, .5f, rng.R(.96f, 1.04f)); if (moves == 3 && !preview) { Snd.Play((int)Sfx.Low, .5f); } } else Snd.Play((int)Sfx.Bad, .5f);
            swaps.Add(new Swap { a = a, b = b, c = c, r = r, c2 = c2, r2 = r2, bad = !ok }); return true;
        }
        static void Go(P p, Vector2 to, float dur, float arc) { p.from = new Vector2(p.x, p.y); p.busy = true; p.mt = 0; p.dur = dur; p.arc = arc; p.to = to; }
        void Swaps(float dt)
        {
            for (int i = swaps.Count - 1; i >= 0; i--)
            {
                var s = swaps[i]; s.t += dt; swaps[i] = s; float t = s.t / (s.bad ? .26f : .15f); foreach (var p in new[] { s.a, s.b }) { p.mt = Mathf.Min(1, t); float u = s.bad ? .42f * Mathf.Sin(Mathf.Min(1, t) * Mathf.PI) : Ease.S(t); var q = Vector2.LerpUnclamped(p.from, p.to, u); p.x = q.x; p.y = q.y; }
                if (t < 1) continue; swaps.RemoveAt(i); s.a.busy = s.b.busy = false; if (s.bad) { s.a.x = s.c; s.a.y = s.r; s.b.x = s.c2; s.b.y = s.r2; s.a.sqv += 4; s.b.sqv += 4; continue; }
                bool there = g[s.c2, s.r2] == s.a && g[s.c, s.r] == s.b; if (g[s.c2, s.r2] == s.a) { s.a.x = s.c2; s.a.y = s.r2; } if (g[s.c, s.r] == s.b) { s.b.x = s.c; s.b.y = s.r; } lastX = s.c2; lastY = s.r2; lastX2 = s.c; lastY2 = s.r; lastT = T; if (there && Combo(s)) continue;
                // the line goes at once, before anything below can give way
                bool hit = false; foreach (var q in new List<Group>(Groups())) if (q.cells.Contains((s.c, s.r)) || q.cells.Contains((s.c2, s.r2))) { if (!hit) { hit = true; Linked(); } Pop(q); } if (hit) { Popped(); continue; }
                if (!there) { if (!Special(s.a) && !Special(s.b)) moves++; } // one of the two was blown away meanwhile: it stays away, and the move is given back
                else { g[s.c, s.r] = s.a; g[s.c2, s.r2] = s.b; moves++; Go(s.a, new Vector2(s.c, s.r), .15f, 1); Go(s.b, new Vector2(s.c2, s.r2), .15f, -1); settling.Add(s.a); settling.Add(s.b); }
            }
            for (int i = settling.Count - 1; i >= 0; i--) { var p = settling[i]; p.mt += dt / p.dur; var q = Vector2.Lerp(p.from, p.to, Ease.S(p.mt)); p.x = q.x; p.y = q.y; if (p.mt >= 1) { p.busy = false; settling.RemoveAt(i); } }
        }
        readonly List<P> settling = new(); int lastX, lastY, lastX2, lastY2; float lastT = -9;

        // ------------------------------------------------------------------ falling: everything has weight, and lands on what is below it
        void Fall(float dt)
        {
            if (phase == Phase.Sweep) { bool any = false; for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) { var p = g[c, r]; if (p == null) continue; p.v += 46 * dt; if (phaseT > c * .03f) p.y -= p.v * dt; else p.v = 0; if (p.y > -1.6f) any = true; } if (!any) NextStage(); return; }
            for (int c = 0; c < W; c++)
            {
                float roof = H - .5f; for (int r = 0; r < H; r++) if (g[c, r] != null) roof = Mathf.Max(roof, g[c, r].y);
                for (int r = 0; r < H; r++)
                {
                    if (g[c, r] != null || hold[c, r] > T) continue; int up = r + 1; while (up < H && g[c, up] == null && hold[c, up] <= T) up++;
                    if (up < H) { var p = g[c, up]; if (p == null || p.busy) break; g[c, up] = null; g[c, r] = p; p.fall = true; }
                    else { roof += 1; g[c, r] = new P { k = rng.I(colours), x = c, y = roof, fall = true, v = 3 }; }
                }
                for (int r = 0; r < H; r++)
                {
                    var p = g[c, r]; if (p == null || !p.fall) continue; p.v = Mathf.Min(17, p.v + 44 * dt); p.y -= p.v * dt; var below = r > 0 ? g[c, r - 1] : null; if (below != null && below.fall && p.y < below.y + 1) { p.y = below.y + 1; p.v = Mathf.Min(p.v, below.v); }
                    if (p.y <= r) { p.y = r; p.fall = false; p.sqv -= p.v * .55f; p.v = 0; if (T - landT > .05f) { landT = T; Snd.Play((int)Sfx.Land, .16f, rng.R(.9f, 1.15f)); } }
                }
            }
        }
        float landT = -9;

        // ------------------------------------------------------------------ matches
        void Matches()
        {
            bool any = false; foreach (var q in new List<Group>(Groups()))
            {
                bool wait = false; foreach (var (c, r) in q.cells) for (int i = 0; i < 4; i++) { int x = c + DX[i], y = r + DY[i]; if (x < 0 || y < 0 || x >= W || y >= H) continue; if (g[x, y] == null || g[x, y].fall) wait = true; }
                if (wait) continue; if (!any) { any = true; Linked(); } Pop(q);
            }
            if (any) Popped();
        }
        void Linked() { chain++; best = Mathf.Max(best, chain); }
        void Popped() { Snd.Play((int)Sfx.Pop, .55f, Snd.Step5(Mathf.Min(14, chain - 1))); Praise(); }
        void Pop(Group q)
        {
            int make = q.Makes, at = q.cells.Count / 2; if (T - lastT < .3f) for (int i = 0; i < q.cells.Count; i++) { var e = q.cells[i]; if (e.c == lastX && e.r == lastY || e.c == lastX2 && e.r == lastY2) at = i; }
            else if (make == BOMB) for (int i = 0; i < q.cells.Count; i++) { var e = q.cells[i]; bool a = q.cells.Contains((e.c + 1, e.r)) || q.cells.Contains((e.c - 1, e.r)), b = q.cells.Contains((e.c, e.r + 1)) || q.cells.Contains((e.c, e.r - 1)); if (a && b) { at = i; break; } }
            var here = q.cells[at]; var mid = Vector2.zero; int gain = 0; creamed.Clear();
            foreach (var (c, r) in q.cells) { mid += new Vector2(c, r) / q.cells.Count; gain += 10; Clear(c, r, make != NONE ? new Vector2(here.c, here.r) : null); for (int i = 0; i < 4; i++) { int x = c + DX[i], y = r + DY[i]; if (x >= 0 && y >= 0 && x < W && y < H && g[x, y]?.k == CREAM && creamed.Add(x + y * W)) { gain += 20; Clear(x, y, null); } } }
            if (make != NONE) { g[here.c, here.r] = new P { k = make == STAR ? CROWN : q.k, sp = make, x = here.c, y = here.r, born = T, sqv = 6 }; hold[here.c, here.r] = 0; gain += 30; Snd.Play((int)Sfx.Made, .6f, make == STAR ? 1.26f : make == BOMB ? 1.12f : 1); Fx.Ring(At(here.c, here.r), Color.white, .3f, 1.6f, .35f); }
            Pay(gain, mid);
        }
        readonly HashSet<int> creamed = new();
        void Pay(int n, Vector2 at) { n *= phase == Phase.Fire ? 1 : Mathf.Clamp(chain, 1, 4); if (n <= 0) return; AddScore(n); Say(n, at); }
        /// <summary>Takes one thing off the board, with the ice under it. What it can do, it does now.</summary>
        void Clear(int c, int r, Vector2? into)
        {
            var p = g[c, r]; Crack(c, r); if (p == null || p.k == CAKE) return; g[c, r] = null; hold[c, r] = T + .11f; Gone(p, c, r, into); if (goal == 0 && p.k == goalK) Got(p.k, c, r); if (goal == 2 && p.k == CREAM) Got(CREAM, c, r);
            if (p.sp != NONE) Act(p, c, r);
        }
        void Crack(int c, int r) { int i = c + r * W; if (ice[i] <= 0) return; ice[i]--; AddScore(20); IceFx(c, r); Snd.Play((int)Sfx.Ice, .4f, rng.R(.9f, 1.15f)); if (goal == 1) Got(9, c, r); }
        void Got(int what, int c, int r) { if (phase != Phase.Play || got >= need) return; got++; Fly(what, c, r); if (got >= need) { phase = Phase.Won; phaseT = 0; stages++; } }

        // ------------------------------------------------------------------ what the specials do
        struct Hit1 { public float at; public int c, r; }
        readonly List<Hit1> hits = new();
        void Later(float s, int c, int r) { if (c >= 0 && r >= 0 && c < W && r < H) hits.Add(new Hit1 { at = T + s, c = c, r = r }); }
        void Hits()
        {
            int n = 0; var mid = Vector2.zero; for (int i = 0; i < hits.Count; i++) { var h = hits[i]; if (h.at > T) continue; hits.RemoveAt(i--); var p = g[h.c, h.r]; if (p != null && p.busy && p.k != CAKE) p.busy = false; if (p != null && p.k != CAKE) { n += p.k == CREAM ? 20 : 10; mid = new Vector2(h.c, h.r); } Clear(h.c, h.r, null); }
            if (n > 0) { chain = Mathf.Max(1, chain); Pay(n, mid); Snd.Play((int)Sfx.Pop, .3f, Snd.Step5(Mathf.Min(14, chain)) * rng.R(.98f, 1.02f), .045f); }
        }
        void Act(P p, int c, int r) { if (p.sp == ROW) Row(c, r, 0); else if (p.sp == COL) Col(c, r, 0); else if (p.sp == BOMB) Boom(c, r, 1); else if (p.sp == FLYER) Launch(p.k, NONE, c, r); else TakeAll(rng.I(colours), c, r); }
        void Row(int c, int r, float s) { for (int i = 0; i < W; i++) if (i != c) Later(s + .03f * Mathf.Abs(i - c), i, r); Beam(c, r, true, s); Snd.Play((int)Sfx.Line, .5f, rng.R(.95f, 1.05f)); Rig.Shake(.18f); }
        void Col(int c, int r, float s) { for (int i = 0; i < H; i++) if (i != r) Later(s + .03f * Mathf.Abs(i - r), c, i); Beam(c, r, false, s); Snd.Play((int)Sfx.Line, .5f, rng.R(.95f, 1.05f)); Rig.Shake(.18f); }
        void Boom(int c, int r, int rad) { for (int x = -rad; x <= rad; x++) for (int y = -rad; y <= rad; y++) if (x != 0 || y != 0) Later(.05f + .03f * (Mathf.Abs(x) + Mathf.Abs(y)), c + x, r + y); BoomFx(c, r, rad); Snd.Play((int)Sfx.Bomb, .7f, rad > 1 ? .8f : 1); Rig.Shake(.3f + .15f * rad); Freeze(.04f * rad); }
        void TakeAll(int k, int c, int r) { int i = 0; for (int x = 0; x < W; x++) for (int y = 0; y < H; y++) if (K(x, y) == k) { Later(.16f + .045f * i++, x, y); Ray(c, r, x, y, .045f * i, k); } Snd.Play((int)Sfx.Crown, .7f); Rig.Shake(.25f); }
        struct Flight { public int k, carry; public Vector2 from; public P to; public int c, r; public float t; }
        readonly List<Flight> flights = new();
        void Launch(int k, int carry, int c, int r)
        {
            for (int i = 0; i < 4; i++) Later(.05f, c + DX[i], r + DY[i]); var f = new Flight { k = k, carry = carry, from = new Vector2(c, r) }; Aim(ref f); flights.Add(f); Snd.Play((int)Sfx.Fly, .5f, rng.R(.95f, 1.1f));
        }
        /// <summary>A flyer looks for something the goal needs, and for anything if there is nothing.</summary>
        void Aim(ref Flight f)
        {
            aims.Clear(); for (int pass = 0; pass < 2 && aims.Count == 0; pass++) for (int c = 0; c < W; c++) for (int r = 0; r < H; r++)
            {
                var p = g[c, r]; if (p == null || p.k == CAKE) continue; bool taken = false; foreach (var o in flights) if (o.c == c && o.r == r) taken = true; if (taken) continue;
                bool good = pass > 0 ? p.sp == NONE : goal == 0 ? p.k == goalK && p.sp == NONE : goal == 1 ? ice[c + r * W] > 0 : goal == 2 ? p.k == CREAM : r + 1 < H && g[c, r + 1]?.k == CAKE; if (good) aims.Add((c, r));
            }
            if (aims.Count == 0) { f.c = W / 2; f.r = H / 2; } else { var a = aims[rng.I(aims.Count)]; f.c = a.c; f.r = a.r; } f.to = g[f.c, f.r];
        }
        readonly List<(int c, int r)> aims = new();
        void Flights(float dt)
        {
            for (int i = flights.Count - 1; i >= 0; i--)
            {
                var f = flights[i]; f.t += dt; if (f.to != null && goal != 1) for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) if (g[c, r] == f.to) { f.c = c; f.r = r; } flights[i] = f; if (f.t < .62f) continue;
                flights.RemoveAt(i); Later(0, f.c, f.r); if (f.carry == ROW) Row(f.c, f.r, 0); else if (f.carry == COL) Col(f.c, f.r, 0); else if (f.carry == BOMB) Boom(f.c, f.r, 1);
            }
        }
        /// <summary>Two specials swapped together, or the crown with anything.</summary>
        bool Combo(Swap s)
        {
            P a = s.a, b = s.b; if (a.sp != STAR && b.sp != STAR && !(Special(a) && Special(b))) return false; int c = s.c2, r = s.r2; chain = Mathf.Max(1, chain); if (a.sp != STAR && b.sp == STAR) (a, b) = (b, a);
            void Take(P p) { for (int x = 0; x < W; x++) for (int y = 0; y < H; y++) if (g[x, y] == p) { p.sp = NONE; if (p.k == CROWN) { g[x, y] = null; hold[x, y] = T + .2f; Gone(p, x, y, null); Crack(x, y); } else Later(.02f, x, y); } }
            int sa = a.sp, sb = b.sp, kb = b.k;
            if (sa == STAR && sb == NONE) { Take(a); TakeAll(kb, c, r); Big("SWEET!", .5f); return true; }
            Freeze(.08f); Slow(.45f, 1.6f);
            if (sa == STAR && sb == STAR) { Take(a); Take(b); for (int x = 0; x < W; x++) for (int y = 0; y < H; y++) Later(.1f + .07f * Mathf.Sqrt((x - c) * (x - c) + (y - r) * (y - r)), x, y); BoomFx(c, r, 5); Snd.Play((int)Sfx.Crown, .8f, .8f); Snd.Play((int)Sfx.Bomb, .7f, .7f); Rig.Shake(.8f); Big("LONG LIVE SUGAR!", 1); return true; }
            if (sa == STAR) { Take(a); int i = 0; for (int x = 0; x < W; x++) for (int y = 0; y < H; y++) if (K(x, y) == kb) { var p = g[x, y]; if (p.sp == NONE) { p.sp = sb == ROW || sb == COL ? 1 + rng.I(2) : sb; p.born = T + .04f * i; } Ray(c, r, x, y, .04f * i, kb); Later(.55f + .07f * i++, x, y); } Snd.Play((int)Sfx.Crown, .8f); Big("ROYAL!", .9f); return true; }
            Take(a); Take(b); bool la = sa <= COL, lb = sb <= COL;
            if (sa == FLYER && sb == FLYER) { for (int i = 0; i < 3; i++) Launch(kb, NONE, c, r); Big("OFF THEY GO!", .5f); }
            else if (sa == FLYER || sb == FLYER) { Launch(sa == FLYER ? a.k : b.k, sa == FLYER ? sb : sa, c, r); Big("SPECIAL DELIVERY!", .5f); }
            else if (la && lb) { Row(c, r, 0); Col(c, r, 0); Big("CROSSED!", .5f); }
            else if (la || lb) { for (int i = -1; i <= 1; i++) { if (r + i >= 0 && r + i < H) Row(c, r + i, .05f); if (c + i >= 0 && c + i < W) Col(c + i, r, .12f); } Big("CREAM STORM!", .8f); Rig.Shake(.5f); }
            else { Boom(c, r, 2); Big("KABOOM!", .8f); }
            return true;
        }

        void Cakes()
        {
            if (phase == Phase.Sweep) return; for (int c = 0; c < W; c++) if (Still(c, 0) && g[c, 0].k == CAKE) { var p = g[c, 0]; g[c, 0] = null; hold[c, 0] = T + .2f; AddScore(150); Say(150, new Vector2(c, 0)); CakeFx(c); Snd.Play((int)Sfx.Cake, .6f); if (goal == 3) Got(CAKE, c, 0); }
        }

        // ------------------------------------------------------------------ from stage to stage
        void Stages(float dt)
        {
            bool q = Quiet && Groups().Count == 0; calm = q ? calm + dt : 0; if (q && calm > .1f && phase == Phase.Play) chain = 0;
            if (phase == Phase.Play && q && calm > .05f)
            {
                if (moves <= 0) { phase = Phase.Lost; phaseT = 0; why = "stage " + level; trying = trying ?? why; if (preview) { Restart(true); return; } Snd.Play((int)Sfx.Out, .8f); Snd.Duck(.3f, .9f, .6f); EndRun(); Farewell(); return; }
                if (!Any()) Shuffle();
            }
            else if (phase == Phase.Won && q && phaseT > .35f) { phase = Phase.Bonus; phaseT = 0; chain = 0; Snd.Play((int)Sfx.Win, .7f); Big("STAGE " + level + " DONE!", 1); Cheer(); }
            else if (phase == Phase.Bonus && phaseT > .75f + .11f * bonus)
            {
                if (moves > 0) { bonus++; moves--; AddScore(100); for (int i = 0; i < 40; i++) { int c = rng.I(W), r = rng.I(H); var p = g[c, r]; if (p == null || p.k > 5 || p.sp != NONE) continue; p.sp = rng.Chance(.25f) ? BOMB : 1 + rng.I(2); p.born = T; Say(100, new Vector2(c, r)); Ray(6, 9, c, r, 0, p.k); break; } Snd.Play((int)Sfx.Coin, .4f, Snd.Step5(Mathf.Min(14, bonus))); }
                else { phase = Phase.Fire; phaseT = 0; bonus = 0; chain = 0; }
            }
            else if (phase == Phase.Fire && hits.Count == 0 && phaseT > .3f)
            {
                bool some = false; int i = 0; if (phaseT < 6) for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) if (Still(c, r) && Special(g[c, r])) { some = true; Later(.05f * i++, c, r); } if (!some && q) { phase = Phase.Sweep; phaseT = 0; for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) if (g[c, r] != null) g[c, r].v = -3; }
            }
        }
        int bonus; float stageT;
        /// <summary>No move left on the board: the sweets change places by themselves.</summary>
        void Shuffle()
        {
            var ps = new List<P>(); var at = new List<(int c, int r)>(); for (int c = 0; c < W; c++) for (int r = 0; r < H; r++) if (g[c, r].k < 6 && g[c, r].sp == NONE) { ps.Add(g[c, r]); at.Add((c, r)); }
            for (int go = 0; go < 300; go++) { if (go > 150) foreach (var p in ps) p.k = rng.I(colours); for (int i = ps.Count - 1; i > 0; i--) { int j = rng.I(i + 1); (ps[i], ps[j]) = (ps[j], ps[i]); } for (int i = 0; i < ps.Count; i++) g[at[i].c, at[i].r] = ps[i]; if (Groups().Count == 0 && Any()) break; }
            for (int i = 0; i < ps.Count; i++) { Go(ps[i], new Vector2(at[i].c, at[i].r), .45f, i % 2 == 0 ? 1 : -1); settling.Add(ps[i]); } Snd.Play((int)Sfx.Swap, .6f, .7f); Big("ALL CHANGE!", .5f);
        }

        // ------------------------------------------------------------------ the demo player sees every move and takes the most useful one
        float botT; int hc, hr, hd; bool Best(float noise, out int c, out int r, out int d)
        {
            float top = 0; c = r = d = 0; for (int x = 0; x < W; x++) for (int y = 0; y < H; y++) for (int i = 0; i < 2; i++) { if (x + DX[i] >= W || y + DY[i] >= H) continue; float w = Worth(x, y, DX[i], DY[i]); if (w <= 0) continue; w += noise * rng.F(); if (w > top) { top = w; c = x; r = y; d = i; } } return top > 0;
        }
        void BotStep(float dt)
        {
            botT -= dt; if (botT > 0 || phase != Phase.Play || moves <= 0 || !Quiet) return; if (clumsy > 0 && rng.Chance(.12f * clumsy)) { Try(rng.I(W), rng.I(H), DX[rng.I(4)], 0, true); botT = .8f; return; }
            if (Best(clumsy <= 0 ? .5f : 9 * clumsy, out int c, out int r, out int d)) { bool turn = rng.Chance(.5f); if (turn) Try(c + DX[d], r + DY[d], -DX[d], -DY[d], true); else Try(c, r, DX[d], DY[d], true); } botT = preview ? .30f : clumsy <= 0 ? .7f : rng.R(.9f, 1.8f) * (1 + .3f * clumsy);
        }

        // ------------------------------------------------------------------ the camera looks straight at the board, so that a finger is where it points
        static float PX = 48; float dist; const float HF = 26;
        float boardTop, boardX, extra;
        void SetCamera()
        {
            float h = Hud.H, top = Hud.Top + 66; PX = Mathf.Min(48.3f, (h - top - 14) / H); extra = h - top - 14 - PX * H; float cx = 181, above = extra > 60 ? extra * .60f : extra * .5f; boardTop = top + above; boardX = cx; float cy = h - (boardTop + PX * H / 2);
            float asp = Mathf.Min(cam.aspect, .72f), th = Mathf.Tan(HF * .5f * Mathf.Deg2Rad) / asp; dist = 206 / (PX * th * cam.aspect); Rig.hfov = HF; Rig.rot = Quaternion.identity; Rig.pos = new Vector3(3 - (cx - 206) / PX, 3.5f - (cy - h / 2) / PX, -dist);
        }
        /// <summary>The board's place under a point on the glass (y from below), or -1.</summary>
        Vector2Int Cell(Vector2 q) { float x = Rig.pos.x + (q.x - 206) / PX, y = Rig.pos.y + (q.y - Hud.H / 2) / PX; int c = Mathf.RoundToInt(x), r = Mathf.RoundToInt(y); return c < 0 || r < 0 || c >= W || r >= H ? new Vector2Int(-1, -1) : new Vector2Int(c, r); }
        Vector2 Glass(float c, float r) => new((c - Rig.pos.x) * PX + 206, (r - Rig.pos.y) * PX + Hud.H / 2);
        /// <summary>Where something must stand at depth z to be seen at this place of the picture (y from above).</summary>
        Vector3 Spot(float x, float y, float z) { float k = (dist + z) / dist / PX; return new Vector3(Rig.pos.x + (x - 206) * k, Rig.pos.y - (y - Hud.H / 2) * k, z); }
        static Vector3 At(float c, float r, float z = -.4f) => new(c, r, z);

#if UNITY_EDITOR
        Rng hr2; float next; bool hdown; Vector2 hto, hfrom; int hstep;
        public override bool Plays(string who, int run, float t)
        {
            if (who != "repeat" && who != "rest") return false; if (t < 0) { hr2 = new Rng(run + 3); next = .5f; hdown = false; return true; } if (who == "rest") { trying = "rests the finger"; if (t < 1 / 60f) Send(Bridge.Ev.Down, 180, 300); return true; }
            string[] name = { "the same swipe for ever", "swipes anywhere", "goes over the board row by row, swiping right", "goes over the board, swiping up", "swipes along the bottom row" }; int k = run % 5; trying = name[k]; if (t < next) return true;
            int style = run / 5 % 3; trying += style == 0 ? "" : style == 1 ? ", in small steps" : ", within one frame"; if (hdown) { hstep++; if (style == 1 && hstep < 5) { var m = Vector2.Lerp(hfrom, hto, hstep / 4f); Send(Bridge.Ev.Move, m.x, m.y); return true; } hdown = false; Send(Bridge.Ev.Move, hto.x, hto.y); Send(Bridge.Ev.Up, hto.x, hto.y); next = t + .16f; return true; }
            int n = (int)(t / .25f), c = k == 0 ? run % 6 : k == 1 ? hr2.I(W) : k == 4 ? n % 6 : n % W, r = k == 0 ? run / 5 % H : k == 1 ? hr2.I(H) : k == 4 ? 0 : n / W % H, d = k == 1 ? hr2.I(4) : k == 3 ? 1 : 0; var a = Glass(c, r); hto = a + new Vector2(DX[d], DY[d]) * PX * .8f; Send(Bridge.Ev.Down, a.x, a.y); if (style == 2) { Send(Bridge.Ev.Move, hto.x, hto.y); Send(Bridge.Ev.Up, hto.x, hto.y); next = t + .24f; return true; } hfrom = a; hstep = 0; hdown = true; next = t + (style == 1 ? .01f : .08f); return true;
        }
#endif
    }
}
