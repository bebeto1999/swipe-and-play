using System; using System.Collections.Generic;

namespace Sap
{
/// <summary>
/// What is new since the first version: one floor and one clock instead of a row of levels. Whatever one paints counts at once, a rival cut off counts too; the rivals grow bolder and more; a cut takes the trail and one of three brushes, not the run;
/// pots of paint stand about: whoever reaches one has an island there to come home to; in the last seconds everything counts double.
/// </summary>
public sealed partial class PaintRules {
  public const double LONG = 90, LAST = 15; public const int LIVES = 3; public bool open; public double left = LONG; public int lives = LIVES, score, pots; public double lastGain; public struct Pot { public double x, y, age; } public readonly List<Pot> cans = new(); double nextPot = 5, fraction; int plan;
  public bool Late => open && left <= LAST;
  public static PaintRules Open(int seed) { var r = new PaintRules(seed, true); return r; }
  PaintRules(int seed, bool _) {
    open = true; L = new Level(3, 100, .05, .84, 90); R = new Dice(seed); for (int i = 0; i <= 5; i++) units.Add(new Unit { id = i + 1, bot = i > 0, speed = SPEED * (i > 0 ? L.speed : 1), alive = i <= 3, respawn = i == 4 ? 28 : i == 5 ? 52 : 0 }); me = units[0];
    int turn = (int)(R.F() * 4); for (int i = 0; i <= 3; i++) { int k = i == 0 ? 0 : 1 + (i - 1 + turn) % 4, j = i > 0 ? (int)Math.Floor(R.F() * 5) - 2 : 0; Place(units[i], SPOTS[k, 0] + j, SPOTS[k, 1] - j, i > 0 ? BOT_HOME : HOME); } me.ang = me.want = Math.PI / 2; Count(); }
  void Before(double dt) {
    double b4 = left; left = Math.Max(0, left - dt); double g = 1 - left / LONG; L.aggr = .1 + .55 * g; L.speed = .84 + .09 * g; for (int i = 1; i < units.Count; i++) units[i].speed = SPEED * L.speed; if (b4 > LAST && left <= LAST) Tell(Ev.Late, me); if (left < 5 && Math.Ceiling(left) != Math.Ceiling(b4)) Tell(Ev.Tick, me, null, Math.Ceiling(left));
    if (left <= 0) { over = won = true; Tell(Ev.Over, me); return; } for (int i = 0; i < cans.Count; i++) { var p = cans[i]; p.age += dt; cans[i] = p; }
    if ((nextPot -= dt) <= 0) { nextPot = .5; if (cans.Count < 2) for (int k = 0; k < 20; k++) { double x = 4 + R.F() * (N - 8), y = 4 + R.F() * (N - 8), d = Hy(x - me.x, y - me.y); if (d < 8 || d > 17) continue; bool ok = true; for (int a = -4; a <= 4 && ok; a++) for (int b = -4; b <= 4; b++) if (At(x + a, y + b) == me.id) { ok = false; break; } if (!ok) continue; cans.Add(new Pot { x = Math.Floor(x) + .5, y = Math.Floor(y) + .5 }); nextPot = 7; Tell(Ev.Pot, me); break; } } }
  void Add(double p) { fraction += p; int n = (int)Math.Floor(fraction); fraction -= n; score += n; lastGain = n; }
  /// <summary>Ten points for each hundredth of the floor; half as much again from 3 hundredths in one go, twice as much from 6.</summary>
  void Gained(int cells) { double p = cells / (double)(N * N) * 100; size = p >= 6 ? 2 : p >= 3 ? 1 : 0; if (cells > 0) Add(p * 10 * (1 + size * .5) * (Late ? 2 : 1)); else lastGain = 0; } public int size;
  void CutBonus() => Add(25 * (Late ? 2 : 1));
  void Hit(Ev why) { how = why; lives--; if (lives <= 0) { over = true; won = false; Tell(Ev.Over, me); return; } me.respawn = 1.0; Tell(Ev.Saved, me); }
  /// <summary>Back after a cut: where one last stood on one's own land, or on a new patch if none is left.</summary>
  void Up() { me.alive = true; if (me.land == 0) { for (int k = 0; k < 60; k++) { int cx = 5 + (int)(R.F() * (N - 10)), cy = 5 + (int)(R.F() * (N - 10)); if (k < 50 && At(cx, cy) != 0) continue; double a = me.ang; Place(me, cx, cy, HOME); me.ang = me.want = a; break; } Count(); } else { int best = -1; double bd = 1e9; for (int i = 0; i < cells.Length; i++) if (cells[i] == me.id) { double d = Hy(i % N + .5 - me.lastX, i / N + .5 - me.lastY); foreach (var o in units) if (o != me && o.alive) d += Math.Max(0, 6 - Hy(i % N - o.x, i / N - o.y)) * 3; if (d < bd) { bd = d; best = i; } } me.x = best % N + .5; me.y = best / N + .5; me.c = best % N; me.r = best / N; me.lastX = me.x; me.lastY = me.y; me.want = me.ang = Math.Atan2(N / 2 - me.y, N / 2 - me.x); } me.isOut = false; me.trail.Clear(); dp = 0; Tell(Ev.Back, me); }
  /// <summary>Is there a pot here? It spills: an island of one's own colour, and the trail that leads to it is home.</summary>
  void Look() { for (int i = cans.Count - 1; i >= 0; i--) { var p = cans[i]; if (Hy(p.x - me.x, p.y - me.y) > 1.6) continue; cans.RemoveAt(i); pots++; nextPot = Math.Max(nextPot, 5); int more = 0; for (int r = -4; r <= 4; r++) for (int c = -4; c <= 4; c++) if (Hy(r, c) < 4.3) { int x = (int)p.x + c, y = (int)p.y + r, v = At(x, y); if (v < 0 || v > 8 && v != me.id + 8) continue; if (v != me.id) more++; Set(x, y, me.id); } Tell(Ev.PotIn, me); if (me.isOut) Claim(me, more); else { Count(); Gained(more); } } }
  // ------------------------------------------------------------------ a careful painter, the first version's: out where most is bare, sideways, back, and home early when somebody comes
  int dp; double dd0, dSide, dDist, dlx, dly, dhx, dhy; int dk; public double care = 6; /// <summary>Which way a careful painter would go now.</summary>
  public double Painter(double legs = 1, bool pots = true) {
    dDist += Hy(me.x - dlx, me.y - dly); dlx = me.x; dly = me.y; bool Own(double x, double y) => At(x, y) == me.id; if (!me.isOut) { if (dp != 1) { double best = -1; for (int k = 0; k < 16; k++) { double a = k * Math.PI / 8, free = 0; for (int s = 1; s <= 14; s++) { double x = me.x + Math.Cos(a) * s, y = me.y + Math.Sin(a) * s; if (!Room(x, y, 1.5)) { if (s == 1) free = -1; break; } if (!Own(x, y)) free += At(x, y) == 0 ? 1 : .3; } if (pots) foreach (var p in cans) { double d = Hy(p.x - me.x, p.y - me.y); if (d < 15 && Math.Abs(Wrap(Math.Atan2(p.y - me.y, p.x - me.x) - a)) < .25) free += 12; } if (free > best) { best = free; dd0 = a; } } dSide = Room(me.x + Math.Cos(dd0 + Math.PI / 2) * 8, me.y + Math.Sin(dd0 + Math.PI / 2) * 8, 2) ? 1 : -1; dp = 1; } return dd0; }
    bool near = false; foreach (var o in units) { if (o == me || !o.alive) continue; if (Hy(o.x - me.x, o.y - me.y) < care || o.phase == Plan.Chase && o.prey == me) near = true; for (int k = 0; k < me.trail.Count && !near; k += 2) if (Hy(o.x - me.trail[k].c - .5, o.y - me.trail[k].r - .5) < care - 1) near = true; } double leg = (6 + Math.Min(4, pct / 6)) * legs; if (dp == 1) { dp = 2; dDist = 0; } bool ahead = !Room(me.x + Math.Cos(me.ang) * 2, me.y + Math.Sin(me.ang) * 2, 1);
    if (dp == 2 && (dDist >= leg || ahead)) { dp = 3; dDist = 0; } else if (dp == 3 && (dDist >= leg || ahead)) { dp = 4; dDist = 0; } else if (dp == 4 && (dDist >= leg + 2 || ahead)) dp = 5; if (near) dp = 5; if (pots && dp < 5) foreach (var p in cans) if (Hy(p.x - me.x, p.y - me.y) < 7) return Math.Atan2(p.y - me.y, p.x - me.x);
    if (dp == 2) return dd0; if (dp == 3) return dd0 + dSide * Math.PI / 2; if (dp == 4) return dd0 + Math.PI; if (dk++ % 5 == 0) (dhx, dhy) = HomeTarget(me); return Math.Atan2(dhy - me.y, dhx - me.x); }
}
}
