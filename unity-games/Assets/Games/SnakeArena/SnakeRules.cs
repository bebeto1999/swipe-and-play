using System; using System.Collections.Generic;

namespace Sap
{
/// <summary>
/// Snake Arena's rules. They began as an exact port of the first version (32 runs, 41,813 frames alike, unity-games/tools/port-group8.ts): snakes, orbs, turning, boosting, the brain the rivals steer by. Changed on purpose:
/// one run of RUN seconds in one arena instead of two rounds with a target length; rivals grow cleverer and longer with the clock; from CLOSE seconds on the rim closes in; riding close along a rival's body fills a dash that costs nothing and adds length; the first crash of a run costs half the length, not the run: it lies around as orbs to be eaten back;
/// the score is the greatest length of the run. No pictures and no sounds here: what happened is in `events`.
/// </summary>
public sealed class SnakeRules {
  public const double RUN = 120, CLOSE = 80, SHUT = 112, ENDR = 8.5, NEAR = .75, FREE = 2.2; public const int BOTS = 6, CLOSEPAY = 5; const double GREED = .8;
  public enum Ev { Eat, Big, Kill, Death, Boost, Near, Charged, Spawn, Closing, Time, Crown, Skin }
  public struct Event { public Ev e; public double x, y, v; public int id, by; } public readonly List<Event> events = new(); void Tell(Ev e, double x, double y, double v = 0, int id = 0, int by = 0) => events.Add(new Event { e = e, x = x, y = y, v = v, id = id, by = by });
  /// <summary>Where the rim is now, how fast it comes, how clever the rivals are.</summary>
  public double Rim { get; private set; } = ArenaR; public double Skill => Math.Min(.72, .12 + t / RUN * .75); double Heavy => 10 + t * .35;
  public double peak = StartMass, charge, free, near; public int crowns, skins = 1; double crownT = -99; public double safe; public bool waiting = true, leader; public int Length => (int)Math.Floor(peak);
  public const double ArenaR = 26, Speed = 4.6, Boost = 8.8, Turn = 250, BoostCost = 6, MinBoost = 12, StartMass = 10, Calm = 8, Magnet = 1.4, Cell = 2, Respawn = 3, DropEvery = .16, TAU = Math.PI * 2; public const int MaxSegs = 140, Orbs = 150;
  public sealed class Orb { public bool on, drop; public double x, y, v, age; public int kind; public float born; }
  public sealed class Snake { public int id; public bool bot, alive, boost, me; public double x, y, ang, want, mass = StartMass, r = RadiusOf(StartMass), dropT, respawn, think; public bool fast; public int kills; public double pulse; public List<(double x, double y)> pts = new(); }
  uint s; public double R() { s = unchecked(s * 1664525u + 1013904223u); return s / 4294967296.0; }
  public readonly List<Orb> orbs = new(); public readonly List<Snake> snakes = new(); public Snake me; public double t; public bool over, won; public string how = ""; public int kills, eaten;
  readonly Dictionary<(int, int), List<(double x, double y, double r, int id)>> grid = new();
  static double Clamp(double v, double a, double b) => Math.Max(a, Math.Min(b, v)); static double Hypot(double x, double y) => Math.Sqrt(x * x + y * y);
  static double WrapA(double a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; } public static double RadiusOf(double m) => .3 + Math.Min(.45, m * .0025) + Math.Min(.3, Math.Max(0, m - 180) * .0008); public static int CountOf(double m) => Math.Min(MaxSegs, 6 + (int)Math.Floor(m * .6));
  void Place(Orb o, double x, double y, double v, bool drop) { o.on = true; o.born = waiting ? -1 : (float)t; o.x = x; o.y = y; o.v = v; o.drop = drop; o.age = 0; }
  (double x, double y) RandomSpot(double margin) { double a = R() * TAU, d = Math.Sqrt(R()) * (Rim - margin); return (Math.Cos(a) * d, Math.Sin(a) * d); }
  Orb FreeOrb() { foreach (var o in orbs) if (!o.on) return o; if (orbs.Count >= 420) return null; var n = new Orb(); orbs.Add(n); return n; }
  void DropOrb(double x, double y, double v, int kind) { double d = Hypot(x, y); if (d > Rim - 1) { x *= (Rim - 1) / d; y *= (Rim - 1) / d; } var o = FreeOrb(); if (o == null) return; o.kind = kind; Place(o, x, y, v, true); }
  void SeedFood(Orb o) { var p = RandomSpot(1.5); o ??= FreeOrb(); double v = R() < .15 ? 2 : 1; o.kind = -1 - (int)(R() * 7); Place(o, p.x, p.y, v, false); }
  void Spawn(Snake q, double x, double y, double mass) { q.alive = true; q.x = x; q.y = y; q.mass = mass; q.r = RadiusOf(mass); q.ang = q.want = Math.Atan2(-y, -x) + (R() < .5 ? 1 : -1) * (Math.PI / 2 + (R() - .5) * .8); q.pts.Clear(); double gap = q.r * .75; for (int i = 1; i <= CountOf(mass) + 1; i++) q.pts.Add((x - Math.Cos(q.ang) * gap * i, y - Math.Sin(q.ang) * gap * i)); q.think = 0; q.boost = false; }
  static (double x, double y) SegPos(Snake q, int i) => i == 0 ? (q.x, q.y) : i - 1 < q.pts.Count ? q.pts[i - 1] : q.pts.Count > 0 ? q.pts[^1] : (q.x, q.y);
  /// <summary>The first crash: the back half of the snake bursts into orbs, the rest turns round and cannot be hurt for a moment.</summary>
  void Shed(Snake q, Snake by) { skins--; safe = 1.8; int n = CountOf(q.mass), keep = Math.Max(4, n / 2); double lost = q.mass * .5, share = Math.Max(1, Math.Min(6, Math.Floor(lost * .8 / Math.Max(1, (n - keep) / 2.0) + .5))); for (int i = keep; i < n; i += 2) { var p = SegPos(q, i); DropOrb(p.x, p.y, share, q.id); } q.mass = Math.Max(StartMass, q.mass - lost); Tell(Ev.Skin, q.x, q.y, lost, q.id, by?.id ?? 0); q.ang = q.want = by == null ? Math.Atan2(-q.y, -q.x) : q.ang + Math.PI * .8; }
  void Kill(Snake q, Snake by, string h) { if (!q.alive) return; if (q.me && skins > 0) { Shed(q, by); return; } q.alive = false; int n = CountOf(q.mass); double share = Math.Max(1, Math.Min(6, Math.Floor(q.mass * .75 / Math.Max(1, n / 2.0) + .5))); for (int i = 0; i < n; i += 2) { var p = SegPos(q, i); double ox = (R() - .5) * .5, oy = (R() - .5) * .5; DropOrb(p.x + ox, p.y + oy, share, q.id); } Tell(q.me ? Ev.Death : Ev.Kill, q.x, q.y, q.mass, q.id, by?.id ?? 0); if (by != null) by.kills++; if (by != null && by.me) kills++; if (q.me) { if (!over) { over = true; how = h; } } else q.respawn = Respawn + R() * 2; }
  void BuildGrid() { grid.Clear(); foreach (var q in snakes) { if (!q.alive) continue; int n = CountOf(q.mass); for (int i = 1; i < n; i++) { var p = SegPos(q, i); var k = ((int)Math.Floor(p.x / Cell), (int)Math.Floor(p.y / Cell)); if (!grid.TryGetValue(k, out var l)) grid[k] = l = new(); l.Add((p.x, p.y, q.r, q.id)); } } }
  Snake BodyAt(double x, double y, double rad, Snake self) { int cx = (int)Math.Floor(x / Cell), cy = (int)Math.Floor(y / Cell); for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) { if (!grid.TryGetValue((cx + dx, cy + dy), out var l)) continue; foreach (var b in l) { if (b.id == self.id) continue; double ex = b.x - x, ey = b.y - y, rr = rad + b.r; if (ex * ex + ey * ey < rr * rr) return snakes[b.id - 1]; } } return null; }
  readonly float[] food = new float[24]; readonly List<(double x, double y, double r)> heads = new();
  public (double ang, bool boost) Steer(Snake q, double skill) {
    double look = 2.2 + skill * 4.5, rad = q.r + .3; Array.Clear(food, 0, food.Length); foreach (var o in orbs) { if (!o.on) continue; double dx = o.x - q.x, dy = o.y - q.y, d2 = dx * dx + dy * dy; if (d2 > 110) continue; double rel = WrapA(Math.Atan2(dy, dx) - q.ang); int k = (((int)Math.Floor(rel / (TAU / 24) + .5) % 24) + 24) % 24; food[k] = (float)(food[k] + o.v / (Math.Sqrt(d2) + .8)); }
    heads.Clear(); foreach (var h in snakes) { if (h == q || !h.alive || Math.Abs(h.x - q.x) + Math.Abs(h.y - q.y) > look + 6) continue; foreach (double k in Ahead) heads.Add((h.x + Math.Cos(h.ang) * Speed * k, h.y + Math.Sin(h.ang) * Speed * k, h.r + q.r + .5)); }
    double best = 0, top = -1e9, bestDanger = 0; for (int k = -8; k <= 8; k++) { double a = q.ang + k * TAU / 24, danger = 0; for (int j = 0; j < 4; j++) { double d = j == 0 ? .7 : j == 1 ? 1.5 : j == 2 ? 2.6 : look, px = q.x + Math.Cos(a) * d, py = q.y + Math.Sin(a) * d, lim = Rim - q.r - (t > CLOSE - 2 ? 1.6 : .5); if (px * px + py * py > lim * lim) danger += 4 / d; if (BodyAt(px, py, rad, q) != null) danger += 6 / d; foreach (var h in heads) { double ex = h.x - px, ey = h.y - py; if (ex * ex + ey * ey < h.r * h.r) { danger += 5 / d; break; } } }
      int kk = ((k % 24) + 24) % 24; double f = food[kk] + .5 * ((double)food[(kk + 1) % 24] + food[(kk + 23) % 24]), score = -danger * 10 + f * (.5 + skill) - Math.Abs(k) * .04; if (score > top) { top = score; best = a; bestDanger = danger; } }
    bool boost = false; if (q.bot && me.alive && !waiting && skill > .3 && t > Calm) { var m = me; double dx = m.x - q.x, dy = m.y - q.y, d = Hypot(dx, dy); if (d < 4 + skill * 4 && q.mass > m.mass * .6) { double tx = m.x + Math.Cos(m.ang) * (2 + m.r * 4), ty = m.y + Math.Sin(m.ang) * (2 + m.r * 4), a = Math.Atan2(ty - q.y, tx - q.x); if (Math.Abs(WrapA(a - best)) < 1.2 && bestDanger < .5) { best = a; boost = q.mass > MinBoost + 6 && R() < skill; } } }
    double ahead = (double)food[0] + food[1] + food[23]; if (!boost && ahead > 3.5 && q.mass > MinBoost + 4 && bestDanger < .3 && (q.me || R() < skill * .8)) boost = true; return (best, boost); }
  static readonly double[] Ahead = { 0, .35, .7 };
  void Move(Snake q, double dt) { double rate = (Turn - Math.Min(80, q.mass * .3)) * Math.PI / 180 * dt; q.ang = WrapA(q.ang + Clamp(WrapA(q.want - q.ang), -rate, rate)); bool paid = q.me && free > 0, b = q.boost && (paid || q.mass > MinBoost); double v = b ? Boost : Speed; q.x += Math.Cos(q.ang) * v * dt; q.y += Math.Sin(q.ang) * v * dt; q.r = RadiusOf(q.mass); double gap = q.r * .75; var last = q.pts.Count > 0 ? q.pts[0] : (q.x, q.y); double d = Hypot(q.x - last.Item1, q.y - last.Item2); while (d >= gap) { double k = gap / d; var np = (last.Item1 + (q.x - last.Item1) * k, last.Item2 + (q.y - last.Item2) * k); q.pts.Insert(0, np); last = np; d = Hypot(q.x - last.Item1, q.y - last.Item2); } int n = CountOf(q.mass); if (q.pts.Count > n + 1) q.pts.RemoveRange(n + 1, q.pts.Count - n - 1); q.fast = b; if (b && paid) free = Math.Max(0, free - dt); else if (b) { q.mass -= BoostCost * dt; if ((q.dropT -= dt) <= 0) { q.dropT = DropEvery; var p = SegPos(q, n - 1); DropOrb(p.x, p.y, 1, q.id); } } }
  void Eat(Snake q, double dt) { double reach = q.r + .25, pull = q.r + Magnet + (q.boost ? .6 : 0); int c = orbs.Count; for (int i = 0; i < c; i++) { var o = orbs[i]; if (!o.on) continue; double dx = q.x - o.x, dy = q.y - o.y, d2 = dx * dx + dy * dy; if (d2 > pull * pull) continue; if (d2 < reach * reach) { o.on = false; q.mass += q.me ? o.v : o.v * GREED; q.pulse = Math.Min(1, q.pulse + .25); if (q.me) { eaten++; Tell(o.v >= 3 ? Ev.Big : Ev.Eat, o.x, o.y, o.v, o.kind); } if (!o.drop) SeedFood(o); continue; } double d = Math.Sqrt(d2), k = Math.Min(1, dt * 7 / d); o.x += dx * k; o.y += dy * k; } }
  /// <summary>How near the body of another is to this head: the free space between them (99: none in reach), and where it is.</summary>
  double Beside(Snake q, out double bx, out double by) { double best = 99; bx = by = 0; int cx = (int)Math.Floor(q.x / Cell), cy = (int)Math.Floor(q.y / Cell); for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) if (grid.TryGetValue((cx + dx, cy + dy), out var l)) foreach (var b in l) { if (b.id == q.id) continue; double g = Hypot(b.x - q.x, b.y - q.y) - b.r - q.r; if (g < best) { best = g; bx = b.x; by = b.y; } } return best; }
  public double besideX, besideY, gap = 99;
  public SnakeRules(int seed)
  {
    s = (uint)(seed * 7349 + 3); if (s == 0) s = 1; for (int i = 0; i < 8; i++) R(); for (int i = 0; i < Orbs; i++) SeedFood(null); for (int i = 0; i <= BOTS; i++) snakes.Add(new Snake { id = i + 1, bot = i > 0, me = i == 0 }); me = snakes[0]; Spawn(me, 0, 0, StartMass); me.ang = me.want = Math.PI / 2;
    for (int i = 1; i < snakes.Count; i++) { double a = (double)i / BOTS * TAU + .3, d = 11 + R() * 9; Spawn(snakes[i], Math.Cos(a) * d, Math.Sin(a) * d, 10 + R() * 12); }
  }
  /// <summary>One frame. want: the heading the thumb asks for (none: straight on). Until the first touch the snake goes round in a circle, the clock stands and nobody grows.</summary>
  public void Step(double dt, double? want, bool boost)
  {
    dt = Math.Min(dt, .05); if (over || dt <= 0) return; var m = me; if (want != null) waiting = false; if (!waiting) { double was = t; t += dt; if (was < CLOSE && t >= CLOSE) Tell(Ev.Closing, 0, 0); }
    safe = Math.Max(0, safe - dt); double u = Clamp((t - CLOSE) / (SHUT - CLOSE), 0, 1); Rim = ArenaR + (ENDR - ArenaR) * u * (2 - u) ; if (u > 0) foreach (var o in orbs) if (o.on && o.x * o.x + o.y * o.y > (Rim - .4) * (Rim - .4)) { double d = Hypot(o.x, o.y), k = (Rim - 1.2) / d; o.x *= k; o.y *= k; }
    if (want is double w) m.want = w; else if (waiting) m.want = m.ang + .9; m.boost = boost && !waiting; BuildGrid();
    foreach (var q in snakes)
    {
      q.pulse = Math.Max(0, q.pulse - dt * 4); if (!q.alive) { if (q.bot && t < SHUT - 8 && (q.respawn -= dt) <= 0) { var p = RandomSpot(Math.Min(4, Rim * .3)); for (int k = 0; k < 10 && Hypot(p.x - m.x, p.y - m.y) < Math.Min(14, Rim * .8); k++) p = RandomSpot(4); Spawn(q, p.x, p.y, 10 + R() * Heavy); Tell(Ev.Spawn, q.x, q.y, q.mass, q.id); } continue; }
      if (q.bot && (q.think -= dt) <= 0) { double skill = Skill * (.75 + .5 * ((q.id * 37 % 11) / 10.0)); q.think = .28 - Math.Min(1, skill) * .18; var d = Steer(q, skill); q.want = d.ang; q.boost = d.boost && !waiting; } Move(q, dt);
    }
    BuildGrid(); var dead = new List<(Snake, Snake, string)>();
    foreach (var q in snakes)
    {
      if (!q.alive) continue; double lim = Rim - q.r * .6; if (q.x * q.x + q.y * q.y > lim * lim) { if (q.me && (waiting || safe > 0)) { q.ang = q.want = Math.Atan2(-q.y, -q.x); double d = Hypot(q.x, q.y); q.x *= lim / d; q.y *= lim / d; continue; } dead.Add((q, null, "rim")); continue; } if (q.me && (waiting || safe > 0)) continue;
      var o = BodyAt(q.x, q.y, q.r * (q.me ? .6 : .8), q); if (o != null) { if (o.me && (waiting || safe > 0)) continue; dead.Add((q, o, "body")); continue; } foreach (var h in snakes) { if (h == q || !h.alive || h.me && safe > 0) continue; if (Hypot(h.x - q.x, h.y - q.y) < (h.r + q.r) * (q.me ? .7 : .85) && q.mass <= h.mass) { dead.Add((q, h, "body")); break; } }
    }
    foreach (var (q, by, h) in dead) Kill(q, by, h); if (over) return; if (!waiting) foreach (var q in snakes) if (q.alive) Eat(q, dt); foreach (var o in orbs) if (o.on && o.drop && (o.age += dt) > 40) o.on = false;
    // riding close: about a second and a half of it is a dash for nothing and a piece of length
    gap = waiting ? 99 : Beside(m, out besideX, out besideY); if (gap < NEAR) { near += dt; charge += dt / 1.3; Tell(Ev.Near, besideX, besideY, charge); if (charge >= 1) { charge = 0; free = Math.Min(FREE * 2, free + FREE); m.mass += CLOSEPAY; closes++; Tell(Ev.Charged, m.x, m.y, CLOSEPAY); } } else { near = 0; charge = Math.Max(0, charge - dt * .25); }
    peak = Math.Max(peak, m.mass); bool lead = true; foreach (var q in snakes) if (q.bot && q.alive && q.mass >= m.mass) lead = false; if (lead && !leader && t > 3 && t - crownT > 15) { crownT = t; crowns++; Tell(Ev.Crown, m.x, m.y); } leader = lead; if (t >= RUN) { over = won = true; how = "time"; Tell(Ev.Time, m.x, m.y); }
  }
  public int closes;
}
}
