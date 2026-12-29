using System; using System.Collections.Generic;
#nullable enable
namespace Sap {
/// <summary>The rules of Patience, without a picture: aces and twos lie at home, the pack may be gone through three times, and once the last covered card is open everything goes home by itself.</summary>
public sealed class PatienceRules {
  /// <summary>Spades, hearts, diamonds, clubs; 1 to 13. A card is suit * 13 + rank - 1.</summary>
  public static int Suit(int c) => c / 13; public static int Rank(int c) => c % 13 + 1; public static bool Red(int c) => c / 13 is 1 or 2; public const int WASTE = 11, STOCK = 12, PASSES = 3;
  public enum Ev { Move, Turn, Draw, Again, Undo, No, Open, Home, Bell, Win, Over, Row }
  public struct E { public Ev e; public int a, b, n, c; } public readonly List<E> events = new(); void Say(Ev e, int a = -1, int b = -1, int n = 0, int c = -1) => events.Add(new E { e = e, a = a, b = b, n = n, c = c });
  /// <summary>0 to 3 home, 4 to 10 the columns, 11 the card that was drawn, 12 the pack (its last card is next).</summary>
  public readonly List<int>[] p = new List<int>[13]; public readonly bool[] up = new bool[52], gold = new bool[52]; public int score, pass = 1, actions; public double t; public bool over, won, homing; double wait; readonly Stack<(int[][] p, bool[] up, int pass, int row, int extra, bool[] home)> old = new();
  /// <summary>Cards opened or brought home directly one after another: the second pays 5 more, the third 10, up to 20. Each card counts once.</summary>
  public int row, extra; readonly bool[] home = new bool[52]; public const int ROW = 5, MOST = 20;
  sealed class Dice { uint s; public Dice(uint x) { s = x * 2654435769u + 0x9E3779B9u; if (s == 0) s = 1; Next(); Next(); } uint Next() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s; } public int I(int n) => (int)((Next() >> 8) / 16777216.0 * n); }
  /// <summary>Deals number `deal`; `look` (0 to 7) changes suits of one colour, and the colours, so that the same deal looks like another one.</summary>
  public PatienceRules(uint deal, int look = 0) {
    for (int i = 0; i < 13; i++) p[i] = new List<int>(); int[] to = { 0, 1, 2, 3 }; if ((look & 1) != 0) (to[0], to[3]) = (to[3], to[0]); if ((look & 2) != 0) (to[1], to[2]) = (to[2], to[1]); if ((look & 4) != 0) { (to[0], to[1]) = (to[1], to[0]); (to[3], to[2]) = (to[2], to[3]); }
    var d = new List<int>(); for (int c = 0; c < 52; c++) if (Rank(c) > 2) d.Add(c); var r = new Dice(deal); for (int i = d.Count - 1; i > 0; i--) { int j = r.I(i + 1); (d[i], d[j]) = (d[j], d[i]); } for (int i = 0; i < d.Count; i++) d[i] = to[Suit(d[i])] * 13 + d[i] % 13;
    int k = 0; for (int row = 0; row < 7; row++) for (int c = row; c < 7; c++) p[4 + c].Add(d[k++]); for (int c = 0; c < 7; c++) up[p[4 + c][p[4 + c].Count - 1]] = true; for (int c = 4; c < 7; c++) gold[p[4 + c][0]] = true; while (k < d.Count) p[STOCK].Add(d[k++]);
    for (int s = 0; s < 4; s++) for (int q = 0; q < 2; q++) { p[s].Add(s * 13 + q); up[s * 13 + q] = true; }
  }
  static int Last(List<int> q) => q[q.Count - 1]; public int Covered { get { int n = 0; for (int i = 4; i < 11; i++) foreach (int c in p[i]) if (!up[c]) n++; return n; } } public int AtHome => p[0].Count + p[1].Count + p[2].Count + p[3].Count - 8;
  int Worth() { int g = 3; for (int i = 4; i < 11; i++) foreach (int c in p[i]) if (gold[c] && !up[c]) g--; return AtHome * 10 + (21 - Covered) * 5 + g * 25 + extra; }
  public bool Fits(int c, int n, int to) { var q = p[to]; if (to < 4) return n == 1 && Suit(c) == to && Rank(c) == q.Count + 1; if (to >= 11) return false; if (q.Count == 0) return Rank(c) == 13; int t_ = Last(q); return up[t_] && Red(t_) != Red(c) && Rank(t_) == Rank(c) + 1; }
  /// <summary>How many cards go along when this one is taken, 0 if it lies fast.</summary>
  public int Run(int from, int i) { var q = p[from]; if (from == STOCK || i < 0 || i >= q.Count || (from == WASTE || from < 4) && i != q.Count - 1 || from < 4 && q.Count < 3) return 0; for (int k = i; k < q.Count; k++) if (!up[q[k]] || k > i && (Red(q[k - 1]) == Red(q[k]) || Rank(q[k - 1]) != Rank(q[k]) + 1)) return 0; return q.Count - i; }
  void Keep() { var a = new int[13][]; for (int i = 0; i < 13; i++) a[i] = p[i].ToArray(); old.Push((a, (bool[])up.Clone(), pass, row, extra, (bool[])home.Clone())); }
  public bool Move(int from, int i, int to) {
    if (over || homing || from == to) return false; int n = Run(from, i); if (n == 0 || !Fits(p[from][i], n, to)) return false; Keep(); actions++; int c = p[from][i]; bool good = to < 4 && !home[c]; if (good) home[c] = true; Shift(from, i, to); var s = p[from]; if (from is >= 4 and < 11 && s.Count > 0 && !up[Last(s)]) { up[Last(s)] = good = true; Say(Ev.Turn, from, Last(s), gold[Last(s)] ? 1 : 0); } if (!good) row = 0; else if (++row > 1) { int pay = Math.Min(MOST, ROW * (row - 1)); extra += pay; Say(Ev.Row, to, row, pay); } After(); return true;
  }
  void Shift(int from, int i, int to) { var s = p[from]; Say(Ev.Move, from, to, s.Count - i, s[i]); p[to].AddRange(s.GetRange(i, s.Count - i)); s.RemoveRange(i, s.Count - i); }
  public bool CanDraw => !over && !homing && (p[STOCK].Count > 0 || p[WASTE].Count > 0 && pass < PASSES); /// <summary>The pack has been gone through three times: a bell stands in its place.</summary>
  public bool CanBell => !over && !homing && p[STOCK].Count == 0 && !CanDraw;
  public bool Draw() {
    if (!CanDraw) return false; Keep(); actions++; row = 0; if (p[STOCK].Count == 0) { pass++; for (int k = p[WASTE].Count - 1; k >= 0; k--) { up[p[WASTE][k]] = false; p[STOCK].Add(p[WASTE][k]); } p[WASTE].Clear(); Say(Ev.Again, pass); } else { int c = Last(p[STOCK]); p[STOCK].RemoveAt(p[STOCK].Count - 1); up[c] = true; p[WASTE].Add(c); Say(Ev.Draw, c); } After(); return true;
  }
  public bool CanUndo => !over && !homing && old.Count > 0;
  /// <summary>As often as one likes: it costs nothing and brings nothing.</summary>
  public bool Undo() { if (!CanUndo) return false; var o = old.Pop(); for (int i = 0; i < 13; i++) { p[i].Clear(); p[i].AddRange(o.p[i]); } Array.Copy(o.up, up, 52); Array.Copy(o.home, home, 52); pass = o.pass; row = o.row; extra = o.extra; dead = false; actions++; Say(Ev.Undo); return true; }
  public void Bell() { if (CanBell) { Say(Ev.Bell); End(); } }
  /// <summary>Nothing goes any more: so many seconds are left to take a move back, then the bell rings by itself.</summary>
  public const double LAST = 6; public double Ends => dead ? Math.Max(0, wait / LAST) : 1;
  void End() { over = true; Say(Ev.Over); }
  void After() { score = Math.Max(score, Worth()); if (Covered == 0) { homing = true; wait = .55; Say(Ev.Open); return; } if (CanBell && Dead()) { wait = LAST; dead = true; } else dead = false; } public bool dead;
  public void Step(double dt) {
    if (over) return; if (!homing) { t += dt; if (dead && (wait -= dt) <= 0) { Say(Ev.Bell); End(); } return; } if ((wait -= dt) > 0) return;
    /* the lowest card that is wanted: it always lies free, in a column, drawn or in the pack */
    for (; ; ) { int best = -1, at = 0, i = 0; for (int s = 0; s < 4; s++) { if (p[s].Count == 13) continue; int c = s * 13 + p[s].Count; if (best < 0 || Rank(c) < Rank(best)) best = c; } if (best < 0) { won = true; score = Math.Max(score, Worth()) + 200 + 100 * (PASSES - pass) + Bonus; Say(Ev.Win, 200, 100 * (PASSES - pass), Bonus); End(); return; } up[best] = true; for (int q = 4; q < 13; q++) { int k = p[q].IndexOf(best); if (k >= 0) { at = q; i = k; } } var from = p[at]; Say(Ev.Home, at, Suit(best), 1, best); from.RemoveAt(i); p[Suit(best)].Add(best); score = Math.Max(score, Worth()); wait += .06; if (wait > 0) return; }
  }
  public int Bonus => Math.Max(0, 300 - (int)t);
  /// <summary>Where a card goes when it is only tapped: home, onto a column, a king to an empty one. -1: nowhere.</summary>
  public int Target(int from, int i) { int n = Run(from, i); if (n == 0) return -1; int c = p[from][i]; if (n == 1 && from >= 4 && Fits(c, 1, Suit(c))) return Suit(c); int empty = -1; for (int k = 4; k < 11; k++) { if (k == from || !Fits(c, n, k)) continue; if (p[k].Count > 0) return k; if (empty < 0 && !(from < 11 && from >= 4 && i == 0)) empty = k; } return empty; }

