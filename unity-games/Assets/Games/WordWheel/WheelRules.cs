using System; using System.Collections.Generic; using System.Linq;

/// <summary>Word Wheel: three wheels of 4, 5 and 6 letters, each with a small crossword. A word found sets its stones; whoever finds nothing for a while gets a stone from the garden. No picture, no sound.</summary>
public sealed class WheelRules
{
    public enum Ev { Word, Long, Extra, Again, Wrong, Stone, Clean, Full, Wheel, Over }
    public struct Said { public Ev ev; public int a, n; } public readonly List<Said> said = new(); void Say(Ev e, int a = 0, int n = 0) => said.Add(new Said { ev = e, a = a, n = n });
    public sealed class Cell { public int r, c; public char ch; public int by; /* 0 empty, 1 the player, 2 the garden */ public bool paid; } public sealed class Word { public string w; public int[] at; public bool done; }
    public static readonly int[] PAY = { 10, 15, 20 }, HALF = { 5, 8, 10 }, LONG = { 50, 100, 150 }; public const double HELP = 8, MORE = 3, WOBBLE = .8, RAKE = 1.5, LAST = 1.6;
    public int wheel, score, rows, cols, helped; public string letters = ""; public bool full, over; public double t, still, wobble, rest; public readonly List<Cell> cells = new(); public readonly List<Word> words = new(); public readonly HashSet<string> extra = new(), got = new(); public int[] slot = { }; readonly Random r; readonly string[] lines;
    public WheelRules(uint seed, string[] lines = null) { r = new Random((int)(seed & 0x7fffffff)); this.lines = lines ?? new[] { Pick(Wheels.L4), Pick(Wheels.L5), Pick(Wheels.L6) }; Lay(); said.Clear(); }
    string Pick(string[] a) => a[r.Next(a.Length)];
    public string Base => lines[wheel].Split('|')[0];
    void Lay()
    {
        var p = lines[wheel].Split('|'); cells.Clear(); words.Clear(); extra.Clear(); got.Clear(); rows = cols = helped = 0; full = false; still = wobble = 0; foreach (var w in p[2].Split(' ')) if (w != "") extra.Add(w); var at = new Dictionary<(int, int), int>();
        foreach (var one in p[1].Split(' ')) { var q = one.Split(','); int y = int.Parse(q[1]), x = int.Parse(q[2]); bool down = q[3] == "1"; var W = new Word { w = q[0], at = new int[q[0].Length] }; for (int i = 0; i < W.at.Length; i++) { var k = down ? (y + i, x) : (y, x + i); if (!at.TryGetValue(k, out int n)) { at[k] = n = cells.Count; cells.Add(new Cell { r = k.Item1, c = k.Item2, ch = W.w[i] }); } W.at[i] = n; rows = Math.Max(rows, k.Item1 + 1); cols = Math.Max(cols, k.Item2 + 1); } words.Add(W); }
        var ch = p[0].ToCharArray(); do Mix(ch); while (new string(ch) == p[0]); letters = new string(ch); slot = Enumerable.Range(0, ch.Length).ToArray();
    }
    void Mix<T>(T[] a) { for (int i = a.Length - 1; i > 0; i--) { int j = r.Next(i + 1); (a[i], a[j]) = (a[j], a[i]); } }
    /// <summary>The stones of the wheel change places; never all stay.</summary>
    public void Shuffle() { if (over) return; var old = (int[])slot.Clone(); do Mix(slot); while (slot.SequenceEqual(old)); }
    public bool Locked => wobble > 0 || over; int Left => cells.Count(c => c.by == 0);
    /// <summary>A word is sent. True: it counts for something.</summary>
    public bool Send(string w)
    {
        if (over || wobble > 0 || w.Length < 3) return false; int k = words.FindIndex(x => x.w == w);
        if (k >= 0)
        {
            var W = words[k]; int n = 0, set = 0; foreach (int i in W.at) { var c = cells[i]; if (c.paid) continue; if (c.by == 0) { c.by = 1; set++; n += PAY[wheel]; } else n += HALF[wheel]; c.paid = true; }
            if (n == 0) { Say(Ev.Again, k); return false; } W.done = true; got.Add(w); score += n; still = 0; Say(Ev.Word, k, n); if (w.Length == letters.Length && set > 0) { score += LONG[wheel]; Say(Ev.Long, k, LONG[wheel]); } Filled(); return true;
        }
        if (got.Contains(w)) { Say(Ev.Again, -1); return false; } if (extra.Contains(w)) { got.Add(w); score += 5 * w.Length; still = 0; Say(Ev.Extra, w.Length, 5 * w.Length); return true; }
        wobble = WOBBLE; Say(Ev.Wrong); return false;
    }
    void Filled() { foreach (var w in words) if (!w.done && w.at.All(i => cells[i].by != 0)) w.done = true; if (full || Left > 0) return; full = true; rest = wheel == 2 ? LAST : RAKE; if (helped == 0) { score += LONG[wheel]; Say(Ev.Clean, 0, LONG[wheel]); } Say(Ev.Full, wheel); }
    /// <summary>The next stone the garden lays: the first empty cell of one of the words that lack most; the word of all letters comes last.</summary>
    public int NextStone() { var open = words.Where(w => !w.done && w.at.Any(i => cells[i].by == 0)).ToList(); if (open.Count == 0) return -1; var some = open.Where(w => w.w.Length < letters.Length).ToList(); if (some.Count == 0) some = open; var W = some[r.Next(some.Count)]; return W.at.First(i => cells[i].by == 0); }
    /// <summary>`drawing`: a word is under way; it may still be sent when the last stone is laid.</summary>
    public void Step(double dt, bool drawing = false)
    {
        if (over) return; t += dt; if (wobble > 0) wobble = Math.Max(0, wobble - dt); if (full) { if (drawing && rest > 0 && rest > -3) { rest -= dt * .3; return; } if ((rest -= dt) > 0) return; if (wheel == 2) { over = true; Say(Ev.Over); return; } wheel++; Lay(); Say(Ev.Wheel, wheel); return; }
        still += dt; if (still < HELP) return; still -= MORE; int k = NextStone(); if (k < 0) return; cells[k].by = 2; helped++; Say(Ev.Stone, k); Filled();
    }
}
