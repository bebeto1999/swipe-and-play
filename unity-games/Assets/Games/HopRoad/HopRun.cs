using System; using System.Collections.Generic;

namespace Sap
{
/// <summary>
/// What is new since the first version: a cat has more than one life. Whoever is caught lands on the last meadow and goes on, as long as lives are left, and every few fish give one back; rows hopped one after another without a stop are a
/// streak that pays more the longer it is; hopping close past a car pays a little. Nothing chases before the first hop. The road, the traffic and the hop are untouched.
/// </summary>
public sealed partial class HopRules {
  public enum Ev { Row, Fish, Life, Streak, Close, Saved, Down, Over, Kept, Bump } public struct Event { public Ev e; public int i; public double x; public int r; } public readonly List<Event> events = new(); void Tell(Ev e, int i = 0) => events.Add(new Event { e = e, i = i, x = x, r = r });
  public static int LIVES = 2, MOST = 3, FISH = 6, STREAK = 10; public static double GAPT = .62, FLY = .75, NEAR = .34; public int lives = LIVES, bonus, run, saves; public bool flying; public double flyK, flyX, flyR; double lastRow = -9; /// <summary>Rows the cat was carried over on its way to a meadow: they are not its own.</summary>
  public int carried; public int Rows => best - carried; public int Score => Rows + bonus; bool close;
  /// <summary>It got away from the row with the car just before it: only now was that close.</summary>
  void Away() { if (!close) return; close = false; bonus++; Tell(Ev.Close, 1); }
  void Landed(Row o) {
    if (r > best) { best = r; run = t - lastRow < GAPT ? run + 1 : 1; lastRow = t; Tell(Ev.Row, Rows); if (run % STREAK == 0) { int p = 5 * Math.Min(5, run / STREAK); bonus += p; Tell(Ev.Streak, p); } }
    if (o != null && o.kind == Kind.Road) { double near = 9; foreach (var m in o.movers) { double d = (x - At(m, t)) * m.dir; if (d > 0) near = Math.Min(near, d - m.len / 2 - CAR); } if (near is > 0 and < 1 && near / Math.Max(1, o.movers[0].speed) < NEAR * .4) close = true; }
    if (o != null && o.coin != null && o.coin == (int)Rnd(x)) { o.coin = null; coins++; bonus++; Tell(Ev.Fish, coins); if (coins % FISH == 0 && lives < MOST) { lives++; Tell(Ev.Life, lives); } } }
  /// <summary>Up in the air and down on the nearest meadow behind; if that is too far behind already, on the next one ahead.</summary>
  void Save(How h) {
    lives--; saves++; run = 0; close = false; Tell(Ev.Saved, (int)h); int low = (int)Math.Ceiling(f - caught + 1.6), to = r; bool found = false; for (int k = r; k >= low && !found; k--) if (Free(k, out _)) { to = k; found = true; } for (int k = r + 1; k < r + AHEAD && !found; k++) if (Free(k, out _)) { to = k; found = true; }
    Free(to, out int c); flying = true; hopping = false; queued = (char)0; log = null; flyK = 0; flyX = x; flyR = r; x = c; r = to; }
  bool Free(int k, out int col) { col = 0; var o = RowAt(k); if (o == null || o.kind != Kind.Grass) return false; double best = 99; for (int c = -COLS; c <= COLS; c++) if (!o.trees.Contains(c) && Math.Abs(c - flyFrom) < best) { best = Math.Abs(c - flyFrom); col = c; } return best < 99; } double flyFrom => flying ? flyX : Math.Max(-COLS, Math.Min(COLS, x));
  /// <summary>For the harness: one row further without a hop.</summary>
  public void Skip() { best = r = r + 1; f = r - 1; moved = true; x = 0; Ensure(); if (RowAt(r) is { } o) { o.trees.Remove(0); x = o.kind == Kind.Grass ? 0 : x; } }
  void Fly(double dt) { flyK += dt / FLY; if (r > f) f += (r - f) * Math.Min(1, dt * 3); if (flyK < 1) return; flying = false; lastRow = -9; if (r > best) { carried += r - best; best = r; } Tell(Ev.Down); }
}
}
