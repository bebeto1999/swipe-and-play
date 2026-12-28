using System; using System.Collections.Generic; using System.Linq;

namespace Sap
{
/// <summary>Hop Road's rules, a port of the first version's (unity-games/tools/port-group10.ts). A strip of rows, columns -4 to 4; whatever drives or floats runs on a clock, so one can ask where it will be.</summary>
public sealed partial class HopRules {
  public const int COLS = 4; public const double W = 13, HOP = .14, CAR = .32; public const double creep0 = .28, creepUp = .5, caught = 4; public const int AHEAD = 24, BEHIND = 9;
  public enum Kind { Grass, Road, River, Rail } public enum How { None, Car, Train, Splash, Swept, Caught }
  public sealed class Mover { public double x0, len, speed; public int dir, look; } public sealed class Train { public int dir; public double speed = 24, len = 12, period, phase; }
  public sealed class Row { public int r; public Kind kind; public List<int> trees = new(), decor = new(); public List<Mover> movers = new(); public Train train; public int? coin; public int safe; public bool pads; }
  public sealed class Dice { uint s; public Dice(int seed) { s = (uint)seed; if (s == 0) s = 1; } public double F() { s = unchecked(s * 1664525u + 1013904223u); return s / 4294967296.0; } }
  public readonly Dictionary<int, Row> rows = new(); readonly Dice R; Kind gType; int gLeft, gSafe, genTo = -BEHIND - 1, riverDir;
  public double t, f, x; public int r, best, coins, hops; public bool over, moved; public How how; public Mover log; public bool hopping; public double hopK, hopFx; public int hopFr; public char queued;
  public HopRules(int seed) { R = new Dice(seed); Ensure(); }
  public static double Diff(int r) => Math.Max(0, Math.Min(1, (r - 8) / 140.0)); public static double Wrap(double x) => ((x + W) % (2 * W) + 2 * W) % (2 * W) - W; public static double At(Mover m, double t) => m.speed == 0 ? m.x0 : Wrap(m.x0 + m.dir * m.speed * t);
  public static (bool on, bool warn, double front) TrainAt(Train q, double t) { double u = ((t + q.phase) % q.period + q.period) % q.period, run = (2 * W + q.len) / q.speed; return u >= run ? (false, q.period - u < 1.4, 0) : (true, true, q.dir * (-W + q.speed * u)); }
  Kind Pick(int r) {
    if (r < 4) return Kind.Grass; if (gLeft > 0) { gLeft--; return gType; } double d = Diff(r); double[] w = { .3 - d * .08, .36 + d * .06, r > 10 ? .2 + d * .04 : 0, r > 18 ? .12 + d * .06 : 0 }; if (gType != Kind.Grass && R.F() < .55) w[1] = w[2] = w[3] = 0;
    double q = R.F() * (w[0] + w[1] + w[2] + w[3]); var k = Kind.Grass; for (int i = 0; i < 4; i++) { q -= w[i]; if (q <= 0) { k = (Kind)i; break; } } int len = k == Kind.Grass ? 1 + (int)(R.F() * 2) : k == Kind.Road ? 1 + (int)(R.F() * (1.6 + d * 2.4)) : k == Kind.River ? 1 + (int)(R.F() * (1.4 + d * 1.6)) : 1 + (R.F() < .25 + d * .3 ? 1 : 0); gType = k; gLeft = Math.Min(4, len) - 1; return k; }
  Row Make(int r) {
    double d = Diff(r); var o = new Row { r = r, kind = r < 0 ? Kind.Grass : Pick(r), safe = gSafe };
    if (o.kind == Kind.Grass) { int prev = gSafe; if (r > 3) gSafe = Math.Max(-3, Math.Min(3, gSafe + (R.F() < .33 ? -1 : R.F() < .5 ? 1 : 0))); o.safe = gSafe; if (r < 0) { for (int c = -COLS; c <= COLS; c++) if (R.F() < (r < -1 ? .75 : .3) && c != 0) o.trees.Add(c); }
      else if (r > 3) { int n = (int)(R.F() * (2 + d * 3)); for (int i = 0; i < n; i++) { int c = (int)(R.F() * 9) - COLS; if (c != gSafe && c != prev && !o.trees.Contains(c)) o.trees.Add(c); } if (R.F() < .18) o.coin = gSafe; } o.decor.Add(-COLS - 1 - (int)(R.F() * 3)); o.decor.Add(COLS + 1 + (int)(R.F() * 3)); }
    else if (o.kind == Kind.Road) { int dir = R.F() < .5 ? 1 : -1; double speed = 2.0 + d * 3.2 + R.F() * 1.3; bool truck = R.F() < .25 + d * .2; int count = truck ? 1 + (int)(R.F() * 2) : 1 + (int)(R.F() * (2.2 + d)); for (int i = 0; i < count; i++) { double len = truck && i == 0 ? 2.6 : 1.5; int look = len > 2 ? 4 : (int)(R.F() * 4); o.movers.Add(new Mover { look = look, x0 = -W + i * (2 * W / count) + R.F() * 3, len = len, dir = dir, speed = speed }); } if (R.F() < .08) o.coin = (int)(R.F() * 7) - 3; }
    else if (o.kind == Kind.River) {
      if (R.F() < .22 && gLeft == 0 && r > 12) { var pads = new List<int> { gSafe }; for (int i = 0; i < 3; i++) { int c = (int)(R.F() * 9) - COLS; if (!pads.Contains(c)) pads.Add(c); } foreach (int c in pads) o.movers.Add(new Mover { x0 = c, len = .9 }); o.pads = true; }
      else { int dir = riverDir = -(riverDir == 0 ? 1 : riverDir); double speed = 1.0 + d * 1.3 + R.F() * .6; int count = d < .5 ? 4 : 3 + (R.F() < .5 ? 1 : 0); for (int i = 0; i < count; i++) { double len = 2.2 + (int)(R.F() * 3) * .6; o.movers.Add(new Mover { x0 = -W + i * (2 * W / count) + R.F() * 1.5, len = len > 3 ? 3.4 : 2.2, dir = dir, speed = speed }); } } }
    else { var q = new Train { dir = R.F() < .5 ? 1 : -1 }; q.period = 6.5 - d * 2 + R.F() * 2.5; q.phase = R.F() * 6; o.train = q; }
    return o; }
  int laid = -99; void Ensure() { if ((int)Math.Floor(f) == laid) return; laid = (int)Math.Floor(f); int lo = laid - BEHIND, hi = laid + AHEAD; while (genTo < hi + 1) { genTo++; rows[genTo] = Make(genTo); } foreach (int k in rows.Keys.Where(k => k < lo - 1).ToList()) rows.Remove(k); }
  public Row RowAt(int r) => rows.TryGetValue(r, out var o) ? o : null;
  public bool Hit(Row o, double x, double t) { if (o == null) return false; if (o.kind == Kind.Road) foreach (var m in o.movers) if (Math.Abs(At(m, t) - x) < m.len / 2 + CAR) return true; if (o.kind == Kind.Rail) { var q = TrainAt(o.train, t); if (q.on) { double a = q.front, b = q.front - o.train.dir * o.train.len; if (x > Math.Min(a, b) - .35 && x < Math.Max(a, b) + .35) return true; } } return false; }
  public Mover Float(Row o, double x, double t) { if (o == null || o.kind != Kind.River) return null; foreach (var m in o.movers) if (Math.Abs(At(m, t) - x) < m.len / 2 + (m.speed != 0 ? .1 : .05)) return m; return null; }
  static double Rnd(double x) => Math.Floor(x + .5); public static bool Blocked(Row o, double x) => o == null || o.kind == Kind.Grass && o.trees.Contains((int)Rnd(x));
  /// <summary>f, b, l or r. False: a tree, the edge, or a hop is under way (then it is kept for the landing).</summary>
  public bool Hop(char dir) {
    if (over || flying) return false; if (hopping) { queued = dir; return false; } int tr = r + (dir == 'f' ? 1 : dir == 'b' ? -1 : 0); var o = RowAt(tr); double tx = x + (dir == 'l' ? -1 : dir == 'r' ? 1 : 0); if (o == null || o.kind != Kind.River) tx = Rnd(tx);
    if (Math.Abs(tx) > COLS + .01 || Blocked(o, tx) || tr < (int)Math.Floor(f) - BEHIND + 2) return false; if (dir != 'f') run = 0; if (tr != r) Away(); hopping = true; hopK = 0; hopFx = x; hopFr = r; x = tx; r = tr; log = null; moved = true; hops++; return true; }
  void Die(How h) { if (over || flying) return; how = h; if (lives > 0) { Save(h); return; } over = true; Tell(Ev.Over, (int)h); }
  void Land() {
    hopping = false; var o = RowAt(r); if (o != null && o.kind == Kind.River) { var m = Float(o, x, t); if (m == null) { Die(How.Splash); return; } log = m.speed != 0 ? m : null; if (m.speed == 0) x = m.x0; }
    Landed(o); if (queued != 0) { char q = queued; queued = (char)0; if (Hop(q)) Tell(Ev.Kept, q); else if (!over && !flying) Tell(Ev.Bump, q); } }
  public void Step(double dt) {
    t += dt; if (flying) { Fly(dt); Ensure(); return; } if (!over) { if (hopping) { hopK += dt / HOP; if (hopK >= 1) Land(); } if (!hopping && log != null && !over) { x += log.dir * log.speed * dt; if (Math.Abs(x) > COLS + .7) Die(How.Swept); } if (!over && Hit(RowAt(r), x, t)) Die(RowAt(r).kind == Kind.Rail ? How.Train : How.Car);
      if (moved) f += (creep0 + Diff(best) * creepUp) * dt; if (r > f) f += (r - f) * Math.Min(1, dt * 3); if (!over && r < f - caught) Die(How.Caught); } Ensure(); }
}
}
