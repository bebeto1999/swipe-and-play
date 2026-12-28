using System; using System.Collections.Generic;

namespace Sap
{
/// <summary>Swing Hook's rules, a port of the first version's (unity-games/tools/port-group9.ts). Metres, y up, the sea at 0. No pictures and no sounds here: what happened is in `events`.</summary>
public sealed partial class SwingRules {
  public enum Ev { Hook, Release, Pad, Bump, Wall, Flip, Fall, Finish, Gate, Saved, Skim, Landed }
  public struct Event { public Ev e; public int i; public double x, y, vx, vy, speed; } public readonly List<Event> events = new();
  public const double DT = 1.0 / 60, G = 20, RANGE = 10, MIN_ROPE = 1.5, PUMP = 4.5, VMAX = 24, DRAG = .05, R = .38, PAD_V = 15.5, BUMP_V = 12, WALL_BOUNCE = .45, TIME_LIMIT = 90;
  /// <summary>Hooks: x, y, and for a drifting one how far it goes in x and y and its period. Pads: x, top, width. Bumpers: x, y, radius. Blocks: x0, y0, x1, y1.</summary>
  public sealed class Way { public double sx, sy, lx, ly, finish; public readonly List<double[]> hooks = new(), pads = new(), bumpers = new(), blocks = new(); }
  public Way L; public double t, x, y, vx, vy, len, ang, spin, turned; public int n, hook = -1, flips, swings; public bool held, over, won, fell;
  public SwingRules(Way w) { L = w; x = w.sx; y = w.sy; vx = w.lx; vy = w.ly; }
  static double Hy(double a, double b) => Math.Sqrt(a * a + b * b);
  public static (double x, double y) HookAt(double[] h, double t) { if (h[4] == 0) return (h[0], h[1]); double k = Math.Sin(2 * Math.PI * t / h[4]); return (h[0] + h[2] * k, h[1] + h[3] * k); }
  /// <summary>The hook a press would catch now: the nearest one above, and not behind, within reach; or -1.</summary>
  public int Pick() { int best = -1; double bd = RANGE; for (int i = h0; i < L.hooks.Count; i++) { var p = HookAt(L.hooks[i], t); if (p.y < y + .3 || p.x < x - 1) continue; double d = Hy(p.x - x, p.y - y); if (d <= bd) { bd = d; best = i; } } return best; }
  void Tell(Ev e, int i = 0, double speed = 0) => events.Add(new Event { e = e, i = i, x = x, y = y, vx = vx, vy = vy, speed = speed });
  /// <summary>One step of DT. hold: the finger is down.</summary>
  public void Step(bool hold) {
    if (over) return; t += DT; n++; if (endless) Before();
    if (hold && hook < 0 && !held) { int i = Pick(); if (i >= 0) { var p = HookAt(L.hooks[i], t); hook = i; held = true; len = Math.Max(MIN_ROPE, Hy(p.x - x, p.y - y)); swings++; Tell(Ev.Hook, i); if (endless) Caught(); } }
    if (!hold) { if (hook >= 0) { var p = HookAt(L.hooks[hook], t); double nx = (x - p.x) / len, ny = (y - p.y) / len, tang = vx * -ny + vy * nx; spin = Math.Max(-20, Math.Min(20, -tang / Math.Max(1.5, len) * 5.5)); hook = -1; Tell(Ev.Release); } held = false; }
    vy -= G * DT; double k = Math.Max(0, 1 - DRAG * DT); vx *= k; vy *= k;
    if (hook >= 0) { var p = HookAt(L.hooks[hook], t); double dx = x - p.x, dy = y - p.y, d = Hy(dx, dy); if (d == 0) d = 1; if (dy < 0) { double tx = -dy / d, ty = dx / d; if (tx < 0) { tx = -tx; ty = -ty; } vx += tx * PUMP * DT; vy += ty * PUMP * DT; } }
    double sp = Hy(vx, vy); if (sp > VMAX) { vx *= VMAX / sp; vy *= VMAX / sp; } double py = y; x += vx * DT; y += vy * DT; if (hook >= 0) Rope();
    for (int i = p0; i < L.pads.Count; i++) { var pd = L.pads[i]; double top = pd[1] + R; if (vy < 0 && py >= top - .05 && y < top && Math.Abs(x - pd[0]) <= pd[2] / 2 + R * .5) { y = top; vy = Math.Max(PAD_V, -vy * .85); spin += vx > 0 ? -4 : 4; if (endless) Drummed(); Tell(Ev.Pad, i); } }
    for (int i = b0; i < L.bumpers.Count; i++) { var b = L.bumpers[i]; double dx = x - b[0], dy = y - b[1], d = Hy(dx, dy), r = b[2] + R; if (d < r && d > 1e-6) { double nx = dx / d, ny = dy / d; x = b[0] + nx * r; y = b[1] + ny * r; double vn = vx * nx + vy * ny; if (vn < 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; } double s2 = Hy(vx, vy); if (s2 < BUMP_V) { bool a = vx * nx + vy * ny > 0; vx = a ? vx * BUMP_V / s2 : nx * BUMP_V; vy = a ? vy * BUMP_V / s2 : ny * BUMP_V; } spin += (nx * vy - ny * vx) * .4; if (endless) Bumped(); Tell(Ev.Bump, i); if (hook >= 0) Rope(); } }
    for (int q = w0; q < L.blocks.Count; q++) { var w = L.blocks[q]; double cx = Math.Max(w[0], Math.Min(w[2], x)), cy = Math.Max(w[1], Math.Min(w[3], y)), dx = x - cx, dy = y - cy, d = Hy(dx, dy); if (d >= R) continue;
      if (d < 1e-6) { double a = x - w[0], m = a; dx = -1; dy = 0; if (w[2] - x < m) { m = w[2] - x; dx = 1; dy = 0; } if (y - w[1] < m) { m = y - w[1]; dx = 0; dy = -1; } if (w[3] - y < m) { dx = 0; dy = 1; } if (dx != 0) x = dx < 0 ? w[0] - R : w[2] + R; if (dy != 0) y = dy < 0 ? w[1] - R : w[3] + R; }
      else { dx /= d; dy /= d; x = cx + dx * R; y = cy + dy * R; }
      double vn = vx * dx + vy * dy; if (vn < 0) { vx -= (1 + WALL_BOUNCE) * vn * dx; vy -= (1 + WALL_BOUNCE) * vn * dy; vx *= .92; vy *= .92; if (-vn > 2) Tell(Ev.Wall, 0, -vn); spin += dx != 0 ? -vy * .3 * dx : vx * .3 * dy; } if (hook >= 0) Rope(); }
    if (hook >= 0) { var p = HookAt(L.hooks[hook], t); double da = Math.Atan2(-(p.x - x), p.y - y) - ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; ang += da * Math.Min(1, DT * 12); turned = 0; }
    else { spin *= 1 - DT * .25; double dA = spin * DT; ang += dA; turned += dA; if (Math.Abs(turned) >= 2 * Math.PI) { turned -= Math.Sign(turned) * 2 * Math.PI; flips++; if (endless) Turned(); else Tell(Ev.Flip, flips); } }
    if (endless) { After(); return; }
    if (y - R <= 0) { over = fell = true; hook = -1; Tell(Ev.Fall); return; } if (x >= L.finish) { over = won = true; hook = -1; Tell(Ev.Finish); return; } if (t >= TIME_LIMIT) { over = true; hook = -1; } }
  /// <summary>The rope is a pendulum: taut at its length, slack when closer.</summary>
  void Rope() { var p = HookAt(L.hooks[hook], t); double dx = x - p.x, dy = y - p.y, d = Hy(dx, dy); if (d <= len || d < 1e-9) return; double nx = dx / d, ny = dy / d; x = p.x + nx * len; y = p.y + ny * len; double o = vx * nx + vy * ny; if (o > 0) { vx -= o * nx; vy -= o * ny; } }
  /// <summary>What the first version's steady player does now.</summary>
  public bool Steady() { if (hook >= 0) { var p = HookAt(L.hooks[hook], t); return !(vx > 0 && vy > 1 && x - p.x > len * .5); } int i = Pick(); if (i < 0) return false; var q = HookAt(L.hooks[i], t); return vy < 2 && q.x > x + .5 && Hy(q.x - x, q.y - y) < 7.5; }
}
}
