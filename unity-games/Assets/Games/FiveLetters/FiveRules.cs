using System; using System.Collections.Generic; using System.Linq;

/// <summary>Five Letters: a hidden word in six guesses; the found word is the free clue to a second one, with four guesses and double points. No clock, no picture, no sound.</summary>
public sealed class FiveRules
{
    public enum Ev { Key, Back, Short, Unknown, Row, Found, Next, Missed, Over }
    public struct Said { public Ev ev; public int a, n; } public readonly List<Said> said = new(); void Say(Ev e, int a = 0, int n = 0) => said.Add(new Said { ev = e, a = a, n = n });
    public struct Guess { public string w; public int[] mark, pay; public bool clue; } public readonly List<Guess> rows = new(); public string typed = ""; public readonly string[] answer = new string[2]; public int word, score, used; public bool over, won; public Guess last; public readonly int[] key = new int[26]; /* what is known of a letter: -1 nothing, 0 not in it, 1 elsewhere, 2 in place */ bool[] hit = new bool[5], near = new bool[26];
    static HashSet<string> known; static string[] first, second; public static bool Known(string w) { Lists(); return known.Contains(w); } public static string[] First { get { Lists(); return first; } } public static string[] Second { get { Lists(); return second; } }
    static void Lists() { if (known != null) return; first = Words5.FIRST.Split(' '); second = Words5.SECOND.Split(' '); known = new HashSet<string>(); foreach (var s in new[] { Words5.KNOWN, Words5.FIRST, Words5.SECOND }) for (int i = 0; i + 5 <= s.Length; i += 6) known.Add(s.Substring(i, 5)); }
    public static readonly HashSet<string> seen = new(); /* the words of this session: none comes twice */
    public FiveRules(uint seed, string a = null, string b = null) { Lists(); var r = new Random((int)(seed & 0x7fffffff)); if (seen.Count > 300) seen.Clear(); string Pick(string[] l) { string w; do w = l[r.Next(l.Length)]; while (seen.Contains(w) || w == answer[0] || w == "stone"); return w; } answer[0] = a ?? Pick(first); answer[1] = b ?? Pick(second); for (int i = 0; i < 26; i++) key[i] = -1; }
    public int Tries => word == 0 ? 6 : 4; public int Left => Tries - used; public string Answer => answer[word];
    /// <summary>2 in place, 1 in the word but elsewhere, 0 not in it (or not once more).</summary>
    public static int[] Mark(string g, string a) { var res = new int[5]; var left = new int[26]; for (int i = 0; i < 5; i++) if (g[i] == a[i]) res[i] = 2; else left[a[i] - 'a']++; for (int i = 0; i < 5; i++) if (res[i] != 2 && left[g[i] - 'a'] > 0) { res[i] = 1; left[g[i] - 'a']--; } return res; }
    void Learn(string w, int[] m) { for (int i = 0; i < 5; i++) key[w[i] - 'a'] = Math.Max(key[w[i] - 'a'], m[i]); }
    public bool Type(char c) { if (over || typed.Length >= 5) return false; typed += c; Say(Ev.Key, typed.Length - 1); return true; }
    public bool Back() { if (over || typed.Length == 0) return false; typed = typed[..^1]; Say(Ev.Back, typed.Length); return true; }
    public bool Enter()
    {
        if (over) return false; if (typed.Length < 5) { Say(Ev.Short); return false; } if (!known.Contains(typed)) { Say(Ev.Unknown); return false; }
        string g = typed; typed = ""; used++; var m = Mark(g, Answer); var pay = new int[5]; int by = word + 1, sum = 0; for (int i = 0; i < 5; i++) { int c = g[i] - 'a'; if (m[i] == 2 && !hit[i]) { hit[i] = true; pay[i] = (near[c] ? 20 : 30) * by; } sum += pay[i]; } for (int i = 0; i < 5; i++) { int c = g[i] - 'a'; if (m[i] == 1 && !near[c]) { near[c] = true; pay[i] = 10 * by; sum += pay[i]; } }
        Learn(g, m); rows.Add(last = new Guess { w = g, mark = m, pay = pay }); score += sum; Say(Ev.Row, rows.Count - 1, sum);
        if (g == Answer) { int b = 100 * (Left + 1) * by; score += b; seen.Add(g); Say(Ev.Found, word, b); if (word == 1) { over = won = true; Say(Ev.Over); return true; } word = 1; used = 0; rows.Clear(); hit = new bool[5]; near = new bool[26]; for (int i = 0; i < 26; i++) key[i] = -1; var c = Mark(g, Answer); Learn(g, c); rows.Add(new Guess { w = g, mark = c, pay = new int[5], clue = true }); Say(Ev.Next); }
        else if (Left == 0) { seen.Add(Answer); over = true; Say(Ev.Missed, word); Say(Ev.Over); }
        return true;
    }
    /// <summary>Whether a word can still be the one, after all that is shown.</summary>
    public bool Fits(string w) { foreach (var g in rows) { var m = Mark(g.w, w); for (int i = 0; i < 5; i++) if (m[i] != g.mark[i]) return false; } return true; }
}
