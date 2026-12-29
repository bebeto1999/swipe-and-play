using System; using System.Collections.Generic;
#nullable enable
namespace Sap {
/// <summary>The rules of Tile Trio, without a picture: three fresh piles of biscuits, a tray of seven dips, trios that follow each other within two taps pay more and more.</summary>
public sealed class TrioRules {
  /// <summary>Column, row (in half biscuits), biscuits across, biscuits down; layers from the bottom.</summary>
  public static readonly (string name, int[][][] layers)[][] SHAPES = {
    new[] { ("Blanket", new[] { new[] { A(0,0,4,3) }, new[] { A(1,1,3,2) } }), ("Steps", new[] { new[] { A(0,0,3,4) }, new[] { A(1,1,2,3) } }), ("Arrow", new[] { new[] { A(0,0,5,2), A(2,4,3,1) }, new[] { A(1,1,4,1), A(4,3,1,1) } }) },
    new[] { ("Lunch Box", new[] { new[] { A(0,0,5,4) }, new[] { A(1,1,4,3) } }), ("Tower", new[] { new[] { A(0,0,4,5) }, new[] { A(1,1,3,4) } }), ("Ring", new[] { new[] { A(0,0,5,1), A(0,8,5,1), A(0,2,1,3), A(8,2,1,3), A(4,2,1,3) }, new[] { A(1,1,4,1), A(1,7,4,1), A(3,4,2,1) }, new[] { A(4,3,1,2) } }) },
    new[] { ("Pyramid", new[] { new[] { A(0,0,5,5) }, new[] { A(1,1,4,4) }, new[] { A(2,2,3,3) } }), ("Twins", new[] { new[] { A(0,0,2,5), A(6,0,2,5), A(4,4,1,1), A(4,0,1,1), A(4,8,1,1) }, new[] { A(1,1,1,4), A(7,1,1,4) }, new[] { A(0,2,2,3), A(6,2,2,3) }, new[] { A(1,3,1,2), A(7,3,1,2), A(4,4,1,1) } }), ("Cake", new[] { new[] { A(0,0,5,4), A(2,8,3,1) }, new[] { A(1,1,4,3) }, new[] { A(0,2,5,2) }, new[] { A(1,3,4,1) } }) } };
  static int[] A(int c, int r, int w, int h) => new[] { c, r, w, h };
  /// <summary>Biscuits and pictures of the three piles.</summary>
  public static readonly int[] TILES = { 18, 30, 42 }, KINDS = { 4, 7, 8 }, BONUS = { 50, 100, 200 };
  /// <summary>0 cherries, 1 lemon, 2 grapes, 3 pear, 4 melon, 5 blueberry, 6 ice cream, 7 carrot, 8 mushroom, 9 cheese, 10 fried egg, 11 fish. The first six are fruit: four in a run at most, and grapes never with the blueberry.</summary>
  public const int PICTURES = 12, FRUITS = 6, TRAY = 7, TRIO = 30, SAVED = 40; public const double PAUSE = 1.4;
  public enum Ev { Deal, Take, Trio, Covered, Undo, Shuffle, Back, No, Pile, Saved, Over }
  public struct E { public Ev e; public int a, b, n; public int[]? ids; } public readonly List<E> events = new(); void Say(Ev e, int a = -1, int b = -1, int n = 0, int[]? ids = null) => events.Add(new E { e = e, a = a, b = b, n = n, ids = ids });
  public enum At { Pile, Tray, Row, Gone }
  public sealed class T { public int id, c, r, l, k, place; /* its place in the waiting row, kept until the row is empty */ public At at; public readonly List<int> above = new(); }
  public readonly List<T> tiles = new(); public readonly List<int> tray = new(), row = new(); public readonly int[] pictures = new int[8]; public int pile = -1, shape, score, left, chain, lamps, trios, best; public readonly int[] help = { 3, 1, 1 }; public double t, wait; public bool over, won;
  readonly List<(int id, int chain, int lamps, bool held)> past = new(); uint seed; readonly int force;
  double F() { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return seed / 4294967296.0; } int I(int n) => (int)(F() * n); void Mix<X>(IList<X> v) { for (int i = v.Count - 1; i > 0; i--) { int j = I(i + 1); (v[i], v[j]) = (v[j], v[i]); } }
  public TrioRules(uint s, int shapes = -1) {
    seed = s == 0 ? 1 : s; F(); F(); force = shapes; var all = new List<int>(); for (int k = 0; k < PICTURES; k++) all.Add(k); all.Remove(F() < .5 ? 2 : 5); Mix(all); int n = 0, fruit = 0; foreach (int k in all) { if (n == 8 || k < FRUITS && fruit == 4) continue; if (k < FRUITS) fruit++; pictures[n++] = k; } Next();
  }
  void Next() {
    pile++; shape = force >= 0 ? force / (int)Math.Pow(3, pile) % 3 : I(3); tiles.Clear(); tray.Clear(); row.Clear(); past.Clear(); chain = lamps = 0; var spec = SHAPES[pile][shape].layers; var v = new List<T>(); for (int l = 0; l < spec.Length; l++) foreach (var q in spec[l]) for (int y = 0; y < q[3]; y++) for (int x = 0; x < q[2]; x++) v.Add(new T { c = q[0] + 2 * x, r = q[1] + 2 * y, l = l });
    double cm = 0, rm = 0; foreach (var q in v) { cm = Math.Max(cm, q.c / 2.0); rm = Math.Max(rm, q.r / 2.0); } while (v.Count > TILES[pile]) { int far = -1; double d = -1; for (int i = 0; i < v.Count; i++) if (v[i].l == 0) { double e = (v[i].c - cm) * (v[i].c - cm) + (v[i].r - rm) * (v[i].r - rm); if (e > d + 1e-9) { d = e; far = i; } } v.RemoveAt(far); }
    foreach (var q in v) { q.id = tiles.Count; tiles.Add(q); } foreach (var a in tiles) foreach (var b in tiles) if (b.l > a.l && Math.Abs(b.c - a.c) < 2 && Math.Abs(b.r - a.r) < 2) a.above.Add(b.id); left = tiles.Count;
    var pics = new List<int>(); for (int i = 0; i < left / 3; i++) pics.Add(pictures[i % KINDS[pile]]); do { Mix(pics); Lay(new List<int>(), pics); } while (pile == 0 && !Three()); Say(Ev.Deal, pile, shape);
  }
  bool Three() { var n = new int[PICTURES]; foreach (var q in tiles) if (IsFree(q.id) && ++n[q.k] == 3) return true; return false; }
  public bool IsFree(int i) { var a = tiles[i]; if (a.at == At.Row) return true; if (a.at != At.Pile) return false; foreach (int k in a.above) if (tiles[k].at == At.Pile) return false; return true; }
  /// <summary>One order that clears what was dealt last; the tray never holds more than four on a fresh pile.</summary>
  public readonly List<int> order = new();
  /// <summary>Takes free biscuits off one at a time and gives them pictures: first the singles asked for, then trios of which at most two are open.</summary>
  void Lay(List<int> first, List<int> trios) {
    var stay = new List<int>(); foreach (var q in tiles) if (q.at == At.Pile) stay.Add(q.id); order.Clear(); var free = new List<int>(); int next = 0, at = 0; int ak = -1, an = 0, bk = -1, bn = 0;
    while (order.Count < stay.Count) {
      free.Clear(); foreach (int i in stay) if (tiles[i].at == At.Pile && IsFree(i)) free.Add(i); var q = tiles[free[I(free.Count)]]; int k;
      if (at < first.Count) k = first[at++]; else { if (an == 0 && next < trios.Count) { ak = trios[next++]; an = 3; } if (bn == 0 && next < trios.Count && F() < .5) { bk = trios[next++]; bn = 3; } if (an == 0 || bn > 0 && F() < .5) { k = bk; bn--; } else { k = ak; an--; } }
      q.k = k; q.at = At.Gone; order.Add(q.id);
    }
    foreach (int i in stay) tiles[i].at = At.Pile;
  }
  /// <summary>Tap a biscuit of the pile or of the waiting row.</summary>
  public void Tap(int i) {
    if (over || wait > 0 || i < 0 || i >= tiles.Count) return; var a = tiles[i]; if (a.at is At.Tray or At.Gone) return; if (!IsFree(i)) { Say(Ev.Covered, i, a.above.Find(k => tiles[k].at == At.Pile)); return; }
    bool held = a.at == At.Row; if (held) row.Remove(i); int at = tray.FindLastIndex(k => tiles[k].k == a.k); at = at < 0 ? tray.Count : at + 1; tray.Insert(at, i); a.at = At.Tray; Say(Ev.Take, i, at, held ? 1 : 0); int same = 0; foreach (int k in tray) if (tiles[k].k == a.k) same++;
    if (same == 3) {
      chain = lamps > 0 ? chain + 1 : 1; lamps = 2; best = Math.Max(best, chain); trios++; var ids = new int[3]; int n = 0; foreach (int k in tray) if (tiles[k].k == a.k) ids[n++] = k; foreach (int k in ids) { tray.Remove(k); tiles[k].at = At.Gone; } past.RemoveAll(p => Array.IndexOf(ids, p.id) >= 0); for (int p = 0; p < past.Count; p++) past[p] = (past[p].id, -1, 0, past[p].held); left -= 3; score += TRIO * chain; Say(Ev.Trio, chain, at - 2, TRIO * chain, ids);
      if (left > 0) return; score += BONUS[pile]; Say(Ev.Pile, pile, -1, BONUS[pile]); if (pile < 2) { wait = PAUSE; return; } won = over = true; int keep = help[0] + help[1] + help[2]; score += keep * SAVED; Say(Ev.Saved, keep, -1, keep * SAVED); Say(Ev.Over, 1); return;
    }
    past.Add((i, chain, lamps, held)); if (lamps > 0 && --lamps == 0) chain = 0; if (tray.Count >= TRAY) { over = true; Say(Ev.Over, 0); }
  }
  /// <summary>0 undo, 1 shuffle, 2 back three. A helper that cannot help is not used up.</summary>
  public bool Can(int h) => !over && wait <= 0 && help[h] > 0 && (h == 0 ? past.Count > 0 : h == 1 ? left - tray.Count - row.Count > 1 : row.Count == 0 && tray.Count > 0);
  public void Help(int h) {
    if (over || wait > 0) return; if (!Can(h)) { Say(Ev.No, h); return; }
    if (h == 0) { var p = past[past.Count - 1]; past.RemoveAt(past.Count - 1); tray.Remove(p.id); tiles[p.id].at = p.held ? At.Row : At.Pile; if (p.held) row.Add(p.id); if (p.chain >= 0) { chain = p.chain; lamps = p.lamps; } help[0]--; Say(Ev.Undo, p.id); return; }
    if (h == 2) { int n = Math.Min(3, tray.Count); for (int i = 0; i < n; i++) { row.Add(tray[i]); tiles[tray[i]].at = At.Row; tiles[tray[i]].place = i; } tray.RemoveRange(0, n); past.RemoveAll(p => tiles[p.id].at == At.Row); help[2]--; Say(Ev.Back, n); return; }
    if (!Again()) { Say(Ev.No, 1); return; } help[1]--; Say(Ev.Shuffle);
  }
  /// <summary>Hands the pile's pictures out anew: first what the tray waits for, then what the waiting row waits for, then the rest like a fresh pile. False if the tray is too full for any order.</summary>
  bool Again() {
    var on = new int[PICTURES]; var inTray = new int[PICTURES]; var inRow = new int[PICTURES]; foreach (var q in tiles) if (q.at == At.Pile) on[q.k]++; else if (q.at == At.Tray) inTray[q.k]++; else if (q.at == At.Row) inRow[q.k]++; var first = new List<int>(); int full = tray.Count;
    for (int need = 1; need < 3; need++) for (int k = 0; k < PICTURES; k++) if (inTray[k] == 3 - need) { if (full + need - 1 >= TRAY) return false; int r = Math.Min(need, inRow[k]); inRow[k] -= r; for (int i = r; i < need; i++) { first.Add(k); on[k]--; } full -= 3 - need; }
    for (int k = 0; k < PICTURES; k++) if (inRow[k] > 0) for (int i = inRow[k]; i < 3; i++) { first.Add(k); on[k]--; } var rest = new List<int>(); for (int k = 0; k < PICTURES; k++) for (int i = 0; i < on[k]; i += 3) rest.Add(k); Mix(rest); Lay(first, rest); return true;
  }
  public void Step(double dt) { if (over) return; t += dt; if (wait > 0 && (wait -= dt) <= 0) { wait = 0; Next(); } }
}
}
