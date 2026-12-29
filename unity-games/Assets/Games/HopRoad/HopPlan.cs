using System; using System.Collections.Generic;
namespace Sap { public sealed partial class HopRules {
  // ------------------------------------------------------------------ a player who looks ahead (the first version's preview), and one who misjudges the clock by `late` seconds
  bool Clear(int r, double x, double t0, double t1) { var o = RowAt(r); for (double k = t0 - .03; k <= t1 + .05; k += .035) if (Hit(o, x, k)) return false; return true; }
  struct Go { public char d; public int r; public double x; public Mover log; public bool ok; } static readonly char[] WAYS = { 'f', 'l', 'r', 'b' };
  List<Go> Ways(int r, double x, Mover log, double t) { const double H = HOP + .02; var o = new List<Go>(5); if (log != null) { double nx = x + log.dir * log.speed * H; o.Add(new Go { d = 'w', r = r, x = nx, log = log, ok = Math.Abs(nx) < COLS + .6 }); } else o.Add(new Go { d = 'w', r = r, x = x, ok = Clear(r, x, t, t + H) });
    foreach (char d in WAYS) { int nr = r + (d == 'f' ? 1 : d == 'b' ? -1 : 0); var R = RowAt(nr); if (R == null || nr < (int)Math.Floor(f) - BEHIND + 2) continue; double nx = x + (d == 'l' ? -1 : d == 'r' ? 1 : 0); if (R.kind != Kind.River) nx = Rnd(nx); if (Math.Abs(nx) > COLS + .01 || Blocked(R, nx)) continue;
      if (R.kind == Kind.River) { var m = Float(R, nx, t + H); bool firm = m != null; if (firm && m.speed != 0) foreach (double e in new[] { -.04, 0, .05 }) if (Math.Abs(At(m, t + H + e) - nx) >= m.len / 2 - .1) firm = false; o.Add(new Go { d = d, r = nr, x = m != null && m.speed == 0 ? m.x0 : nx, log = m != null && m.speed != 0 ? m : null, ok = firm }); } else o.Add(new Go { d = d, r = nr, x = nx, ok = Clear(nr, nx, t, t + H) }); } return o; }
  readonly Dictionary<(int, int, int, int), double> memo = new();
  double Far(int r, double x, Mover log, double t, int n) { if (n == 0) return r * 10 - Math.Abs(x) * .3; var key = (r, (int)Math.Round(x * 10), log == null ? -1 : RowAt(r).movers.IndexOf(log), n); if (memo.TryGetValue(key, out double v)) return v; v = -1e9; foreach (var g in Ways(r, x, log, t)) if (g.ok) v = Math.Max(v, Far(g.r, g.x, g.log, t + HOP + .02, n - 1)); return memo[key] = v; }
  /// <summary>f, l, r, b, or w: wait.</summary>
  public char Plan(int steps, double late = 0) { memo.Clear(); char pick = 'w'; double top = -1e9; foreach (var g in Ways(r, x, log, t + late)) { if (!g.ok) continue; double v = Far(g.r, g.x, g.log, t + late + HOP + .02, steps - 1) + (g.d == 'f' ? .01 : 0); if (v > top) { top = v; pick = g.d; } } return pick; }
} }
