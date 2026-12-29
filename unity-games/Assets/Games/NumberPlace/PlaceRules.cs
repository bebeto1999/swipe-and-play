using System; using System.Collections.Generic; using System.Linq;

/// <summary>Number Place: a grid of nine by nine with 27 numbers to place. A number that finishes rows, columns or boxes pays more. Three mistakes end the run. No picture, no sound.</summary>
public sealed class PlaceRules
{
    public enum Ev { Pick, Pen, Right, Wrong, Line, Done, Over }
    public struct Said { public Ev ev; public int a, b, n; } public readonly List<Said> said = new(); void Say(Ev e, int a = 0, int b = 0, int n = 0) => said.Add(new Said { ev = e, a = a, b = b, n = n });
    public const int OPEN = 27, SLIPS = 3; public static readonly int[] TIMES = { 1, 2, 4, 8 }; public const double UNDER = 240;
    public readonly int[] val = new int[81], whole = new int[81]; public readonly bool[] given = new bool[81]; public int sel = -1, pen, light, wrong, score, left = OPEN, bonus, saved, quick; public bool over, solved; public double t, still; /* a right number written into a chosen cell: the same touch again within TWICE is a shaking thumb; a wrong one counts once while it stands there in red */ public const double TWICE = .5, RED = 1.1; int twice, redI = -1, redD; double twiceT, redT;
    public static int Box(int i) => i / 27 * 3 + i % 9 / 3; public static bool Sees(int i, int j) => i / 9 == j / 9 || i % 9 == j % 9 || Box(i) == Box(j);
    public PlaceRules(uint seed, string line = null)
    {
        var r = new Random((int)(seed & 0x7fffffff)); line ??= Grids.ALL[r.Next(Grids.ALL.Length)]; /* A grid from the drawer, turned over, its bands, rows, columns and numbers changed about: another picture, exactly as hard. */
        int[] Lines() { var b = new[] { 0, 1, 2 }; Mix(b, r); var o = new int[9]; for (int i = 0; i < 3; i++) { var q = new[] { 0, 1, 2 }; Mix(q, r); for (int j = 0; j < 3; j++) o[i * 3 + j] = b[i] * 3 + q[j]; } return o; } var row = Lines(); var col = Lines(); bool turn = r.Next(2) == 0; var d = new[] { 1, 2, 3, 4, 5, 6, 7, 8, 9 }; Mix(d, r);
        for (int i = 0; i < 81; i++) { int y = row[i / 9], x = col[i % 9], k = turn ? x * 9 + y : y * 9 + x; char c = line[k]; bool open = c >= 'a'; whole[i] = d[(open ? c - 'a' : c - '1')]; given[i] = !open; val[i] = open ? 0 : whole[i]; }
        left = val.Count(v => v == 0);
    }
    static void Mix(int[] a, Random r) { for (int i = a.Length - 1; i > 0; i--) { int j = r.Next(i + 1); (a[i], a[j]) = (a[j], a[i]); } }
    public int Lacks(int d) { int n = 9; foreach (int v in val) if (v == d) n--; return n; }
    /// <summary>A cell is touched: with a number in the pen it is written there; else the cell is chosen.</summary>
    public void Cell(int i) { if (over) return; if (val[i] > 0) { light = val[i]; if (pen > 0 && Lacks(val[i]) > 0) pen = val[i]; sel = -1; Say(Ev.Pen, light); return; } if (pen > 0) { Put(i, pen); return; } sel = sel == i ? -1 : i; light = 0; Say(Ev.Pick, i); }
    /// <summary>A number is touched: with a cell chosen it is written there; else it goes into the pen, and out again.</summary>
    public void Digit(int d) { if (over || Lacks(d) == 0) return; if (sel >= 0) { int was = left; Put(sel, d); if (left < was) { twice = d; twiceT = t; } return; } if (d == twice && t - twiceT < TWICE) return; pen = pen == d ? 0 : d; light = pen; Say(Ev.Pen, pen); }
    void Put(int i, int d)
    {
        if (d != whole[i]) { if (i == redI && d == redD && t - redT < RED) return; redI = i; redD = d; redT = t; wrong++; Say(Ev.Wrong, i, d, wrong); if (wrong >= SLIPS) { over = true; Say(Ev.Over); } return; }
        val[i] = d; left--; still = 0; sel = -1; int k = 0, which = 0; for (int g = 0; g < 3; g++) { bool all = true; for (int j = 0; j < 81; j++) if (val[j] == 0 && Same(g, i, j)) { all = false; break; } if (all) { k++; which |= 1 << g; } } int n = 20 * TIMES[k]; score += n; if (pen == 0) light = d; Say(Ev.Right, i, d, n); if (k > 0) Say(Ev.Line, i, which, n); if (Lacks(d) == 0) pen = 0;
        if (left > 0) return; over = solved = true; saved = 50 * (SLIPS - wrong); quick = 5 * (int)Math.Max(0, UNDER - Math.Floor(t)); bonus = 100 + saved + quick; score += bonus; Say(Ev.Done, saved, quick, bonus); Say(Ev.Over);
    }
    public static bool Same(int kind, int i, int j) => kind == 0 ? i / 9 == j / 9 : kind == 1 ? i % 9 == j % 9 : Box(i) == Box(j);
    public void Step(double dt) { if (over) return; t += dt; still += dt; }
    /// <summary>How hard the easiest way to fill cell i is now (see Easiest); 99: not in one step.</summary>
    public static double Effort(int[] v, int i, int d) { double best = 99; for (int g = 0; g < 3; g++) { int open = 0, can = 0; for (int j = 0; j < 81; j++) { if (v[j] > 0 || !Same(g, i, j)) continue; open++; bool free = true; for (int q = 0; q < 81 && free; q++) if (v[q] == d && Sees(q, j)) free = false; if (free) can++; } if (open == 1) return 1; if (can == 1) best = Math.Min(best, g == 2 ? 1 + .5 * open : 1.5 + .7 * open); } int m = 0; for (int q = 0; q < 81; q++) if (v[q] > 0 && Sees(q, i)) m |= 1 << v[q]; int n = 0; for (int q = 1; q <= 9; q++) if ((m & 1 << q) != 0) n++; if (n == 8) best = Math.Min(best, 3.5); return best; }
    /// <summary>The open cell that is easiest to fill now.</summary>
    public (int i, double e) Easiest() { int at = -1; double best = 99; for (int i = 0; i < 81; i++) if (val[i] == 0) { double e = Effort(val, i, whole[i]); if (e < best) { best = e; at = i; } } return (at, best); }
}
