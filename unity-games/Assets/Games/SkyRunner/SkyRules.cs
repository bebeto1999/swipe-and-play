using System; using System.Collections.Generic; using System.Linq;

namespace Sap
{
/// <summary>
/// Sky Runner's rules. The first version's (unity-games/tools/port-group11.ts): the runner runs by itself, a tap jumps, spikes hurt, coins count; the jump and the speed are its own numbers, ten in a hundred faster every ten seconds.
/// New: the way is built of short scenes whose stars show the jump, measured in time so that every one can be done at every speed (in the first version nobody could go on after 42 seconds); a second tap in the air jumps once more; gaps, high clouds, and things that hang so low that one must NOT jump; a whole scene's stars pay extra; two falls are forgiven.
/// </summary>
public sealed class SkyRules {
  public const double G = 18, POWER = 7.5, V0 = 5, PW = .32, PH = .40, REEL = 20; public static double AGAIN = 6.6, UP = 1.1, VMAX = 8.5, REST0 = .80, REST1 = .22, WIN0 = .30, WIN1 = .085, EARLY = .13, LATE = .09, HARD = 75; public static int LIVES = 3;
  public enum K { Spike, Hang, Star } public struct Thing { public K k; public double x, y, w, h; public int scene; public bool got; public int i; } public struct Gap { public double a, b; } public struct Cloud { public double a, b, y; } /** <summary>Where a tap is meant, for the preview and the simulated players: again is a second one in the air, no a place where one must not jump.</summary> */ public struct Cue { public double x; public bool again, no; } public readonly List<Cue> cues = new(); public enum Ev { Jump, Again, Land, Star, Scene, Hurt, Fall, Back, Reel, Over } public struct Event { public Ev e; public double x, y; public int n; } public readonly List<Event> events = new();
  public readonly List<Thing> things = new(); public readonly List<Gap> gaps = new(); public readonly List<Cloud> clouds = new(); readonly Dictionary<int, (int got, int all)> sets = new(); public double x, y = PH, vy, t, safe, hold, wish = -9, left = -9, made; public bool ground = true, over, second; public int score, stars, scenes, jumps, lives, scene, reel, row; uint seed; int last = -1;
  double N() { seed += 0x6D2B79F5; uint q = seed; q = (q ^ (q >> 15)) * (q | 1); q ^= q + (q ^ (q >> 7)) * (q | 61); return (q ^ (q >> 14)) / 4294967296.0; } int I(int n) => (int)(N() * n);
  public SkyRules(int seed) { this.seed = (uint)seed * 7919 + 13; lives = LIVES; x = 0; made = 7.4; Build(); } public static double Speed(double t) => Math.Min(VMAX, V0 * Math.Pow(UP, t / 10)); public double V => Speed(t); double When(double at) { double q = t, p = x; while (p < at) { p += Speed(q) * .05; q += .05; } return q; }
  // ---- the way
  void Star(double at, double y) { things.Add(new Thing { k = K.Star, x = at, y = y, w = .24, h = .24, scene = scene, i = things.Count }); var s = sets[scene]; sets[scene] = (0, s.all + 1); }
  /// <summary>Stars along a jump that begins at a.</summary>
  void Arc(double a, double v, int n, double from = 0) { for (int i = 0; i < n; i++) { double q = .14 + (.833 - .28) * i / (n - 1); Star(a + q * v, from + PH + POWER * q - G * q * q / 2 + .12); } }
  void Row(double a, double b, double v, double y) { int n = Math.Max(2, (int)Math.Round((b - a) / (.13 * v)) + 1); for (int i = 0; i < n; i++) Star(a + (b - a) * i / (n - 1), y); }
  /// <summary>Spikes so wide that a jump may begin this many seconds sooner or later. The jump itself begins at a.</summary>
  void Spikes(double a, double v, double win, double tall = .78) { double up = 2 * Math.Sqrt(2 * (POWER * POWER / (2 * G) - tall) / G), over = Math.Max(2 * PW + .5, (up - win) * v), w = over - 2 * PW, mid = a + .4167 * v; int n = Math.Max(1, (int)Math.Round(w / .62)); for (int i = 0; i < n; i++) things.Add(new Thing { k = K.Spike, x = mid + (i - (n - 1) / 2.0) * w / n, y = tall / 2, w = w / n / 2, h = tall / 2 * (i % 2 == 0 ? 1 : .86), scene = scene, i = i }); }
  void Tapped(double x, bool again = false, bool no = false) => cues.Add(new Cue { x = x, again = again, no = no });
  void Build() {
    while (made < x + 26) {
      double q = When(made), v = Speed(q), hard = Math.Min(1, q / HARD), win = WIN0 + (WIN1 - WIN0) * hard, a = made; sets[++scene] = (0, 0); int kind; if (scene <= 2) kind = 0; else { var can = new List<int> { 0, 1, 5 }; if (q > 9) can.Add(2); if (q > 14) { can.Add(3); can.Add(4); } if (q > 24) { can.Add(6); can.Add(7); } if (q > 36) { can.Add(8); can.Add(9); } if (hard > .5) can.Remove(5); do kind = can[I(can.Count)]; while (kind == last && can.Count > 1); } last = kind; double len;
      switch (kind) {
        case 0: Spikes(a, v, win); Arc(a, v, 5); Tapped(a); len = .95; break;
        case 1: { double b = a + (1.02 + .25 * (1 - hard)) * v; Spikes(a, v, win); Arc(a, v, 4); Spikes(b, v, win); Arc(b, v, 4); Tapped(a); Tapped(b); len = (b - a) / v + .95; break; }
        case 2: { double g = Math.Max(1.2, (.833 - win) * v - .25), m = a + .4167 * v; gaps.Add(new Gap { a = m - g / 2, b = m + g / 2 }); Arc(a, v, 5); Tapped(a); len = .95; break; }
        case 3: { things.Add(new Thing { k = K.Hang, x = a + .55 * v, y = 2.05, w = .42 * v / 2, h = .72, scene = scene }); Tapped(a + .3 * v, false, true); Row(a + .2 * v, a + .95 * v, v, PH + .08); len = 1.2; break; } // run under it
        case 4: { double p = 1.15, l = (1.1 + .3 * N()) * v, c = a + .52 * v; clouds.Add(new Cloud { a = c, b = c + l, y = p }); Tapped(a + .06 * v); int n = Math.Max(2, (int)(l / .75)); for (int i = 0; i < n; i++) things.Add(new Thing { k = K.Spike, x = c + .4 + (l - .8) * i / (n - 1), y = .33, w = .3, h = .33, scene = scene, i = i }); Row(c + .15 * v, c + l - .1 * v, v, p + PH + .08); len = .52 + l / v + .45; break; } // up onto the cloud
        case 5: Row(a, a + .9 * v, v, PH + .08); len = .95; break; // a breath
        case 6: { double b = a + .47 * v; Spikes(a + .12 * v, v, win + .1); Tapped(a + .08 * v); Tapped(b, true); for (int i = 0; i < 4; i++) { double s = .12 + i * .14; Star(b + s * v, 1.9 + PH + AGAIN * s - G * s * s / 2 - .25); } len = 1.35; break; } // the stars of a second jump
        case 7: { double g = .92 * v, m = a + .60 * v; Tapped(a + .02 * v); Tapped(a + .42 * v, true); gaps.Add(new Gap { a = m - g / 2, b = m + g / 2 }); for (int i = 0; i < 6; i++) { double s = .12 + i * .20, z = s < .42 ? PH + POWER * s - G * s * s / 2 : PH + 1.56 + AGAIN * (s - .42) - G * (s - .42) * (s - .42) / 2; Star(a + s * v, Math.Max(PH + .1, z)); } len = 1.45; break; } // too wide for one jump
        case 8: { Spikes(a, v, win); Arc(a, v, 4); Tapped(a); Tapped(a + 1.25 * v, false, true); things.Add(new Thing { k = K.Hang, x = a + 1.45 * v, y = 2.05, w = .32 * v / 2, h = .72, scene = scene }); Row(a + 1.2 * v, a + 1.72 * v, v, PH + .08); len = 1.95; break; }
        default: { double g = Math.Max(1.2, (.80 - win) * v - .25), m = a + .4167 * v; gaps.Add(new Gap { a = m - g / 2, b = m + g / 2 }); Arc(a, v, 4); double b = a + (1.05 + .15 * (1 - hard)) * v; Spikes(b, v, win); Arc(b, v, 4); Tapped(a); Tapped(b); len = (b - a) / v + .95; break; }
      }
      made = a + (len + REST0 + (REST1 - REST0) * hard) * v;
    }
  }
  // ---- the run
  /// <summary>A tap: a jump, a second one in the air, or a wish that comes true on landing.</summary>
  public bool Tap() { if (over || hold > 0) return false; if (ground || t - left < LATE && vy <= 0) { Jump(); return true; } if (!second) { second = true; vy = AGAIN; events.Add(new Event { e = Ev.Again, x = x, y = y }); jumps++; return true; } wish = t; return false; }
  void Jump() { vy = POWER; ground = false; second = false; left = -9; wish = -9; jumps++; events.Add(new Event { e = Ev.Jump, x = x, y = y }); }
  public double Floor(double at, double from) { double f = -99; bool hole = false; foreach (var g in gaps) if (at > g.a + .1 && at < g.b - .1) hole = true; if (!hole) f = 0; foreach (var c in clouds) if (at > c.a - PW && at < c.b + PW && from >= c.y - .30) f = Math.Max(f, c.y); return f; }
  public void Step(double dt) { for (int n = Math.Max(1, (int)Math.Ceiling(dt / .0125)), i = 0; i < n && !over; i++) One(dt / n); }
  void One(double dt) {
    t += dt; safe = Math.Max(0, safe - dt); if (hold > 0) { hold -= dt; double w = V * .55 * dt; x += w; y += (1.9 - y) * Math.Min(1, dt * 5); vy = 0; if (hold <= 0 && Floor(x, 9) < -1) hold = .05; if (hold <= 0) { events.Add(new Event { e = Ev.Back, x = x, y = y }); second = false; } Build(); return; }
    x += V * dt; double low = y - PH; if (!ground) { vy -= G * dt; y += vy * dt; } double f = Floor(x, low); if (ground) { if (f < low - .02) { ground = false; left = t; vy = 0; second = false; } } else if (vy <= 0 && y - PH <= f && low >= f - .30) { y = f + PH; vy = 0; ground = true; second = false; events.Add(new Event { e = Ev.Land, x = x, y = f }); if (t - wish < EARLY) Jump(); }
    if (y < -1.9) { Hurt(true); return; }
    for (int i = 0; i < things.Count; i++) { var o = things[i]; double dx = Math.Abs(o.x - x), dy = Math.Abs(o.y - y); if (o.k == K.Star) { if (!o.got && dx < .30 + PW && dy < .36 + PH) { o.got = true; things[i] = o; stars++; row++; score++; events.Add(new Event { e = Ev.Star, x = o.x, y = o.y, n = row }); var s = sets[o.scene]; s.got++; sets[o.scene] = s; if (s.got == s.all) { scenes++; score += 5; events.Add(new Event { e = Ev.Scene, x = o.x, y = o.y, n = 5 }); } } }
      else if (dx < o.w + PW && dy < o.h * .92 + PH - .04) { if (safe <= 0) { Hurt(false); return; } } }
    if (things.RemoveAll(o => o.k == K.Star && !o.got && o.x < x - 2.6) > 0) row = 0; things.RemoveAll(o => o.x < x - 5); cues.RemoveAll(o => o.x < x - 5); gaps.RemoveAll(o => o.b < x - 5); clouds.RemoveAll(o => o.b < x - 5); if ((int)(t / REEL) > reel) { reel = (int)(t / REEL); events.Add(new Event { e = Ev.Reel, n = reel }); } Build();
  }
  void Hurt(bool fell) { lives--; row = 0; events.Add(new Event { e = fell ? Ev.Fall : Ev.Hurt, x = x, y = y, n = lives }); if (lives <= 0) { over = true; events.Add(new Event { e = Ev.Over, x = x, y = y }); return; } safe = 2.1; if (fell) { hold = .7; vy = 0; ground = false; y = Math.Max(y, -1.2); } else if (ground) { vy = 4; ground = false; } }
}
}
