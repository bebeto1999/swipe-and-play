using System; using System.Collections.Generic; using System.Linq;
namespace Sap {
/// <summary>
/// Sunny Farm's rules: one day on the farm. From the first version (unity-games/tools/port-group12.ts): twelve plots, eight at first; a swipe sows the chosen seed and brings in what is ripe, two for one; hens eat wheat and lay eggs, the cow eats corn and gives milk, the bakery bakes; three orders wait at the gate, and everything grows with the farm's level.
/// New: the orders differ from day to day (they were the same every day, and so was the score) and pay more the sooner they are filled, those that wait too long leave; what is brought in with one sweep pays more the longer the sweep, each thumb by itself; one tap on the stable or the bakery does what is due (no windows); the crops need a few seconds instead of up to 75, so that all of them come up in one day; and the front row stands ripe in the morning.
/// Goods: 0 wheat 1 corn 2 carrot 3 tomato 4 strawberry 5 egg 6 milk 7 bread 8 cookies 9 pizza 10 cake.
/// </summary>
public sealed class FarmRules {
  public const int PLOTS = 12, COLS = 4; public static double DAY = 100, GROWTH = 1, WAIT = 1, TIP = 1; public static double[] GROW = { 5, 8, 11, 14, 18 }, LONG = { 7, 10 }, BAKE = { 7, 9, 12, 15 }; public static int[] VALUE = { 2, 4, 6, 9, 12, 5, 9, 14, 20, 40, 60 }, LEVEL = { 0, 60, 220, 520, 1000 }, ALVL = { 1, 3 }, FEED = { 0, 1 }, GIVE = { 5, 6 }, GIVEN = { 3, 2 };
  public static readonly int[][] NEEDS = { new[] { 0, 3 }, new[] { 0, 2, 5, 2 }, new[] { 0, 2, 3, 2, 6, 1 }, new[] { 0, 2, 5, 2, 6, 1, 4, 2 } };
  public enum Ev { Sow, Ripe, Reap, Feed, Collect, Bake, Baked, Order, Fill, Late, Level, Soon, End, No } public struct Event { public Ev e; public int i, k, n, pts; }
  public sealed class Order { public readonly List<(int k, int n)> items = new(); public int worth, face; public double left, whole; }
  public readonly List<Event> events = new(); public readonly int[] have = new int[11], crop = new int[PLOTS]; public readonly int[] sweep = new int[2]; public readonly double[] grown = new double[PLOTS], fed = { -1, -1 }, due = new double[3]; public readonly Order[] orders = new Order[3]; public int score, seed, baking = -1, filled, row, late, level = 1, best; public double t, oven; public bool over, begun; uint s; int made;
  public FarmRules(uint sd) { s = sd * 2654435761u + 17; for (int i = 0; i < PLOTS; i++) { crop[i] = i < COLS ? 0 : -1; grown[i] = 99; } due[1] = 1.5; due[2] = 9; for (int i = 0; i < 4; i++) Rnd(); }
  double Rnd() { unchecked { s = s * 1664525 + 1013904223; } return (s >> 4) / 268435456.0; } public int Open => level >= 3 ? 12 : 8; public int Seeds => Math.Min(5, level); public double Left => Math.Max(0, DAY - t);
  public bool Ripe(int i) => i < Open && crop[i] >= 0 && grown[i] >= GROW[crop[i]] * GROWTH; public bool Empty(int i) => i < Open && crop[i] < 0; public double Share(int i) => crop[i] < 0 ? 0 : Math.Min(1, grown[i] / (GROW[crop[i]] * GROWTH));
  void Say(Ev e, int i = 0, int k = 0, int n = 0, int pts = 0) => events.Add(new Event { e = e, i = i, k = k, n = n, pts = pts });
  /// <summary>Each thumb has a sweep of its own: one that rests on the glass must not keep the other's going.</summary>
  public void Lift(int f = 0) { best = Math.Max(best, sweep[f]); sweep[f] = 0; }
  /// <summary>The finger comes onto a plot: what is ripe is brought in, what is empty is sown.</summary>
  public bool Touch(int i, int f = 0) { if (over || i < 0 || i >= Open) return false; begun = true; if (Ripe(i)) { int c = crop[i]; crop[i] = -1; have[c] += 2; int k = ++sweep[f]; int p = VALUE[c] * Math.Min(8, k); score += p; Say(Ev.Reap, i, c, k, p); return true; } if (!Empty(i)) return false; crop[i] = seed; grown[i] = 0; Say(Ev.Sow, i, seed); return true; }
  public bool Pick(int c) { if (over || c >= Seeds) return false; begun = true; seed = c; return true; }
  /// <summary>0 not here yet, 1 wants food, 2 busy, 3 ready.</summary>
  public int Animal(int a) => ALVL[a] > level ? 0 : fed[a] < 0 ? 1 : fed[a] >= LONG[a] * GROWTH ? 3 : 2;
  /// <summary>One tap takes what is there and feeds again.</summary>
  public bool Stable(int a) { if (over) return false; begun = true; int st = Animal(a); if (st == 0 || st == 2) { Say(Ev.No, a, 0); return false; } if (st == 3) { have[GIVE[a]] += GIVEN[a]; fed[a] = -1; int p = VALUE[GIVE[a]]; score += p; Say(Ev.Collect, a, GIVE[a], GIVEN[a], p); } if (have[FEED[a]] > 0) { have[FEED[a]]--; fed[a] = 0; Say(Ev.Feed, a, FEED[a]); return true; } if (st == 1) Say(Ev.No, a, FEED[a], 1); return st == 3; }
  public int Oven => level < 2 ? 0 : baking < 0 ? 1 : oven >= BAKE[baking] * GROWTH ? 3 : 2; public bool Can(int r) { if (r + 2 > level) return false; for (int i = 0; i < NEEDS[r].Length; i += 2) if (have[NEEDS[r][i]] < NEEDS[r][i + 1]) return false; return true; }
  public int Wanted(int g) { int n = -have[g]; foreach (var o in orders) if (o != null) foreach (var (k, c) in o.items) if (k == g) n += c; return Math.Max(0, n); }
  /// <summary>What the bakery would bake now: what an order needs first, else the best it can. -1 nothing.</summary>
  public int Next { get { for (int r = 3; r >= 0; r--) if (Can(r) && Wanted(7 + r) > 0) return r; for (int r = 3; r >= 0; r--) if (Can(r) && have[7 + r] < 1) return r; return -1; } }
  /// <summary>What it waits for: the best recipe an order wants, or bread.</summary>
  public int Hope { get { for (int r = 0; r < 4; r++) if (r + 2 <= level && Wanted(7 + r) > 0) return r; return 0; } }
  public bool Bakery() { if (over) return false; begun = true; int st = Oven; if (st == 0 || st == 2) { Say(Ev.No, 2, 0); return false; } if (st == 3) { have[7 + baking]++; int p = VALUE[7 + baking] / 2; score += p; Say(Ev.Baked, 2, 7 + baking, 1, p); baking = -1; } int r = Next; if (r >= 0) { for (int i = 0; i < NEEDS[r].Length; i += 2) have[NEEDS[r][i]] -= NEEDS[r][i + 1]; baking = r; oven = 0; Say(Ev.Bake, 2, 7 + r); return true; } if (st == 1) Say(Ev.No, 2, 7 + Hope, 1); return st == 3; }
  Order Make() { var pool = new List<int>(); for (int c = 0; c < Seeds; c++) pool.Add(c); for (int a = 0; a < 2; a++) if (ALVL[a] <= level) pool.Add(GIVE[a]); for (int r = 0; r < 4; r++) if (r + 2 <= level) pool.Add(7 + r); int kinds = made == 0 ? 1 : Math.Min(pool.Count, 1 + (int)(Rnd() * Math.Min(3, 1.4 + level * .4))); var o = new Order { face = made }; while (o.items.Count < kinds) { int k = made == 0 ? 0 : pool[Math.Min(pool.Count - 1, (int)(Math.Pow(Rnd(), .75) * pool.Count))]; if (o.items.Any(q => q.k == k)) continue; o.items.Add((k, made == 0 ? 3 : k >= 9 ? 1 : k >= 7 ? 1 + (int)(Rnd() * 1.4) : 2 + (int)(Rnd() * (2 + level * .5)))); }
    o.items.Sort((a, b) => a.k - b.k); o.worth = o.items.Sum(q => VALUE[q.k] * q.n) * 2; o.whole = o.left = (22 + 5 * kinds + (o.items.Any(q => q.k >= 7) ? 8 : 0)) * WAIT; made++; return o; }
  public bool Filled(int j, int q) => have[orders[j].items[q].k] >= orders[j].items[q].n; public bool CanFill(int j) => orders[j] != null && orders[j].items.All(q => have[q.k] >= q.n);
  /// <summary>What an order pays now: its worth, and as much again while it is fresh.</summary>
  public int Pays(int j) { var o = orders[j]; return (int)Math.Round(o.worth * (1 + TIP * o.left / o.whole) / 5) * 5; }
  public bool Fill(int j) { if (over || orders[j] == null) return false; begun = true; if (!CanFill(j)) { Say(Ev.No, 3 + j, 0); return false; } int p = Pays(j); foreach (var (k, n) in orders[j].items) have[k] -= n; orders[j] = null; due[j] = t + 1.6; filled++; row++; score += p; Say(Ev.Fill, j, row, filled, p); return true; }
  public void Step(double dt) { if (over || !begun) { if (!begun && orders[0] == null) { orders[0] = Make(); Say(Ev.Order, 0); } return; } double was = Left; t += dt; for (int i = 0; i < PLOTS; i++) if (crop[i] >= 0) { bool r = Ripe(i); grown[i] += dt; if (!r && Ripe(i)) Say(Ev.Ripe, i, crop[i]); } for (int a = 0; a < 2; a++) if (fed[a] >= 0) fed[a] += dt; if (baking >= 0) oven += dt;
    for (int j = 0; j < 3; j++) { var o = orders[j]; if (o == null) { if (t >= due[j]) { orders[j] = Make(); Say(Ev.Order, j); } } else if ((o.left -= dt) <= 0) { orders[j] = null; due[j] = t + 1.6; row = 0; late++; Say(Ev.Late, j); } } while (level < 5 && score >= LEVEL[level]) { level++; Say(Ev.Level, level); } if (was > 10 && Left <= 10) Say(Ev.Soon); if (Left <= 0) { over = true; Say(Ev.End); } }
}
}
