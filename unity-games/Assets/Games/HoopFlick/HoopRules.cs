using System; using System.Collections.Generic;

namespace Sap
{
/// <summary>
/// Hoop Flick's rules. They began as an exact port of the first version (24 rounds, 392,592 steps alike, unity-games/tools/port-group8.ts): the flick, the flight, rim, board, net, swish 3 and rim 2, three in a row set the ball on fire and count double. Changed on purpose:
/// one clock for the whole run instead of six rounds of 40 s: whoever fills a place's meter moves on at once and gets seconds, so good play goes on and weak play ends; every ball let go in the last SECONDS is a gold one and counts three times, and the run waits for it to land;
/// after two misses the ring helps a little more. No pictures and no sounds here: what happened is in `events`.
/// </summary>
public sealed class HoopRules {
  public enum Ev { Throw, Rim, Board, Floor, Score, Miss, Fire, Out, Move, Buzzer, Gold, Tick, Over }
  public struct Event { public Ev e; public double x, y, z, speed; public int id, pts, streak; public bool swish, bank, fire, gold; } public readonly List<Event> events = new();
  public const double START = 32, LAST = 5, TRAVEL = .9; public const int GOLD = 3;
  public const double DT = 1.0 / 240, G = 9.81, BallR = .12, RimY = 3.05, RimR = .25, Tube = .012, BoardGap = .4, BoardW = 1.8, BoardBottom = 2.9, BoardTop = 3.95, Elev = 63 * Math.PI / 180, RestX = 0, RestY = 1.15, RestZ = -.35; public const int MaxFlying = 3;
  /// <summary>A place of the ring: how far, how it sways, the points that fill its meter, the seconds one gets for that, how much a near miss is helped.</summary>
  public struct Place { public double z, ax, wx, ay, wy, gift, assist; public int target; public Place(double z, double ax, double wx, double ay, double wy, int target, double gift, double assist) { this.z = z; this.ax = ax; this.wx = wx; this.ay = ay; this.wy = wy; this.target = target; this.gift = gift; this.assist = assist; } }
  static readonly Place[] PLACES = { new(-4.6,0,0,0,0,12,9,.42), new(-5.8,0,0,0,0,16,9,.36), new(-5,.7,.9,0,0,20,9,.32), new(-5,1.05,1.5,0,0,24,9,.28), new(-5.2,.55,1.1,.35,1.7,28,9,.25), new(-5.4,1,1.25,.3,2.5,32,9,.22) };
  /// <summary>After the sixth it goes round again from the third on, a little quicker, with less time and a fuller meter.</summary>
  public static Place At(int n) { if (n < 6) return PLACES[n]; int lap = (n - 2) / 4; var p = PLACES[2 + (n - 2) % 4]; double q = 1 + .14 * lap; return new Place(p.z, Math.Min(1.1, p.ax * (1 + .05 * lap)), p.wx * q, p.ay, p.wy * q, 32 + 4 * (n - 5), Math.Max(4, 9 - (n - 5) * .8), Math.Max(.16, p.assist - .03 * lap)); }
  public sealed class Ball { public int id, rim; public double x, y, z, vx, vy, vz, life; public bool flying = true, touched, board, scored, missed, gold; public double spin; public int place; }
  public Place S; public int place, meter, cold; public double since = 99, phase; Place was; public double t, timeLeft = START, reload; public List<Ball> balls = new(); public int score, makes, shots, swishes, streak, best, next = 1; public bool fire, over;
  public HoopRules() { S = was = At(0); } void Tell(Event e) => events.Add(e); double lastTick = 99;
  /// <summary>The meter is full: the ring glides to its next place and the clock gets its seconds.</summary>
  void Next() { place++; meter = 0; was = S; S = At(place); since = 0; double add = Math.Min(S.gift, 45 - timeLeft); if (add > 0) timeLeft += add; Tell(new Event { e = Ev.Move, id = place, speed = Math.Max(0, add) }); }
  static double Clamp(double v, double a, double b) => Math.Max(a, Math.Min(b, v)); static double Hy(double a, double b, double c = 0) => Math.Sqrt(a * a + b * b + c * c);
  static (double x, double y, double z) Of(Place p, double at) => (p.ax * Math.Sin(p.wx * at), RimY + p.ay * Math.Sin(p.wy * at), p.z);
  /// <summary>Where the ring's middle is at a time, now or soon: it glides from one place to the next.</summary>
  public (double x, double y, double z) HoopAt(double at) { double k = Clamp((since + at - t) / TRAVEL, 0, 1); var b = Of(S, at); if (k >= 1) return b; k = k * k * (3 - 2 * k); var a = Of(was, at); return (a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k); }
  double Assist => S.assist * (1 + .35 * Math.Min(3, Math.Max(0, cold - 1)));
  public static (double v, double yaw, double T)? LaunchTo(double px, double py, double pz) { double dx = px - RestX, dz = pz - RestZ, D = Hy(dx, dz), dy = py - RestY, den = 2 * Math.Cos(Elev) * Math.Cos(Elev) * (D * Math.Tan(Elev) - dy); if (den <= 0) return null; double v = Math.Sqrt(G * D * D / den); return (v, Math.Atan2(dx, -dz), D / (v * Math.Cos(Elev))); }
  /// <summary>So many are in the air that none lies ready.</summary>
  public bool Full { get { int fl = 0; foreach (var q in balls) if (q.flying) fl++; return fl >= MaxFlying; } }
  public Ball Throw(double dx, double dy, double speed) {
    if (over || timeLeft <= 0 || reload > 0 || Full) return null; double l = Hy(dx, dy); if (l == 0) l = 1; if (-dy / l < .35) return null; double phi = Clamp(Math.Atan2(dx / l, -dy / l), -.7, .7), v = Clamp(6 + speed * 1.3, 6, 11.5), yaw = phi * .55;
    double vy = v * Math.Sin(Elev), vh = v * Math.Cos(Elev), disc = vy * vy - 2 * G * (RimY - RestY); if (disc >= 0) { double T = (vy + Math.Sqrt(disc)) / G, lx = RestX + Math.Sin(yaw) * vh * T, lz = RestZ - Math.Cos(yaw) * vh * T; var H = HoopAt(t + T); double miss = Hy(lx - H.x, lz - H.z); if (miss < Assist) { double k = .7 * (1 - miss / Assist) + .3; if (LaunchTo(lx + (H.x - lx) * k, H.y, lz + (H.z - lz) * k) is { } f) { v = f.v; yaw = f.yaw; } } }
    vh = v * Math.Cos(Elev); var b = new Ball { id = next++, x = RestX, y = RestY, z = RestZ, vx = Math.Sin(yaw) * vh, vy = v * Math.Sin(Elev), vz = -Math.Cos(yaw) * vh }; b.spin = v * 3; b.place = place; if (timeLeft <= LAST) { b.gold = true; } balls.Add(b); shots++; reload = .35; Tell(new Event { e = Ev.Throw, id = b.id, speed = v, gold = b.gold }); return b; }
  void StepBall(Ball b) {
    var H = HoopAt(t); b.vy -= G * DT; double py = b.y; b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT; b.life += DT; double bz = H.z - BoardGap, top = BoardTop + (H.y - RimY), bottom = BoardBottom + (H.y - RimY);
    if (b.vz < 0 && b.z - BallR < bz && b.z > bz - .25 && Math.Abs(b.x - H.x) < BoardW / 2 + BallR * .5 && b.y > bottom - BallR * .5 && b.y < top + BallR * .5) { b.z = bz + BallR; double sp = -b.vz; b.vz = sp * .62; b.vx *= .85; b.vy *= .85; b.touched = b.board = true; Tell(new Event { e = Ev.Board, id = b.id, speed = sp, x = b.x, y = b.y, z = b.z }); }
    double hx = b.x - H.x, hz = b.z - H.z, hl = Hy(hx, hz); if (hl < 1e-6) { hx = 1; hz = 0; } else { hx /= hl; hz /= hl; } double qx = H.x + hx * RimR, qy = H.y, qz = H.z + hz * RimR, ex = b.x - qx, ey = b.y - qy, ez = b.z - qz, dl = Hy(ex, ey, ez);
    if (dl < BallR + Tube && dl > 1e-6) { double nx = ex / dl, ny = ey / dl, nz = ez / dl; b.x = qx + nx * (BallR + Tube); b.y = qy + ny * (BallR + Tube); b.z = qz + nz * (BallR + Tube); double vn = b.vx * nx + b.vy * ny + b.vz * nz; if (vn < 0) { b.vx -= 1.55 * vn * nx; b.vy -= 1.55 * vn * ny; b.vz -= 1.55 * vn * nz; b.vx *= .9; b.vy *= .9; b.vz *= .9; b.touched = true; b.rim++; if (-vn > .4) Tell(new Event { e = Ev.Rim, id = b.id, speed = -vn, x = b.x, y = b.y, z = b.z }); } }
    bool inside = Hy(b.x - H.x, b.z - H.z) < RimR - .02; if (!b.scored && py >= H.y && b.y < H.y && b.vy < 0 && inside) { b.scored = true; streak++; makes++; cold = 0; if (!b.touched) swishes++; bool lit = fire; int p = (b.touched ? 2 : 3) * (fire ? 2 : 1) * (b.gold ? GOLD : 1); score += p; if (!fire && streak >= 3) { fire = true; Tell(new Event { e = Ev.Fire }); } best = Math.Max(best, streak); Tell(new Event { e = Ev.Score, id = b.id, pts = p, streak = streak, swish = !b.touched, bank = b.board && b.rim == 0, fire = lit, gold = b.gold, x = b.x, y = b.y, z = b.z }); if (timeLeft > 0) { meter += p; if (meter >= S.target) Next(); } }
    if (b.scored && b.y < H.y && b.y > H.y - .45) { b.vx *= .985; b.vy *= .985; b.vz *= .985; b.vx += (H.x - b.x) * .8; b.vz += (H.z - b.z) * .8; }
    if (b.y - BallR < 0) { b.y = BallR; if (b.vy < 0) { if (b.vy < -1) Tell(new Event { e = Ev.Floor, id = b.id, speed = -b.vy, x = b.x, z = b.z }); b.vy = -b.vy * .62; b.vx *= .8; b.vz *= .8; if (b.flying && !b.scored) Miss(b); b.flying = false; } }
    if (b.flying && !b.scored && (b.life > 4 || b.z < H.z - 3)) { Miss(b); b.flying = false; } if (b.scored && b.y < H.y - .6) b.flying = false; }
  /// <summary>A miss ends the row and the fire; not that of a ball thrown at the last place, from under which the ring has gone.</summary>
  void Miss(Ball b) { if (b.missed) return; b.missed = true; if (b.place != place) return; streak = 0; cold++; Tell(new Event { e = Ev.Miss, id = b.id, x = b.x, y = b.y, z = b.z }); if (fire) { fire = false; Tell(new Event { e = Ev.Out }); } }
  public void Step() { if (over) return; t += DT; since += DT; reload = Math.Max(0, reload - DT); if (timeLeft > 0) { double b4 = timeLeft; timeLeft = Math.Max(0, timeLeft - DT); if (timeLeft == 0) Tell(new Event { e = Ev.Buzzer }); else if (b4 > LAST && timeLeft <= LAST) Tell(new Event { e = Ev.Gold }); else if (timeLeft < LAST && Math.Ceiling(timeLeft) != Math.Ceiling(b4)) Tell(new Event { e = Ev.Tick, pts = (int)Math.Ceiling(timeLeft) }); } foreach (var b in balls) if (b.flying || b.life < 6) { StepBall(b); if (!b.flying) b.life += DT; } balls.RemoveAll(b => b.life >= 6); if (timeLeft == 0 && !balls.Exists(b => b.flying)) { over = true; Tell(new Event { e = Ev.Over }); } }
  /// <summary>The flick a steady hand would make now; err: how much too strong.</summary>
  public (double dx, double dy, double speed)? Flick(double err) { var P = HoopAt(t); (double v, double yaw, double T) L = default; for (int i = 0; i < 4; i++) { if (LaunchTo(P.x, P.y, P.z) is not { } l) return null; L = l; P = HoopAt(t + l.T); } double phi = L.yaw / .55; return (Math.Sin(phi), -Math.Cos(phi), (L.v * (1 + err) - 6) / 1.3); }
}
}
