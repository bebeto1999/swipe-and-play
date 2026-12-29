using System; using System.Collections.Generic;
#nullable enable
namespace Sap {
/// <summary>The rules of Mahjong Match, without a picture: one mound of 30 pairs, a lamp that rises with every pair and sinks with time, two shuffles that come by themselves.</summary>
public sealed class MahjongRules {
  /// <summary>Column, row (in half tiles), tiles across, tiles down; layers from the bottom. Sixty tiles each.</summary>
  public static readonly (string name, int[][][] layers)[] MOUNDS = {
    ("Butterfly", new[] { new[] { A(0,0,3,3), A(8,0,3,3), A(6,0,1,8), A(2,6,2,1), A(8,6,2,1), A(2,8,2,1), A(8,8,2,1), A(1,12,2,2), A(9,12,2,2) }, new[] { A(1,1,2,2), A(9,1,2,2), A(6,1,1,6) }, new[] { A(2,2,1,1), A(10,2,1,1), A(6,3,1,2) } }),
    ("Vase", new[] { new[] { A(2,0,5,1), A(0,2,7,2), A(1,6,6,1), A(4,8,3,2), A(2,12,5,1), A(1,14,6,1) }, new[] { A(1,3,6,1), A(2,5,5,1), A(5,9,2,1) }, new[] { A(3,4,4,1) }, new[] { A(6,4,1,1) } }),
    ("Pagoda", new[] { new[] { A(4,0,3,1), A(1,2,6,1), A(3,4,4,1), A(0,6,7,1), A(2,8,5,1), A(3,10,4,1), A(0,12,7,2) }, new[] { A(5,1,2,1), A(3,3,4,1), A(3,7,4,1), A(2,13,5,1) }, new[] { A(5,13,2,1) } }),
    ("Koi", new[] { new[] { A(4,0,3,1), A(2,2,5,1), A(0,4,7,2), A(2,8,5,1), A(4,10,3,1), A(2,12,2,1), A(8,12,2,1), A(0,14,3,1), A(8,14,3,1) }, new[] { A(1,4,6,1), A(2,6,5,1), A(4,9,3,1) }, new[] { A(3,5,4,1) }, new[] { A(5,5,2,1) } }),
    ("Lantern", new[] { new[] { A(5,0,2,1), A(2,2,5,1), A(0,4,7,2), A(2,8,5,2), A(4,12,3,1), A(1,14,2,1), A(5,14,2,1), A(9,14,2,1) }, new[] { A(4,3,3,1), A(2,5,5,1), A(3,7,4,1), A(4,9,3,1) }, new[] { A(4,4,3,1), A(5,8,2,1) } }),
    ("Mountain", new[] { new[] { A(5,0,2,1), A(3,2,4,1), A(1,4,6,1), A(0,6,7,1), A(2,8,5,2), A(0,12,7,2) }, new[] { A(4,3,3,1), A(2,5,5,1), A(3,9,4,1), A(4,13,3,1) }, new[] { A(5,4,2,1) } }) };
  static int[] A(int c, int r, int w, int h) => new[] { c, r, w, h };
  /// <summary>Of each two only one is in a run: big wheel or four discs, lotus or plum blossom, butterfly or fan.</summary>
  public static readonly (int, int)[] ALIKE = { (0, 2), (9, 10), (8, 16) }; public const int PICTURES = 18, STEPS = 30, LEAST = 5;
  static readonly double[] LIGHT = { 0, 0, 14, 12, 10, 8, 7, 6, 5, 4.2, 3.5, 3, 2.5, 2.4, 2.3, 2.2, 2.1, 2, 1.9, 1.8, 1.7, 1.6, 1.5, 1.4, 1.3, 1.2, 1.1, 1, .9, .8, .7 };
  public enum Ev { Pick, Down, Blocked, Pair, Wrong, Lamp, Shuffle, Nod, Clear, Over }
  public struct E { public Ev e; public int a, b, n; } public readonly List<E> events = new(); void Say(Ev e, int a = -1, int b = -1, int n = 0) => events.Add(new E { e = e, a = a, b = b, n = n });
  public sealed class T { public int id, c, r, l, k; public bool gone; public readonly List<int> above = new(), left = new(), right = new(); }
  public readonly List<T> tiles = new(); public readonly int mound; public int score, step = 1, picked = -1, wrong, shuffles = 2, left = 60, pairs, tries; public double light, still, t; public bool over, cleared, flat; bool slip; /* after a wrong pair the next change of tile is free */ double wait; uint seed;
  double F() { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return seed / 4294967296.0; } int I(int n) => (int)(F() * n); void Mix<X>(IList<X> v) { for (int i = v.Count - 1; i > 0; i--) { int j = I(i + 1); (v[i], v[j]) = (v[j], v[i]); } }
  public MahjongRules(uint s, int which = -1) {
    seed = s == 0 ? 1 : s; F(); F(); mound = which >= 0 ? which : I(MOUNDS.Length); var spec = MOUNDS[mound].layers; for (int l = 0; l < spec.Length; l++) foreach (var q in spec[l]) for (int y = 0; y < q[3]; y++) for (int x = 0; x < q[2]; x++) tiles.Add(new T { id = tiles.Count, c = q[0] + 2 * x, r = q[1] + 2 * y, l = l }); Ties();
    var deck = new List<int>(); for (int k = 0; k < PICTURES; k++) deck.Add(k); foreach (var (a, b) in ALIKE) deck.Remove(F() < .5 ? a : b); var pics = new List<int>(); foreach (int k in deck) { pics.Add(k); pics.Add(k); }
    do { tries++; Mix(pics); while (!Lay(pics)) tries++; } while (Free().Count < LEAST);
  }
  void Ties() { foreach (var a in tiles) { a.above.Clear(); a.left.Clear(); a.right.Clear(); foreach (var b in tiles) { if (a == b) continue; bool row = Math.Abs(a.r - b.r) < 2; if (b.l > a.l && row && Math.Abs(a.c - b.c) < 2) a.above.Add(b.id); if (b.l == a.l && row && b.c == a.c - 2) a.left.Add(b.id); if (b.l == a.l && row && b.c == a.c + 2) a.right.Add(b.id); } } }
  bool Rests(List<int> v) { foreach (int i in v) if (!tiles[i].gone) return true; return false; }
  public bool IsFree(int i) { var a = tiles[i]; return !a.gone && !Rests(a.above) && (!Rests(a.left) || !Rests(a.right)); }
  /// <summary>Whichever tile holds this one fast.</summary>
  public int Holder(int i) { var a = tiles[i]; foreach (int k in a.above) if (!tiles[k].gone) return k; foreach (int k in a.left) if (!tiles[k].gone) return k; return -1; }
  /// <summary>Takes two free tiles off again and again and gives every two one picture: that order clears the mound. False: it came to a tower.</summary>
  bool Lay(List<int> pics) {
    var way = new List<(int, int)>(); var free = new List<int>(); bool ok = true; foreach (int _ in pics) { free.Clear(); foreach (var q in tiles) if (IsFree(q.id)) free.Add(q.id); if (free.Count < 2) { ok = false; break; } int a = free[I(free.Count)], b; do b = free[I(free.Count)]; while (b == a); tiles[a].gone = tiles[b].gone = true; way.Add((a, b)); }
    for (int i = 0; i < way.Count; i++) { var (a, b) = way[i]; tiles[a].gone = tiles[b].gone = false; if (ok) tiles[a].k = tiles[b].k = pics[i]; } if (ok) order = way; return ok;
  }
  /// <summary>One order that clears what was dealt last.</summary>
  public List<(int a, int b)> order = new();
  public List<(int a, int b)> Free() { var o = new List<(int, int)>(); var f = new List<int>(); foreach (var q in tiles) if (IsFree(q.id)) f.Add(q.id); for (int i = 0; i < f.Count; i++) for (int j = 0; j < i; j++) if (tiles[f[i]].k == tiles[f[j]].k) o.Add((f[j], f[i])); return o; }
  /// <summary>How long the light of this step still burns, 1 to 0.</summary>
  public double Burns => step < 2 ? 1 : Math.Max(0, light / LIGHT[step]); public bool Waits => wait > 0;
  public void Tap(int i) {
    if (over || wait > 0 || i < 0 || i >= tiles.Count || tiles[i].gone) return; still = 0;
    if (picked == i) { picked = -1; slip = false; Say(Ev.Down, i); return; } if (!IsFree(i)) { Say(Ev.Blocked, i, Holder(i)); return; } if (picked < 0) { picked = i; Say(Ev.Pick, i); return; }
    int p = picked; if (tiles[p].k != tiles[i].k) { picked = i; if (slip) { slip = false; Say(Ev.Pick, i); return; } slip = true; wrong++; light -= 3; Say(Ev.Wrong, p, i); return; }
    picked = -1; slip = false; tiles[p].gone = tiles[i].gone = true; left -= 2; pairs++; score += 10 * step; Say(Ev.Pair, p, i, 10 * step); if (step < STEPS) step++; light = LIGHT[step]; Say(Ev.Lamp, step, 1);
    if (left == 0) { cleared = over = true; int a = Math.Max(0, 450 - 10 * wrong), b = 75 * shuffles; score += a + b; Say(Ev.Clear, a, b, a + b); Say(Ev.Over); return; }
    if (Free().Count > 0) return; if (shuffles == 0) { over = true; Say(Ev.Over); return; } shuffles--; Again();
  }
  void Again() {
    var pics = new List<int>(); foreach (var q in tiles) if (!q.gone) pics.Add(q.k); pics.Sort(); var half = new List<int>(); for (int i = 0; i < pics.Count; i += 2) half.Add(pics[i]); bool ok = false; for (int n = 0; n < 60 && !ok; n++) { Mix(half); ok = Lay(half); }
    if (!ok) { flat = true; int n = 0, wide = Math.Min(6, Math.Max(2, (int)Math.Ceiling(Math.Sqrt(left * .8)))); foreach (var q in tiles) if (!q.gone) { q.l = 0; q.c = 7 - wide + n % wide * 2; q.r = 4 + n / wide * 2; n++; } Ties(); do Mix(half); while (!Lay(half)); }
    wait = 1.3; Say(Ev.Shuffle, shuffles, flat ? 1 : 0);
  }
  public void Step(double dt) {
    if (over) return; t += dt; if (wait > 0) { wait -= dt; return; } still += dt; if (still > 10 && still - dt <= 10) { var f = Free(); if (picked >= 0) { int i = f.FindIndex(x => x.a == picked || x.b == picked); if (i >= 0) f[0] = f[i]; else { Say(Ev.Down, picked); picked = -1; slip = false; } } if (f.Count > 0) { Say(Ev.Nod, f[0].a, f[0].b); still = 5; } }
    if (step > 1) { light -= dt; while (light <= 0 && step > 1) { step--; light = step > 1 ? LIGHT[step] : 0; Say(Ev.Lamp, step, -1); } }
  }
}
}