  // ---------------------------------------------------------------- the steady player: never looks under a card
  /// <summary>Its next move, best first: a turn, home, making room; (-1, 0, 0) if there is none.</summary>
  public (int from, int i, int to) Best() {
    (int, int, int) best = (-1, 0, 0); double top = double.MaxValue; void Put(int f, int i, int to, int why, int depth) { double v = why * 100 - depth; if (v < top - 1e-9) { top = v; best = (f, i, to); } } void Top(int f) { int i = p[f].Count - 1; if (i >= 0 && Fits(p[f][i], 1, Suit(p[f][i]))) Put(f, i, Suit(p[f][i]), f == 11 ? 2 : 1, 0); } Top(11); for (int i = 4; i < 11; i++) Top(i);
    var w = p[WASTE]; bool king = w.Count > 0 && Rank(Last(w)) == 13; for (int q = 4; q < 11; q++) for (int j = 1; j < p[q].Count; j++) if (up[p[q][j]] && !up[p[q][j - 1]] && Rank(p[q][j]) == 13) king = true;
    for (int i = 4; i < 11; i++) for (int j = 0; j < p[i].Count; j++) { int n = Run(i, j); if (n == 0) continue; int c = p[i][j]; bool turns = j > 0 && !up[p[i][j - 1]]; for (int k = 4; k < 11; k++) { if (k == i || !Fits(c, n, k)) continue; bool bare = p[k].Count == 0; if (turns) Put(i, j, k, 0, j); else if (j == 0 && !bare && king) Put(i, j, k, 4, 0); else if (j > 0 && !bare) { int u = p[i][j - 1]; if (Fits(u, 1, Suit(u))) Put(i, j, k, 3, 0); } } }
    if (w.Count > 0) for (int k = 4; k < 11; k++) if (Fits(Last(w), 1, k)) { Put(11, w.Count - 1, k, p[k].Count > 0 ? 5 : 6, 0); break; } return best;
  }
  public bool PackHelps() { if (!CanDraw) return false; bool H(int c) { if (Fits(c, 1, Suit(c))) return true; for (int k = 4; k < 11; k++) if (Fits(c, 1, k)) return true; return false; } foreach (int c in p[STOCK]) if (H(c)) return true; if (pass < PASSES) foreach (int c in p[WASTE]) if (H(c)) return true; return false; }
  /// <summary>A kind deal: the steady player opens every card within so many actions. Returns how many it took, or 0.</summary>
  public static int Kind(uint deal, int most = 40) { var g = new PatienceRules(deal); while (g.actions < most && !g.homing) { var m = g.Best(); if (m.from >= 0) g.Move(m.from, m.i, m.to); else if (g.PackHelps()) g.Draw(); else return 0; } return g.homing ? g.actions : 0; }
  /// <summary>The pack is used up: is there really nothing that opens a card, plays the drawn one or brings one more home? Tries every way of moving the open cards about; if there are too many, it says no.</summary>
  bool Dead() {
    int home = AtHome, turned = Covered; var seen = new HashSet<string>(); var todo = new Stack<int[][]>(); int[][] Now() { var a = new int[13][]; for (int i = 0; i < 13; i++) a[i] = p[i].ToArray(); return a; } string Key(int[][] a) { var s = new string[7]; for (int i = 0; i < 7; i++) { var c = new char[a[4 + i].Length]; for (int k = 0; k < c.Length; k++) c[k] = (char)(48 + a[4 + i][k]); s[i] = new string(c); } Array.Sort(s, string.CompareOrdinal); return string.Join("|", s) + a[0].Length + "," + a[1].Length + "," + a[2].Length + "," + a[3].Length; }
    var start = Now(); todo.Push(start); seen.Add(Key(start)); bool way = false; void Set(int[][] a) { for (int i = 0; i < 13; i++) { p[i].Clear(); p[i].AddRange(a[i]); } }
    while (todo.Count > 0 && !way) {
      if (seen.Count > 3000) { way = true; break; } var a = todo.Pop(); Set(a); if (p[WASTE].Count > 0) { int c = Last(p[WASTE]); for (int k = 0; k < 11; k++) if (Fits(c, 1, k)) way = true; }
      for (int f = 0; f < 11 && !way; f++) for (int i = f < 4 ? Math.Max(0, p[f].Count - 1) : 0; i < p[f].Count && !way; i++) { int n = Run(f, i); if (n == 0) continue; for (int k = 0; k < 11; k++) { if (k == f || !Fits(p[f][i], n, k) || i == 0 && f >= 4 && k >= 4 && p[k].Count == 0) continue; if (f >= 4 && i > 0 && !up[p[f][i - 1]] || k < 4 && AtHome + 1 > home) { way = true; break; } var card = p[f].GetRange(i, n); p[f].RemoveRange(i, n); p[k].AddRange(card); var b = Now(); if (seen.Add(Key(b))) todo.Push(b); p[k].RemoveRange(p[k].Count - n, n); p[f].AddRange(card); } }
    }
    Set(start); return !way;
  }
}
}
