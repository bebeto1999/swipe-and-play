using System; using System.Collections.Generic;

namespace Sap
{
/// <summary>
/// What is new since the first version: its twelve levels have become one flight without an end. The way is laid while one flies, stretch by stretch out of the old levels' parts, a gate after each; a great wave follows and grows quicker, so every run ends;
/// the first fall into the sea is caught, and every third gate gives such a rescue back; turns in the air and skimming the water count. The swing itself is untouched.
/// </summary>
public sealed partial class SwingRules {
  int h0, p0, b0, w0; public bool endless; Dice dice; double end; int last = -1; public double wave, waveV, farthest, startX; public int rescues, gates, bonus, stage = 0, inFlight; public bool skimming; double low = 99; public readonly List<double> gateAt = new(); public readonly List<int> kinds = new();
  public sealed class Dice { uint s; public Dice(int seed) { s = (uint)seed * 2654435769u + 0x9E3779B9u; if (s == 0) s = 1; F(); F(); } public double F() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (s >> 8) / 16777216.0; } public double R(double a, double b) => a + (b - a) * F(); public int I(int n) => (int)(F() * n); }
  public int Score => (int)Math.Floor(Math.Max(0, farthest)) + bonus; public double Lead => x - wave;
  public static double GAP = 20, NEAR = 11, V0 = 3.4, V1 = 8.6, OVER = 130;
  /// <summary>A flight without an end.</summary>
  public static SwingRules Endless(int seed) { var w = new Way { sx = 0, sy = 3.6, lx = 6, ly = 9, finish = 1e9 }; var r = new SwingRules(w) { endless = true, dice = new Dice(seed), end = 0, rescues = 1 }; r.wave = -GAP; r.Lay(); r.Lay(); return r; }
  enum Kind { Row, Drum, Wide, Umbrellas, Roof, Stairs, Drift, Bounce, Maze, Pinball }
  static readonly Kind[] ORDER = { Kind.Row, Kind.Drum, Kind.Umbrellas, Kind.Wide, Kind.Roof, Kind.Drift, Kind.Stairs, Kind.Bounce, Kind.Maze, Kind.Pinball };
  /// <summary>One more stretch at the far end, and a gate behind it. The order of the first few is that of the old levels, later ones are drawn.</summary>
  void Lay() {
    int no = kinds.Count; int k = no < 2 ? no : -1; while (k < 0 || k == last) k = no < 8 ? Math.Min(ORDER.Length - 1, 1 + dice.I(no + 1)) : 1 + dice.I(ORDER.Length - 1); last = k; kinds.Add(k); double x = end + 4.5, hard = Math.Min(1, no / 12.0), s = 5.9 + .7 * hard; void Hook(double y, double dx = 0, double dy = 0, double per = 0) => L.hooks.Add(new[] { x, y, dx, dy, per }); double J(double y) => y + dice.R(-.25, .25);
    switch (ORDER[k]) {
      case Kind.Row: for (int i = 0; i < 7; i++) { Hook(J(i % 2 == 0 ? 8 : 8.5)); x += s; } break;
      case Kind.Drum: for (int g = 0; g < 2; g++) { for (int i = 0; i < 3; i++) { Hook(J(i == 1 ? 8.6 : 8.1 + g * .8)); x += s; } L.pads.Add(new[] { x, 1.6, 5.4 - 2 * hard }); x += s; } Hook(9.5); x += s; Hook(8.5); x += s; break;
      case Kind.Wide: for (int i = 0; i < 7; i++) { Hook(J(i % 2 == 0 ? 8.7 : 9.4)); x += 7 + .5 * hard; } break;
      case Kind.Umbrellas: for (int i = 0; i < 7; i++) { Hook(J(i % 2 == 0 ? 8.6 : 9)); if (i is 1 or 3 or 5) L.bumpers.Add(new[] { x + 3.2, 3.6 + dice.R(0, .3), 1.0 }); x += 6.5; } break;
      case Kind.Roof: { Hook(8.4); x += 5.5; double a = x - 2; for (int i = 0; i < 5; i++) { Hook(9.6); x += 5.5; } L.blocks.Add(new[] { a, 10.6, x - 3.5, 12.6 }); Hook(9); x += 5.5; break; }
      case Kind.Stairs: { double[] ys = { 8.3, 9.6, 11, 12.4, 13, 11.8, 10.4, 9.2 }; foreach (var y in ys) { Hook(J(y)); x += 5.5; } break; }
      case Kind.Drift: for (int i = 0; i < 7; i++) { if (i % 3 == 0) Hook(8.6); else if (i % 3 == 1) Hook(8.9, 0, 1.6 + .6 * hard, dice.R(2.6, 3.2)); else Hook(8.9, 1.8, 0, dice.R(2.7, 3.2)); x += 6.4; } break;
      case Kind.Bounce: Hook(8.6); x += 6; for (int i = 0; i < 3; i++) { L.pads.Add(new[] { x, 1.6, 5.4 - .8 * hard }); x += i < 2 ? 6.5 : 5; } Hook(9.2); x += 6; Hook(8.6); x += s; break;
      case Kind.Maze: for (int i = 0; i < 6; i++) { Hook(i % 2 == 0 ? 9.4 : 10.8); if (i is 0 or 2 or 4) L.blocks.Add(new[] { x + 4.5, 0, x + 5.5, 3.9 + .8 * hard }); else if (i < 5) L.blocks.Add(new[] { x + 4.5, 12.2 - .6 * hard, x + 5.5, 24 }); x += 7; } break;
      case Kind.Pinball: { double[] ys = { 8.3, 11.6, 12, 11.6, 9 }; for (int i = 0; i < 5; i++) { Hook(ys[i]); L.bumpers.Add(new[] { x + 3.6, i % 2 == 0 ? 5 : 8.5, i % 2 == 0 ? 1 : .9 }); x += 5.7; } break; } }
    end = x - 4.5 + .8; gateAt.Add(end - .6); }
  void Before() { if (end - x < 45) Lay(); while (h0 < L.hooks.Count - 1 && L.hooks[h0][0] < x - 14) h0++; while (p0 < L.pads.Count && L.pads[p0][0] < x - 14) p0++; while (b0 < L.bumpers.Count && L.bumpers[b0][0] < x - 14) b0++; while (w0 < L.blocks.Count && L.blocks[w0][2] < x - 14) w0++; }
  /// <summary>A drum also gives a push forwards, so that nobody hops on the spot while the wave comes.</summary>
  void Drummed() => vx = Math.Max(vx, 6);
  /// <summary>An umbrella throws one up and on, out of the rope, never back: thrown back, one used to swing into it again until the wave was there.</summary>
  void Bumped() { vx = Math.Max(vx, 6); vy = Math.Max(vy, 11); if (hook >= 0) { hook = -1; Tell(Ev.Release); } }
  void Caught() { if (inFlight > 0) Tell(Ev.Landed, inFlight); inFlight = 0; }
  /// <summary>A whole turn in the air: 5, the second in the same flight 10, and so on.</summary>
  void Turned() { inFlight++; int p = 5 * Math.Min(5, inFlight); bonus += p; events.Add(new Event { e = Ev.Flip, i = inFlight, x = x, y = y, speed = p }); }
  void After() {
    farthest = Math.Max(farthest, x); if (y < 1.7 && vy < 0) { skimming = true; low = Math.Min(low, y); } else if (skimming && y > 2.2) { skimming = false; if (low < 1.7 && hook >= 0) { bonus += 10; Tell(Ev.Skim, 10); } low = 99; }
    while (gates < gateAt.Count && x >= gateAt[gates]) { gates++; stage = gates; if (gates % 3 == 0 && rescues < 1) rescues++; Tell(Ev.Gate, gates); }
    waveV = V0 + (V1 - V0) * Math.Min(1.35, t / OVER); wave = Math.Max(wave + waveV * DT, x - Math.Max(NEAR, GAP - (GAP - NEAR) * t / OVER));
    if (y - R <= 0) { if (rescues > 0) { rescues--; y = R + .02; vx = Math.Max(7, Math.Abs(vx) * .8); vy = 17; hook = -1; held = true; spin = -9; skimming = false; Tell(Ev.Saved); return; } over = fell = true; hook = -1; Tell(Ev.Fall); return; } if (wave >= x - .2) { over = true; hook = -1; Tell(Ev.Finish); } }
  // ------------------------------------------------------------------ a player who looks ahead

  /// <summary>How good it is to let go after so many steps: how far one gets with an ordinary next swing. Nothing of it is kept.</summary>
  public double Worth(int after) { var g = new Ghost(this); return g.Try(after); }
  sealed class Ghost { readonly SwingRules r; public Ghost(SwingRules o) { r = new SwingRules(o.L) { x = o.x, y = o.y, vx = o.vx, vy = o.vy, t = o.t, hook = o.hook, len = o.len, ang = o.ang, held = o.held, h0 = o.h0, p0 = o.p0, b0 = o.b0, w0 = o.w0 }; }
public double Try(int after) { double x0 = r.x; int n = 0; for (; n < after && !r.over; n++) r.Step(true); int first = r.swings; double lowest = 99; for (; n < 420 && !r.over; n++) { r.Step(r.Steady()); lowest = Math.Min(lowest, r.y); if (r.swings >= first + 4) break; } if (r.over) return -60 + (r.x - x0) * .5; return (r.x - x0) / (n + 1) * 60 + Math.Min(0, lowest - 1.5) * 4; } }
}
}
