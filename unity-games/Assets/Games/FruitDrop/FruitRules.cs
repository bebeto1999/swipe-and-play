using System; using System.Collections.Generic; using System.Linq;
namespace Sap {
/// <summary>The engine's heap of circles (packages/mminer/src/runtime/circle-pile.ts), number for number.</summary>
public sealed class Pile {
  public sealed class B { public int id, lvl, gold, chain; public double goldT; public double x, y, vx, vy, r, mass, angle, spin, still, sx, sy, sr; public bool asleep, supported, seen, dead, landed; public double born, r0, grow = 1; }
  const double SLOP = .0015; public readonly List<B> list = new(); public readonly List<(B a, B b)> pairs = new(); int next = 1; readonly double left, right, floor, gravity, friction, bounce; const int SUB = 6, IT = 4; const double MAXV = 30, PUSH = 4, DRAG = .05, SLEEP = .04, AFTER = .6; double[] px = new double[64], py = new double[64], s0 = new double[64];
  public Pile(double l, double r, double f, double g, double fr, double bo) { left = l; right = r; floor = f; gravity = g; friction = fr; bounce = bo; }
  public B Add(double x, double y, double r, double vx, double vy, double mass) { var b = new B { id = next++, x = x, y = y, r = Math.Max(.01, r), vx = vx, vy = vy, mass = mass }; list.Add(b); return b; }
  /// Math.hypot as the browser does it: divided by the greater one, summed with a correction.
  static double Hy(double a, double b) { a = Math.Abs(a); b = Math.Abs(b); double m = Math.Max(a, b); if (m == 0) return 0; double n = a / m, sum = 0, comp = 0, q = n * n - comp, p = sum + q; comp = p - sum - q; sum = p; n = b / m; q = n * n - comp; p = sum + q; return Math.Sqrt(p) * m; }
  public void Remove(B b) { list.Remove(b); foreach (var o in list) if (o.asleep && Hy(o.x - b.x, o.y - b.y) < o.r + b.r + .05) Wake(o); }
  static void Wake(B b) { b.asleep = false; b.still = 0; }
  public void Step(double dt) {
    pairs.Clear(); if (dt <= 0 || list.Count == 0) return; dt = Math.Min(dt, 1 / 20.0); double h = dt / SUB; int n = list.Count; if (px.Length < n) { px = new double[n * 2]; py = new double[n * 2]; s0 = new double[n * 2]; }
    for (int i = 0; i < n; i++) s0[i] = Hy(list[i].vx, list[i].vy) + gravity * dt + PUSH;
    foreach (var b in list) if (b.asleep && (!b.seen || b.sx != b.x || b.sy != b.y || b.sr != b.r)) Wake(b);
    double keep = Math.Pow(friction, h), root = Math.Sqrt(keep), dk = Math.Max(0, 1 - DRAG * h);
    for (int s = 0; s < SUB; s++) {
      for (int i = 0; i < n; i++) { var b = list[i]; px[i] = b.x; py[i] = b.y; if (b.asleep) continue; b.vy -= gravity * h; b.vx *= dk; b.vy *= dk; b.x += b.vx * h; b.y += b.vy * h; }
      for (int it = 0; it < IT; it++) {
        for (int i = 0; i < n; i++) { var a = list[i]; for (int j = i + 1; j < n; j++) { var b = list[j]; double dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r; if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue; double d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue; if (a.asleep && b.asleep) continue;
          double d = Math.Sqrt(d2); if (d == 0) d = 1e-6; double nx = d2 > 1e-12 ? dx / d : 0, ny = d2 > 1e-12 ? dy / d : 1, pen = rr - d - SLOP; if (pen <= 0) continue; if (a.asleep && pen > .01) Wake(a); if (b.asleep && pen > .01) Wake(b);
          double ia = a.asleep ? 0 : 1 / a.mass, ib = b.asleep ? 0 : 1 / b.mass, sum = ia + ib; if (sum <= 0) continue; double k = pen / sum; a.x -= nx * k * ia; a.y -= ny * k * ia; b.x += nx * k * ib; b.y += ny * k * ib; } }
        foreach (var b in list) { if (b.asleep) continue; if (b.x - b.r < left) b.x = left + b.r; if (b.x + b.r > right) b.x = right - b.r; if (b.y - b.r < floor) b.y = floor + b.r; }
      }
      for (int i = 0; i < n; i++) { var b = list[i]; if (b.asleep) { b.vx = b.vy = 0; continue; } double ox = b.vx, oy = b.vy; b.vx = (b.x - px[i]) / h; b.vy = (b.y - py[i]) / h; if (b.y - b.r <= floor + 1e-4) { b.vx *= keep; if (oy < -2) b.vy = -oy * bounce; } if (b.x - b.r <= left + 1e-4 || b.x + b.r >= right - 1e-4) { b.vy *= root; if (Math.Abs(ox) > 2) b.vx = -ox * bounce; }
        double lim = s0[i], sp = Hy(b.vx, b.vy); if (sp > lim) { b.vx *= lim / sp; b.vy *= lim / sp; sp = lim; } if (sp > MAXV) { b.vx *= MAXV / sp; b.vy *= MAXV / sp; } }
      for (int i = 0; i < n; i++) { var a = list[i]; for (int j = i + 1; j < n; j++) { var b = list[j]; double dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r + SLOP * 2; if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue; double d2 = dx * dx + dy * dy; if (d2 > rr * rr || d2 < 1e-12) continue; double d = Math.Sqrt(d2), nx = dx / d, ny = dy / d, vt = -(b.vx - a.vx) * ny + (b.vy - a.vy) * nx, ia = a.asleep ? 0 : 1 / a.mass, ib = b.asleep ? 0 : 1 / b.mass, sum = ia + ib; if (sum <= 0) continue; double dv = vt * (1 - keep) / sum; a.vx -= ny * dv * ia; a.vy += nx * dv * ia; b.vx += ny * dv * ib; b.vy -= nx * dv * ib; } }
    }
    foreach (var b in list) b.supported = b.y - b.r <= floor + .01;
    for (int i = 0; i < n; i++) { var a = list[i]; for (int j = i + 1; j < n; j++) { var b = list[j]; double dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r + .02; if (dx * dx + dy * dy > rr * rr) continue; pairs.Add((a, b)); double d = Hy(dx, dy); if (d == 0) d = 1; if (dy / d > .3) b.supported = true; if (-dy / d > .3) a.supported = true; } }
    foreach (var b in list) { if (b.asleep && !b.supported) Wake(b); if (b.asleep) continue; if (b.supported) b.spin = -b.vx / b.r * (180 / Math.PI); b.angle = (b.angle + b.spin * dt) % 360; if (b.supported && Hy(b.vx, b.vy) < SLEEP) { b.still += dt; if (b.still >= AFTER) { b.asleep = true; b.vx = b.vy = 0; b.spin = 0; } } else b.still = 0; }
    foreach (var b in list) { b.seen = true; b.sx = b.x; b.sy = b.y; b.sr = b.r; }
  }
}
/// <summary>
/// Fruit Drop's rules. The first version's (unity-games/tools/port-group12.ts): a fruit hangs over the jar, the thumb aims, letting go drops it; two alike become the next bigger one; the heap must not stay over the line. The fruits, their sizes, points and the heap are its own.
/// New: a lower jar (runs took four to six minutes); a golden fruit now and then, which stays golden for a few seconds, and every merge of it renews that time and pays one time more; a fruit that nobody lets go falls by itself; a fruit dropped straight onto its twin pays three times, and only such a drop can start a row.
/// </summary>
public sealed class FruitRules {
  public static readonly double[] RAD = { .27, .36, .47, .57, .7, .84, .98, 1.13, 1.3, 1.48, 1.7 }, W = { .3, .27, .2, .13, .1 }; public static readonly int[] PTS = { 0, 0, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66 };
  public const double L = -3.3, R = 3.3; public static double DEEP = 5.4, FULL = 2.2, GOLD = 6, FALL = 6, CHAIN = 1.2, NEXT = .5; public static int AIMED = 3; public static int EVERY = 9, FIRST = 5, MOST = 9, MELON = 120;
  public enum Ev { Drop, Land, Merge, Biggest, Gold, GoldLost, Melon, Warn, Over } public struct Event { public Ev e; public double x, y; public int lvl, pts, combo, gold; public bool aimed; }
  public readonly List<Event> events = new(); public readonly Pile pile = new(L, R, 0, 22, .3, .12); public double t, cool = .5, aim, danger, last = -9, hung, begun = -1; public int score, drops, combo, biggest = 1, next, held, since, merges, golds, bestGold; public bool over, heldGold, warned, grip; /* grip: a thumb holds the fruit, so it does not fall by itself */ uint seed;
  public double Line => DEEP; public double Hold => DEEP + 1.6;
  public FruitRules(uint s) { seed = s; next = Roll(); since = EVERY - FIRST; }
  double Rnd() { unchecked { seed += 0x6D2B79F5; uint t = seed; t = (t ^ (t >> 15)) * (t | 1); t ^= t + (t ^ (t >> 7)) * (t | 61); return (t ^ (t >> 14)) / 4294967296.0; } }
  int Roll() { int cap = drops < 4 ? 3 : drops < 12 ? 4 : 5; double sum = 0; for (int i = 0; i < cap; i++) sum += W[i]; double u = Rnd() * sum; for (int i = 0; i < cap; i++) { u -= W[i]; if (u <= 0) return i + 1; } return 1; }
  public static double Rad(int l) => RAD[l - 1]; public static double Clamp(double x, double r) => Math.Max(L + r + .01, Math.Min(R - r - .01, x));
  Pile.B Put(int l, double x, double y, double r0, double vy) { var b = pile.Add(x, y, r0 > 0 ? r0 : Rad(l), 0, vy, Rad(l) * Rad(l)); b.lvl = l; b.born = t; b.r0 = b.r; b.grow = r0 > 0 ? 0 : 1; b.landed = r0 > 0; return b; }
  public bool Drop() { if (held == 0 || over) return false; double x = Clamp(aim, Rad(held)); var b = Put(held, x, Hold, 0, -3); if (heldGold) { b.gold = 1; b.goldT = GOLD; } events.Add(new Event { e = Ev.Drop, x = x, y = Hold, lvl = held, gold = b.gold }); held = 0; heldGold = false; drops++; since++; cool = NEXT; if (begun < 0) begun = t; return true; }
  /// <summary>Where a fruit of radius r let go at x would first touch.</summary>
  public double Top(double x, double r) { double top = 0; foreach (var b in pile.list) { double dx = Math.Abs(b.x - x), reach = b.r + r; if (dx >= reach) continue; double y = b.y + Math.Sqrt(reach * reach - dx * dx) - r; if (y > top) top = y; } return top; }
  /// <summary>A row grows only when a fruit that has just been made is merged again: two merges that merely happen at the same time are no row, or tapping blindly and fast would beat careful play.</summary>
  int Chain(Pile.B b) => t - b.born < CHAIN ? b.chain : 0;
  void Merge(Pile.B a, Pile.B b) { int l = a.lvl, g = Math.Max(a.gold, b.gold); bool aimed = !a.landed || !b.landed; double x = (a.x * a.mass + b.x * b.mass) / (a.mass + b.mass), y = Math.Min(a.y, b.y) + Math.Abs(a.y - b.y) * .35; a.dead = b.dead = true; pile.Remove(a); pile.Remove(b); merges++; combo = Math.Max(Chain(a), Chain(b)) + 1; last = t; int p; if (l < 11) { var n = Put(l + 1, x, y, Rad(l), 0); n.chain = aimed || combo > 1 ? combo : 0; p = PTS[l + 1]; if (g > 0) { g = Math.Min(MOST, g + 1); n.gold = g; n.goldT = GOLD; bestGold = Math.Max(bestGold, g); golds++; } if (l + 1 > biggest) { biggest = l + 1; if (biggest >= 6) events.Add(new Event { e = Ev.Biggest, x = x, y = y, lvl = biggest }); } } else { p = MELON; events.Add(new Event { e = Ev.Melon, x = x, y = y, lvl = l }); }
    if (combo >= 2) p += (int)Math.Floor(p * .25 * (combo - 1) + .5); if (g > 0) p *= g; if (aimed) p *= AIMED; score += p; events.Add(new Event { e = Ev.Merge, x = x, y = y, lvl = l, pts = p, combo = combo, gold = g, aimed = aimed }); }
  public void Step(double dt) { t += dt; pile.Step(dt); if (!over) for (int i = 0; i < pile.pairs.Count; i++) { var (a, b) = pile.pairs[i]; if (!a.dead && !b.dead && a.lvl == b.lvl) Merge(a, b); }
    foreach (var b in pile.list) { if (b.grow < 1) { b.grow = Math.Min(1, b.grow + dt / .16); b.r = b.r0 + (Rad(b.lvl) - b.r0) * b.grow; } if (b.gold > 0 && (b.goldT -= dt) <= 0) { b.gold = 0; events.Add(new Event { e = Ev.GoldLost, x = b.x, y = b.y, lvl = b.lvl }); } if (!b.landed && b.supported) { b.landed = true; if (t - b.born > .15) events.Add(new Event { e = Ev.Land, x = b.x, y = b.y, lvl = b.lvl }); } } if (over) return;
    if (held == 0) { cool -= dt; if (cool <= 0) { held = next; next = Roll(); hung = 0; if (since >= EVERY && !pile.list.Any(b => b.gold > 0)) { heldGold = true; since = 0; events.Add(new Event { e = Ev.Gold, x = aim, y = Hold, lvl = held }); } } } else if (begun >= 0 && !grip && (hung += dt) >= FALL) Drop();
    bool full = pile.list.Any(b => t - b.born > 1.1 && b.y + b.r > Line); danger = full ? danger + dt : Math.Max(0, danger - dt * 2); if (danger > .3 && !warned) { warned = true; events.Add(new Event { e = Ev.Warn }); } if (danger == 0) warned = false; if (danger >= FULL) { over = true; held = 0; events.Add(new Event { e = Ev.Over }); } }
}
}
