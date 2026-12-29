using System; using System.Collections.Generic;
#nullable enable
namespace Sap {
/// <summary>The rules of Pour Sort, without a picture: four shelves of 3, 4, 5 and 6 drinks, two empty jars, a stock of pours. Jars closed one directly after another pay 10, 20, 30 ...</summary>
public sealed class PourRules {
  public const int HIGH = 4; public static readonly int[] COLOURS = { 3, 4, 5, 6 }, EXTRA = { 6, 3, 2, 1 };
  public enum Ev { Shelf, Pour, Close, Row, Done, Spare, Undo, Few, Stuck, Over, Saved }
  public readonly struct E { public readonly Ev ev; public readonly int a, b, n; public E(Ev e, int x, int y, int z) { ev = e; a = x; b = y; n = z; } }
  public readonly Queue<E> said = new(); void Say(Ev e, int a = 0, int b = 0, int n = 0) => said.Enqueue(new E(e, a, b, n));
  public readonly List<List<int>> jars = new(); public readonly List<bool> closed = new();
  public int shelf, pours, score, row, best, least, sparesUsed, made; public bool over, spareHere, stuck; (int a, int b, int n, bool on) last; uint seed;
  public PourRules(uint s) { seed = s == 0 ? 1 : s; Shelf(); }
  double F() { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return seed / 4294967296.0; } int I(int n) => (int)(F() * n);
  public int Colours => COLOURS[shelf];
  void Shelf() {
    while (ready == null) Prepare(4000); var d = ready; jars.Clear(); closed.Clear(); foreach (var j in d) { jars.Add(new List<int>(j)); closed.Add(false); } least = readyLeast; ready = null; pours += least + EXTRA[shelf]; row = 0; spareHere = false; stuck = false; last = default; Say(Ev.Shelf, shelf, 0, least); for_ = shelf + 1;
  }
  List<int>[]? ready, trying; int readyLeast, for_; Search? look;
  /// <summary>Works on the next shelf: so many looks of the search. Whatever is not done when it is needed is done then.</summary>
  public void Prepare(int looks) {
    if (ready != null || for_ > 3) return; if (look == null) { trying = Deal(COLOURS[for_]); look = new Search(trying); } if (!look.Go(looks)) return;
    if (look.way != null) { ready = trying; readyLeast = look.way.Count; } look = null;
  }
  /// <summary>Full jars at random: none of one drink, none with three alike on top.</summary>
  List<int>[] Deal(int k) {
    for (; ; ) {
      made++; var all = new int[k * HIGH]; for (int i = 0; i < all.Length; i++) all[i] = i / HIGH; for (int i = all.Length - 1; i > 0; i--) { int j = I(i + 1); (all[i], all[j]) = (all[j], all[i]); }
      var d = new List<int>[k + 2]; bool good = true; for (int i = 0; i < k + 2; i++) { d[i] = new List<int>(); if (i < k) for (int n = 0; n < HIGH; n++) d[i].Add(all[i * HIGH + n]); if (i < k && d[i][3] == d[i][2] && d[i][2] == d[i][1]) good = false; } if (good) return d;
    }
  }
  public static int Run(List<int> j) { int n = 0; while (n < j.Count && j[j.Count - 1 - n] == j[^1]) n++; return n; }
  public static bool One(List<int> j) => j.Count > 0 && Run(j) == j.Count;
  /// <summary>May jar a be poured into jar b?</summary>
  public bool Can(int a, int b) => !over && a != b && a >= 0 && b >= 0 && a < jars.Count && b < jars.Count && !closed[a] && !closed[b] && Fits(jars[a], jars[b]);
  static bool Fits(List<int> a, List<int> b) => a.Count > 0 && b.Count < HIGH && (b.Count == 0 || b[^1] == a[^1]);
  public bool Pour(int a, int b) {
    if (!Can(a, b) || pours <= 0) return false; var A = jars[a]; var B = jars[b]; int c = A[^1], n = Math.Min(Run(A), HIGH - B.Count); for (int i = 0; i < n; i++) { A.RemoveAt(A.Count - 1); B.Add(c); }
    pours--; last = (a, b, n, true); Say(Ev.Pour, a, b, n);
    if (B.Count == HIGH && One(B)) { closed[b] = true; row++; best = Math.Max(best, row); score += 10 * row; last.on = false; Say(Ev.Close, b, row, 10 * row); } else row = 0;
    if (Solved()) { int p = 10 * (shelf + 1); if (row == Colours) { score += 50; Say(Ev.Row, 0, 0, 50); } score += p; Say(Ev.Done, shelf, 0, p); if (shelf == 3) { score += 5 * pours; if (pours > 0) Say(Ev.Saved, pours, 0, 5 * pours); End(); } else { shelf++; Shelf(); } return true; }
    if (pours == 0) { End(); return true; } if (pours == 3) Say(Ev.Few); Look(); return true;
  }
  void Look() {
    stuck = !Useful(); if (!stuck) return; if (sparesUsed == 0) { Add(); return; }
    if (spareHere || pours < 6) { if (!CanUndo) End(); else Say(Ev.Stuck); } else Say(Ev.Stuck);
  }
  /// <summary>Is there a pour that is more than carrying a whole jar of one drink to an empty one?</summary>
  public bool Useful() { for (int a = 0; a < jars.Count; a++) for (int b = 0; b < jars.Count; b++) if (Can(a, b) && !(jars[b].Count == 0 && One(jars[a]))) return true; return false; }
  void Add(int cost = 0) { sparesUsed++; spareHere = true; stuck = false; jars.Add(new List<int>()); closed.Add(false); Say(Ev.Spare, jars.Count - 1, 0, cost); }
  public bool CanSpare => !over && !spareHere && (sparesUsed == 0 || pours >= 6);
  /// <summary>The first spare jar of a run is free, a later one costs five pours; one for a shelf.</summary>
  public bool Spare() { if (!CanSpare) return false; int cost = sparesUsed > 0 ? 5 : 0; pours -= cost; last = default; Add(cost); return true; }
  public bool CanUndo => !over && last.on;
  /// <summary>Takes the last pour back. A closed jar stays closed, and the row is over.</summary>
  public bool Undo() { if (!CanUndo) return false; var A = jars[last.a]; var B = jars[last.b]; for (int i = 0; i < last.n; i++) { A.Add(B[^1]); B.RemoveAt(B.Count - 1); } pours++; row = 0; stuck = false; Say(Ev.Undo, last.a, last.b, last.n); last = default; return true; }
  bool Solved() { for (int i = 0; i < jars.Count; i++) if (jars[i].Count > 0 && !closed[i]) return false; return true; }
  void End() { over = true; Say(Ev.Over); }

