using System; using System.Collections.Generic;

namespace Sap
{
/// <summary>
/// Stack Tower's rules, a port of the first version's (unity-games/tools/port-group10.ts), and what is new: a perfect drop pours gold and pays more the more follow each other; every tenth stone is a keystone, twice as thick and a little
/// quicker, which pays most and widens the tower again; one stone may miss the tower, and a perfect keystone gives that chance back; a stone nobody drops falls by itself in the end.
/// </summary>
public sealed class StackRules {
  public const double H = .45, START = 3.2, RANGE = 3.9, PERFECT = .08, GROW = .14, V0 = 2.4, UP = .055, CAP = 60; public struct Slab { public double x, z, w, d, y, h; public bool key, gold; }
  public enum Ev { Perfect, Cut, Miss, Key, Back, Over, Wait } public struct Event { public Ev e; public int i; public Slab s, piece; public bool alongX; public double off; } public readonly List<Event> events = new();
  public readonly List<Slab> slabs = new() { new Slab { w = START, d = START, y = 0, h = H } }; public Slab cur; public bool alongX, over; public double off, t; public int dir, side = 1, score, combo, perfects, cuts, passes, spare = 1, longest, keys;
  public static double KEYFAST = 1.18, KEYGROW = .55; public static int PASSES = 7; public StackRules() { Next(); } public int Count => slabs.Count - 1; public double Speed => (V0 + Math.Min(Count, CAP) * UP) * (cur.key ? KEYFAST : 1); public Slab Top => slabs[slabs.Count - 1]; public double Height => Top.y + Top.h;
  void Next() { alongX = slabs.Count % 2 == 1; side = -side; var top = Top; cur = top; cur.gold = false; cur.key = slabs.Count % 10 == 0; cur.y = top.y + top.h; cur.h = cur.key ? 2 * H : H; off = side * RANGE; dir = -side; passes = 0; born = t; Place(); }
  /// <summary>A second tap that lands while the new stone has only just appeared and cannot touch the tower yet: nobody means that one.</summary>
  public static double GRACE = .25; double born; public bool Early(double age) => passes == 0 && off * dir < 0 && Math.Abs(off) >= (alongX ? cur.w : cur.d) && t - age - born < GRACE;
  void Place() { if (alongX) { cur.x = Top.x + off; cur.z = Top.z; } else { cur.z = Top.z + off; cur.x = Top.x; } }
  public void Step(double dt) { t += dt; if (over) return; off += dir * Speed * dt; if (off > RANGE) { off = 2 * RANGE - off; dir = -1; Turned(); } else if (off < -RANGE) { off = -2 * RANGE - off; dir = 1; Turned(); } Place(); }
  void Turned() { if (++passes == PASSES - 1) events.Add(new Event { e = Ev.Wait, s = cur }); else if (passes >= PASSES) Drop(); }
  /// <summary>1 perfect, 0 cut, -1 missed.</summary>
  public int Drop() {
    if (over) return -1; double size = alongX ? cur.w : cur.d; var ev = new Event { alongX = alongX, off = off }; if (Math.Abs(off) <= PERFECT) {
      cur.x = Top.x; cur.z = Top.z; combo++; longest = Math.Max(longest, combo); double g = cur.key ? KEYGROW : combo >= 3 ? GROW : 0; cur.w = Math.Min(START, cur.w + g); cur.d = Math.Min(START, cur.d + g); cur.gold = true; int p = 1 + Math.Min(5, combo) + (cur.key ? 9 : 0); score += p; perfects++; slabs.Add(cur); ev.e = cur.key ? Ev.Key : Ev.Perfect; ev.i = p; ev.s = cur; events.Add(ev); if (cur.key) { keys++; if (spare < 1) { spare++; events.Add(new Event { e = Ev.Back, s = cur }); } } Next(); return 1; }
    double lap = size - Math.Abs(off); combo = 0; if (lap <= 0) { ev.s = cur; if (spare > 0) { spare--; ev.e = Ev.Miss; events.Add(ev); Next(); return -1; } over = true; ev.e = Ev.Over; events.Add(ev); return -1; }
    double c = (alongX ? Top.x : Top.z) + off / 2, sg = Math.Sign(off); var q = cur; if (alongX) { cur.x = c; cur.w = lap; q.x = c + sg * size / 2; q.w = size - lap; } else { cur.z = c; cur.d = lap; q.z = c + sg * size / 2; q.d = size - lap; }
    slabs.Add(cur); cuts++; int s = cur.key ? 3 : 1; score += s; ev.e = Ev.Cut; ev.i = s; ev.s = cur; ev.piece = q; events.Add(ev); Next(); return 0; }
}
}
