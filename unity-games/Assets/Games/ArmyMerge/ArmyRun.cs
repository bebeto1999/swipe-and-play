using System; using System.Collections.Generic; using System.Linq;

namespace Sap
{
/// <summary>
/// What is new since the first version: battle follows battle until one is lost. A clock runs between them; when it is out the horn blows by itself. The fighters leave their tiles, so one goes on buying and merging while they fight, and the horn sends the reserves after them;
/// every beaten foe pays at once; after a battle won one of the beaten changes sides. The units, prices, the enemy's growth and the fighting are the first version's.
/// </summary>
public sealed partial class ArmyRules {
  public bool open; public double clock, wait, pace = 1.3; public const double PLAN = 10, SHORT = 6.5, FIRST = 16, REST = 1.5; Dice luck; uint salt; public int bestTier = 1, wins; double purse; public Unit joined; public double age;
  /// <summary>A run: two recruits stand ready as twins, so that the first thing one sees is a merge.</summary>
  public static ArmyRules Open(uint seed) { var r = new ArmyRules(seed + 1) { open = true, luck = new Dice(seed * 31 + 5), salt = seed * 7919 }; r.coins = 30; r.Setup(1); r.L = Build(1, r.salt); r.Add(6, Kind.Soldier, 1); r.Add(8, Kind.Soldier, 1); r.clock = FIRST; return r; }
  public int Reserves { get { int n = 0; foreach (var u in grid) if (u != null) n++; return n; } } /// <summary>Whoever is away from the tiles, the fallen too: they all come back after a victory.</summary>
  public int Fighting { get { int n = 0; if (phase != Phase.Plan) foreach (var u in army) if (u.mine) n++; return n; } } public int Mine => Reserves + Fighting;
  /// <summary>One moment of a run, in seconds of the real clock.</summary>
  public void Tick(double dt) {
    age += dt; if (phase == Phase.Plan) { double b = clock; clock -= dt; if (clock < 3 && Math.Ceiling(clock) != Math.Ceiling(b) && clock > 0) Tell(Ev.Tick, n: (int)Math.Ceiling(clock)); if (clock <= 0) { if (Reserves == 0) { After(false); return; } Horn(); } }
    else if (phase == Phase.Fight) Step(dt * pace); else if (won && (wait -= dt) <= 0) NextBattle(); }
  /// <summary>The horn: the fight begins, or the reserves go after the others.</summary>
  public bool Horn() { if (phase == Phase.Plan) { for (int i = 0; i < TILES; i++) if (grid[i] != null) grid[i].home = i; if (!Fight()) return false; Array.Clear(grid, 0, TILES); Tell(Ev.Horn); return true; } return phase == Phase.Fight && March(); }
  bool March() { int n = 0; for (int i = 0; i < TILES; i++) if (grid[i] is { } u) { u.home = i; u.cd = .1 + luck.F() * .3; army.Insert(army.FindLastIndex(q => q.mine) + 1, u); grid[i] = null; n++; } if (n == 0) return false; Tell(Ev.March, n: n); return true; }
  /// <summary>Half of the old reward comes foe by foe, by strength, the other half with the victory.</summary>
  void Pay(Unit v) { purse += L.reward * .6 * v.pow / Math.Max(1, FoePower); int n = (int)purse; purse -= n; coins += n; if (n > 0) Tell(Ev.Coins, v, n: n, x: v.x, z: v.z); }
  void After(bool w) {
    phase = Phase.Over; won = w; arrows.Clear(); if (!w) { Tell(Ev.Lost); return; } wins++; score += 100 + 10 * Math.Max(0, (int)Math.Ceiling(12 - bt / pace)); lastReward = (int)Round(L.reward * .5); coins += lastReward; wait = REST; joined = null; var beaten = foes.Where(f => f.kind != Kind.Giant).ToList(); if (beaten.Count > 0) joined = beaten[(int)(luck.F() * beaten.Count)]; Tell(Ev.Won, joined, n: lastReward); }
  /// <summary>The enemy also grows with the time, not only with the battles: without this a steady merger never lost, and now whoever merges and blows the horn quickly gets further.</summary>
  public static double GROW = 1.14; public static int CALM = 25; static double Grown(double t) => Math.Pow(GROW, Math.Max(0, t - CALM) / 10);
  /// <summary>Everybody back to their tiles, the fallen too, and the next army stands opposite.</summary>
  void NextBattle() {
    var back = army.Where(u => u.mine).ToList(); foreach (var u in back) { int i = u.home >= 0 && grid[u.home] == null ? u.home : Array.FindIndex(grid, q => q == null); if (i >= 0) grid[i] = u; } bool room = Array.Exists(grid, q => q == null); if (joined != null && room) { int i = -1; foreach (int q in joined.kind == Kind.Archer ? BACK : FRONT) if (grid[q] == null) { i = q; break; } Add(i, joined.kind, joined.tier); }
    int at = joined != null && room ? Array.FindLastIndex(grid, q => q != null) : -1; var who = joined; joined = null; army.Clear(); int next = level + 1; Setup(next); L = Build(next, salt, Grown(age)); foes.Clear(); foreach (var e in L.units) { var (x, z) = Tile(false, e.i); foes.Add(Make(false, e.t, e.tier, x, z)); } if (L.giantAt >= 0) { var (x, z) = Tile(false, L.giantAt); foes.Add(Make(false, Kind.Giant, 1, x, z - .4, L)); } clock = Math.Max(SHORT, PLAN - .3 * (next - 2)); Tell(Ev.Next, n: next); if (at >= 0 && who != null) Tell(Ev.Joins, who); foreach (var u in grid) if (u != null) bestTier = Math.Max(bestTier, u.tier); }
}
}
