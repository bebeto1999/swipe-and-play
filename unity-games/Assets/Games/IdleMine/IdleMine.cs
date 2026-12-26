using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// One deep dig, a thousand metres in about ninety seconds. The machine bores down by itself; the thumb steers it along the veins and round the rocks. What is left beside the shaft the crew fetches: they dig their own galleries.
    /// The lamp burns down and oil cans fill it; a rock or a worm costs light. Five times the shaft forks: left or right is a choice of a better mine.
    /// </summary>
    public sealed partial class IdleMine : Game
    {
        const int ZONES = 6, NUGGET = 0, GEM = 1, TREASURE = 2, CAN = 3; const float ZONE = 80, DEEP = ZONE * ZONES, EDGE = 4.45f, STEP = 1 / 120f; enum Gift { Crew, Drill, Oil, Magnet, Luck }
        sealed class Find { public Vector2 p; public int kind, colour; public Vein vein; public bool gone, claimed, pulled; public float seen; } sealed class Vein { public int all, got; public bool whole = true; } sealed class Rock { public Vector2 p; public float r, turn; public bool gone; } sealed class Worm { public float y, phase, speed, wide; public bool hit; public Vector2 At(float t, float back) => new(Mathf.Sin((t - back) * speed + phase) * wide, y + Mathf.Sin((t - back) * 3.1f + phase) * .35f); }
        sealed class Miner { public Vector2 p; public Find goal; public float work, face = 1; } sealed class Fork { public float y; public Gift l, r; public bool done; public float t; public int side; }
        readonly List<Find> finds = new(); readonly List<Rock> rocks = new(); readonly List<Worm> worms = new(); readonly List<Miner> crew = new(); readonly List<Fork> forks = new();
        float dig, x, xWas, oil, acc, time, made, slow, lone, hurt, veinX, nextCan, nextRock, nextVein, nextWorm, still, magnet, luck; int drill, treasures, level, nuggets, crewGot; bool over, all; bool begun => TouchedYet; string how = ""; float stillAt; public static float from; readonly float[] shaft = new float[2048];
        public override string Hand => "drag"; protected override bool AnyThumb => true; protected override float OverDelay => 1.9f; float High => Hud.H / PerUnit; float Y0 => Mathf.Min(High / 2 - 4.6f, High * .17f); float Wide => .50f + .15f * drill; int Zone => Mathf.Clamp((int)(dig / ZONE), 0, ZONES - 1); float Speed => Mathf.Lerp(4.3f, 6.9f, Mathf.Clamp01(dig / DEEP)); float Burn => Mathf.Lerp(1 / 21f, 1 / 10.7f, Mathf.Clamp01(dig / DEEP));

        protected override void Begin()
        {
            finds.Clear(); rocks.Clear(); worms.Clear(); crew.Clear(); forks.Clear(); dig = -2.6f; x = xWas = acc = time = slow = lone = hurt = still = aim = magnet = 0; luck = 1; oil = 1; drill = treasures = nuggets = crewGot = level = 0; over = all = false; how = ""; stillAt = 0; botN = 0; botTo = 0; float at = preview ? 1.15f : from; if (at > 0) dig = at * ZONE + 2; made = Mathf.Max(6, dig + 5); veinX = rng.R(-2, 2); nextVein = made; nextCan = made + 9; nextRock = made + 6; nextWorm = ZONE * 2 + 14; for (int i = 0; i < shaft.Length; i++) shaft[i] = 0;
            var bag = new List<Gift> { Gift.Drill, Gift.Oil, Gift.Magnet, Gift.Luck }; for (int i = 1; i < ZONES; i++) { var g = i is 1 or 3 or 5 ? Gift.Crew : bag[rng.I(bag.Count)]; bag.Remove(g); var o = bag[rng.I(bag.Count)]; bag.Remove(o); if (bag.Count < 2) bag = new List<Gift> { Gift.Drill, Gift.Oil, Gift.Magnet, Gift.Luck }; bool f = rng.F() < .5f; forks.Add(new Fork { y = i * ZONE, l = f ? g : o, r = f ? o : g }); } foreach (var f in forks) if (f.y < dig + 3) f.done = true;
            Hire(); if (at > 0) for (int i = 0; i < 2; i++) Hire(); LookBegin(); Make();
        }
        void Hire() => crew.Add(new Miner { p = new Vector2(x, dig - 1.2f - crew.Count * .8f) });

        // ------------------------------------------------------------------ what lies in the earth
        bool ForkNear(float y, float room) { foreach (var f in forks) if (Mathf.Abs(f.y - y) < room) return true; return false; }
        void Make()
        {
            float to = dig + High + 6; while (made < to && made < DEEP - 5)
            {
                made += .5f; float y = made; int z = Mathf.Clamp((int)(y / ZONE), 0, ZONES - 1); if (ForkNear(y, 7)) { nextVein = Mathf.Max(nextVein, y + 1); nextCan = Mathf.Max(nextCan, y + 1); nextRock = Mathf.Max(nextRock, y + 2); nextWorm = Mathf.Max(nextWorm, y + 3); continue; }
                if (y >= nextVein)
                {
                    // a vein: a bent row of nuggets with a gem at its end; sometimes a second, poorer one on the other side for the crew
                    int n = rng.I(4) + 5; float px = Mathf.Clamp(veinX, -3.4f, 3.4f), lean = rng.R(-.75f, .75f), bend = rng.R(-.16f, .16f); if (px * lean > 0 && Mathf.Abs(px) > 2) lean = -lean; var v = new Vein { all = n }; int c = (z + rng.I(3)) % 5; for (int i = 0; i < n; i++) { var at = new Vector2(px, y + i * .95f); rocks.RemoveAll(r => (r.p - at).magnitude < r.r + .85f); finds.Add(new Find { p = new Vector2(px, y + i * .95f), kind = i == n - 1 ? GEM : NUGGET, colour = c, vein = v }); lean = Mathf.Clamp(lean + bend, -.85f, .85f); px += lean * .95f; if (Mathf.Abs(px) > 3.8f) { px = Mathf.Sign(px) * 3.8f; lean = -lean * .7f; } }
                    float end = y + n * .95f; veinX = Mathf.Clamp(px + rng.R(1.6f, 3.6f) * (rng.F() < .5f ? -1 : 1), -3.6f, 3.6f); if (Mathf.Abs(veinX - px) < 1.4f) veinX = px > 0 ? px - 2.6f : px + 2.6f; int side = rng.I(3) + 2, d = (c + 2) % 5; for (int i = 0; i < side; i++) { float qy = rng.R(y, end), qx = rng.R(-4, 4); if (Free(new Vector2(qx, qy), .8f)) finds.Add(new Find { p = new Vector2(qx, qy), kind = NUGGET, colour = d }); } nextVein = end + rng.R(1.2f, 2.6f);
                }
                if (y >= nextCan) { var p = Spot(y, .8f); if (Mathf.Abs(p.x) > 3.4f) p.x *= .85f; rocks.RemoveAll(r => (r.p - p).magnitude < r.r + 1.05f); finds.Add(new Find { p = p, kind = CAN }); nextCan = y + Mathf.Lerp(16, 20, y / DEEP) + rng.R(-2, 2); }
                if (y >= nextRock) { float r = rng.R(.55f, .72f) + .045f * z; var p = Spot(y + 1, r + .35f); if (Free(p, r + .3f)) rocks.Add(new Rock { p = p, r = r, turn = rng.R(0, 6.28f) }); nextRock = y + Mathf.Lerp(4.6f, 2.1f, y / DEEP) * rng.R(.7f, 1.3f); }
                if (y >= nextWorm) { worms.Add(new Worm { y = y + 2, phase = rng.R(0, 6.28f), speed = Mathf.Lerp(.95f, 1.35f, y / DEEP), wide = 3.6f }); nextWorm = y + rng.R(24, 34); }
                float tz = z * ZONE + 46; if (y >= tz && y < tz + .5f) { var p = Spot(y, 1.4f); rocks.RemoveAll(r => (r.p - p).magnitude < r.r + 1.7f); worms.RemoveAll(m => Mathf.Abs(m.y - y) < 3); finds.Add(new Find { p = p, kind = TREASURE, colour = z }); }
            }
            finds.RemoveAll(f => f.gone && f.p.y < dig || f.p.y < dig - High); rocks.RemoveAll(r => r.p.y < dig - High); worms.RemoveAll(w => w.y < dig - High);
        }
        bool Free(Vector2 p, float r) { foreach (var f in finds) { float e = r + (f.kind == TREASURE ? 1.5f : f.kind == CAN ? .7f : .4f); if (!f.gone && (f.p - p).sqrMagnitude < e * e) return false; } foreach (var k in rocks) if ((k.p - p).sqrMagnitude < (r + k.r + .5f) * (r + k.r + .5f)) return false; return true; }
        Vector2 Spot(float y, float r) { var p = new Vector2(0, y); for (int i = 0; i < 12; i++) { p = new Vector2(rng.R(-3.9f, 3.9f), y); if (Free(p, r)) break; } return p; }

        // ------------------------------------------------------------------ the run
        float lastX; protected override void TouchedBack() => lastX = finger.pos.x;
        void Steer() { foreach (var e in touches) { if (e.type == Bridge.Ev.Down) lastX = e.x; else if (e.type == Bridge.Ev.Move) { Push((e.x - lastX) / PerUnit * 1.3f); lastX = e.x; } } } float aim; void Push(float d) => aim = Mathf.Clamp(aim + d, -EDGE, EDGE);
        protected override void Step(float dt)
        {
            if (!Bot) Steer(); Lively(dt); if (over) { lone += dt; if (preview && lone > 2.6f) Restart(true); } if (dt <= 0) return; acc = Mathf.Min(acc + dt, .1f); while (acc >= STEP) { acc -= STEP; Small(); }
        }
        float ShaftAt(float y) => shaft[Mathf.Clamp((int)((y + 8) * 4), 0, 2047)];
        void Small()
        {
            const float h = STEP; time += h; hurt = Mathf.Max(0, hurt - h); foreach (var c in crew) Work(c, h); if (over) return; if (Bot) BotMove(h); slow = Mathf.Max(0, slow - h); float v = Speed * (slow > 0 ? .35f : 1); xWas = x; x = Mathf.MoveTowards(x, aim, 15 * h); int s0 = (int)((dig + 8) * 4); dig += v * h; int s1 = Mathf.Min(2047, (int)((dig + 8) * 4)); for (int i = Mathf.Max(0, s0); i <= s1; i++) shaft[i] = x; still += h; if (Mathf.Abs(aim - stillAt) > .12f) { stillAt = aim; still = 0; } Carve(new Vector2(x, dig), Wide + .05f); level = Zone;
            if (dig > 0) { oil -= Burn * h; if (oil <= 0) { oil = 0; End("THE LAMP WENT OUT"); return; } } Make();
            // Ahead of a machine that is not steered a rock is laid before long: below the lower edge of the picture, and only where nothing lies that could be fetched
            if (still > 2.8f && dig > 3) for (float ry = dig + High / 2 + Y0 + 1.6f; ry < Mathf.Min(made - 1.5f, DEEP - 6); ry += .5f) { var p = new Vector2(x, ry); if (ForkNear(ry, 5) || !Free(p, 1.05f)) continue; still = .8f; rocks.Add(new Rock { p = p, r = .75f, turn = time }); break; }
            var me = new Vector2(x, dig); foreach (var f in finds) { if (f.gone) continue; float far = (f.p - me).magnitude, reach = Wide + (f.kind == TREASURE ? .75f : .28f); if (magnet > 0 && f.kind != TREASURE && far < 1.1f + magnet * .7f) { f.p = Vector2.MoveTowards(f.p, me, 11 * h); f.pulled = true; } if (far < reach) Take(f, true); else if (f.vein != null && f.p.y < dig - 1.2f) f.vein.whole = false; }
            foreach (var r in rocks) if (!r.gone && (r.p - me).sqrMagnitude < (r.r + Wide * .78f) * (r.r + Wide * .78f)) { r.gone = true; oil -= .13f; slow = .38f; hurt = .5f; Crushed(r); if (oil <= 0) { oil = 0; End("A ROCK PUT OUT THE LAMP"); return; } }
            foreach (var w in worms) { if (w.hit || Mathf.Abs(w.y - dig) > 1.6f) continue; for (int i = 0; i < 7; i++) if ((w.At(time, i * .16f) - me).sqrMagnitude < (.42f + Wide * .7f) * (.42f + Wide * .7f)) { w.hit = true; oil -= .18f; slow = .3f; hurt = .5f; Bitten(w); if (oil <= 0) { oil = 0; End("A WORM ATE THE LIGHT"); return; } break; } }
            foreach (var f in forks) if (!f.done && dig >= f.y) { f.done = true; f.side = x < 0 ? -1 : 1; Give(f, x < 0 ? f.l : f.r); } if (dig >= DEEP) { all = true; AddScore(500 + Mathf.RoundToInt(oil * 500)); End("THE HEART OF THE EARTH"); }
        }
        void Give(Fork f, Gift g) { if (g == Gift.Crew) Hire(); else if (g == Gift.Drill) drill++; else if (g == Gift.Oil) oil = 1; else if (g == Gift.Magnet) magnet++; else luck *= 1.5f; Chosen(f, g); }
        void Take(Find f, bool mine)
        {
            f.gone = true; int z = Mathf.Clamp((int)(f.p.y / ZONE), 0, ZONES - 1); if (f.kind == CAN) { oil = Mathf.Min(1, oil + .34f); Oiled(f); return; } int pay = f.kind == NUGGET ? 5 + 2 * z : f.kind == GEM ? 20 + 8 * z : 80 + 40 * z; if (f.kind == TREASURE) treasures++; else nuggets++; if (!mine) { crewGot++; pay = Mathf.Max(1, pay / 2); }
            bool whole = false; if (f.vein != null) { f.vein.got++; if (!mine) f.vein.whole = false; whole = f.vein.whole && f.vein.got == f.vein.all; if (whole) { pay += 30 + 10 * z; oil = Mathf.Min(1, oil + .07f); } } pay = Mathf.RoundToInt(pay * luck); AddScore(pay); Took(f, pay, mine, whole);
        }
        void End(string s) { how = s; over = true; lone = 0; Ended(); EndRun(); }

        // ------------------------------------------------------------------ the crew goes for what was left beside the shaft, by galleries of its own
        void Work(Miner c, float h)
        {
            int at = crew.IndexOf(c); if (c.goal != null && (c.goal.gone || c.goal.p.y < dig - High * .5f)) { c.goal.claimed = false; c.goal = null; } if (c.goal == null && !over && c.work <= 0) { Find best = null; float d = 3.9f; foreach (var f in finds) { if (f.gone || f.claimed || f.kind > GEM || f.p.y > dig - .9f || f.p.y < dig - 5) continue; float k = (f.p - c.p).magnitude; if (k < d) { d = k; best = f; } } if (best != null) { best.claimed = true; c.goal = best; } }
            c.work = Mathf.Max(0, c.work - h); if (c.goal != null) { Go(c, c.goal.p, 5.4f * h); if ((c.p - c.goal.p).sqrMagnitude < .1f) { if (!over) Take(c.goal, false); c.goal = null; c.work = .12f; } return; } float hy = dig - 1.25f - at * .85f; var home = new Vector2(ShaftAt(hy), hy); if (c.p.y > hy + .1f && c.p.y < hy + .8f) return; Go(c, home, Mathf.Max(Speed * 1.9f, (home - c.p).magnitude * 1.4f) * h);
        }
        void Go(Miner c, Vector2 to, float d) { var w = c.p; c.p = Vector2.MoveTowards(c.p, to, d); if (Mathf.Abs(c.p.x - w.x) > .002f) c.face = c.p.x > w.x ? 1 : -1; Carve(c.p, .33f); }

        // ------------------------------------------------------------------ the demo, and what a simulated player goes by
        /// <summary>Where a player who looks so far ahead would go: along the finds, to the oil when the lamp is low, round rocks and worms.</summary>
        float Way(float cx, float d) => Mathf.MoveTowards(x, cx, d / Speed * 9);
        float Want(float look, float noise)
        {
            float best = -999, to = x; for (float cx = -4.2f; cx < 4.3f; cx += .35f)
            {
                float w = -Mathf.Abs(cx - x) * .25f; foreach (var f in finds) { if (f.gone || f.pulled) continue; float d = f.p.y - dig; if (d < .1f || d > look) continue; if (Mathf.Abs(Way(cx, d) - f.p.x) < Wide + .25f) w += (f.kind == CAN ? oil < .5f ? 34 : oil < .8f ? 16 : 4 : f.kind == TREASURE ? 9 : f.kind == GEM ? 3 : 1.6f) / (1 + d * .12f); }
                foreach (var r in rocks) { float d = r.p.y - dig; if (r.gone || d < -.8f || d > look) continue; for (int i = -1; i <= 1; i++) { float e = Mathf.Max(0, d + i * .7f); if (Mathf.Abs(Way(cx, e) - r.p.x) < r.r * (i == 0 ? 1 : .8f) + Wide * .8f + .12f) { w -= 24 / (1 + d * .16f); break; } } }
                foreach (var m in worms) { float d = m.y - dig; if (m.hit || d < -.9f || d > Mathf.Min(look, 6)) continue; for (int i = 0; i < 7; i += 2) if (Mathf.Abs(Way(cx, Mathf.Max(0, d)) - m.At(time + Mathf.Max(0, d) / Speed, i * .16f).x) < .55f + Wide * .8f) { w -= 26 / (1 + d * .16f); break; } } if (w > best) { best = w; to = cx; }
            }
            to += noise; return Mathf.Clamp(to, -4.2f, 4.2f);
        }
        int botN; float botTo; void BotMove(float h) { if (botN++ % 8 == 0) botTo = Want(5.4f, 0); aim = Mathf.MoveTowards(aim, botTo, 9 * h); }
    }
}
