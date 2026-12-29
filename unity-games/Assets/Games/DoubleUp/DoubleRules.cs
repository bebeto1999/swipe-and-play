using System; using System.Collections.Generic;
namespace Sap {
/// <summary>
/// Double Up's rules. The first version's (unity-games/tools/port-group13.ts): a swipe slides every tile, two alike that meet become one of twice the number, once a move, and one new tile falls. The points are the numbers made.
/// New: no clock; from move 60 on studs in the rim light up, and eight of them drop one tile more; when 256, 512 and 1024 are first made, every smallest tile on the board becomes the next one; the one undo keeps the points.
/// </summary>
public sealed class DoubleRules {
  public const int N = 4; public enum Ev { Slide, Lift, Drop, Extra, Stuck, Undo, Over, Lean, Stud } public struct E { public Ev e; public int from, to, v; public bool merge; }
  public static readonly int[] FROM = { 60, 100, 140, 180, 220, 260, 320, 380 }, WITH = { 1, 2, 4, 8, 12, 16, 20, 24 }, WITHOUT = { 8, 16, 16, 16, 16, 16, 16, 24 }, LIFTS = { 256, 512, 1024 }; 
  public int[] g = new int[16]; public int points, score, moves, low = 2, studs, undoLeft = 1, top = 2; public bool over, stuck; public double t, still, stuckFor; public readonly List<E> events = new();
  int[] was; int wasPoints, wasLow, wasStuds, wasMoves, wasTop; bool begun; uint s; public const double WAIT = 10, IDLE = 90, LEFT = 240;
  /// <summary>Seconds until a board nobody moves is closed: 90 when nobody ever began, 240 in a run.</summary>
  public double Rest => (begun ? LEFT : IDLE) - still;
  public DoubleRules(uint seed) { s = seed; int row = 1 + I(2), a = I(4), b = I(3); if (b >= a) b++; g[row * 4 + a] = g[row * 4 + b] = 2; }
  /// <summary>For the preview: a board near its best moment.</summary>
  public void Put(params int[] board) { g = board; top = 0; foreach (int v in g) top = Math.Max(top, v); }
  double F() { s += 0x6D2B79F5; uint q = s; q = (q ^ (q >> 15)) * (q | 1); q ^= q + (q ^ (q >> 7)) * (q | 61); return (q ^ (q >> 14)) / 4294967296.0; } int I(int n) => (int)(F() * n);
  /// <summary>The cells of line i in the order in which tiles travel through them; 0 left, 1 right, 2 up, 3 down.</summary>
  public static int Cell(int dir, int i, int k) => dir switch { 0 => i * 4 + k, 1 => i * 4 + 3 - k, 2 => k * 4 + i, _ => (3 - k) * 4 + i };
  public static bool Slide(int[] g, int dir, int[] o, out int gained, out int merges, List<E> ev = null) {
    gained = merges = 0; bool moved = false; for (int i = 0; i < 4; i++) { int last = -1, lv = 0; bool done = false; for (int k = 0; k < 4; k++) o[Cell(dir, i, k)] = 0; for (int k = 0; k < 4; k++) { int c = Cell(dir, i, k), v = g[c]; if (v == 0) continue; if (last >= 0 && lv == v && !done) { lv = v * 2; done = true; o[Cell(dir, i, last)] = lv; gained += lv; merges++; moved = true; ev?.Add(new E { e = Ev.Slide, from = c, to = Cell(dir, i, last), v = lv, merge = true }); } else { last++; lv = v; done = false; o[Cell(dir, i, last)] = v; if (last != k) moved = true; ev?.Add(new E { e = Ev.Slide, from = c, to = Cell(dir, i, last), v = v }); } } }
    return moved; }
  public static bool Can(int[] g) { for (int i = 0; i < 16; i++) if (g[i] == 0 || i % 4 < 3 && g[i + 1] == g[i] || i < 12 && g[i + 4] == g[i]) return true; return false; }
  void Drop(Ev e) { int n = 0; foreach (int v in g) if (v == 0) n++; if (n == 0) return; int k = I(n); for (int i = 0; i < 16; i++) if (g[i] == 0 && k-- == 0) { g[i] = F() < .1 ? low * 2 : low; events.Add(new E { e = e, to = i, v = g[i] }); return; } }
  /// <summary>One swipe. False: nothing could go that way.</summary>
  public bool Move(int dir) {
    if (over) return false; still = 0; int at = events.Count; var o = new int[16]; if (!Slide(g, dir, o, out int gained, out int merges, events)) { events.RemoveRange(at, events.Count - at); events.Add(new E { e = Ev.Lean, v = dir }); return false; }
    was = g; wasPoints = points; wasLow = low; wasStuds = studs; wasMoves = moves; wasTop = top; begun = true; g = o; points += gained; score = Math.Max(score, points); moves++; foreach (int v in g) top = Math.Max(top, v);
    while (low < 16 && top >= LIFTS[low == 2 ? 0 : low == 4 ? 1 : 2]) { for (int i = 0; i < 16; i++) if (g[i] == low) { g[i] = low * 2; events.Add(new E { e = Ev.Lift, to = i, v = low * 2 }); } low *= 2; }
    Drop(Ev.Drop); int k = -1; while (k + 1 < FROM.Length && moves >= FROM[k + 1]) k++; if (k >= 0) { int add = merges > 0 ? WITH[k] : WITHOUT[k]; studs += add; events.Add(new E { e = Ev.Stud, v = add }); for (int n = 0; studs >= 8; n++) { studs -= 8; if (n < (k == FROM.Length - 1 ? 3 : 2)) Drop(Ev.Extra); } }
    if (!Can(g)) { if (undoLeft > 0) { stuck = true; stuckFor = 0; events.Add(new E { e = Ev.Stuck }); } else End(); } return true; }
  void End() { if (over) return; over = true; events.Add(new E { e = Ev.Over }); }
  public bool Undo() { if (over || undoLeft == 0 || was == null) return false; still = 0; undoLeft--; g = was; was = null; points = wasPoints; low = wasLow; studs = wasStuds; moves = wasMoves; top = wasTop; stuck = false; events.Add(new E { e = Ev.Undo }); return true; }
  static readonly double[] W = { 32768, 16384, 8192, 4096, 256, 512, 1024, 2048, 128, 64, 32, 16, 1, 2, 4, 8 }; static double Worth(int[] g) { double s = 0; int room = 0; for (int i = 0; i < 16; i++) { s += g[i] * W[i]; if (g[i] == 0) room++; } return s / 32768 * 4 + room * 6 - (Can(g) ? 0 : 1000); }
  /// <summary>A good move, for the preview and the simulated players: room, the big tiles along one edge in their order. -1: nothing can move.</summary>
  public int Hint(Func<double> noise = null) { int best = -1; double most = -1e9; int[] o = new int[16], p = new int[16]; for (int d = 0; d < 4; d++) { if (!Slide(g, d, o, out int got, out _)) continue; double v = got * .5; if (noise != null) v += Worth(o) + 8 * noise(); else { double sum = 0; int n = 0; for (int i = 0; i < 16 && n < 5; i++) if (o[i] == 0) { o[i] = low; n++; double q = -2000; for (int e = 0; e < 4; e++) if (Slide(o, e, p, out int more, out _)) q = Math.Max(q, more * .5 + Worth(p)); sum += q; o[i] = 0; } if (n > 0) v += sum / n; } if (v > most) { most = v; best = d; } } return best; }
  public bool CanUndo => !over && undoLeft > 0 && was != null;
  public void Step(double dt) { if (over) return; t += dt; still += dt; if (stuck) { stuckFor += dt; if (stuckFor >= WAIT) End(); } if (Rest <= 0) End(); }
}
}
