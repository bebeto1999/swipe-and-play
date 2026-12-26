using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Patchwork monsters want to be one colour. A finger slides from a colour into the patch beside it, and the paint runs through that whole patch.
    /// There are only so many splashes for each monster and one clock for all. Each monster wishes for one colour (its ears and feet have it): ending in that one pays double.
    /// </summary>
    public sealed partial class ColourMatch : Game
    {
        enum Phase { Comes, Play, Glad, Goes, Wash, Ended }
        const float START = 40, FULL = 60, LOST = 3; const int N = 5;
        static readonly int[] DX = { 1, 0, -1, 0 }, DY = { 0, 1, 0, -1 };
        // bodies, the top row first; the eyes stand on the top row at the two places marked o
        static readonly string[][][] BODIES =
        {
            new[] { new[] { "#oo#", "####", "####", "####" }, new[] { "#o#o#", "#####", "#####", " ### " } },
            new[] { new[] { " o#o ", "#####", "#####", "#####", "## ##" }, new[] { "#o#o#", "#####", "#####", "#####", " ### " }, new[] { " o##o ", "######", "######", " #### ", " #### " } },
            new[] { new[] { " o##o ", "######", "######", "######", "######", "##  ##" }, new[] { "#o##o#", "######", "##  ##", "##  ##", "######", " #### " }, new[] { " o###o ", "#######", "#######", " ##### ", " ##### ", " ## ## " } },
            new[] { new[] { " o###o ", "#######", "#######", "#######", "#######", "#######", "##   ##" }, new[] { "#o###o#", "#######", "### ###", "##   ##", "### ###", "#######", " ##### " }, new[] { "  o#o  ", " ##### ", "#######", "#######", "#######", " ##### ", "###.###".Replace('.', ' ') } }
        };
        static readonly int[] MOVES = { 1, 2, 2, 3, 3, 4, 3, 4, 5, 4, 5, 6, 5, 6, 6, 5, 7, 6 };
        static int Need(int n) => MOVES[n < MOVES.Length ? n : MOVES.Length - 6 + (n - MOVES.Length) % 6];
        static int Tier(int n) => n < 3 ? 0 : n < 6 ? 1 : n < 10 ? 2 : 3;
        static int Colours(int n) => n < 2 ? 2 : n < 5 ? 3 : n < 9 ? 4 : 5;
        static int Spare(int n) => n == 0 ? 1 : n < 9 && Need(n) > 2 ? 1 : 0;
        /// <summary>What a finished monster gives back on the clock: always less than before, so that every run ends.</summary>
        static float Bonus(int n, int k) => (1.3f + 1.05f * k) * Mathf.Max(.15f, 1 - .055f * Mathf.Max(0, n - 3));

        int W, H, level, need, splashes, spare, wish, streak, bestStreak, done, tries, twice; int[] col = new int[0], first = new int[0]; bool[] on = new bool[0]; Vector2Int eyeA, eyeB; int body;
        Phase phase; float phaseT, left, idle, endT; bool wished; readonly List<(int from, int to)> plan = new(); int planAt; int Mult => Mathf.Min(4, 1 + streak / 2);
        int At(int c, int r) => c < 0 || r < 0 || c >= W || r >= H ? -1 : c + r * W;

        protected override bool DragMode => true; public override string Hand => "swipe"; protected override float OverDelay => 1.9f;

        protected override void Begin()
        {
            level = preview ? 5 : 0; if (from > 0) level = from; streak = preview ? 2 : 0; done = bestStreak = twice = 0; left = START; idle = endT = 0; tries = 0; mine = default; other = default; bot = default; family.Clear(); if (preview) for (int i = 0; i < 4; i++) family.Add(new Mini { c = i, t = 9 }); wished = false; LookBegin(); New(); Place();
        }
        /// <summary>For the harness: `set.from=9` starts at that monster.</summary>
        public static int from;

        // ------------------------------------------------------------------ a new monster: painted backwards, so that it can always be done in `need` splashes
        void New()
        {
            need = Mathf.Max(1, Need(level) - (tries >= 2 ? 1 : 0)); tries = 0; var set = BODIES[Tier(level)]; body = rng.I(set.Length); var rows = set[body]; H = rows.Length; W = rows[0].Length; col = new int[W * H]; on = new bool[W * H]; int eyes = 0;
            for (int r = 0; r < H; r++) for (int c = 0; c < W; c++) { char ch = rows[H - 1 - r][c]; if (ch == ' ') continue; on[c + r * W] = true; if (ch == 'o') { if (eyes++ == 0) eyeA = new Vector2Int(c, r); else eyeB = new Vector2Int(c, r); } }
            var pal = new List<int> { 0, 1, 2, 3, 4 }; for (int i = 4; i > 0; i--) { int j = rng.I(i + 1); (pal[i], pal[j]) = (pal[j], pal[i]); } if (pal[0] == wish && level > 0) (pal[0], pal[1]) = (pal[1], pal[0]); wish = pal[0]; int colours = Colours(level);
            for (int go = 0; go < 60; go++) { plan.Clear(); for (int i = 0; i < col.Length; i++) col[i] = on[i] ? wish : -1; int k = 0; for (; k < need; k++) if (!Split(pal, colours, k)) break; if (k == need && Distinct(col) >= Mathf.Min(colours, need + 1)) break; }
            plan.Reverse(); planAt = 0; if (need > 2) { var quick = Search(col, need - 1, 24, -1); if (quick.steps < need) { need = quick.steps; planAt = 99; } } first = (int[])col.Clone(); spare = Spare(level); splashes = need + spare; phase = Phase.Comes; phaseT = 0; idle = 0; Arrive();
        }
        readonly List<int> bag = new(), hold = new(); int[] mark = new int[64];
        /// <summary>One splash backwards: a piece of one patch gets another colour, best where it cuts the rest of the patch apart.</summary>
        bool Split(List<int> pal, int colours, int k)
        {
            int[] bestCells = null; int bestCol = 0, bestFrom = 0; float best = -1;
            for (int go = 0; go < 26; go++)
            {
                int seed = rng.I(col.Length); if (!on[seed]) continue; int a = col[seed]; Flood(col, seed, bag); if (bag.Count < 4) continue; int b = pal[rng.I(colours)]; if (b == a) continue; int want = Mathf.Clamp(Mathf.RoundToInt(bag.Count * rng.R(.18f, .5f)), 2, 14); bool line = rng.Chance(.6f); int dir = rng.I(2);
                hold.Clear(); hold.Add(seed); for (int i = 0; i < 60 && hold.Count < want; i++) { int c = hold[line ? hold.Count - 1 - (rng.Chance(.25f) ? rng.I(hold.Count) : 0) : rng.I(hold.Count)]; int d = line && rng.Chance(.75f) ? dir + 2 * rng.I(2) : rng.I(4), q = At(c % W + DX[d], c / W + DY[d]); if (q >= 0 && on[q] && col[q] == a && !hold.Contains(q)) hold.Add(q); }
                if (hold.Count < 2 || hold.Count >= bag.Count) continue; bool touches_ = false; foreach (int c in hold) for (int d = 0; d < 4; d++) { int q = At(c % W + DX[d], c / W + DY[d]); if (q >= 0 && on[q] && col[q] == b && !hold.Contains(q)) touches_ = true; } if (touches_) continue;
                var was = (int[])col.Clone(); foreach (int c in hold) col[c] = b; int parts = 0, small = 0, src = -1; System.Array.Clear(mark, 0, mark.Length); foreach (int c in bag) { if (col[c] != a || mark[c] != 0) continue; Flood(col, c, tmp); foreach (int q in tmp) mark[q] = 1; parts++; if (tmp.Count < 2) small++; src = src < 0 || rng.Chance(.5f) ? c : src; }
                float good = parts - .8f * small + rng.F() * 1.2f + (Distinct(col) > k + 1 ? .8f : 0); col = was; if (good > best) { best = good; bestCells = hold.ToArray(); bestCol = b; bestFrom = src; }
            }
            if (bestCells == null) return false; int into = bestCells[0]; foreach (int c in bestCells) col[c] = bestCol; plan.Add((bestFrom, into)); return true;
        }
        readonly List<int> tmp = new(); static readonly int[] seen = new int[64]; static int seenAt;
        void Flood(int[] g, int at, List<int> to) { to.Clear(); seenAt++; to.Add(at); seen[at] = seenAt; int c = g[at]; for (int i = 0; i < to.Count; i++) for (int d = 0; d < 4; d++) { int q = At(to[i] % W + DX[d], to[i] / W + DY[d]); if (q >= 0 && seen[q] != seenAt && g[q] == c) { seen[q] = seenAt; to.Add(q); } } }
        static int Distinct(int[] g) { int m = 0, n = 0; foreach (int c in g) if (c >= 0 && (m & 1 << c) == 0) { m |= 1 << c; n++; } return n; }
        int Patches(int[] g) { int n = 0; System.Array.Clear(mark, 0, mark.Length); for (int i = 0; i < g.Length; i++) if (g[i] >= 0 && mark[i] == 0) { Flood(g, i, tmp); foreach (int q in tmp) mark[q] = 1; n++; } return n; }
        /// <summary>Does the patch of cell t touch the patch of cell s, and has it another colour?</summary>
        bool Beside(int s, int t) { if (s < 0 || t < 0 || col[s] < 0 || col[t] < 0 || col[s] == col[t]) return false; Flood(col, s, bag); foreach (int c in bag) mark[c] = -7; Flood(col, t, tmp); bool ok = false; foreach (int c in tmp) for (int d = 0; d < 4; d++) { int q = At(c % W + DX[d], c / W + DY[d]); if (q >= 0 && mark[q] == -7) ok = true; } foreach (int c in bag) mark[c] = 0; return ok; }

        // ------------------------------------------------------------------ the finger. Each of two fingers has a stroke of its own, so quick players may lift one late
        struct Stroke { public bool on, looked, lifted, back; public Vector2 a, last; public int src, cur, first; public float t, end; }
        Stroke mine, other;
        void Down(ref Stroke s, Vector2 p, float age) { s = new Stroke { on = true, a = p, last = p, src = -1, cur = -1, first = -1, t = T - age }; Resolve(ref s); }
        /// <summary>The monster can be seen where it will stand, although it is not to be painted yet: a stroke begun now keeps its beginning.</summary>
        bool Nearly => phase == Phase.Wash || phase == Phase.Comes && phaseT > .2f;
        /// <summary>A stroke begun a little too early is made up for as soon as the monster may be painted; a finger that lay there before counts from where it lies then.</summary>
        void Resolve(ref Stroke s) { if (!s.on || s.looked || phase != Phase.Play) return; Opens(ref s); if (s.src >= 0) Touched(s.src); if (s.lifted) Up(ref s, s.last, T - s.end); }
        void Opens(ref Stroke s) { var p = s.last; s.looked = true; s.back = false; s.cur = s.first = -1; s.src = Cell(s.a, true); s.last = s.a; Move(ref s, p); }
        /// <summary>The other finger's stroke after a splash: its patch may be another one now.</summary>
        void Again(ref Stroke s) { if (!s.on) return; if (phase == Phase.Play && s.looked) Opens(ref s); else s.looked = false; }
        void Move(ref Stroke s, Vector2 p)
        {
            if (!s.on) return; if (!s.looked) { s.last = p; if (!Nearly) s.a = p; return; } if (s.src < 0) { s.last = p; return; } float len = (p - s.last).magnitude; int n = Mathf.Clamp(Mathf.CeilToInt(len / (cellPx * .2f)), 1, 60);
            for (int i = 1; i <= n; i++) { int c = Cell(Vector2.Lerp(s.last, p, i / (float)n), false); if (c < 0) continue; if (col[c] == col[s.src] && Same(c, s.src)) { if (s.cur >= 0) s.back = true; s.cur = s.first = -1; continue; } if (c != s.cur && Beside(s.src, c)) { s.cur = c; if (s.first < 0) s.first = c; } } s.last = p;
        }
        bool Same(int a, int b) { Flood(col, a, tmp); return tmp.Contains(b); }
        void Up(ref Stroke s, Vector2 p, float age)
        {
            if (!s.on) return; Move(ref s, p); if (!s.looked && phase == Phase.Comes && Nearly) { s.lifted = true; s.end = T - age; return; } s.on = false; if (s.src < 0 || !s.looked || phase != Phase.Play) return; int to = T - age - s.t < .2f && s.first >= 0 ? s.first : s.cur; var way = p - s.a; bool quick = T - age - s.t < .35f;
            if (to < 0 && quick && !s.back && way.magnitude > cellPx * .33f) { way.Normalize(); for (float d = .1f; d < 4 && to < 0; d += .15f) { int c = Cell(p + way * d * cellPx, false); if (c >= 0 && Beside(s.src, c)) to = c; else if (c >= 0 && !Same(c, s.src)) break; } }
            if (to >= 0 && col[s.src] >= 0 && Beside(s.src, to)) Paint(s.src, to); else Nothing(s.src);
        }
        void Hands()
        {
            foreach (var e in touches)
            {
                var p = new Vector2(e.x, e.y); switch (e.type)
                {
                    case Bridge.Ev.Down: Down(ref mine, p, e.age); break; case Bridge.Ev.Move: Move(ref mine, p); break; case Bridge.Ev.Up: Up(ref mine, p, e.age); break; case Bridge.Ev.Cancel: mine.on = false; break;
                    case Bridge.Ev.Down2: Down(ref other, p, e.age); break; case Bridge.Ev.Move2: Move(ref other, p); break; case Bridge.Ev.Up2: Up(ref other, p, e.age); break; case Bridge.Ev.Cancel2: other.on = false; break;
                }
            }
            Resolve(ref mine); Resolve(ref other);
        }
        protected override void Halted() { mine = other = default; }
        protected override void TouchedBack() { if (!finger.held) return; Down(ref mine, finger.start, 0); Move(ref mine, finger.pos); }

        // ------------------------------------------------------------------ the rules
        void Paint(int src, int to)
        {
            int c = col[src]; Flood(col, to, bag); var into = bag.ToArray(); int before = Patches(col); Wave(into, Entry(src, into), c); foreach (int q in into) col[q] = c; int joined = before - Patches(col); splashes--; idle = 0; if (planAt < plan.Count) { if (Same(plan[planAt].to, to) && c == col[plan[planAt].from]) planAt++; else planAt = 99; }
            Splash(into, c, joined);
            if (Distinct(col) == 1) Solved(c); else if (splashes < Distinct(col) - 1) Failed(); Again(ref mine); Again(ref other);
        }
        /// <summary>A failed monster costs what it says, down to the end: the clock never goes up here, and without time left the run is over.</summary>
        void Failed() { phase = Phase.Wash; phaseT = 0; streak = 0; tries++; left = Mathf.Max(0, left - LOST); Sad(); if (left <= 0) Stop(); }
        void Stop() { left = 0; phase = Phase.Ended; phaseT = 0; Finish(); EndRun(); }
        int Entry(int src, int[] into) { int best = into[0]; float d = 1e9f; foreach (int q in into) for (int k = 0; k < 4; k++) { int o = At(q % W + DX[k], q / W + DY[k]); if (o < 0 || col[o] != col[src]) continue; float e = (new Vector2(q % W, q / W) - new Vector2(src % W, src / W)).sqrMagnitude; if (e < d) { d = e; best = q; } } return best; }
        void Solved(int c)
        {
            wished = c == wish; streak++; bestStreak = Mathf.Max(bestStreak, streak); done++; if (wished) twice++; int points = (100 * need + 50 * Mathf.Max(0, splashes - spare)) * Mult * (wished ? 2 : 1); AddScore(points); float more = Bonus(level, need) * (wished ? 1.25f : 1); left = Mathf.Min(FULL, left + more); phase = Phase.Glad; phaseT = 0; Happy(points, more, c);
        }
        protected override void Step(float dt)
        {
            Place(); phaseT += dt; Lively(dt); if (phase == Phase.Ended) { endT += dt; if (preview && endT > 2) Restart(true); return; }
            if (Bot) BotStep(dt); else Hands();
            switch (phase)
            {
                case Phase.Comes: if (phaseT > .42f) { phase = Phase.Play; phaseT = 0; } break;
                case Phase.Play: float was = left; left -= dt; idle += dt; if (left < 5 && Mathf.Ceil(left) != Mathf.Ceil(was) && left > 0) Tick(); if (left <= 0) Stop(); break;
                case Phase.Glad: if (phaseT > .85f) { phase = Phase.Goes; phaseT = 0; family.Add(new Mini { c = col[eyeA.x + eyeA.y * W], t = 0, crowned = wished }); } break;
                case Phase.Goes: if (phaseT > .3f) { if (tries < 2) level++; New(); } break;
                case Phase.Wash: if (phaseT > .45f) { phaseT = 0; if (tries >= 2) phase = Phase.Goes; else { Washed(); System.Array.Copy(first, col, col.Length); splashes = need + spare; planAt = 0; phase = Phase.Play; } } break; // painted back, and at once to be painted again; after two failures an easier one comes
            }
        }

        // ------------------------------------------------------------------ looking ahead: for the demo and the simulated players
        struct Node { public int[] g; public int from, to; public float worth; }
        /// <summary>The best splash as far as it sees: keeps the `width` most promising pictures at every step.</summary>
        (int from, int to, int steps) Search(int[] start, int depth, int width, int target)
        {
            var now = new List<Node> { new Node { g = start, from = -1 } }; var all = new List<Node>(); var pat = new List<int>(); var known = new HashSet<long>(); Node best = default;
            for (int step = 1; step <= depth; step++)
            {
                all.Clear(); foreach (var n in now)
                {
                    var done_ = new bool[n.g.Length]; for (int i = 0; i < n.g.Length; i++)
                    {
                        if (n.g[i] < 0 || done_[i]) continue; Flood(n.g, i, pat); int near = 0; var side = new int[N]; foreach (int q in pat) { done_[q] = true; for (int d = 0; d < 4; d++) { int o = At(q % W + DX[d], q / W + DY[d]); if (o >= 0 && n.g[o] >= 0 && n.g[o] != n.g[i]) { near |= 1 << n.g[o]; side[n.g[o]] = o; } } }
                        for (int c = 0; c < N; c++) { if ((near & 1 << c) == 0) continue; var g = (int[])n.g.Clone(); foreach (int q in pat) g[q] = c; long key = 0; foreach (int v in g) key = key * 1000003 + v + 2; if (!known.Add(key)) continue; int p = Patches(g); var m = new Node { g = g, from = n.from < 0 ? side[c] : n.from, to = n.from < 0 ? i : n.to, worth = p + Distinct(g) * .6f - (target >= 0 && System.Array.IndexOf(g, target) < 0 ? -4 : 0) }; if (p == 1 && (target < 0 || g[m.to] == target)) return (m.from, m.to, step); all.Add(m); }
                    }
                }
                if (all.Count == 0) break; all.Sort((x, y) => x.worth.CompareTo(y.worth)); if (step == 1) best = all[0]; now.Clear(); for (int i = 0; i < Mathf.Min(width, all.Count); i++) now.Add(all[i]); best = step == 1 ? now[0] : best; if (step == depth) best = now[0];
            }
            return best.g == null ? (-1, -1, 99) : (best.from, best.to, 99);
        }
        struct BotHand { public bool on; public float t, wait; public int from, to; public Vector2 a, b; } BotHand bot;
        void BotStep(float dt)
        {
            if (phase != Phase.Play) { bot.on = false; bot.wait = preview ? .30f : .25f; return; } if (!bot.on) { if ((bot.wait -= dt) > 0) return; var (f, t) = planAt < plan.Count ? plan[planAt] : (-1, -1); if (f < 0 || !Beside(f, t)) { var m = Search(col, splashes, 24, -1); f = m.from; t = m.to; } if (f < 0) return; bot = new BotHand { on = true, from = f, to = t }; Flood(col, t, tmp); int e = Entry(f, tmp.ToArray()); for (int d = 0; d < 4; d++) { int o = At(e % W + DX[d], e / W + DY[d]); if (o >= 0 && col[o] == col[f]) { bot.a = Glass(o); break; } } bot.b = Glass(e); Touched(f); }
            bot.t += dt; if (bot.t < .34f) return; bot.on = false; bot.wait = preview ? .30f : .22f + clumsy * rng.R(.2f, .8f); Paint(bot.from, bot.to);
        }
    }
}
