using System; using System.Collections.Generic; using System.Linq;

namespace Sap
{
/// <summary>
/// Snow Outpost's rules. The first version's (unity-games/tools/port-group11.ts): send people to the wood, the coal and the ice hole, keep the furnace burning, build it and the huts up before the great cold; its heats, limits, loads, hunger and frost are its own numbers.
/// New: a tap on a place sends somebody at once, also from another place, without a panel; what is fetched counts when it is brought home; every night is a storm and every storm is colder than the last, seven of them, instead of one cold front that everybody lived through with the same score;
/// a tap on the furnace feeds it for a burst of heat; somebody lost in the snow shows as a faint warm spot that must be fetched before it fades.
/// </summary>
public sealed class SnowRules {
  public const int WOOD = 0, COAL = 1, ICE = 2, FIRE = 3, HUT = 4, UPFIRE = 10, UP = 11, LOST = 20; public const double DAY = 24, DUSK = 14.5, STORM = 16.5, CALM = 23;
  public static double S1 = -30, SN = -12.5, DN = -2.5, BURNK = 1.3, LOADW = 3.2, LOADC = 2.1, LOADF = 2.4, EATS = 1.9, FROST = .9, LOSTEVERY = 5.5, LOSTFOR = 10, STOKE = 7, STOKES = 3, OUT = 12; public static int NIGHTS = 7, PEOPLE = 4, BEDS = 7;
  public static readonly double[] HEAT = { 0, 20, 32, 44, 56, 68 }, BURN = { 0, .34, .44, .54, .64, .74 }, MULT = { 1, 1.5, 2.1 }; public static readonly int[] CAP = { 4, 6, 8 }; public static readonly (int w, int c)[] FCOST = { (0, 0), (0, 0), (28, 0), (50, 14), (80, 22), (120, 32) }, JCOST = { (24, 0), (48, 10) };
  public static readonly double[][] AT = { new[] { -2.25, 3.05 }, new[] { 2.25, 3.05 }, new[] { -2.25, -2.75 }, new[] { 0.0, .25 }, new[] { 2.35, .55 }, new[] { -2.5, .30 }, new[] { 2.05, -2.65 }, new[] { -.05, -3.35 } }; public const int HUTS = 4;
  public static readonly double[][] SPOTS = { new[] { -3.0, 1.75 }, new[] { 0.0, 4.2 }, new[] { 3.0, 1.95 }, new[] { -3.05, -1.35 }, new[] { 1.0, -4.3 }, new[] { -1.5, -4.35 }, new[] { 2.7, -4.1 }, new[] { 0.1, 2.75 } };
  public sealed class Man { public int id, job = -1, phase, tint; public double hp = 100, k, wait, x, y, face; public bool load, led; /* phase: 0 on the way, 1 at work, 2 back with a load, 3 by the fire, 4 out to somebody lost, 5 back with them */ }
  public enum Ev { Sent, Full, Nobody, Load, Stoke, NoFuel, Built, Poor, Lost, Found, Faded, Home, Dusk, Storm, Calm, Dawn, Died, Out, Lit, Hungry, OnWood, Over, Thaw } public struct Event { public Ev e; public int i, n; public double x, y; } public readonly List<Event> events = new();
  public double t, outFor, temp, stoke, lostT, lostNext = 7, warm = 1; public double[] res = { 14, 16, 10 }; public readonly int[] bld = new int[3]; public int fire = 1, score, rescued, died, lost = -1, night, ids; public bool lit = true, over, won, storm, fed = true, onWood; public readonly bool[] huts = new bool[HUTS]; public readonly List<Man> folk = new(); Man finder; bool again; uint seed; int lastSpot = -1;
  double N() { seed += 0x6D2B79F5; uint q = seed; q = (q ^ (q >> 15)) * (q | 1); q ^= q + (q ^ (q >> 7)) * (q | 61); return (q ^ (q >> 14)) / 4294967296.0; }
  public SnowRules(int seed) { this.seed = (uint)seed * 7919 + 13; for (int i = 0; i < PEOPLE; i++) { var h = Home(i); Add(h.x, h.y); } temp = Camp(); }
  Man Add(double x, double y) { int i = ids++; var p = new Man { id = i, k = .85 + i * 37 % 31 / 100.0, phase = 3, x = x, y = y }; folk.Add(p); return p; }
  static (double x, double y) Home(int i) { double a = i * 2.39996 + .6, r = 1.30 + i % 3 * .20; return (AT[FIRE][0] + Math.Cos(a) * r, AT[FIRE][1] - .15 + Math.Sin(a) * r * .8); }
  void Say(Ev e, int i = 0, int n = 0, double x = 0, double y = 0) => events.Add(new Event { e = e, i = i, n = n, x = x, y = y });
  // ---- the cold
  public int Day => (int)(t / DAY) + 1; public double Hour => t % DAY; public double Dark { get { double h = Hour; return h < 1.2 && t > DAY ? 1 - h / 1.2 : h < DUSK - 1 ? 0 : Math.Min(1, (h - DUSK + 1) / 2.5); } } public double StormTemp(int n) => S1 + SN * (n - 1); public double DayTemp => -8 + DN * (Day - 1);
  public double Outside { get { double h = Hour; double s = h < DUSK ? 0 : h < STORM ? (h - DUSK) / (STORM - DUSK) * .35 : h < CALM ? Math.Min(1, .35 + (h - STORM) * .65) : 1 - (h - CALM); return DayTemp + (StormTemp(Day) - DayTemp) * s; } }
  public int Huts => huts.Count(h => h); public int Beds => BEDS + 3 * Huts; public double Heat => lit ? HEAT[fire] + stoke : 0; double Camp() => Outside + Heat + Huts * 1.5; public double Burn => BURN[fire] * BURNK * (storm ? 1.4 : 1); public int Workers(int j) => folk.Count(p => p.job == j); public int Idle => folk.Count(p => p.job < 0 && p.phase == 3);
  /// <summary>Will the camp stay out of the frost in the coming storm as it stands? The degrees that are missing, 0 for enough.</summary>
  public double Short => Math.Max(0, -10 - (StormTemp(Day) + HEAT[fire] + Huts * 1.5));
  /// <summary>Somebody is on the way to whoever is lost now, or has been told to go there next.</summary>
  public bool Coming => finder != null && (finder.phase == 4 || again);
  // ---- what a tap does
  Man Free(int not, double x, double y) { Man b = null; double bd = 1e9; foreach (var p in folk) if (p.job < 0 && p.phase == 3 && p.hp >= 50) { double d = Math.Abs(p.x - x) + Math.Abs(p.y - y); if (d < bd) { bd = d; b = p; } } if (b != null) return b; int from = -1, most = 1; for (int j = 0; j < 3; j++) if (j != not && Workers(j) > most) { most = Workers(j); from = j; } if (from < 0) for (int j = 0; j < 3; j++) if (j != not && Workers(j) > 0) from = j; if (from < 0) return null; foreach (var p in folk) if (p.job == from && p.phase < 4 && p.hp >= 50) { double d = (p.load ? 50 : 0) + Math.Abs(p.x - x) + Math.Abs(p.y - y); if (d < bd) { bd = d; b = p; } } return b; }
  public bool Tap(int what) {
    if (over) return false; if (what <= ICE) { var at = AT[what]; if (Workers(what) >= CAP[bld[what]]) { Say(Ev.Full, what, 0, at[0], at[1]); return false; } var p = Free(what, at[0], at[1]); if (p == null) { Say(Ev.Nobody, what, 0, at[0], at[1]); return false; } p.job = what; if (!p.load) p.phase = 0; else p.phase = 2; p.wait = 0; Say(Ev.Sent, what, p.id, p.x, p.y); return true; }
    if (what == FIRE) { if (stoke > STOKE * .8) return false; double c = STOKES; if (res[1] >= c) res[1] -= c; else if (res[0] >= c * 2) res[0] -= c * 2; else { Say(Ev.NoFuel); return false; } stoke = Math.Min(STOKE * 1.7, stoke + STOKE); outFor = 0; lit = true; Say(Ev.Stoke); return true; }
    if (what == LOST) { if (lost < 0 || Coming) return false; if (finder != null) { again = true; Say(Ev.Sent, LOST, finder.id, finder.x, finder.y); return true; } var s = SPOTS[lost]; finder = Free(-1, s[0], s[1]); if (finder == null) { Say(Ev.Nobody, 3, 0, s[0], s[1]); return false; } finder.phase = 4; Say(Ev.Sent, LOST, finder.id, finder.x, finder.y); return true; }
    var (w, k) = Cost(what); if (w < 0) return false; if (res[0] < w || res[1] < k) { Say(Ev.Poor, what, w); return false; } res[0] -= w; res[1] -= k; if (what == UPFIRE) fire++; else if (what >= UP) bld[what - UP]++; else huts[what - HUT] = true; score += 5; Say(Ev.Built, what, 5); return true;
  }
  /// <summary>What building this costs, or -1: nothing to build there.</summary>
  public (int w, int c) Cost(int what) => what == UPFIRE ? fire < 5 ? FCOST[fire + 1] : (-1, 0) : what >= UP && what < UP + 3 ? bld[what - UP] < 2 ? JCOST[bld[what - UP]] : (-1, 0) : what >= HUT && what < HUT + HUTS && !huts[what - HUT] ? (18 + 8 * Huts, 0) : (-1, 0); public bool CanPay(int what) { var (w, c) = Cost(what); return w >= 0 && res[0] >= w && res[1] >= c; }
  /// <summary>Whether its sign stands there now: it is paid for, and it is of use. One hut at a time, and a place only when it is full.</summary>
  public bool Sign(int what) => !over && CanPay(what) && (what == UPFIRE || what >= UP && Workers(what - UP) >= CAP[bld[what - UP]] || what >= HUT && what < HUT + HUTS && what == HUT + Huts);
  // ---- time
  public void Step(double dt) { for (int n = Math.Max(1, (int)Math.Ceiling(dt / .034)), i = 0; i < n && !over; i++) One(dt / n); }
  void One(double dt) {
    int day = Day; double h0 = Hour; t += dt; double h = Hour; if (h0 < DUSK - 1 && h >= DUSK - 1) Say(Ev.Dusk, Day); if (h0 < STORM && h >= STORM) { storm = true; Say(Ev.Storm, Day); } if (h0 < CALM && h >= CALM) { storm = false; Say(Ev.Calm, Day); }
    if (Day > day) { night = day; int p = 5 * folk.Count; score += p; Say(Ev.Dawn, day, p); if (day >= NIGHTS) { int q = 10 * folk.Count; score += q; won = over = true; Say(Ev.Thaw, day, q); Say(Ev.Over, 2); return; } }
    double need = Burn * dt; bool was = lit; if (res[1] >= need) { res[1] -= need; lit = true; onWood = false; } else if (res[0] >= need * 2) { res[0] -= need * 2; lit = true; if (!onWood) { onWood = true; Say(Ev.OnWood); } } else lit = stoke > 0; if (was && !lit) Say(Ev.Out); if (!was && lit) Say(Ev.Lit); outFor = lit ? 0 : outFor + dt; stoke = Math.Max(0, stoke - dt * STOKE / 5); temp += (Camp() - temp) * Math.Min(1, dt * 3);
    res[2] = Math.Max(0, res[2] - folk.Count * EATS / DAY * dt); bool f = res[2] > 0; if (fed && !f) Say(Ev.Hungry); fed = f; foreach (var p in folk) { if (temp < -10) p.hp -= (-10 - temp) * FROST * p.k * dt; else if (fed) p.hp = Math.Min(100, p.hp + 5 * dt); if (!fed) p.hp -= 1.3 * dt; }
    for (int i = folk.Count - 1; i >= 0; i--) if (folk[i].hp <= 0) { var p = folk[i]; folk.RemoveAt(i); died++; if (finder == p) { finder = null; again = false; if (p.phase == 4) lost = -1; } Say(Ev.Died, p.id, folk.Count, p.x, p.y); }
    Lost(dt); Walk(dt); double low = 100; foreach (var p in folk) low = Math.Min(low, p.hp); warm = low / 100; if (folk.Count == 0) { over = true; Say(Ev.Over, 0); } else if (outFor >= OUT) { over = true; Say(Ev.Over, 1); }
  }
  void Lost(double dt) {
    if (lost < 0) { if (Hour is > 1.5 and < 19 && folk.Count < Beds && (lostNext -= dt) <= 0) { int s; do s = (int)(N() * SPOTS.Length); while (s == lastSpot); lastSpot = lost = s; lostT = LOSTFOR; Say(Ev.Lost, s, 0, SPOTS[s][0], SPOTS[s][1]); } return; }
    if (finder == null && (lostT -= dt) <= 0) { Say(Ev.Faded, lost, 0, SPOTS[lost][0], SPOTS[lost][1]); lost = -1; lostNext = LOSTEVERY * (.7 + .6 * N()); }
  }
  void Walk(double dt) {
    for (int i = 0; i < folk.Count; i++) {
      var p = folk[i]; bool weak = p.hp < 50; if (weak && p.phase == 1) p.phase = 0; double v = (p.phase >= 4 ? 2.5 : 1.9) * (weak ? .6 : 1) * (fed ? 1 : .7), tx, ty; if (p.phase >= 4) { if (p.phase == 4) { tx = SPOTS[lost][0]; ty = SPOTS[lost][1]; } else (tx, ty) = (AT[FIRE][0], AT[FIRE][1] - 1.0); } else if (p.job < 0 || weak) (tx, ty) = Home(i); else if (p.phase == 2) { tx = AT[FIRE][0] + (p.job == 0 ? -.75 : p.job == 1 ? .75 : -.2); ty = AT[FIRE][1] + (p.job == 2 ? -.95 : .75); } else if (p.phase == 1) { tx = p.x; ty = p.y; } else { p.phase = 0; tx = AT[p.job][0] + (p.id * .37 % 1 - .5) * 1.3; ty = AT[p.job][1] + (p.job == 2 ? .15 : -.55) + (p.id * .53 % 1 - .5) * .7; }
      double dx = tx - p.x, dy = ty - p.y, d = Math.Sqrt(dx * dx + dy * dy); if (d > .04) { double s = Math.Min(d, v * dt); p.x += dx / d * s; p.y += dy / d * s; p.face = Math.Atan2(dx, dy); continue; }
      if (p.phase == 4) { p.phase = 5; rescued++; score += 5; Say(Ev.Found, p.id, 5, p.x, p.y); var q = Add(p.x + .25, p.y); q.phase = 3; q.led = true; q.hp = 60; lost = -1; } else if (p.phase == 5) { finder = null; lostNext = LOSTEVERY * (.7 + .6 * N()); p.phase = p.job < 0 ? 3 : p.load ? 2 : 0; foreach (var q in folk) q.led = false; Say(Ev.Home, p.id, 0, p.x, p.y); if (again) { again = false; if (lost >= 0) Tap(LOST); } }
      else if (p.job >= 0 && !weak) { if (p.phase == 0 || p.phase == 3) { p.phase = 1; p.wait = 1.5 + p.id % 3 * .25; } else if (p.phase == 1) { p.wait -= dt; if (p.wait <= 0) { p.phase = 2; p.load = true; } } else if (p.phase == 2) { p.phase = 0; if (p.load) { p.load = false; double n = (p.job == 0 ? LOADW : p.job == 1 ? LOADC : LOADF) * MULT[bld[p.job]]; res[p.job] += n; Say(Ev.Load, p.job, (int)Math.Round(n), p.x, p.y); } } } else if (p.job < 0) p.phase = 3;
    }
  }
  /// <summary>What somebody who knows the camp would tap now, or -1. For the preview and the simulated players.</summary>
  public int Plan() {
    if (lost >= 0 && finder == null && folk.Count < Beds) return LOST; if (storm && temp < -10 && stoke < 2 && res[1] >= STOKES + 1) return FIRE; if (Sign(UPFIRE)) return UPFIRE; double left = (DAY - Hour) / DAY; bool save = Short > 0 && fire < 5 && fire <= Day; for (int h = 0; h < HUTS; h++) if (Sign(HUT + h) && folk.Count + 2 >= Beds && !save) return HUT + h; for (int j = 0; j < 3; j++) if (Sign(UP + j) && !save && (j == 0 || res[0] > 40)) return UP + j;
    double trip = 6.2; int c = (int)Math.Ceiling((BURN[fire] * 1.25 + (fire < 5 ? FCOST[fire + 1].c / DAY / 1.6 : 0) + (res[1] < 10 ? .25 : 0)) / (LOADC * MULT[bld[1]] / trip)), f = (int)Math.Ceiling((folk.Count + 1) * EATS / DAY / (LOADF * MULT[bld[2]] / trip) + (res[2] < 5 ? 1 : 0)); if (res[1] > 45) c = Math.Min(c, 1); if (res[2] > 25) f = 0; c = Math.Min(c, CAP[bld[1]]); f = Math.Min(f, CAP[bld[2]]);
    if (Workers(1) < c && (Idle > 0 || Workers(0) > 0 && Workers(0) >= Workers(2))) return COAL; if (Workers(2) < f && (Idle > 0 || Workers(0) > 0 && Workers(0) >= Workers(1))) return ICE; if (Idle > 0) return Workers(0) < CAP[bld[0]] ? WOOD : Workers(1) < CAP[bld[1]] ? COAL : Workers(2) < CAP[bld[2]] ? ICE : -1; if (Workers(1) > c + 1 || Workers(2) > f + 1) if (Workers(0) < CAP[bld[0]]) return WOOD; return -1;
  }
}
}
