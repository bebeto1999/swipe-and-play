using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A casting shop. A steel plate with channels milled into it, held shut by brass bolts; a tap draws a bolt for good. Gold has to reach the mould. Lava burns gold away and ruins the mould; water turns lava into harmless stone.
    /// Twelve plates, one after another, each with less time; a ruined casting costs one of three moulds and the same plate comes again.
    /// </summary>
    public sealed partial class PinPull : Game
    {
        const int GOLD = 0, LAVA = 1, WATER = 2, STONE = 3, PLATES = 12, MOST = 3; const float R = .15f, WALL = .17f, BOLT = .15f, STEP = 1 / 120f, TALL = 9.6f, G = 24;
        struct Drop { public Vector2 p, was; public int kind; public bool gone; public float age; } struct Wall { public Vector2 a, b; } sealed class Bolt { public Vector2 a, b; public Vector2 end, tapped; public char id; public bool drawn; public float open; }
        /// <summary>A plate: what hangs in the left, middle and right column (upper, lower: g gold, l lava, w water), the ramps under the outer ones (w a wall, p a bolt, - none), whether a bolt slopes under the middle one, and one way to do it.</summary>
        readonly struct Plate { public readonly string l, c, r, sol; public readonly char rl, rr; public readonly bool lid; public Plate(string l, string c, string r, char rl, char rr, bool lid, string sol) { this.l = l; this.c = c; this.r = r; this.rl = rl; this.rr = rr; this.lid = lid; this.sol = sol; } }
        static readonly Plate[][] SHOP =
        {
            new[] { new Plate("", "g", "", '-', '-', false, "c") }, new[] { new Plate("g", "l", "", 'w', '-', false, "a"), new Plate("l", "", "g", 'w', 'w', false, "e") }, new[] { new Plate("", "lg", "", '-', '-', false, "c"), new Plate("g", "", "lg", 'p', 'w', false, "ae") },
            new[] { new Plate("", "g", "", '-', '-', true, "zc"), new Plate("l", "g", "", 'w', '-', true, "zc") }, new[] { new Plate("lg", "", "lg", 'w', 'w', false, "ae") }, new[] { new Plate("", "gl", "", '-', '-', true, "czd") },
            new[] { new Plate("w", "gl", "", 'w', '-', false, "acd"), new Plate("gl", "", "w", 'w', 'w', false, "eab") }, new[] { new Plate("g", "gl", "", 'w', '-', true, "czda") }, new[] { new Plate("l", "gl", "w", 'w', 'p', false, "ecd"), new Plate("w", "gl", "l", 'p', 'w', false, "acd") },
            new[] { new Plate("lw", "gl", "", 'w', '-', false, "acd") }, new[] { new Plate("lg", "gl", "", 'w', '-', true, "aczd") }, new[] { new Plate("gl", "gw", "", 'w', '-', false, "cabd"), new Plate("gl", "gl", "w", 'w', 'w', false, "ecabd") },
        };
        readonly List<Drop> drops = new(); readonly List<Wall> walls = new(); readonly List<Bolt> bolts = new(); readonly List<Vector4> solid = new(); Plate now; int plate, level, spare, row, best, gold0, inPot, lavaPot, need, pick; bool mirror, over, all, begun; string how = ""; public static float from; public static int variant = -1;
        float fuse, fuseAll, acc, entering, lone, wonT, lostT, held, hot, sy = 1, baseY, quiet; string why = ""; const float HEAD = .37f, NEAR = .85f, AGAIN = .3f;
        public override string Hand => "tap"; protected override float OverDelay => 1.9f; float High => Hud.H / PerUnit;

        protected override void Begin() { plate = level = preview ? 5 : Mathf.Clamp((int)from - 1, 0, PLATES - 1); spare = MOST - 1; row = best = 0; over = all = begun = false; how = ""; acc = lone = 0; cooled = 0; Layout(); LookBegin(); New(); }
        /// <summary>The plate fills the height there is, up to half as tall again.</summary>
        void Layout() { float top = High / 2 - (Hud.Top + 58) / PerUnit, low = -High / 2 + .35f, room = top - low; sy = Mathf.Clamp(room / (TALL + .3f), .9f, 1.35f); baseY = Mathf.Max(low, top - TALL * sy - 1.9f); if (top - TALL * sy < baseY) baseY = top - TALL * sy; }
        Vector2 V(float x, float y) => new(mirror ? -x : x, baseY + y * sy);
        void New() { var set = SHOP[plate]; pick = variant >= 0 ? variant % set.Length : rng.I(set.Length); mirror = rng.F() < .5f; Open(); }
        void Open()
        {
            now = SHOP[plate][pick]; drops.Clear(); walls.Clear(); bolts.Clear(); solid.Clear(); fuse = fuseAll = plate == 0 ? 14 : Mathf.Lerp(20, 13, plate / (PLATES - 1f)); entering = 1; wonT = lostT = held = hot = quiet = late = 0; why = ""; inPot = lavaPot = 0; int golds = 0; foreach (char k in now.l + now.c + now.r) if (k == 'g') golds++;
            void W(float ax, float ay, float bx, float by) => walls.Add(new Wall { a = V(ax, ay), b = V(bx, by) }); void B(char id, float ax, float ay, float bx, float by) => bolts.Add(new Bolt { id = id, a = V(ax, ay), b = V(bx, by), end = V(bx, by) });
            void Fill(char k, float x0, float x1, float y) { int n = k == 'g' ? golds > 1 ? 22 : 36 : k == 'l' ? 18 : 20; float y0 = V(0, y).y + BOLT + R + .02f; int per = (int)((x1 - x0 - 2 * WALL - 2 * R) / .31f) + 1; for (int i = 0; i < n; i++) { var p = new Vector2(V((x0 + x1) / 2, 0).x + (i % per - (per - 1) / 2f) * .31f + (i / per % 2 == 0 ? .05f : -.05f), y0 + i / per * .275f); drops.Add(new Drop { p = p, was = p, kind = k == 'g' ? GOLD : k == 'l' ? LAVA : WATER }); } }
            const float X = 4.55f, C = 1.5f, LOW = 5.35f, MID = 7.5f, HEM = 4.55f; W(-X, -2, -X, TALL); W(X, -2, X, TALL); W(-X, TALL, X, TALL); W(-C, HEM, -C, TALL); W(C, HEM, C, TALL); W(-C, .1f, C, .1f); W(-C, .1f, -C, 2); W(C, .1f, C, 2);
            void Column(string s, float x0, float x1, char low, char up) { if (s == "") { var a = V(x0, HEM); var b = V(x1, TALL); solid.Add(new Vector4(Mathf.Min(a.x, b.x), a.y, Mathf.Max(a.x, b.x), b.y)); return; } bool two = s.Length == 2; B(low, x0, LOW, x1, LOW); Fill(two ? s[1] : s[0], x0, x1, LOW); if (two) { B(up, x0, MID, x1, MID); Fill(s[0], x0, x1, MID); } }
            Column(now.l, -X, -C, 'a', 'b'); Column(now.c, -C, C, 'c', 'd'); Column(now.r, C, X, 'e', 'f'); void Ramp(char k, float side, char id) { if (k == '-') return; if (k == 'w') W(side * X, 4.0f, side * 1.75f, 2.45f); else B(id, side * X, 4.0f, side * 1.75f, 2.45f); } Ramp(now.rl, -1, 'x'); Ramp(now.rr, 1, 'y'); if (now.lid) B('z', -C, HEM - .20f, 2.05f, 3.0f);
            // where a pin ends at the head of the next one it is drawn shorter, so that nobody takes one for the other; the metal is still held by the whole of it
            foreach (var p in bolts) foreach (var q in bolts) if (q != p && (q.a - p.b).sqrMagnitude < .36f) p.end = p.b + (p.a - p.b).normalized * .60f;
            gold0 = 0; foreach (var d in drops) if (d.kind == GOLD) gold0++; need = Mathf.RoundToInt(gold0 * .7f); for (int i = 0; i < 90; i++) Flow(); NewPlate();
        }

        // ------------------------------------------------------------------ a tap draws the nearest bolt
        static float ToLine(Vector2 p, Vector2 a, Vector2 b, out float t) { var d = b - a; t = Mathf.Clamp01(Vector2.Dot(p - a, d) / Mathf.Max(1e-6f, d.sqrMagnitude)); return (p - a - d * t).magnitude; }
        /// <summary>How far a tap is from what is drawn of a pin: below 0 on it. On a round head no other pin can be nearer.</summary>
        static float Off(Bolt b, Vector2 p) { float k = Mathf.Min((p - b.a).magnitude - HEAD, ToLine(p, b.a, b.drawn ? Vector2.Lerp(b.end, b.a, Ease.S(b.open)) : b.end, out _) - BOLT); return b.drawn ? Mathf.Min(k, (p - b.tapped).magnitude - AGAIN) : k; }
        /// <summary>The nearest pin is drawn. One that is out already still takes the taps on what is seen of it and on the spot where it was tapped: a second tap is never a tap on its neighbour, but the empty place of a pin that is gone takes nothing from one that is there. Once the time is up nothing more is drawn.</summary>
        void Touch(Vector2 p) { if (entering > .05f || wonT > 0 || lostT > 0 || over || fuse <= 0) return; Bolt near = null; float d = NEAR; foreach (var b in bolts) { float k = Off(b, p); if (k < d) { d = k; near = b; } } if (near == null) Missed(p); else if (!near.drawn) { near.tapped = p; Pull(near); } }
        void Pull(Bolt b) { b.drawn = begun = true; quiet = 0; Pulled(b); }
        protected override void Step(float dt)
        {
            if (!Bot) foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) Touch(OnPlane(new Vector2(e.x, Hud.H - e.y))); Lively(dt); if (over) { lone += dt; if (preview && lone > 2.6f) Restart(true); }
            if (dt <= 0) return; acc = Mathf.Min(acc + dt, .1f); while (acc >= STEP) { acc -= STEP; Small(); }
        }
        void Small()
        {
            const float h = STEP; foreach (var b in bolts) if (b.drawn) b.open = Mathf.Min(1, b.open + h * 5); Flow(); if (over) return; if (entering > 0) { entering -= h * 2.4f; return; } if (Bot) BotMove(h);
            if (wonT > 0) { wonT += h; if (wonT > 1.5f) Next(); return; } if (lostT > 0) { lostT += h; if (lostT > 1.35f) { if (spare <= 0 || !begun && !Bot) { End(why); return; } spare--; Open(); } return; }
            if (lavaPot > 1) { hot += h; if (hot > .9f) { Ruin("LAVA IN THE MOULD"); return; } } else hot = Mathf.Max(0, hot - h); int left = 0; foreach (var d in drops) if (!d.gone && d.kind == GOLD) left++; if (left < need) { Ruin("NOT ENOUGH GOLD LEFT"); return; }
            if (inPot >= need && lavaPot == 0) { held += h; if (held > .75f) { Cast(); return; } } else held = 0; if (held > 0) return; fuse = Mathf.Max(0, fuse - h);
            // the time is up, or nothing moves any more: what is still pouring may finish first
            quiet = Pouring() ? 0 : quiet + h; if (fuse <= 0) { late += h; if (quiet > .3f || late > 4) Ruin("TOO SLOW"); } else if (quiet > .7f) { if (Dry_()) Ruin("NO WATER LEFT"); else if (bolts.TrueForAll(b => b.drawn)) Ruin("THE GOLD MISSED THE MOULD"); }
        }
        float late;
        /// <summary>Gold outside the mould that still moves, or a pin that has only just been drawn.</summary>
        bool Pouring() { foreach (var b in bolts) if (b.drawn && b.open < 1) return true; float top = V(0, 2.1f).y; const float still = .8f * STEP; foreach (var d in drops) if (d.kind == GOLD && !d.gone && (Mathf.Abs(d.p.x) > 1.5f || d.p.y > top) && (d.p - d.was).sqrMagnitude > still * still) return true; return false; }
        /// <summary>The water is gone, but gold still rests on lava that only water could have cooled, and without that gold the mould cannot be filled.</summary>
        bool Dry_()
        {
            if (now.lid || !(now.l + now.c + now.r).Contains('w')) return false; foreach (var d in drops) if (d.kind == WATER) return false; int free = 0; foreach (var d in drops) if (d.kind == GOLD) free++; string[] col = { now.l, now.c, now.r }; bool shut = false;
            for (int i = 0; i < 3; i++) { if (col[i] != "gl") continue; float mid = mirror ? 1 - i : i - 1; int lava = 0, gold = 0; foreach (var d in drops) if (Mathf.Abs(d.p.x - mid * 3) < 1.5f && d.p.y > V(0, 5.35f).y) { if (d.kind == LAVA) lava++; else if (d.kind == GOLD) gold++; } if (lava > 1) { shut = true; free -= gold; } } return shut && free < need;
        }
        void Cast() { wonT = .001f; row++; best = Mathf.Max(best, row); bool pure = inPot >= gold0 - 1; int pay = 40 + 10 * plate + Mathf.CeilToInt(Mathf.Max(0, fuse)) * 8 + (pure ? 30 : 0); AddScore(pay); Done(pay, pure); }
        void Ruin(string s) { why = s; lostT = .001f; row = 0; Ruined(); }
        void Next() { plate++; level = plate; if (plate >= PLATES) { all = true; plate = PLATES - 1; AddScore((spare + 1) * 150); End("ALL CAST"); return; } New(); }
        void End(string s) { how = s; over = true; lone = 0; Closed(); EndRun(); }

        // ------------------------------------------------------------------ what flows: round drops that push each other apart
        const int CX = 32, CY = 64; readonly int[] head = new int[CX * CY]; int[] next = new int[256]; readonly Drop[] d_ = new Drop[256];
        void Flow()
        {
            int n = Mathf.Min(256, drops.Count); drops.CopyTo(0, d_, 0, n); const float h = STEP, MAX = .125f; float floor = baseY - 1.2f; for (int i = 0; i < n; i++) { ref var d = ref d_[i]; if (d.gone) continue; var v = (d.p - d.was) * .9985f; v.y -= G * h * h; float m = v.magnitude; if (m > MAX) v *= MAX / m; d.was = d.p; d.p += v; }
            for (int it = 0; it < 3; it++)
            {
                System.Array.Fill(head, -1); for (int i = 0; i < n; i++) { if (d_[i].gone) continue; int c = Cell(d_[i].p); next[i] = head[c]; head[c] = i; }
                for (int i = 0; i < n; i++) { if (d_[i].gone) continue; int cx = Mathf.Clamp((int)((d_[i].p.x + 5) / .3125f), 0, CX - 1), cy = Mathf.Clamp((int)((d_[i].p.y - baseY + 2) / .3125f), 0, CY - 1); for (int gy = Mathf.Max(0, cy - 1); gy <= Mathf.Min(CY - 1, cy + 1); gy++) for (int gx = Mathf.Max(0, cx - 1); gx <= Mathf.Min(CX - 1, cx + 1); gx++) for (int j = head[gy * CX + gx]; j >= 0; j = next[j]) if (j > i) Meet(ref d_[i], ref d_[j]); }
                for (int i = 0; i < n; i++) { ref var d = ref d_[i]; if (d.gone) continue; foreach (var w in walls) Keep(ref d, w.a, w.b, WALL + R); foreach (var b in bolts) if (b.open < 1) Keep(ref d, b.a, Vector2.Lerp(b.b, b.a, b.open), BOLT + R); }
            }
            inPot = lavaPot = 0; float potTop = V(0, 2.1f).y; for (int i = 0; i < n; i++) { ref var d = ref d_[i]; if (d.gone) continue; d.age += h; if (d.p.y < floor) { d.gone = true; continue; } if (Mathf.Abs(d.p.x) < 1.5f && d.p.y < potTop) { if (d.kind == GOLD) inPot++; else if (d.kind == LAVA) lavaPot++; } }
            for (int i = 0; i < n; i++) drops[i] = d_[i]; drops.RemoveAll(d => d.gone); InPot();
        }
        int Cell(Vector2 p) => Mathf.Clamp((int)((p.y - baseY + 2) / .3125f), 0, CY - 1) * CX + Mathf.Clamp((int)((p.x + 5) / .3125f), 0, CX - 1);
        /// <summary>Lava that meets water turns to stone, and the stone carries the cold on. Every second drop crumbles, so that the mould does not fill with stone.</summary>
        int cooled; void Cool(ref Drop d) { if (cooled++ % 2 == 0) { d.kind = STONE; d.age = 0; } else d.gone = true; }
        void Dry() { for (int i = 0; i < 256 && i < drops.Count; i++) if (!d_[i].gone && d_[i].kind == WATER) { d_[i].gone = true; return; } }
        void Meet(ref Drop a, ref Drop b)
        {
            if (a.gone || b.gone) return; var d = b.p - a.p; float m = d.sqrMagnitude; const float D = 2 * R; if (m > D * D * 1.08f) return;
            if (a.kind != b.kind) { if (a.kind + b.kind == LAVA && (a.kind == LAVA || b.kind == LAVA)) { if (a.kind == GOLD) a.gone = true; else b.gone = true; Burnt((a.p + b.p) / 2); return; } if (a.kind + b.kind == LAVA + WATER && a.kind != STONE && b.kind != STONE) { if (a.kind == WATER) { a.gone = true; Cool(ref b); } else { b.gone = true; Cool(ref a); } Steam((a.p + b.p) / 2); return; }
                if (a.kind + b.kind == LAVA + STONE && (a.kind == LAVA || b.kind == LAVA) && (a.kind == LAVA ? b.age : a.age) > .07f) { if (a.kind == LAVA) Cool(ref a); else Cool(ref b); Dry(); Steam((a.p + b.p) / 2); return; } }
            if (m >= D * D) return; m = Mathf.Sqrt(m); if (m < 1e-4f) { d = new Vector2(.01f, .003f); m = d.magnitude; } var q = d / m * ((D - m) * .48f); a.p -= q; b.p += q;
        }
        static void Keep(ref Drop d, Vector2 a, Vector2 b, float r) { var e = b - a; float t = Mathf.Clamp01(((d.p.x - a.x) * e.x + (d.p.y - a.y) * e.y) / Mathf.Max(1e-6f, e.x * e.x + e.y * e.y)); float dx = d.p.x - a.x - e.x * t, dy = d.p.y - a.y - e.y * t, m = dx * dx + dy * dy; if (m >= r * r || m < 1e-8f) return; m = Mathf.Sqrt(m); d.p.x += dx / m * (r - m); d.p.y += dy / m * (r - m); }

        // ------------------------------------------------------------------ the demo
        float botT; void BotMove(float h) { botT += h; if (botT < 1.0f || wonT > 0) return; foreach (char c in now.sol) { var b = bolts.Find(q => q.id == c); if (b == null || b.drawn) continue; botT = 0; b.tapped = b.a; Pull(b); return; } }
    }
}