  // ---------------------------------------------------------------- the way out: the fewest pours (A*: a pour joins at most two blocks of one drink)
  sealed class Node { public ulong[] t = null!; public Node? up; public int a, b, g; }
  static ulong Pack(List<int> j) { ulong v = 1; foreach (int c in j) v = v << 4 | (uint)(c + 1); return v; }
  static int Count(ulong v) { int n = 0; while (v > 1) { v >>= 4; n++; } return n; }
  static int Blocks(ulong v) { int n = 0; ulong was = 99; while (v > 1) { if ((v & 15) != was) { n++; was = v & 15; } v >>= 4; } return n; }
  static string Key(ulong[] t) { var s = (ulong[])t.Clone(); Array.Sort(s); var c = new char[s.Length * 2]; for (int i = 0; i < s.Length; i++) { c[2 * i] = (char)(s[i] & 65535); c[2 * i + 1] = (char)(s[i] >> 16); } return new string(c); }
  /// <summary>Looks for the shortest list of pours that sorts these jars, as many looks at a time as one likes.</summary>
  public sealed class Search {
    readonly List<Stack<Node>> open = new(); readonly Dictionary<string, int> seen = new(); readonly int goal; int f, looked; public List<(int a, int b)>? way;
    int H(ulong[] t) { int n = 0; foreach (var v in t) n += Blocks(v); return n - goal; } void Put(Node n, int k) { while (open.Count <= k) open.Add(new Stack<Node>()); open[k].Push(n); }
    public Search(IReadOnlyList<List<int>> from) { var t0 = new ulong[from.Count]; var kinds = new HashSet<int>(); for (int i = 0; i < t0.Length; i++) { t0[i] = Pack(from[i]); foreach (int c in from[i]) kinds.Add(c); } goal = kinds.Count; Put(new Node { t = t0 }, H(t0)); seen[Key(t0)] = 0; }
    /// <summary>True: done, and way is the answer, or null if there is none.</summary>
    public bool Go(int looks, int most = 400000) {
      while (looks-- > 0) {
        while (f < open.Count && open[f].Count == 0) f++; if (f >= open.Count || looked++ > most) return true; var n = open[f].Pop(); if (seen[Key(n.t)] < n.g) continue; if (H(n.t) == 0) { way = new List<(int, int)>(); for (var x = n; x.up != null; x = x.up) way.Add((x.a, x.b)); way.Reverse(); return true; }
        for (int a = 0; a < n.t.Length; a++) { var A = n.t[a]; int ca = Count(A); if (ca == 0) continue; int ba = Blocks(A); if (ba == 1 && ca == HIGH) continue; ulong top = A & 15; bool empty = false;
          for (int b = 0; b < n.t.Length; b++) { if (a == b) continue; var B = n.t[b]; int cb = Count(B); if (cb == HIGH) continue; if (cb == 0) { if (empty || ba == 1) continue; empty = true; } else if ((B & 15) != top) continue;
            var t = (ulong[])n.t.Clone(); ulong x = A, y = B; int left = HIGH - cb; while (left-- > 0 && x > 1 && (x & 15) == top) { x >>= 4; y = y << 4 | top; } t[a] = x; t[b] = y; int g = n.g + 1; var k = Key(t); if (seen.TryGetValue(k, out int old) && old <= g) continue; seen[k] = g; Put(new Node { t = t, up = n, a = a, b = b, g = g }, g + H(t)); } }
      }
      return false;
    }
  }
  /// <summary>The shortest list of pours that sorts these jars, or null.</summary>
  public static List<(int a, int b)>? Solve(IReadOnlyList<List<int>> from) { var s = new Search(from); while (!s.Go(100000)) { } return s.way; }
  /// <summary>The next pour on a shortest way from here (for the hand), or (-1, -1).</summary>
  public (int a, int b) Hint() { var s = Solve(jars); return s == null || s.Count == 0 ? (-1, -1) : s[0]; }
}
}
