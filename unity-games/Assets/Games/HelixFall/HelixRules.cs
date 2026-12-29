using System; using System.Collections.Generic;

namespace Sap
{
/// <summary>
/// Helix Fall's rules, a port of the first version's (unity-games/tools/port-group10.ts), and what is new: the floors are drawn anew for each run and one plant follows the next without a stop, a flower between them; the ball is a drop of water that loses a little
/// with every bounce and much on red, and gets some back from floors fallen through, from the bead that hangs in a narrow gap and from the flower: no water left, the run is over; later floors turn slowly. Bounce, gaps, combos and the burning fall are the old ones.
/// A floor has 16 parts: 0 leaf, 1 a gap, 2 red.
/// </summary>
public sealed class HelixRules {
  public const int N = 16; public const double PLAT = .34, GAP = 2.7, BALL = .3, G = 26, BOUNCE = 8.4, VMAX = 15, SECT = 22.5; public const int FIRE = 3;
  public sealed class Dice { uint s; public Dice(int seed) { s = (uint)seed * 2654435769u + 0x9E3779B9u; if (s == 0) s = 1; F(); F(); } public double F() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (s >> 8) / 16777216.0; } }
  public sealed class Floor { public int[] kind = new int[N]; public int level, bead = -1; public double turn, at; public bool flower; }
  public enum Ev { Bounce, Fall, Smash, Fire, Bead, Red, Flower, Dry, Over } public struct Event { public Ev e; public int i, k; } public readonly List<Event> events = new(); void Tell(Ev e, int i = 0, int k = 0) => events.Add(new Event { e = e, i = i, k = k });
  public readonly List<Floor> floors = new(); readonly Dice R; int laid, last; public int level = 1, next, combo, score, passed, bounces, smashes, reds, beads; public double ang, y = 1.6, vy, t, water = 1; public bool fire, over, began;
  public static double COST = .06, FALL = .03, BEADW = .22, FLOWERW = .5, REDW = .5; public HelixRules(int seed) { R = new Dice(seed); Lay(); var a = floors[0].kind; for (int i = 0; i < N; i++) if (a[i] == 0 && a[(i + 1) % N] == 0 && a[(i + N - 1) % N] == 0 && a[(i + 2) % N] == 1) { ang = (i + .5) * SECT; break; } }
  /// <summary>One more plant: 8 floors, 10, 12 and so on up to 24, then a flower.</summary>
  void Lay() {
    int L = ++laid, n = Math.Min(24, 6 + L * 2); double reds = Math.Min(6, .6 + L * .38); for (int k = 0; k < n; k++) { var o = new Floor { level = L }; var a = o.kind; int width = L <= 3 ? 3 : L <= 8 ? R.F() < .5 ? 3 : 2 : 2, g0 = (int)(R.F() * N); if (floors.Count > 0 && Math.Abs((g0 - last + N + N / 2) % N - N / 2) < 3) g0 = (g0 + 6) % N; for (int i = 0; i < width; i++) a[(g0 + i) % N] = 1; last = g0;
      if (R.F() < (L == 1 && k < 3 ? 0 : .33)) { int b = (g0 + 7 + (int)(R.F() * 3)) % N; a[b] = 1; o.bead = b; } if (k >= (L == 1 ? 3 : 1)) { int solid = 0; foreach (int v in a) if (v == 0) solid++; int count = Math.Min(solid - 7, (int)Math.Floor(reds * (.5 + R.F()) * Math.Min(1, .4 + (double)k / n))); for (int r = 0; r < count; r++) { int at = (int)(R.F() * N); if (a[at] == 0) a[at] = 2; } }
      if (L >= 3 && k > 1 && R.F() < Math.Min(.5, .12 * (L - 1))) o.turn = (R.F() < .5 ? -1 : 1) * (14 + R.F() * Math.Min(34, 6 * L)); floors.Add(o); } floors.Add(new Floor { level = L, flower = true }); }
  public static double Top(int k) => -k * GAP; public int Part(Floor f) => (int)Math.Floor((((ang - f.at) % 360) + 360) % 360 / SECT) % N; public static double Wrap(double d) { d = (d + 180) % 360; if (d < 0) d += 360; return d - 180; }
  void Drink(double w) => water = Math.Min(1, water + w); bool Lose(double w) { if (!began) return false; water -= w; if (water > 1e-6) return false; water = 0; over = true; return true; }
  void Pass(int k, bool smashed) { next = k + 1; combo++; int p = level * combo + (smashed ? level * 2 : 0); score += p; passed++; Drink(FALL); Tell(smashed ? Ev.Smash : Ev.Fall, p, k); if (!fire && !smashed && combo >= FIRE) { fire = true; Tell(Ev.Fire, combo, k); } if (floors.Count - next < 14) Lay(); }
  public void Step(double dt) {
    t += dt; if (over) return; for (int i = next; i < Math.Min(floors.Count, next + 8); i++) if (floors[i].turn != 0) floors[i].at += floors[i].turn * dt; double was = y; vy = Math.Max(-VMAX, vy - G * dt); y += vy * dt; int k = next; var f = floors[k]; double top = Top(k);
    if (vy < 0 && was - BALL >= top - 1e-6 && y - BALL <= top) {
      if (f.flower) { int p = 10 * level; score += p; level = f.level + 1; Drink(FLOWERW); next = k + 1; vy = Math.Max(vy, -5); Tell(Ev.Flower, p, k); return; } int q = Part(f), kind = f.kind[q];
      if (kind != 1 && fire) { fire = false; smashes++; Pass(k, true); combo = 0; vy *= .6; } else if (kind == 2) { y = top + BALL; vy = BOUNCE; combo = 0; reds++; f.kind[q] = 0; Tell(Ev.Red, q, k); if (Lose(REDW)) Tell(Ev.Over, 1, k); } else if (kind == 0) { y = top + BALL; vy = BOUNCE; bounces++; combo = 0; Tell(Ev.Bounce, q, k); if (Lose(COST)) Tell(Ev.Over, 0, k); } else if (q == f.bead) { f.bead = -1; beads++; Drink(BEADW); score += 2 * level; Tell(Ev.Bead, 2 * level, k); } }
    while (!floors[next].flower && y < Top(next) - PLAT - BALL * .2) Pass(next, false); }
  /// <summary>For a head start: the run begins with plant number n + 1.</summary>
  public void Skip(int n) { while (laid < n + 1) Lay(); for (int k = 0; k < floors.Count; k++) if (floors[k].flower && floors[k].level == n) { next = k + 1; level = n + 1; y = Top(next) + 1.6; vy = 0; break; } }
  /// <summary>How far to turn so that the drop falls through the next floor: to the middle of the nearest gap; `careful` keeps off the red while the gap cannot be reached before the landing. vmax: degrees a second.</summary>
  public double Turn(double vmax, bool careful, double aim = 0) {
    var f = floors[next]; if (f.flower) return 0; double best = 999; for (int i = 0; i < N; i++) { if (f.kind[i] != 1) continue; bool l = f.kind[(i + N - 1) % N] == 1, r = f.kind[(i + 1) % N] == 1; if (l != r && (l ? f.kind[(i + N - 2) % N] == 1 : f.kind[(i + 2) % N] == 1)) continue; double d = Wrap((i + .5 + (l == r ? 0 : l ? -.5 : .5)) * SECT + f.at + aim - ang); if (Math.Abs(d) < Math.Abs(best)) best = d; }
    if (!careful || vy >= 0 || fire) return best; double dist = Math.Max(0, y - BALL - Top(next)), tt = (vy + Math.Sqrt(vy * vy + 2 * G * dist)) / G, reach = Math.Sign(best) * Math.Min(Math.Abs(best), vmax * tt); double keep = ang; ang += reach; int q = Part(f); ang = keep; if (f.kind[q] != 2) return best; double w = 999; for (int i = 0; i < N; i++) if (f.kind[i] != 2) { double d = Wrap((i + .5) * SECT + f.at - ang); if (Math.Abs(d) < Math.Abs(w)) w = d; } return w; }
}
}
