using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Wind-up tanks on a table. Dragging drives, a dotted line shows where the shell will fly with its bounces, letting go fires it. Wooden blocks throw shells
    /// back, biscuits crumble, cans blow up. A shell that bounced first pays double, one that bounced twice triple. When the table is clear, the next one is laid.
    /// Places are in blocks: x to the right, y up the screen, the middle of the table is 0, 0.
    /// </summary>
    public sealed partial class TankBrawl : Game
    {
        enum K { Tin, Dart, Banker, Big }
        enum Phase { Fight, Clear, Out }
        sealed class Tank { public K k; public Vector2 p, v, dir = Vector2.down, aim = Vector2.down, to; public float r = .38f, hp = 1, cd, wind, t, hit, turn, think, roll, back; public bool gone, free; public readonly List<Vector2> line = new(); }
        sealed class Shell { public Vector2 p, v; public int left, hops; public bool mine; public float t; public Tank by; }
        struct Gift { public Vector2 p; public int k; public float t; }

        const int W = 8, H = 11; const float HX = 4, HY = 5.5f, R = .10f, ME = .38f, WALK = 2.9f, FAST = 9, LOAD = .42f, SAFE = 1.6f; const int HEARTS = 3, HOPS = 2, LATE = 2, PARRIES = 6;
        static readonly int[] PAY = { 100, 150, 200, 300 }; static readonly float[] PACE = { 1.15f, 2.0f, 0, .8f };
        // half a table each, the other half is its mirror: # block, b biscuit, c can
        static readonly string[][] TABLES =
        {
            new[] { "....", "....", ".#..", ".#b.", "....", "...#", "....", ".#b.", ".#..", "....", "...." }, new[] { "....", "..#.", "....", "#..b", "...#", ".c..", "...#", "#..b", "....", "..#.", "...." },
            new[] { "....", ".##.", ".b..", "....", "..##", "....", "..##", "....", ".b..", ".##.", "...." }, new[] { "....", "....", "#.b#", "....", ".#..", ".#.c", ".#..", "....", "#.b#", "....", "...." },
            new[] { "....", ".#.#", "....", ".bb.", "....", "##.c", "....", ".bb.", "....", ".#.#", "...." }, new[] { "....", "...#", ".#..", "....", "c.#b", "....", "..#b", "....", ".#..", "...#", "...." },
            new[] { "....", ".#..", "...b", "..#.", "....", ".b.#", "....", "..#.", "...b", ".#..", "...." }, new[] { "....", "..b.", ".##.", "....", "...#", "#.c.", "...#", "....", ".##.", "..b.", "...." },
        };

        readonly int[] map = new int[W * H], way = new int[W * H]; readonly float[] fall = new float[W * H]; readonly List<Tank> foes = new(); readonly List<Shell> shells = new(); readonly List<Gift> gifts = new(); readonly Queue<int> open = new();
        Phase phase; float phaseT, roundT, load, safe, hurtT, triple, driven; int level, hearts, downed, lastTable, late, parried; bool want, fired; Vector2 me, vel, dir, aim, shot; readonly List<Vector2> line = new(); Tank marked; int markedHops;

        protected override float OverDelay => 2.2f;
        static Vector2 Mid(int i) => new(i % W - (W - 1) * .5f, i / W - (H - 1) * .5f); static int At(Vector2 p) { int c = Mathf.FloorToInt(p.x + HX), r = Mathf.FloorToInt(p.y + HY); return c < 0 || r < 0 || c >= W || r >= H ? -1 : r * W + c; }
        static Vector2 Turn(Vector2 v, float deg) { float a = deg * Mathf.Deg2Rad, c = Mathf.Cos(a), s = Mathf.Sin(a); return new Vector2(v.x * c - v.y * s, v.x * s + v.y * c); }

        protected override void Begin()
        {
            System.Array.Clear(map, 0, map.Length); System.Array.Clear(way, 0, way.Length); System.Array.Clear(fall, 0, fall.Length); foes.Clear(); shells.Clear(); gifts.Clear(); open.Clear(); line.Clear(); marked = null; markedHops = 0; phaseT = roundT = load = safe = triple = driven = 0; hurtT = 9; hearts = HEARTS; downed = late = 0; lastTable = -1; want = fired = false;
            me = new Vector2(0, -4); vel = Vector2.zero; dir = aim = shot = Vector2.up; stick = stick2 = default; botT = 0; spared = null; botDir = default; botGo = false; level = preview ? 3 : 0; LookBegin(); Lay();
        }

        // ------------------------------------------------------------------ the table of a round
        void Lay()
        {
            phase = Phase.Fight; phaseT = roundT = 0; late = parried = 0; int n = level == 0 ? 0 : rng.I(TABLES.Length); if (n == lastTable) n = (n + 1) % TABLES.Length; lastTable = n; bool flip = level > 0 && rng.Chance(.5f); var t = TABLES[n];
            for (int i = 0; i < map.Length; i++) { int c = i % W, r = i / W; char ch = t[flip ? r : H - 1 - r][c < 4 ? c : 7 - c]; bool near = (Mid(i) - me).magnitude < 1.45f; map[i] = near ? 0 : ch == '#' ? 1 : ch == 'b' ? 2 : ch == 'c' ? 3 : 0; fall[i] = -.03f * (c + H - r); }
            foreach (var g in gifts) { int i = At(g.p); if (i >= 0) map[i] = 0; } Ways(At(me)); for (int i = 0; i < gifts.Count; i++) if (At(gifts[i].p) is var a && (a < 0 || way[a] > 90)) { var g = gifts[i]; float bd = 99; for (int q = 0; q < map.Length; q++) if (way[q] < 90 && (Mid(q) - g.p).magnitude is var d && d < bd) { bd = d; gifts[i] = new Gift { p = Mid(q), k = g.k, t = g.t }; } } // a gift that still lies there is not buried
            var kinds = new List<K>(); if (level == 0) kinds.Add(K.Tin); else if (level == 1) { kinds.Add(K.Tin); kinds.Add(K.Tin); } else if (level == 2) { kinds.Add(K.Tin); kinds.Add(K.Dart); } else if (level == 3) { kinds.Add(K.Tin); kinds.Add(K.Tin); kinds.Add(K.Banker); } else if (level == 4) { kinds.Add(K.Big); kinds.Add(K.Tin); } else { int many = Mathf.Min(8, 2 + (level + 1) / 3 + rng.I(2)); for (int i = 0; i < many; i++) kinds.Add(Any()); }
            foreach (var k in kinds) Come(k); Laid();
        }
        K Any() { float u = rng.F(); return u < .15f + .02f * level ? K.Big : u < .42f ? K.Banker : u < .74f ? K.Dart : K.Tin; }
        /// <summary>Steps to everywhere from one square, for finding the way and for places that can be reached at all.</summary>
        void Ways(int from) { for (int i = 0; i < way.Length; i++) way[i] = 999; if (from < 0) return; way[from] = 0; open.Clear(); open.Enqueue(from); while (open.Count > 0) { int i = open.Dequeue(), c = i % W, r = i / W; void Go(int q, bool ok) { if (ok && map[q] == 0 && way[q] == 999) { way[q] = way[i] + 1; open.Enqueue(q); } } Go(i - 1, c > 0); Go(i + 1, c < W - 1); Go(i - W, r > 0); Go(i + W, r < H - 1); } }
        void Come(K k)
        {
            int best = -1; float bs = -1; for (int g = 0; g < 40; g++) { int i = rng.I(map.Length); if (map[i] != 0 || way[i] > 90) continue; float s = Mathf.Min(6.5f, (Mid(i) - me).magnitude) + rng.R(0, 1); foreach (var f in foes) s -= Mathf.Max(0, 2.4f - (f.p - Mid(i)).magnitude) * 2; if (s > bs) { bs = s; best = i; } }
            if (best < 0) return; var o = new Tank { k = k, p = Mid(best), to = Mid(best), r = k == K.Big ? .47f : .38f, hp = k == K.Big ? 3 : 1, cd = rng.R(1.6f, 2.8f) + (level == 0 ? 1.6f : 0), t = -.35f - .18f * foes.Count, free = late > LATE }; o.dir = o.aim = (me - o.p).normalized; foes.Add(o);
        }

        // ------------------------------------------------------------------ flight: the line one sees and the shell that flies are the same sum
        /// <summary>How far to the next wall, block or edge, which way that throws the shell, and which square it was (-1: the edge).</summary>
        float Cast(Vector2 p, Vector2 d, out Vector2 n, out int cell)
        {
            float best = 99; n = Vector2.zero; cell = -1; if (d.x > 1e-5f) { float t = (HX - R - p.x) / d.x; if (t < best) { best = t; n = Vector2.left; } } else if (d.x < -1e-5f) { float t = (-HX + R - p.x) / d.x; if (t < best) { best = t; n = Vector2.right; } } if (d.y > 1e-5f) { float t = (HY - R - p.y) / d.y; if (t < best) { best = t; n = Vector2.down; } } else if (d.y < -1e-5f) { float t = (-HY + R - p.y) / d.y; if (t < best) { best = t; n = Vector2.up; } }
            float ix = Mathf.Abs(d.x) < 1e-6f ? 1e6f : 1 / d.x, iy = Mathf.Abs(d.y) < 1e-6f ? 1e6f : 1 / d.y, e = .5f + R; for (int i = 0; i < map.Length; i++)
            {
                if (map[i] == 0) continue; float mx = i % W - 3.5f - p.x, my = i / W - 5f - p.y, x0 = (mx - e) * ix, x1 = (mx + e) * ix, y0 = (my - e) * iy, y1 = (my + e) * iy; if (x0 > x1) (x0, x1) = (x1, x0); if (y0 > y1) (y0, y1) = (y1, y0); float a = Mathf.Max(x0, y0), b = Mathf.Min(x1, y1); if (a > b || b < 1e-4f || a < -1e-3f || a >= best) continue; best = a; cell = i; n = x0 > y0 ? new Vector2(-Mathf.Sign(d.x), 0) : new Vector2(0, -Mathf.Sign(d.y));
            }
            return Mathf.Max(0, best);
        }
        /// <summary>Follows a shell to where it ends. Gives the tank it would meet, if any.</summary>
        Tank Trace(Vector2 p, Vector2 d, int hops, List<Vector2> pts, bool atMe, out int after)
        {
            pts?.Clear(); pts?.Add(p); after = 0; for (int h = 0; h <= hops; h++)
            {
                float t = Cast(p, d, out var n, out int cell); Tank who = null; float wt = t; if (atMe) { if (Meets(p, d, me, ME + R, ref wt)) who = Mine; } else foreach (var f in foes) if (f.t > 0 && Meets(p, d, f.p, f.r + R, ref wt)) who = f;
                if (who != null) { pts?.Add(p + d * wt); after = h; return who; } p += d * t; pts?.Add(p); if (cell >= 0 && map[cell] > 1) { after = h; return null; } d = Vector2.Reflect(d, n); p += d * 1e-3f;
            }
            after = hops; return null;
        }
        static readonly Tank Mine = new();
        static bool Meets(Vector2 p, Vector2 d, Vector2 o, float r, ref float t) { var w = o - p; float b = Vector2.Dot(w, d), c = w.sqrMagnitude - r * r; if (c < 0) { t = 0; return true; } float q = b * b - c; if (b < 0 || q < 0) return false; q = b - Mathf.Sqrt(q); if (q >= t) return false; t = q; return true; }

        void Fly(float dt)
        {
            for (int i = shells.Count - 1; i >= 0; i--)
            {
                var s = shells[i]; s.t += dt; float go = s.v.magnitude * dt; bool end = false; for (int g = 0; g < 4 && go > 0 && !end; g++)
                {
                    var d = s.v.normalized; float t = Cast(s.p, d, out var n, out int cell); float wt = Mathf.Min(go, t); Tank who = null; if (!s.mine) { if (Meets(s.p, d, me, ME * .86f + R, ref wt)) who = Mine; } else foreach (var f in foes) if (f.t > 0 && Meets(s.p, d, f.p, f.r + R, ref wt)) who = f;
                    if (who == Mine) { s.p += d * wt; end = true; if (safe <= 0) Ouch(); else Ping(s.p, n); break; } if (who != null) { s.p += d * wt; end = true; Strike(who, s.hops, d); break; }
                    if (t > go) { s.p += d * go; break; } s.p += d * t; go -= t; if (cell >= 0 && map[cell] == 2) { Crumble(cell); end = true; break; } if (cell >= 0 && map[cell] == 3) { Blow(cell, s.mine); end = true; break; }
                    if (s.left-- <= 0) { Puff(s.p); end = true; break; } s.hops++; s.v = Vector2.Reflect(s.v, n); s.p += s.v.normalized * 1e-3f; Ping(s.p, n);
                }
                // shells that meet knock each other out
                if (!end) foreach (var o in shells) if (o != s && o.mine != s.mine && o.t >= 0 && (o.p - s.p).magnitude < .30f) { o.t = -99; end = true; { int pay = parried++ < PARRIES ? 25 : 0; Parry(s.p, pay); if (pay > 0) AddScore(pay); } break; }
                if (end) { int at = shells.IndexOf(s); if (at >= 0) shells.RemoveAt(at); }
            }
            shells.RemoveAll(s => s.t < -50); Bury();
        }
        void Strike(Tank f, int hops, Vector2 d) { if (f.gone) return; f.hp--; f.hit = .16f; f.v += d * 3; if (f.hp > 0) { Clang(f); return; } Dead(f, hops, false); }
        void Dead(Tank f, int hops, bool blown) { if (f.gone) return; f.gone = true; downed++; int k = blown ? 2 : 1 + Mathf.Min(2, hops), pay = f.free ? 0 : PAY[(int)f.k] * k; if (pay > 0) AddScore(pay); Wrecked(f, k, pay, blown); if (f.free) return; if (f.k == K.Big || rng.Chance(.10f)) gifts.Add(new Gift { p = f.p, k = hearts < HEARTS ? 1 : 0 }); }
        void Bury() { for (int i = foes.Count - 1; i >= 0; i--) if (foes[i].gone) { if (marked == foes[i]) marked = null; foes.RemoveAt(i); } }
        void Crumble(int c) { map[c] = 0; Crumbs(Mid(c)); }
        void Blow(int c, bool mine)
        {
            if (map[c] != 3) return; map[c] = 0; var p = Mid(c); Boom(p); for (int i = 0; i < map.Length; i++) if (map[i] > 1 && (Mid(i) - p).magnitude < 1.6f) { if (map[i] == 3) Blow(i, mine); else Crumble(i); }
            foreach (var f in foes) if (!f.gone && f.t > 0 && (f.p - p).magnitude < 1.5f + f.r) { f.hp -= 2; f.hit = .16f; f.v += (f.p - p).normalized * 5; if (f.hp <= 0) Dead(f, 0, true); } if (safe <= 0 && (me - p).magnitude < 1.25f + ME) Ouch();
        }
        void Ouch() { if (phase == Phase.Out) return; hearts--; safe = SAFE; hurtT = 0; triple = 0; Hit(); if (hearts > 0) return; phase = Phase.Out; phaseT = 0; stick = stick2 = default; line.Clear(); marked = null; Lost(); EndRun(); }

        // ------------------------------------------------------------------ the thumb: drag drives and aims, letting go fires
        struct Stick { public bool on, mute; public Vector2 from, at; } Stick stick, stick2; const float FULL = 30, SLACK = 6;
        void Thumbs()
        {
            foreach (var e in touches)
            {
                var p = new Vector2(e.x, e.y); switch (e.type)
                {
                    case Bridge.Ev.Down: stick = new Stick { on = true, from = p, at = p }; break; case Bridge.Ev.Down2: stick2 = new Stick { on = true, from = p, at = p }; break;
                    case Bridge.Ev.Move: Drag(ref stick, p); break; case Bridge.Ev.Move2: Drag(ref stick2, p); break;
                    case Bridge.Ev.Up: Drag(ref stick, p); Let(ref stick); break; case Bridge.Ev.Up2: Drag(ref stick2, p); Let(ref stick2); break; case Bridge.Ev.Cancel: stick.on = false; break; case Bridge.Ev.Cancel2: stick2.on = false; break;
                }
            }
            if (!finger.held) stick.on = false;
        }
        // a pause forgets the thumbs; the touch that goes on is a thumb again from its first moment
        protected override void Halted() { stick = stick2 = default; want = false; }
        protected override void TouchedBack() { if (finger.held) { stick = new Stick { on = true, mute = true, from = finger.start, at = finger.start }; Drag(ref stick, finger.pos); } } // lifted without a drag it only goes on, and does not fire
        void Drag(ref Stick s, Vector2 p) { if (!s.on) return; s.at = p; var d = p - s.from; if (d.magnitude > FULL * 1.5f) s.from = p - d.normalized * FULL * 1.5f; d = s.at - s.from; if (d.magnitude > SLACK) { dir = d.normalized; s.mute = false; } }
        void Let(ref Stick s) { if (!s.on) return; s.on = false; if (s.mute || phase != Phase.Fight) return; shot = dir; want = true; }
        Vector2 Wish() { Vector2 a = stick.on ? stick.at - stick.from : default, b = stick2.on ? stick2.at - stick2.from : default; if (b.sqrMagnitude > a.sqrMagnitude) a = b; float m = a.magnitude; return m < SLACK ? default : a / m * Mathf.Min(1, (m - SLACK) / (FULL - SLACK) + .3f); }
        /// <summary>The barrel follows the thumb and helps a little: if a tank can be met within nine degrees, it points there.</summary>
        void Aim() { aim = dir; marked = null; for (int i = 0; i <= 9; i++) for (int s = -1; s <= 1; s += 2) { if (i == 0 && s > 0) continue; var d = Turn(dir, i * s); var f = Trace(Muzzle(d), d, HOPS, null, false, out int h); if (f != null) { aim = d; marked = f; markedHops = h; i = 99; break; } } Trace(Muzzle(aim), aim, HOPS, line, false, out _); }
        /// <summary>The end of the barrel, or less if a wall is in the way.</summary>
        Vector2 Muzzle(Vector2 d) => me + d * Mathf.Min(.42f, Mathf.Max(0, Cast(me, d, out _, out _) - .01f));
        void Shoot()
        {
            want = false; load = LOAD; fired = true; var at = Muzzle(aim); int n = triple > 0 ? 1 : 0; for (int i = -n; i <= n; i++) shells.Add(new Shell { p = at, v = Turn(aim, i * 11) * FAST, left = HOPS, mine = true }); vel -= aim * 1.6f; Bang(at, aim, true);
        }

        // ------------------------------------------------------------------ the others
        void Push(ref Vector2 p, float r)
        {
            for (int g = 0; g < 2; g++) { int c = Mathf.FloorToInt(p.x + HX), q = Mathf.FloorToInt(p.y + HY); for (int y = q - 1; y <= q + 1; y++) for (int x = c - 1; x <= c + 1; x++) { if (x < 0 || y < 0 || x >= W || y >= H || map[y * W + x] == 0) continue; var m = Mid(y * W + x); var near = new Vector2(Mathf.Clamp(p.x, m.x - .5f, m.x + .5f), Mathf.Clamp(p.y, m.y - .5f, m.y + .5f)); var o = p - near; float d = o.magnitude; if (d >= r) continue; if (d > 1e-4f) p = near + o / d * r; else { o = p - m; p = Mathf.Abs(o.x) > Mathf.Abs(o.y) ? new Vector2(m.x + Mathf.Sign(o.x) * (.5f + r), p.y) : new Vector2(p.x, m.y + Mathf.Sign(o.y) * (.5f + r)); } } }
            p.x = Mathf.Clamp(p.x, -HX + r, HX - r); p.y = Mathf.Clamp(p.y, -HY + r, HY - r);
        }
        /// <summary>Whoever stays at a table gets the pace of later ones, so that waiting does not pay.</summary>
        int Tough => level + late;
        float Hard => 1 + .07f * Tough + .012f * Tough * Tough;
        void Others(float dt)
        {
            Ways(At(me)); foreach (var f in foes)
            {
                f.t += dt; f.hit -= dt; f.back = Mathf.Max(0, f.back - dt * 5); if (f.t < .55f) continue; f.cd -= dt * Hard; f.think -= dt; Vector2 go = default; var to = me - f.p; float far = to.magnitude;
                if (f.wind > 0)
                {
                    // it stands, shows its line and fires along it
                    f.wind -= dt; if (f.wind > .20f && f.k != K.Banker) f.aim = (to + (f.k == K.Dart ? vel * far / 6 * .5f : default)).normalized; Trace(f.p, f.aim, f.k == K.Banker ? 2 : 1, f.line, true, out _); if (f.wind <= 0) { f.cd = (f.k switch { K.Tin => 2.5f, K.Dart => 1.9f, K.Banker => 2.3f, _ => 2.8f }) * rng.R(.8f, 1.25f); f.line.Clear(); int n = f.k == K.Big ? 1 : 0; for (int i = -n; i <= n; i++) { var d = Turn(f.aim, i * 20); shells.Add(new Shell { p = f.p + d * Mathf.Min(f.r + .08f, Mathf.Max(0, Cast(f.p, d, out _, out _) - .01f)), v = d * (f.k == K.Banker ? 5.0f : 4.3f) * Mathf.Min(2.0f, 1 + .045f * Tough + .002f * Tough * Tough), left = f.k == K.Banker ? 2 : 1, by = f }); } f.back = 1; Bang(f.p + f.aim * .5f, f.aim, false); }
                }
                else if (f.cd <= 0 && phase == Phase.Fight)
                {
                    bool can = false; if (f.k == K.Banker) { int s0 = rng.I(72); for (int i = 0; i < 72 && !can; i++) { var d = Turn(Vector2.up, (s0 + i) * 5); if (Trace(f.p, d, 2, null, true, out _) != null) { f.aim = d; can = true; } } } else can = Trace(f.p, to.normalized, 0, null, true, out _) != null; if (can) { f.wind = f.k == K.Banker ? .75f : .62f; Winds(f); } else f.cd = .25f;
                }
                else
                {
                    if (PACE[(int)f.k] > 0) { if ((f.to - f.p).magnitude < .12f || f.think <= 0) { f.think = 1.6f; int at = At(f.p), best = at; float bs = 1e9f; if (at >= 0) for (int d = 0; d < 4; d++) { int c = at % W, r = at / W; int q = d == 0 ? c > 0 ? at - 1 : -1 : d == 1 ? c < W - 1 ? at + 1 : -1 : d == 2 ? r > 0 ? at - W : -1 : r < H - 1 ? at + W : -1; if (q < 0 || map[q] != 0) continue; bool taken = false; foreach (var o in foes) if (o != f && (o.to - Mid(q)).magnitude < .6f) taken = true; float s = Mathf.Abs(way[q] - (f.k == K.Dart ? 3 : 4)) + rng.R(0, 2.2f) + (taken ? 5 : 0) + (Vector2.Dot(Mid(q) - f.p, f.dir) < -.3f ? 1.5f : 0); if (s < bs) { bs = s; best = q; } } f.to = Mid(Mathf.Max(0, best)); } go = f.to - f.p; float m = go.magnitude; go = m < .02f ? default : go / m * Mathf.Min(PACE[(int)f.k] * Mathf.Min(1.5f, 1 + .03f * Tough), m / dt); }
                    var look = to.normalized; f.aim = Vector2.Lerp(f.aim, look, Ease.K(4, dt)).normalized; if (f.aim.sqrMagnitude < .5f) f.aim = look;
                }
                f.v = Vector2.Lerp(f.v, go, Ease.K(12, dt)); f.p += f.v * dt; if (go.sqrMagnitude > .01f) f.dir = Vector2.Lerp(f.dir, go.normalized, Ease.K(9, dt)).normalized; f.roll += f.v.magnitude * dt; foreach (var o in foes) if (o != f && o.t > 0) { var d = f.p - o.p; float m = d.magnitude, r = f.r + o.r; if (m < r && m > 1e-3f) f.p += d / m * (r - m) * .5f; } { var d = f.p - me; float m = d.magnitude, r = f.r + ME; if (m < r && m > 1e-3f) f.p += d / m * (r - m) * .7f; } Push(ref f.p, f.r);
            }
        }

        protected override void Step(float dt)
        {
            Lively(dt); phaseT += dt; for (int i = 0; i < fall.Length; i++) fall[i] += dt; if (phase == Phase.Out) { if (preview && phaseT > 2.4f) Restart(true); return; }
            Thumbs(); if (dt <= 0) return; if (Bot) BotStep(dt); int n = Mathf.Max(1, Mathf.CeilToInt(dt / .0168f)); float h = dt / n; for (int i = 0; i < n && phase != Phase.Out; i++)
            {
                var w = Bot ? botDir : Wish(); if (Bot && w.sqrMagnitude > .01f) dir = w.normalized; vel = Vector2.Lerp(vel, w * WALK, Ease.K(14, h)); me += vel * h; driven += vel.magnitude * h; foreach (var f in foes) if (f.t > 0) { var d = me - f.p; float m = d.magnitude, r = f.r + ME; if (m < r && m > 1e-3f) me += d / m * (r - m) * .5f; } Push(ref me, ME); load -= h; safe = Mathf.Max(0, safe - h); hurtT += h; triple = Mathf.Max(0, triple - h);
                if (want && load <= 0) { var held = dir; dir = shot; Aim(); Shoot(); dir = held; } Others(h); Fly(h); if (phase == Phase.Out) break; Gifts(h); roundT += h;
                if (phase == Phase.Fight) { if (foes.Count == 0) { phase = Phase.Clear; phaseT = 0; int quick = Mathf.Max(0, Mathf.CeilToInt(20 - roundT)) * 10 * (1 + level / 3); AddScore(100 * (level + 1) + quick); foreach (var s in shells) Puff(s.p); shells.Clear(); want = false; if (level % 4 == 3 && hearts < HEARTS) { hearts++; } Won(quick); } else if (roundT > 22 + 9 * late) { late++; Come(Any()); if (late == LATE + 1) Late(); } }
                else if (phase == Phase.Clear && phaseT > 1.25f) { level++; Lay(); }
            }
            if (phase != Phase.Out) Aim();
        }
        void Gifts(float dt) { for (int i = gifts.Count - 1; i >= 0; i--) { var g = gifts[i]; g.t += dt; if (g.t > .3f && (g.p - me).magnitude < ME + .34f) { if (g.k == 1) hearts = Mathf.Min(HEARTS + 1, hearts + 1); else triple = 9; Got(g); gifts.RemoveAt(i); } else if (g.t > 11) gifts.RemoveAt(i); else gifts[i] = g; } }

        // ------------------------------------------------------------------ the demo: gets out of the way of shells, else looks for a shot, else drives closer
        Tank spared; float botT; Vector2 botDir; bool botGo;
        void BotStep(float dt) { botT -= dt; if (botT > 0) return; botT = .10f + .2f * clumsy; if (botGo) { botGo = false; dir = botDir.sqrMagnitude > .01f ? botDir.normalized : dir; shot = dir; want = phase == Phase.Fight; return; } botGo = Think(3, 0, out botDir) && load <= 0; }
        /// <summary>Gives the way to drive; true if letting go there and then would hit.</summary>
        bool Think(int hops, float blind, out Vector2 go)
        {
            go = default; Vector2 flee = default; if (!rng.Chance(blind)) foreach (var s in shells) if (!s.mine) { var o = me - s.p; var d = s.v.normalized; float along = Vector2.Dot(o, d); if (along < -.2f || along > 3.4f) continue; var side = o - d * along; if (side.magnitude < .75f) { var a = side.magnitude > .05f ? side.normalized : new Vector2(-d.y, d.x); if (Cast(me, a, out _, out _) < .55f) a = -a; flee += a / (.4f + along); } }
            if (flee.sqrMagnitude > .02f) { go = flee.normalized; return false; }
            if (load <= .12f) { int s0 = rng.I(2) * 2 - 1; for (int i = 0; i < 48; i++) { var d = Turn(aim, (i + 1) / 2 * (i % 2 == 0 ? s0 : -s0) * 7.5f); if (Trace(Muzzle(d), d, Mathf.Min(hops, HOPS), null, false, out _) is { } hit && hit != spared) { go = d; return true; } } }
            Tank t = null; float bd = 99; foreach (var f in foes) { float d = (f.p - me).magnitude; if (d < bd) { bd = d; t = f; } } foreach (var g in gifts) if ((g.p - me).magnitude < 4) { go = Path(g.p); return false; } if (t != null && bd > 2.6f) go = Path(t.p); else if (t != null) go = Turn(me - t.p, 70).normalized; return false;
        }
        Vector2 Path(Vector2 to) { Ways(At(to)); int at = At(me), best = -1, b = 999; if (at < 0) return default; int c = at % W, r = at / W; for (int d = 0; d < 4; d++) { int q = d == 0 ? c > 0 ? at - 1 : -1 : d == 1 ? c < W - 1 ? at + 1 : -1 : d == 2 ? r > 0 ? at - W : -1 : r < H - 1 ? at + W : -1; if (q >= 0 && map[q] == 0 && way[q] < b) { b = way[q]; best = q; } } return best < 0 ? default : (Mid(best) - me).normalized; }
    }
}
