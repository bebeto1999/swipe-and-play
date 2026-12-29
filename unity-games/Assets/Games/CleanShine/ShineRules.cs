using System; using System.Collections.Generic;
#nullable enable
namespace Sap {
/// <summary>The rules of Clean and Shine, without a picture: thing after thing in five or six parts, each with its own dirt and then a polish; one bucket is the whole run and empties only while the finger rubs.</summary>
public sealed class ShineRules {
  public const int W = 300, H = 200, CELL = 4, CW = W / CELL, CH = H / CELL; public const double BUCKET = 75, DONE = .94, GLOSS = .88 /* a polish counts earlier: its last rest is hard to see */, PACE = 280, TURN = 1.7;
  /// <summary>0 mud, 1 grease, 2 algae, 3 rust; tools: 0 hose, 1 sponge, 2 brush, 3 cloth.</summary>
  public static readonly int[] TOOL = { 0, 1, 1, 2 }; public const int CLOTH = 3; public static readonly double[] REACH = { 26, 26, 22, 30 }, POWER = { 8, 7, 6, 8 };
  static readonly int[][] DIRT = { new[] { 0 }, new[] { 0, 1 }, new[] { 1, 2 }, new[] { 0, 3 }, new[] { 2, 3, 1 }, new[] { 0, 3, 1 }, new[] { 3, 2, 0 } }; public const int THINGS = 4;
  public enum Ev { Thing, Part, Done, Tool, Dry, Over }
  public struct E { public Ev e; public int a, b, n; } public readonly List<E> events = new(); void Say(Ev e, int a = -1, int b = -1, int n = 0) => events.Add(new E { e = e, a = a, b = b, n = n });
  /// <summary>Which part a cell belongs to, -1 none; how thick its coat still is.</summary>
  public sbyte[] part = new sbyte[0]; public readonly float[] coat = new float[CW * CH]; public int parts;
  /// <summary>Of every part: its dirt, its coat (0 dirt, 1 dull, 2 shines), its cells and how much is left.</summary>
  public readonly int[] dirt = new int[8], state = new int[8], size = new int[8]; public readonly double[] rest = new double[8]; int cells;
  public int number, thing, finish, tool, score, done, bells; public double water = BUCKET, wait, t, sum, took, wrong; public bool over, rubbing, down; public double x, y; double owed; readonly int[] rota = new int[THINGS]; readonly Func<int, sbyte[]> map; uint seed; public readonly List<(int thing, int finish)> row = new();
  double F() { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return seed / 4294967296.0; } int I(int n) => (int)(F() * n);
  public ShineRules(uint s, Func<int, sbyte[]> parts) { map = parts; seed = s == 0 ? 1 : s; F(); F(); for (int i = 0; i < THINGS; i++) rota[i] = i; for (int i = THINGS - 1; i > 1; i--) { int j = 1 + I(i); (rota[i], rota[j]) = (rota[j], rota[i]); } Next(); }
  public int Need(int p) => state[p] == 0 ? TOOL[dirt[p]] : state[p] == 1 ? CLOTH : -1;
  void Next() {
    number++; thing = rota[(number - 1) % THINGS]; finish = I(12) == 0 && number > 1 ? 2 : (number - 1) / THINGS % 2; part = map(thing); parts = 0; cells = 0; Array.Clear(size, 0, 8); foreach (sbyte p in part) if (p >= 0) { parts = Math.Max(parts, p + 1); size[p]++; cells++; }
    var kinds = DIRT[number <= 7 ? number - 1 : 5]; var give = new List<int>(); for (int i = 0; i < parts; i++) give.Add(kinds[i % kinds.Length]); for (int i = parts - 1; i > 0; i--) { int j = I(i + 1); (give[i], give[j]) = (give[j], give[i]); } for (int p = 0; p < parts; p++) { dirt[p] = give[p]; state[p] = 0; rest[p] = size[p]; } for (int i = 0; i < coat.Length; i++) coat[i] = part[i] >= 0 ? 1 : 0; Say(Ev.Thing, thing, number, finish);
  }
  public void Take(int k) { if (over || k == tool) return; tool = k; Say(Ev.Tool, k); }
  /// <summary>The finger's tool lands, moves and lifts, in the picture's own pixels (0 to 300, 0 to 200).</summary>
  public void Down(double px, double py) { if (over) return; down = true; x = px; y = py; owed = 0; rubbing = false; } public void Up() { down = rubbing = false; }
  /// <summary>One picture: the tool goes from where it was to here; what it takes off is spread evenly along the way. Up to PACE pixels a second a stroke costs and cleans by its length, so slow hands lose nothing; above that by time.</summary>
  public void Step(double dt, double px, double py) {
    if (over) return; t += dt; took = wrong = 0; if (wait > 0) { wait -= dt; x = px; y = py; if (wait > 0) return; wait = 0; Next(); return; } if (!down) return; double d = Math.Sqrt((px - x) * (px - x) + (py - y) * (py - y)); owed = Math.Min(.06, owed + d / PACE); rubbing = owed > 1e-4; if (!rubbing) { x = px; y = py; return; }
    double use = Math.Min(Math.Min(dt, owed), water); water -= use; owed -= use; int n = Math.Max(1, (int)Math.Ceiling(d / 6)); for (int i = 1; i <= n && wait <= 0; i++) Rub(x + (px - x) * i / n, y + (py - y) * i / n, use / n); x = px; y = py; score = (int)Math.Floor(sum + 1e-6); if (water <= 1e-9 && !over) { water = 0; over = true; rubbing = false; Say(Ev.Dry); Say(Ev.Over, done); }
  }
  void Rub(double cx, double cy, double dt) {
    double R = REACH[tool], full = R * .65, k = POWER[tool] * dt; int c0 = Math.Max(0, (int)((cx - R) / CELL)), c1 = Math.Min(CW - 1, (int)((cx + R) / CELL)), r0 = Math.Max(0, (int)((cy - R) / CELL)), r1 = Math.Min(CH - 1, (int)((cy + R) / CELL)); int ring = 0;
    for (int r = r0; r <= r1; r++) for (int c = c0; c <= c1; c++) { int i = r * CW + c, p = part[i]; if (p < 0) continue; float a = coat[i]; if (a <= 0) continue; double dx = c * CELL + 2 - cx, dy = r * CELL + 2 - cy, d = Math.Sqrt(dx * dx + dy * dy); if (d >= R) continue; if (Need(p) != tool) { wrong += dt; continue; } double off = Math.Min(a, k * Math.Min(1, (R - d) / (R - full))); coat[i] = (float)(a - off); rest[p] -= off; took += off; sum += 50 * off / cells; if (rest[p] <= size[p] * (1 - (state[p] == 0 ? DONE : GLOSS))) ring |= 1 << p; }
    for (int p = 0; p < parts; p++) if ((ring >> p & 1) != 0) { sum += 50 * rest[p] / cells; rest[p] = 0; state[p]++; bells++; bool more = state[p] == 1; for (int i = 0; i < part.Length; i++) if (part[i] == p) coat[i] = more ? 1 : 0; if (more) rest[p] = size[p]; Say(Ev.Part, p, state[p], (int)dirt[p]); }
    if (ring == 0) return; for (int p = 0; p < parts; p++) if (state[p] < 2) return; sum = Math.Round(sum) + 10 * number; done++; row.Add((thing, finish)); wait = TURN; rubbing = false; Say(Ev.Done, thing, number, 10 * number);
  }
}
}
