using System; using System.Collections.Generic;
#nullable enable
namespace Sap {
/// <summary>The rules of Block Drop, without a picture: one day of 45 pieces in 15 sets on a board of 8 by 8; every set can be placed whole when it is dealt; in the golden hour lines pay double.</summary>
public sealed class DropRules {
  public const int N = 8, SETS = 15, GOLD = 13, GRACE = 3, MOST = 8, EMPTY = 300, DAY = 200;
  /// <summary>Blocks as column + 8 * row, the first set a piece may come in and how often it comes.</summary>
  public static readonly (int[] at, int from, int w)[] PIECES = { P(1,3,0), P(1,4,0,1), P(1,4,0,8), P(1,4,0,1,2), P(1,4,0,8,16), P(1,4,0,1,8,9), P(1,3,0,8,9), P(1,3,1,8,9), P(1,3,0,1,8), P(1,3,0,1,9),
    P(4,3,0,1,2,3), P(4,3,0,8,16,24), P(4,2,0,1,2,9), P(4,2,1,8,9,10), P(4,2,0,8,9,16), P(4,2,1,8,9,17), P(4,2,0,8,16,17), P(4,2,1,9,17,16), P(4,2,0,1,8,16), P(4,2,0,1,9,17),
    P(6,2,0,1,9,10), P(6,2,1,2,8,9), P(6,2,0,1,2,8,9,10), P(6,2,0,1,8,9,16,17), P(9,2,0,1,2,3,4), P(9,2,0,8,16,24,32), P(9,1,0,8,16,17,18), P(9,1,2,10,16,17,18), P(9,1,0,1,2,8,16), P(9,1,0,1,2,10,18), P(12,1,0,1,2,8,9,10,16,17,18) };
  static (int[], int, int) P(int from, int w, params int[] at) => (at, from, w); public const int SQUARE = 5; static readonly int[] LINES = { 0, 10, 30, 60, 100, 150, 210, 280, 360 };
  static readonly ulong[] M; static readonly int[] W, H; static readonly ulong[] ROW = new ulong[N], COL = new ulong[N];
  static DropRules() { int n = PIECES.Length; M = new ulong[n]; W = new int[n]; H = new int[n]; for (int i = 0; i < n; i++) foreach (int a in PIECES[i].at) { M[i] |= 1UL << a; W[i] = Math.Max(W[i], a % 8 + 1); H[i] = Math.Max(H[i], a / 8 + 1); } for (int i = 0; i < N; i++) { ROW[i] = 0xFFUL << 8 * i; COL[i] = 0x0101010101010101UL << i; } }
  public static int Wide(int p) => W[p]; public static int High(int p) => H[p];
  public enum Ev { Deal, Place, Lines, Empty, Day, Over }
  public struct E { public Ev e; public int a, b, n; public ulong m; } public readonly List<E> events = new(); void Say(Ev e, int a = -1, int b = -1, int n = 0, ulong m = 0) => events.Add(new E { e = e, a = a, b = b, n = n, m = m });
  /// <summary>Colour of every cell, -1 empty.</summary>
  public readonly int[] cell = new int[64]; public ulong board; public readonly int[] piece = { -1, -1, -1 }, colour = new int[3]; public int score, set, placed, streak, dry, lines, best, looked; public double t, wait; public bool over, whole; uint seed;
  /// <summary>The board and the pieces at the last deal and one way to place all three: slot, cell (column + 8 * row).</summary>
  public ulong dealt; public readonly int[] dealtCell = new int[64], dealtPiece = new int[3]; public readonly (int slot, int at)[] way = new (int, int)[3];
  double F() { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return seed / 4294967296.0; } int I(int n) => (int)(F() * n);
  public bool Golden => set >= GOLD; public int Left => 3 * SETS - placed;
  public DropRules(uint s) {
    seed = s == 0 ? 1 : s; F(); F(); for (int i = 0; i < 64; i++) cell[i] = -1; int gap = 2 + I(4); for (int r = 6; r < 8; r++) for (int c = 0; c < 8; c++) if (c < gap || c > gap + 1) Fill(r * 8 + c, (c < gap ? 0 : 1) + 2 * ((r + c / 2) % 2));
    for (int k = 0; k < 3;) { int c = I(8), r = 2 + I(4), i = r * 8 + c; if (cell[i] >= 0) continue; Fill(i, I(4)); k++; } wait = .35;
  }
  void Fill(int i, int c) { cell[i] = c; board |= 1UL << i; }
  public static bool Fits(ulong b, int p, int c, int r) => c >= 0 && r >= 0 && c + W[p] <= N && r + H[p] <= N && (b & M[p] << 8 * r + c) == 0;
  public bool Fits(int p, int c, int r) => Fits(board, p, c, r); public static bool Any(ulong b, int p) { for (int r = 0; r + H[p] <= N; r++) for (int c = 0; c + W[p] <= N; c++) if ((b & M[p] << 8 * r + c) == 0) return true; return false; }
  public bool Open(int slot) => piece[slot] >= 0 && Any(board, piece[slot]);
  /// <summary>The cells of all lines that are full.</summary>
  public static ulong Full(ulong b, out int n) { ulong m = 0; n = 0; for (int i = 0; i < N; i++) { if ((b & ROW[i]) == ROW[i]) { m |= ROW[i]; n++; } if ((b & COL[i]) == COL[i]) { m |= COL[i]; n++; } } return m; }
  public static ulong With(ulong b, int p, int c, int r) => b | M[p] << 8 * r + c;
  int Pick() { double bias = (set - 1) / 14.0, sum = 0; foreach (var p in PIECES) if (p.from <= set) sum += p.w * (1 + bias * (p.at.Length - 2) * .5); double u = F() * sum; for (int i = 0; i < PIECES.Length; i++) if (PIECES[i].from <= set && (u -= PIECES[i].w * (1 + bias * (PIECES[i].at.Length - 2) * .5)) <= 0) return i; return 0; }
  /// <summary>Is there an order and a place for all that are left? The last piece only has to fit; places that complete a line are tried first.</summary>
  bool Room(ulong b, int used, int depth) {
    for (int s = 0; s < 3; s++) { if ((used >> s & 1) != 0) continue; int p = piece[s]; bool twin = false; for (int q = 0; q < s; q++) if ((used >> q & 1) == 0 && piece[q] == p) twin = true; if (twin) continue;
      for (int go = depth == 2 ? 1 : 0; go < 2; go++) for (int r = N - H[p]; r >= 0; r--) for (int c = 0; c + W[p] <= N; c++) { looked++; if ((b & M[p] << 8 * r + c) != 0) continue; way[depth] = (s, r * 8 + c); if (depth == 2) return true; ulong a = With(b, p, c, r), f = Full(a, out int n); if (n > 0 != (go == 0)) continue; if (Room(a & ~f, used | 1 << s, depth + 1)) return true; } }
    return false;
  }
  void Deal() {
    set++; int tries = 0; looked = 0; do { tries++; for (int s = 0; s < 3; s++) piece[s] = tries > 60 ? I(3) : Pick(); if (set == 1) piece[I(3)] = SQUARE; } while (!Room(board, 0, 0) && tries < 200); for (int s = 0; s < 3; s++) { int c; do c = I(4); while (s > 0 && c == colour[s - 1]); colour[s] = c; dealtPiece[s] = piece[s]; } dealt = board; Array.Copy(cell, dealtCell, 64); Say(Ev.Deal, set, tries); Check();
  }
  void Check() { if (piece[0] < 0 && piece[1] < 0 && piece[2] < 0) return; if (Open(0) || Open(1) || Open(2)) return; over = true; Say(Ev.Over, 0); }
  /// <summary>The place nearest to a corner given in cells, at most .7 of a cell away; -1 if none fits.</summary>
  public int Near(int p, double x, double y, double far = .7) { int at = -1; double d = far * far + 1e-9; for (int r = (int)Math.Floor(y - far); r <= y + far; r++) for (int c = (int)Math.Floor(x - far); c <= x + far; c++) { double e = (c - x) * (c - x) + (r - y) * (r - y); if (e < d && Fits(p, c, r)) { d = e; at = r * 8 + c; } } return at; }
  public int Pay(int n) => LINES[Math.Min(n, 8)] * Math.Min(MOST, streak + 1) * (Golden ? 2 : 1);
  public bool Place(int slot, int at) {
    if (over || wait > 0 || slot < 0 || at < 0 || piece[slot] < 0) return false; int p = piece[slot], c = at % 8, r = at / 8; if (!Fits(p, c, r)) return false; foreach (int a in PIECES[p].at) Fill(a + at, colour[slot]); piece[slot] = -1; placed++; score += PIECES[p].at.Length; Say(Ev.Place, slot, at, p);
    ulong f = Full(board, out int n); if (n == 0) { if (++dry >= GRACE) streak = 0; } else { int pay = Pay(n); dry = 0; streak++; best = Math.Max(best, streak); lines += n; score += pay; board &= ~f; for (int i = 0; i < 64; i++) if ((f >> i & 1) != 0) cell[i] = -1; Say(Ev.Lines, n, streak, pay, f); if (board == 0) { score += EMPTY; Say(Ev.Empty, -1, -1, EMPTY); } }
    if (placed == 3 * SETS) { whole = over = true; score += DAY; Say(Ev.Day, -1, -1, DAY); Say(Ev.Over, 1); return true; } if (piece[0] < 0 && piece[1] < 0 && piece[2] < 0) wait = n > 0 ? .55 : .3; else Check(); return true;
  }
  public void Step(double dt) { if (over) return; t += dt; if (wait > 0 && (wait -= dt) <= 0) { wait = 0; Deal(); } }
}
}
