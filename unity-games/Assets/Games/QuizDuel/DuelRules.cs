using System; using System.Collections.Generic; using System.Linq;
namespace Sap {
/// <summary>
/// Quiz Duel's rules. The first version's (unity-games/tools/port-group13.ts): questions with four answers against a rival who knows more and answers faster the further one comes; a right answer pays 10 and a point for every second left, the last question counts double.
/// New: short duels of four questions against all eight rivals; the question stands alone before the answers and the clock come; a wrong answer gives the rival points; easy questions first; a rival beaten pays 20 times its number.
/// </summary>
public sealed class DuelRules {
  public sealed class Q { public int cat, grade, id; public string text; public string[] a; public int asked; } public sealed class Bank { public readonly List<string> names = new(), keys = new(); public readonly List<Q> all = new(); public int clock;
    public Bank(string text) { foreach (var raw in text.Split('\n')) { var l = raw.Trim(); if (l.Length == 0) continue; if (l[0] == '#') { var h = l.Substring(1).Trim().Split('|'); keys.Add(h[0]); names.Add(h[1]); continue; } var p = l.Split('|'); all.Add(new Q { cat = names.Count - 1, grade = p[0][0] - '0', id = all.Count, text = p[1], a = new[] { p[2], p[3], p[4], p[5] } }); } } }
  public enum Phase { Enter, Pick, Chosen, Read, Ask, Show, Win, Lost } public enum Ev { Enter, Pick, Chosen, Read, Ask, Tick, Rival, Answer, Late, Win, Lost, Over, Double } public struct E { public Ev e; public int k, v; }
  public static double[] KNOWS = { .25, .38, .50, .60, .68, .76, .84, .90 }, SECS = { 6.5, 6.0, 5.6, 5.0, 4.4, 3.8, 3.2, 2.6 }; public static readonly int[][] GRADES = { new[] { 1, 1, 1, 2 }, new[] { 1, 2, 2, 2 }, new[] { 2, 2, 2, 3 }, new[] { 2, 2, 3, 3 } };
  public static double ENTER = 1.5, CHOSEN = 1.2, READ = .6, LETTER = .04, CLOCK = 10, SELF = 12, RIGHT = 1.0, WRONG = 1.6, BLIND = .25, FAST = 1.8; public const int BEAT = 20; public static int GIFT = 8;
  public readonly Bank bank; public int rival = 1, no, you, foe, score, cat = -1, picked = -1, foePick = -1, rightAt, gain, foeGain, replaced, asked, rights; public Phase phase; public double t, at, used, foeTime, readFor; public bool over, champion, foeDone, first = true; public int[] offer = new int[3]; public Q q; public string[] answers = new string[4]; public readonly List<E> events = new(); readonly HashSet<int> gone = new(); uint s;
  public bool Yours => rival % 2 == 1; public bool Double => no == 4;
  public DuelRules(Bank b, uint seed) { bank = b; s = seed; Enter(); }
  double F() { s += 0x6D2B79F5; uint x = s; x = (x ^ (x >> 15)) * (x | 1); x ^= x + (x ^ (x >> 7)) * (x | 61); return (x ^ (x >> 14)) / 4294967296.0; } int I(int n) => (int)(F() * n); void Say(Ev e, int k = 0, int v = 0) => events.Add(new E { e = e, k = k, v = v }); void Go(Phase p) { phase = p; at = 0; }
  /// <summary>For the preview in the feed: in the middle of a duel, a little behind.</summary>
  public void Jump(int rival, int no, int you, int foe, int cat) { this.rival = rival; this.no = no; this.you = score = you; this.foe = foe; this.cat = cat; first = false; Read(); }
  int[] Grades => GRADES[(rival - 1) / 2];
  void Enter() { no = you = foe = 0; cat = -1; q = null; Go(Phase.Enter); Say(Ev.Enter, rival); }
  void Offer() { var fits = Enumerable.Range(0, bank.names.Count).Where(c => Grades.GroupBy(g => g).All(g => bank.all.Count(q => q.cat == c && q.grade == g.Key && !gone.Contains(q.id)) >= g.Count() + 1)).ToList(); if (fits.Count < 3) fits = Enumerable.Range(0, bank.names.Count).ToList(); for (int i = 0; i < 3; i++) { int k = I(fits.Count); offer[i] = fits[k]; fits.RemoveAt(k); } Go(Phase.Pick); Say(Ev.Pick, Yours ? 1 : 0); }
  public bool Choose(int i) { if (over || phase != Phase.Pick || !Yours || i < 0 || i > 2) return false; first = false; Take(i); return true; }
  void Take(int i) { cat = offer[i]; Go(Phase.Chosen); Say(Ev.Chosen, i, cat); }
  /// <summary>Never twice in a run; of the grade the one asked longest ago, chance among those never asked.</summary>
  Q Find(int grade) { for (int d = 0; d < 3; d++) foreach (int g in new[] { grade - d, grade + d }) { var p = bank.all.Where(x => x.cat == cat && x.grade == g && !gone.Contains(x.id)).ToList(); if (p.Count == 0) continue; int old = p.Min(x => x.asked); p = p.Where(x => x.asked == old).ToList(); return p[I(p.Count)]; } return bank.all.Where(x => !gone.Contains(x.id)).OrderBy(x => x.asked).First(); }
  void Read() { q = Find(Grades[Math.Min(3, no - 1)]); gone.Add(q.id); q.asked = ++bank.clock; asked++; var o = new List<int> { 0, 1, 2, 3 }; for (int i = 3; i > 0; i--) { int j = I(i + 1); (o[i], o[j]) = (o[j], o[i]); } for (int i = 0; i < 4; i++) answers[i] = q.a[o[i]]; rightAt = o.IndexOf(0); picked = foePick = -1; foeDone = false; gain = foeGain = 0; used = 0; readFor = Math.Min(3.9, READ + LETTER * q.text.Length);
    double knows = Math.Min(.97, KNOWS[rival - 1] * (q.grade == 1 ? 1.08 : q.grade == 3 ? .9 : 1)); if (F() < knows) foePick = rightAt; else { foePick = I(3); if (foePick >= rightAt) foePick++; } foeTime = Math.Max(1.2, Math.Min(CLOCK - .4, SECS[rival - 1] * (.6 + F() * .8))); Go(Phase.Read); Say(Ev.Read, no); if (Double) Say(Ev.Double); }
  /// <summary>A tap on the question brings the answers at once.</summary>
  public bool Hurry() { if (over || phase != Phase.Read || at < .2) return false; Go(Phase.Ask); Say(Ev.Ask); return true; }
  static int Points(double s) => 10 + (int)Math.Ceiling(CLOCK - Math.Max(FAST, Math.Min(CLOCK, s)) - 1e-9);
  public bool Answer(int i) { if (over || phase != Phase.Ask || at < BLIND || i < 0 || i > 3) return false; picked = i; Reveal(at); return true; }
  void Reveal(double secs) { used = secs; int m = Double ? 2 : 1; bool ok = picked == rightAt; gain = ok ? Points(secs) * m : 0; foeGain = foePick == rightAt ? Points(foeTime) * m : 0; if (picked >= 0 && !ok) foeGain += GIFT * m; you += gain; score += gain; foe += foeGain; if (ok) rights++; Go(Phase.Show); Say(picked < 0 ? Ev.Late : Ev.Answer, ok ? 1 : 0, gain); }
  /// <summary>Back from another app: another question of the same grade, twice a run; after that it counts as missed.</summary>
  public void Again() { if (over || phase is not (Phase.Read or Phase.Ask)) return; if (replaced++ < 2) { Read(); events.RemoveAll(e => e.e == Ev.Double); } else { picked = -1; Reveal(CLOCK); } }
  public void Step(double dt) {
    if (over) return; t += dt; double was = at; at += dt; switch (phase) {
      case Phase.Enter: if (at >= ENTER) Offer(); break;
      case Phase.Pick: if (at >= (Yours ? SELF : CHOSEN)) Take(Yours ? 1 : I(3)); break;
      case Phase.Chosen: if (at >= .7) { no = 1; Read(); } break;
      case Phase.Read: if (at >= readFor) { Go(Phase.Ask); Say(Ev.Ask); } break;
      case Phase.Ask: if (!foeDone && at >= foeTime) { foeDone = true; Say(Ev.Rival); } if ((int)was != (int)at && at is >= 7 and < 10) Say(Ev.Tick, 10 - (int)at); if (at >= CLOCK) { picked = -1; Reveal(CLOCK); } break;
      case Phase.Show: if (at < (picked == rightAt ? RIGHT : WRONG)) break; if (no < 4) { no++; Read(); break; } if (you > 0 && you >= foe) { score += BEAT * rival; Go(Phase.Win); Say(Ev.Win, rival, BEAT * rival); } else { Go(Phase.Lost); Say(Ev.Lost, rival, foe - you); } break;
      case Phase.Win: if (at < 1.5) break; if (rival == 8) { champion = over = true; Say(Ev.Over); } else { rival++; Enter(); } break;
      case Phase.Lost: if (at >= 2) { over = true; Say(Ev.Over); } break; } }
}
}
