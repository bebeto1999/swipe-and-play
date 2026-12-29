using System; using System.Collections.Generic;
namespace Sap {
/// <summary>
/// Brain Bits' rules. The first version (unity-games/tools/port-group13.ts) had five small games, of which the feed played one for 45 seconds: does the word say the colour it is written in; circle or square, warm or cool; sums; which tiles were lit; play the tune again.
/// New: all five in one run, 18 seconds each, with one multiplier through all of them; a mistake closes the card for a moment, costs a step of the multiplier and halves the next right answer, so that blind tapping pays next to nothing.
/// </summary>
public sealed class BrainRules {
  public const int CLASH = 0, SORT = 1, SUMS = 2, GRID = 3, TUNE = 4; public enum Phase { Open, Play, End } public enum Ev { Open, Item, Right, Wrong, Rule, Up, Show, Hide, Note, Yours, Clean, Close, Tick, Bar, Over } public struct E { public Ev e; public int k, v; }
  public static double SECS = 18, OPEN = 1.6, SHUT = 1.2, BLIND = .25, NOTE = .32, STEP = 7, WAIT = 4; public const int RED = 0, BLUE = 1, YELLOW = 2, GREEN = 3, PINK = 4;
  public double secs = SECS; public int test = -1, score, item, half; public int[] part = new int[5], right = new int[5], wrong = new int[5]; public double t, at, left, meter, shut, age, idle; public Phase phase; public bool over, running; public readonly List<E> events = new(); uint s; readonly List<bool> bag = new();
  public int word, text, ink; public bool patch, yes;                              // clash: the word above; below a patch of colour, or a word in ink
  public bool round, warm, byColour, oldRule; public int shade, since, need = 8;   // sort
  public int level, x, y, ans; public char sign; public int[] choice = new int[4];  // sums
  public int size, most; public readonly List<int> lit = new(), found = new(); public int miss = -1; // grid
  public readonly List<int> seq = new(); public int pos, played;                   // tune
  public bool open; double show, rest;                                             // grid and tune: the thumb may play; what is shown and for how long
  readonly bool demo; double past; /* seconds since the time of a test was up */ public const double MOST = 10;
  public BrainRules(uint seed, double each = 0) { if (each > 0) { secs = each; demo = true; } s = seed; Next(); }
  double F() { s += 0x6D2B79F5; uint q = s; q = (q ^ (q >> 15)) * (q | 1); q ^= q + (q ^ (q >> 7)) * (q | 61); return (q ^ (q >> 14)) / 4294967296.0; } int I(int n) => (int)(F() * n); int R(int a, int b) => a + I(b - a + 1); void Say(Ev e, int k = 0, int v = 0) => events.Add(new E { e = e, k = k, v = v });
  public int Mult => Math.Min(4, 1 + (int)(meter / STEP + 1e-9)); public bool Shown => !open && rest <= 0 && phase == Phase.Play;
  /// <summary>Half of the answers are yes, never more than four alike in a row: out of a bag of two and two.</summary>
  bool Half() { if (bag.Count == 0) { bag.AddRange(new[] { true, true, false, false }); for (int i = 3; i > 0; i--) { int j = I(i + 1); (bag[i], bag[j]) = (bag[j], bag[i]); } } bool b = bag[^1]; bag.RemoveAt(bag.Count - 1); return b; }
  void Next() { test++; at = 0; running = false; left = secs; past = 0; item = 0; bag.Clear(); shut = rest = 0; open = false; idle = 0; if (test > 4) { phase = Phase.End; item = -1; Say(Ev.Close); return; } phase = Phase.Open; Say(Ev.Open, test); most = 3; level = 1; byColour = false; since = 0; need = 8; seq.Clear(); lit.Clear(); found.Clear(); if (test == CLASH) { bag.AddRange(new[] { false, true }); if (F() < .5) bag.Reverse(); bag.AddRange(new[] { false, true }); } if (test == TUNE) for (int i = 0; i < 3; i++) Longer(); if (test < GRID) Item(); }
  static bool Close(int a, int b) => a == GREEN && b is PINK or RED || b == GREEN && a is PINK or RED;
  void Item() {
    age = 0; item++; switch (test) {
      case CLASH: { int n = item <= 4 ? 3 : 5, was = word; do word = I(n); while (item > 1 && word == was); yes = Half(); if (demo && item <= 2) word = item == 1 ? RED : BLUE; ink = word; if (!yes) do ink = I(n); while (ink == word || Close(ink, word)); if (item == 2) ink = demo ? RED : was; patch = item <= 2; do text = I(n); while (text == ink && n > 3 && F() < .6); break; }
      case SORT: { oldRule = byColour; if (since >= need) { byColour = !byColour; since = 0; need = 6; Say(Ev.Rule, byColour ? 1 : 0); } since++; bool a = Half(); if (byColour) { warm = a; round = F() < .5; } else { round = a; warm = F() < .5; } int was = shade; do shade = I(3); while (shade == was && F() < .7); break; }
      case SUMS: Sum(); break; }
    Say(Ev.Item, item); }
  void Sum() {
    int k = level <= 2 ? 0 : level == 3 ? 1 : level == 4 ? 2 : I(4), ox = x, oy = y; bool big = level >= 5; if (item == 1) { x = demo ? 2 : R(1, 5); y = demo ? 3 : R(2, 4); k = 0; ans = x + y; } else do { if (k == 0) { x = level == 1 ? R(1, 9) : R(10, big ? 89 : 49); y = level == 1 ? R(1, 9) : R(2, big ? 49 : 9); ans = x + y; } else if (k == 1) { x = R(10, big ? 99 : 30); y = R(1, x - 1); ans = x - y; } else if (k == 2) { x = R(2, big ? 12 : 9); y = R(2, big ? 12 : 9); ans = x * y; } else { y = R(2, 9); ans = R(2, 12); x = ans * y; } } while (x == ox && y == oy); sign = "+-x/"[k];
    var c = new List<int> { ans }; void Add(int v) { if (v >= 0 && c.Count < 4 && !c.Contains(v)) c.Add(v); } Add(ans + (F() < .5 ? 1 : -1)); if (ans >= 12 && F() < .7) Add(ans + (F() < .5 ? 10 : -10)); if (ans is >= 12 and < 100 && ans % 10 != 0 && F() < .5) Add(ans % 10 * 10 + ans / 10); int sp = Math.Max(3, (int)(ans * .25)); while (c.Count < 4) Add(ans + (F() < .5 ? -1 : 1) * R(1, sp)); for (int i = 3; i > 0; i--) { int j = I(i + 1); (c[i], c[j]) = (c[j], c[i]); } for (int i = 0; i < 4; i++) choice[i] = c[i]; }
  void Longer() { int n; do n = I(4); while (seq.Count > 1 && seq[^1] == n && seq[^2] == n); seq.Add(n); }
  void Round() { item++; found.Clear(); miss = -1; pos = 0; played = -1; open = false; age = 0; if (test == GRID) { size = most <= 4 ? 3 : 4; lit.Clear(); while (lit.Count < most) { int k = I(size * size); if (!lit.Contains(k)) lit.Add(k); } show = .25 + .8 + .12 * most; Say(Ev.Show, most); } else { show = .3 + NOTE * seq.Count; Say(Ev.Show, seq.Count); } }
  void Good(double bas, double m) { int was = Mult, p = (int)Math.Ceiling(bas * Mult * (half > 0 ? .5 : 1) - 1e-9); half = 0; score += p; part[test] += p; right[test]++; meter = Math.Min(28, meter + m); Say(Ev.Right, test, p); if (Mult > was) Say(Ev.Up, Mult); }
  void Bad(int k) { wrong[test]++; meter = Math.Max(0, (Mult - 2) * STEP); half = 1; shut = SHUT; Say(Ev.Wrong, test, k); }
  /// <summary>A thumb lands on key k: no 0, yes 1; left 0, right 1; an answer; a tile; a pad. False: it does not count now.</summary>
  public bool Press(int k) {
    if (over || phase != Phase.Play || shut > 0 || k < 0) return false; if (test < GRID) { if (age < BLIND) return false; idle = 0; bool ok = test == CLASH ? k == 1 == yes : test == SORT ? k == 0 == (byColour ? warm : round) : choice[k] == ans; running = true; if (ok) { Good(test == CLASH ? 22 : test == SORT ? 12 : 26 + 2 * (level - 1), test == CLASH ? 1 : test == SORT ? .7 : 2); if (test == SUMS && right[SUMS] % 2 == 0) level = Math.Min(6, level + 1); Item(); } else { Bad(k); if (test == SUMS) level = Math.Max(1, level - 1); } return true; }
    if (!open || age < BLIND) return false; if (test == GRID && found.Contains(k)) return false; idle = 0; running = true; if (test == GRID) { if (lit.Contains(k)) { found.Add(k); Good(5, 1); if (found.Count == lit.Count) Clean(lit.Count); } else { miss = k; open = false; rest = SHUT + .2; most = Math.Max(3, most - 1); Bad(k); } }
    else { if (k == seq[pos]) { pos++; Good(5, 1); Say(Ev.Note, k, 1); if (pos == seq.Count) { Clean(seq.Count); Longer(); } } else { open = false; rest = SHUT + .2; if (seq.Count > 3) seq.RemoveAt(seq.Count - 1); Bad(k); } } return true; }
  void Clean(int n) { int p = 2 * n * Mult; score += p; part[test] += p; open = false; rest = test == TUNE ? .75 : .6; if (test == GRID) most = Math.Min(9, most + 1); Say(Ev.Clean, n, p); }
  /// <summary>Back from another app: what was open begins as a new one.</summary>
  public void Again() { if (over || phase != Phase.Play) return; if (test < GRID) { if (shut <= 0) Item(); } else if (rest <= 0) Round(); }
  public void Step(double dt) {
    if (over) return; t += dt; at += dt; if (phase == Phase.Open) { if (at >= OPEN) { phase = Phase.Play; at = 0; age = 0; if (test >= GRID) Round(); } return; }
    if (phase == Phase.End) { int k = (int)((at - .3) / .35); if (k != item && k is >= 0 and < 5) { item = k; Say(Ev.Bar, k); } if (at >= 2.9) { over = true; Say(Ev.Over); } return; }
    age += dt; idle += dt; if (shut > 0) { shut -= dt; if (shut <= 0) { shut = 0; if (test < GRID) Item(); } }
    if (test >= GRID) { if (rest > 0) { rest -= dt; if (rest <= 0) { if (running && left <= 0) { Next(); return; } Round(); } } else if (!open) { if (test == TUNE) { int k = (int)Math.Floor((age - .3) / NOTE); if (k != played && k >= 0 && k < seq.Count) { played = k; Say(Ev.Note, seq[k]); } } if (age >= show) { open = true; age = BLIND; idle = 0; Say(Ev.Yours); } } }
    if (!running) { if (idle >= WAIT && (test < GRID || open)) running = true; return; } int was = (int)Math.Ceiling(left); left -= dt; if ((int)Math.Ceiling(left) != was && left is > 0 and < 3) Say(Ev.Tick, (int)Math.Ceiling(left));
    if (left <= 0) { left = Math.Min(left, 0); past += dt; if (test < GRID) Next(); else if (open && past >= MOST || open && idle > ((test == GRID ? found.Count : pos) > 0 ? 6 : 2)) Next(); } }
}
}
