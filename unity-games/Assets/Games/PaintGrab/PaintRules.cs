using System; using System.Collections.Generic;

namespace Sap
{
/// <summary>Paint Grab's rules, a port of the first version's (unity-games/tools/port-group9.ts). Cells, x right and y up. A cell holds 0 (bare), 1 to 7 (whose land) or 9 to 15 (whose trail). No pictures and no sounds here: what happened is in `events`.</summary>
public sealed partial class PaintRules {
  public enum Ev { Cut, Boxed, Wiped, Self, Claim, Back, Hunt, Pot, PotIn, Saved, Late, Tick, Over }
  public struct Event { public Ev e; public int who, by; public double x, y, gain; } public readonly List<Event> events = new(); void Tell(Ev e, Unit u, Unit by = null, double gain = 0) => events.Add(new Event { e = e, who = u.id, by = by?.id ?? 0, x = u.x, y = u.y, gain = gain });
  public const int N = 48, HOME = 3, BOT_HOME = 2, GRACE = 3; public const double SPEED = 7, TURN = 460, BOT_TURN = 330, RESPAWN = 2.5, CALM = 6, HUNT = 3, STALK = .8, TAU = Math.PI * 2;
  public struct Level { public int bots, target; public double aggr, speed, par; public Level(int b, int t, double a, double s, double p) { bots = b; target = t; aggr = a; speed = s; par = p; } }
  public static readonly Level[] LEVELS = { new(2, 20, 0, .85, 45), new(3, 24, .1, .86, 55), new(3, 28, .15, .87, 60), new(4, 32, .2, .88, 70), new(4, 36, .25, .9, 80), new(5, 40, .3, .91, 90), new(5, 45, .35, .92, 100), new(6, 50, .4, .94, 115) };
  static readonly int[,] SPOTS = { { 24, 24 }, { 10, 10 }, { 38, 38 }, { 38, 10 }, { 10, 38 }, { 24, 8 }, { 24, 40 } };
  /// <summary>The first version's random numbers, so that the same run can be played beside it.</summary>
  public sealed class Dice { uint s; public Dice(int seed) { s = (uint)seed; if (s == 0) s = 1; } public double F() { s = s * 1664525u + 1013904223u; return s / 4294967296.0; } }
  public struct Bit { public int c, r, prev; }
  public enum Plan { None, Home, Leave, Idle, Out, Side, Back, Chase }
  public sealed class Unit {
    public int id; public bool bot, alive = true, isOut; public double x, y, ang, want, speed, lastX, lastY, respawn; public int c = -1, r = -1, land; public readonly List<Bit> trail = new();
    public Plan phase = Plan.Home, was = Plan.None; public double dist, d0, legOut = 4, legSide = 4, think, timer, homeT, homeX, homeY, chaseX, chaseY; public int side = 1, blocks; public bool mean, chasing, wall, hasHome; public Unit prey; }
  public readonly byte[] cells = new byte[N * N]; public readonly List<Unit> units = new(); public Unit me; public Level L; public double t, pct; public bool over, won; public int kills, claims; readonly Dice R; public Ev how;
  readonly bool[] seen = new bool[N * N]; readonly int[] queue = new int[N * N], dist = new int[N * N], prev = new int[N * N]; readonly int[] from = new int[16];
  static double Clamp(double v, double a, double b) => Math.Max(a, Math.Min(b, v)); static double Hy(double a, double b) => Math.Sqrt(a * a + b * b); static double Wrap(double a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
  public int At(int c, int r) => c >= 0 && r >= 0 && c < N && r < N ? cells[r * N + c] : -1; void Set(int c, int r, int v) { if (c >= 0 && r >= 0 && c < N && r < N) cells[r * N + c] = (byte)v; } void Replace(int a, int b) { for (int i = 0; i < cells.Length; i++) if (cells[i] == a) cells[i] = (byte)b; } int At(double x, double y) => At((int)Math.Floor(x), (int)Math.Floor(y));
  Unit By(int id) => id >= 1 && id <= units.Count ? units[id - 1] : null; bool Alive(int id) => By(id) is { alive: true };
  public PaintRules(int level) {
    L = LEVELS[level - 1]; R = new Dice(level * 4243 + 99); for (int i = 0; i <= L.bots; i++) units.Add(new Unit { id = i + 1, bot = i > 0, speed = SPEED * (i > 0 ? L.speed : 1) }); me = units[0];
    for (int i = 0; i < units.Count; i++) { int j = i > 0 ? (int)Math.Floor(R.F() * 5) - 2 : 0; Place(units[i], SPOTS[i, 0] + j, SPOTS[i, 1] - j, i > 0 ? BOT_HOME : HOME); } me.ang = me.want = Math.PI / 2; Count(); }
  void Count() { foreach (var u in units) u.land = 0; foreach (var v in cells) if (v >= 1 && v <= units.Count) units[v - 1].land++; pct = me.land / (double)(N * N) * 100; }
  void Place(Unit u, int cx, int cy, int rad) { for (int r = Math.Max(0, cy - rad); r <= Math.Min(N - 1, cy + rad); r++) for (int c = Math.Max(0, cx - rad); c <= Math.Min(N - 1, cx + rad); c++) cells[r * N + c] = (byte)u.id; u.x = cx + .5; u.y = cy + .5; u.c = cx; u.r = cy; u.lastX = u.x; u.lastY = u.y; u.ang = u.want = Math.Atan2(N / 2 - cy, N / 2 - cx + .01); u.isOut = false; u.trail.Clear(); u.phase = Plan.Home; u.think = .6 + R.F() * .8; }
  void Kill(Unit u, Ev why, Unit by) {
    if (!u.alive || over) return; u.alive = false; for (int k = u.trail.Count - 1; k >= 0; k--) { var b = u.trail[k]; if (At(b.c, b.r) == u.id + 8) Set(b.c, b.r, b.prev >= 1 && b.prev <= 7 && !Alive(b.prev) ? 0 : b.prev); } Replace(u.id + 8, 0); u.trail.Clear(); u.isOut = false; Tell(why, u, by);
    if (u.bot) { Replace(u.id, 0); u.respawn = RESPAWN + R.F() * 2; if (by == me) { kills++; if (open) CutBonus(); } Count(); } else if (open) Hit(why); else { over = true; won = false; how = why; } }
  void Respawn(Unit u) {
    for (int k = 0; k < 40; k++) { int cx = 4 + (int)Math.Floor(R.F() * (N - 8)), cy = 4 + (int)Math.Floor(R.F() * (N - 8)); if (Hy(cx - me.x, cy - me.y) < 9) continue; bool free = true; for (int r = cy - BOT_HOME; r <= cy + BOT_HOME && free; r++) for (int c = cx - BOT_HOME; c <= cx + BOT_HOME; c++) if (At(c, r) != 0) { free = false; break; } if (!free) continue; u.alive = true; Place(u, cx, cy, BOT_HOME); Count(); Tell(Ev.Back, u); return; } u.respawn = 1; }
  /// <summary>Everything a painter's cells close in becomes theirs: a flood from the edge marks the outside.</summary>
  void Close(int own, int trail) {
    /* cells of one's own under a rival's open line are not new when they come back */ Array.Clear(lent, 0, lent.Length); foreach (var o in units) if (o.id != own) foreach (var b in o.trail) if (b.prev == own && At(b.c, b.r) == o.id + 8) lent[b.r * N + b.c] = true; fresh = 0;
    for (int i = 0; i < cells.Length; i++) if (cells[i] == trail) { cells[i] = (byte)own; fresh++; } Array.Clear(seen, 0, seen.Length); Array.Clear(from, 0, 16); int head = 0, tail = 0; void Push(int i) { if (!seen[i] && cells[i] != own) { seen[i] = true; queue[tail++] = i; } } for (int c = 0; c < N; c++) { Push(c); Push((N - 1) * N + c); } for (int r = 0; r < N; r++) { Push(r * N); Push(r * N + N - 1); }
    while (head < tail) { int i = queue[head++], c = i % N; if (c > 0) Push(i - 1); if (c < N - 1) Push(i + 1); if (i >= N) Push(i - N); if (i < cells.Length - N) Push(i + N); } for (int i = 0; i < cells.Length; i++) { if (seen[i] || cells[i] == own) continue; if (cells[i] != 0) from[cells[i]]++; cells[i] = (byte)own; if (!lent[i]) fresh++; } }
  readonly bool[] lent = new bool[N * N]; /// <summary>So many cells became one's own with the last loop.</summary>
  int fresh;
  void Claim(Unit u, int more = 0) {
    int before = u.land; Close(u.id, u.id + 8); int won_ = open ? fresh + more : 0; u.isOut = false; u.trail.Clear(); for (int v = 9; v < 16; v++) if (from[v] > 0 && By(v - 8) is { } o && o != u && o.alive) Kill(o, Ev.Boxed, u); Count(); if (over) return; foreach (var o in units) if (o != u && o.alive && o.land == 0 && !o.isOut) Kill(o, Ev.Wiped, u); if (over) return;
    if (!open) won_ = u.land - before; double gain = won_ / (double)(N * N) * 100; Tell(Ev.Claim, u, null, gain); if (u == me) { claims++; if (open) Gained(won_); else if (pct >= L.target) { over = won = true; } } }
  static int Last(Unit u, int c, int r) { int k = u.trail.Count - 1; while (k >= 0 && (u.trail[k].c != c || u.trail[k].r != r)) k--; return k; }
  void Enter(Unit u, int c, int r) {
    u.c = c; u.r = r; int v = At(c, r); if (v == u.id) { u.lastX = c + .5; u.lastY = r + .5; if (u.isOut) Claim(u); return; } if (v == u.id + 8) { if (Last(u, c, r) >= u.trail.Count - GRACE) return; Kill(u, Ev.Self, null); return; }
    if (v > 8 && By(v - 8) is { alive: true } vic) { Kill(vic, Ev.Cut, u); if (over || !u.alive) return; Enter(u, c, r); return; } if (!u.isOut) { u.isOut = true; u.phase = u.chasing ? Plan.Chase : Plan.Out; u.dist = 0; } u.trail.Add(new Bit { c = c, r = r, prev = v < 0 || v > 8 ? 0 : v }); Set(c, r, u.id + 8); }
  bool May(Unit u, int c, int r) { int v = At(c, r); if (v == u.id + 8) return Last(u, c, r) >= u.trail.Count - GRACE; if (v > 8) return u.mean && u.prey != null && By(v - 8) == u.prey; return true; }
  void Move(Unit u, double dt) {
    double rate = (u.bot ? BOT_TURN : TURN) * Math.PI / 180 * dt, d = Wrap(u.want - u.ang); u.ang = Wrap(u.ang + Clamp(d, -rate, rate)); double sp = u.speed * dt * (u.bot && u.phase == Plan.Chase ? u.timer > HUNT - STALK ? .35 : .9 : 1), nx = u.x + Math.Cos(u.ang) * sp, ny = u.y + Math.Sin(u.ang) * sp;
    bool hit = nx < .5 || ny < .5 || nx > N - .5 || ny > N - .5; nx = Clamp(nx, .5, N - .5); ny = Clamp(ny, .5, N - .5); if (hit && u.bot) u.wall = true; int c = (int)Math.Floor(nx), r = (int)Math.Floor(ny);
    if (u.bot && (c != u.c || r != u.r) && (!May(u, c, r) || (c != u.c && r != u.r && !May(u, c, u.r)))) { u.blocks++; if (u.blocks < 6 || At(c, r) != u.id + 8) { u.ang = Wrap(u.ang + (u.blocks < 6 ? u.side * Math.PI / 2 : R.F() * TAU)); u.want = u.ang; if (u.isOut) { u.phase = Plan.Home; u.chasing = false; } return; } }
    u.blocks = 0; u.x = nx; u.y = ny; if (c == u.c && r == u.r) return; if (c != u.c && r != u.r) { Enter(u, c, u.r); if (!u.alive || over) return; } Enter(u, c, r); if (open && u == me) Look(); }
  // ------------------------------------------------------------------ the rivals: out, sideways, back, home, and now and then a hunt
  readonly List<List<int>> buckets = new(); static readonly int[] DC = { 1, -1, 0, 0 }, DR = { 0, 0, 1, -1 };
  /// <summary>The way home: the shortest walk to the nearest cell of one's own land, never over one's own trail and off the cells beside it where that can be. What comes back is the point to steer for.</summary>
  public (double x, double y) HomeTarget(Unit u) {
    int own = u.id, trail = u.id + 8; for (int i = 0; i < dist.Length; i++) dist[i] = 1000000000; foreach (var b in buckets) b.Clear(); List<int> B(int d) { while (buckets.Count <= d) buckets.Add(new List<int>()); return buckets[d]; } bool Near(int c, int r) { for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) if ((a != 0 || b != 0) && At(c + b, r + a) == trail) return true; return false; }
    int start = (int)Clamp(u.r, 0, N - 1) * N + (int)Clamp(u.c, 0, N - 1), goal = -1; B(0).Add(start); dist[start] = 0; prev[start] = -1; for (int d = 0; d < buckets.Count && goal < 0; d++) { var list = buckets[d]; for (int q = 0; q < list.Count; q++) { int i = list[q]; if (dist[i] != d) continue; int c = i % N, r = i / N; if (i != start && cells[i] == own) { goal = i; break; } for (int k = 0; k < 4; k++) { int nc = c + DC[k], nr = r + DR[k]; if (nc < 0 || nr < 0 || nc >= N || nr >= N) continue; int v = cells[nr * N + nc]; if (v == trail) continue; int nd = d + 1 + (v != own && Near(nc, nr) ? 3 : 0), j = nr * N + nc; if (nd < dist[j]) { dist[j] = nd; prev[j] = i; B(nd).Add(j); } } } }
    if (goal < 0) return (u.lastX, u.lastY); int a1 = goal, a2 = goal; /* the second step of the walk, or the first when there is only one */ for (int i = goal; i != start && i >= 0; i = prev[i]) { a2 = a1; a1 = i; } int p = a1 == goal ? goal : a2; return (p % N + .5, p / N + .5); }
  static bool Room(double x, double y, double m) => x > m && y > m && x < N - m && y < N - m;
  void Think(Unit u, double dt) {
    u.think -= dt; u.dist += u.speed * dt; if (u.phase == Plan.Chase) { if ((u.timer -= dt) <= 0 || !u.chasing || (u.prey != null && !u.prey.isOut)) { u.phase = u.isOut ? Plan.Home : Plan.Idle; u.chasing = u.mean = false; u.prey = null; } else { u.want = Math.Atan2(u.chaseY + .5 - u.y, u.chaseX + .5 - u.x); return; } }
    if (!u.isOut) {
      if (u.phase != Plan.Leave) { for (int k = 0; k < 12; k++) { double a = Math.Floor(R.F() * 8) * Math.PI / 4 + (R.F() - .5) * .4, lo = 3 + R.F() * 4 + L.aggr * 3 + Math.Min(4, u.land / 120.0), ls = 3 + R.F() * 5 + Math.Min(4, u.land / 150.0); int side = R.F() < .5 ? 1 : -1; double ax = u.x + Math.Cos(a) * (lo + 3), ay = u.y + Math.Sin(a) * (lo + 3), bx = ax + Math.Cos(a + side * Math.PI / 2) * ls, by = ay + Math.Sin(a + side * Math.PI / 2) * ls; if (Room(ax, ay, 1.5) && Room(bx, by, 1.5) || k == 11) { u.d0 = a; u.legOut = lo; u.legSide = ls; u.side = side; break; } } u.phase = Plan.Leave; u.mean = u.chasing = false; } u.want = u.d0; }
    else {
      bool ahead = !Room(u.x + Math.Cos(u.ang) * 2, u.y + Math.Sin(u.ang) * 2, 1); if (u.phase is Plan.Leave or Plan.Idle) { u.phase = Plan.Out; u.dist = 0; } if (u.phase == Plan.Out && (u.dist >= u.legOut || ahead || u.wall)) { u.phase = Plan.Side; u.dist = 0; } else if (u.phase == Plan.Side && (u.dist >= u.legSide || ahead || u.wall)) { u.phase = Plan.Back; u.dist = 0; } else if (u.phase == Plan.Back && (u.dist >= u.legOut + 1.5 || ahead || u.wall)) { u.phase = Plan.Home; u.dist = 0; } u.wall = false;
      if (u.trail.Count > 6) foreach (var o in units) if (o != u && o.alive && Hy(o.x - u.x, o.y - u.y) < 3 + (1 - L.aggr) * 2) { u.phase = Plan.Home; break; } if (u.phase != u.was) { u.homeT = 0; u.was = u.phase; } if (u.phase == Plan.Home && (u.homeT -= dt) <= 0) { u.homeT = .1; (u.homeX, u.homeY) = HomeTarget(u); u.hasHome = true; }
      if (u.phase == Plan.Out) u.want = u.d0; else if (u.phase == Plan.Side) u.want = u.d0 + u.side * Math.PI / 2; else if (u.phase == Plan.Back) u.want = u.d0 + Math.PI; else { double hx = u.hasHome ? u.homeX : u.lastX, hy = u.hasHome ? u.homeY : u.lastY; u.want = Math.Atan2(hy - u.y, hx - u.x); } }
    if (u.think <= 0) { u.think = .45; if (L.aggr > 0 && t > CALM && u.phase != Plan.Chase && R.F() < L.aggr * .35) { double bd = 3 + L.aggr * 4; Unit prey = null; foreach (var o in units) { if (o == u || !o.alive || o.trail.Count == 0) continue; double w = o == me ? 1 : .6; for (int k = 0; k < o.trail.Count; k += 2) { double dd = Hy(o.trail[k].c + .5 - u.x, o.trail[k].r + .5 - u.y) / w; if (dd < bd) { bd = dd; u.chaseX = o.trail[k].c; u.chaseY = o.trail[k].r; prey = o; } } } if (prey != null) { u.phase = Plan.Chase; u.chasing = u.mean = true; u.timer = HUNT; u.prey = prey; if (prey == me) Tell(Ev.Hunt, u); } } } }
  public void Step(double dt) { dt = Math.Min(dt, .05); if (over) return; t += dt; if (open) Before(dt); foreach (var u in units) { if (over) break; if (!u.alive) { if ((u.respawn -= dt) <= 0) { if (u.bot) Respawn(u); else if (open) Up(); } continue; } if (u.bot) Think(u, dt); Move(u, dt); } }
}
}
