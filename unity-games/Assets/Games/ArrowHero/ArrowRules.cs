using System;
using System.Collections.Generic;

namespace Sap
{
    /// <summary>
    /// Arrow Hero's rules, word for word those of the old game (ARROW_CORE in packages/mminer/src/examples/action/arrowhero.ts), in doubles as there: `check=Port` plays both side by side.
    /// Nothing here is new and nothing here may be changed for the look. The room is x -HW..HW, z TOP..BOTTOM on the ground; the gate is in the top wall (-z).
    /// </summary>
    public sealed class ArrowRules
    {
        public const double HW = 3.8, TOP = -8.4, BOTTOM = 4.0, DOOR = 1.0, STARTZ = 2.8, HR = .36, HSPEED = 4.4, HP = 100, FIRE = .6, ASPEED = 15, AR = .16, INV = .8; public const int ROOMS = 10, FEEDROOMS = 5;
        public enum Kind { Slime, Mage, Blob, Blobling, Bat, Golem, King } public enum Skill { Multishot, Ricochet, Piercing, Fire, Speed, Heal, Power, Vitality }
        public enum Mode { Walk, Aim, Charge, Cast, Ring } public enum State { Enter, Fight, Cleared, Pick, Door }
        public enum Ev { Room, Boss, Shoot, Hit, Burn, Kill, Tell, Cast, Slam, Summon, Bounce, Thunk, Hurt, Cleared, Pick, Skill, Dead, Won }

        public struct Event { public Ev e; public int id, n; public Kind kind; public double x, z, d; public bool big; }
        public sealed class Box { public double x, z, hx, hz; public bool low; }
        public sealed class Foe { public int id, step, burst; public Kind kind; public double x, z, r, hp, maxHp, speed, touch, modeT, dx, dz = 1, t, burn, burnDmg, burnT, gx, gz, face, avoid, avoidDir, avoidEnd; public bool fly, boss; public Mode mode; }
        public sealed class Arrow { public int id, pierce, bounce, fire; public double x, z, vx, vz, dmg, life = 1.6; public bool turned; public readonly List<int> hit = new(); }
        public sealed class Orb { public int id; public double x, z, vx, vz, life = 4; }
        public sealed class Hero { public double x, z = STARTZ, hp = HP, maxHp = HP, face = 180, inv, cd = .5; public bool moving; public Foe target; }
        public readonly struct Chapter { public readonly string name; public readonly int seed; public readonly double hpK, dmgK, speedK, arrow; public readonly Kind[] mix; public Chapter(string n, int s, double h, double d, double v, double a, params Kind[] m) { name = n; seed = s; hpK = h; dmgK = d; speedK = v; arrow = a; mix = m; } }

        public static readonly Chapter[] Chapters = {
            new("Mossy Glade", 11, 1, 1, 1, 10, Kind.Slime, Kind.Slime, Kind.Mage, Kind.Blob), new("Ember Crypt", 23, 1.5, 1.2, 1.06, 12.5, Kind.Slime, Kind.Mage, Kind.Blob, Kind.Bat, Kind.Mage), new("Frost Keep", 37, 2, 1.4, 1.12, 15, Kind.Slime, Kind.Mage, Kind.Blob, Kind.Bat, Kind.Bat, Kind.Mage) };
        /// <summary>x, z, half x, half z, 1 for a pool (walkers stop, arrows and bats pass).</summary>
        static readonly double[][][] Layouts = {
            new double[0][], new[] { new[] { -2.0, -4.2, .45, .45, 0 }, new[] { 2.0, -4.2, .45, .45, 0 } }, new[] { new[] { 0, -4.4, 1.5, .35, 0 } },
            new[] { new[] { -2.1, -6.2, .4, .4, 0 }, new[] { 2.1, -6.2, .4, .4, 0 }, new[] { -2.1, -1.6, .4, .4, 0 }, new[] { 2.1, -1.6, .4, .4, 0 } }, new[] { new[] { -2.0, -5.8, 1.4, .33, 0 }, new[] { 2.0, -2.4, 1.4, .33, 0 } },
            new[] { new[] { -2.2, -6.6, .45, .45, 0 }, new[] { 0, -4.2, .45, .45, 0 }, new[] { 2.2, -1.8, .45, .45, 0 } }, new[] { new[] { -2.4, -4.2, .9, 1.3, 1 }, new[] { 2.4, -4.2, .9, 1.3, 1 } },
            new[] { new[] { 0, -4.2, .55, .55, 0 }, new[] { -2.6, -7.0, .5, .5, 0 }, new[] { 2.6, -7.0, .5, .5, 0 } }, new[] { new[] { 0, -5.0, 2.2, .6, 1 }, new[] { -2.9, -1.6, .45, .45, 0 }, new[] { 2.9, -1.6, .45, .45, 0 } } };
        static readonly (double hp, double r, double speed, double touch)[] Kinds = { (26, .42, 1.3, 12), (22, .4, 1.7, 8), (42, .56, 1.0, 10), (12, .32, 2.2, 6), (16, .34, 2.5, 8), (360, 1.05, .9, 18), (600, 1.1, 1.1, 20) };
        public static readonly int[] Max = { 2, 2, 1, 2, 3, 99, 99, 99 };
        public static readonly string[] Names = { "Multishot", "Ricochet", "Piercing", "Fire arrows", "Quick draw", "Heal", "Sharp tips", "Big heart" }, Abouts = { "+1 arrow side by side", "arrows bounce on", "arrows fly through", "enemies burn", "shoot 25% faster", "+35 HP", "+25% damage", "+20 max HP" };

        public readonly int ci; public readonly Chapter C; public int room, rooms = ROOMS, kills, shots, layout; public State state; public double stateT, t, hurtTotal; public bool over, won, doorOpen; public Foe boss; public Skill[] choices; int nextId = 1; readonly Lcg rand;
        public readonly Hero hero = new(); public readonly int[] skills = new int[8]; public readonly List<Foe> foes = new(); public readonly List<Arrow> arrows = new(); public readonly List<Orb> orbs = new(); public List<Box> boxes = new(); public readonly List<Event> events = new();
        readonly List<Foe> foes2 = new(); readonly List<Arrow> arrows2 = new(); readonly List<Orb> orbs2 = new();

        public sealed class Lcg { uint s; public Lcg(int seed) { s = (uint)seed; if (s == 0) s = 1; } public double F() { unchecked { s = s * 1664525u + 1013904223u; } return s / 4294967296.0; } }
        static double Clamp(double v, double a, double b) => v < a ? a : v > b ? b : v; static double Hyp(double x, double y) => Math.Sqrt(x * x + y * y); static double Round(double x) => Math.Floor(x + .5);
        public static double Yaw(double dx, double dz) => Math.Atan2(dx, dz) * 180 / Math.PI;

        // ------------------------------------------------------------------ boxes and lines
        static bool PushOut(ref double ox, ref double oz, double r, Box b)
        {
            double cx = Clamp(ox, b.x - b.hx, b.x + b.hx), cz = Clamp(oz, b.z - b.hz, b.z + b.hz), dx = ox - cx, dz = oz - cz, d2 = dx * dx + dz * dz; if (d2 >= r * r) return false;
            if (d2 > 1e-9) { double d = Math.Sqrt(d2), k = (r - d) / d; ox += dx * k; oz += dz * k; return true; }
            double l = ox - (b.x - b.hx), rr = b.x + b.hx - ox, t = oz - (b.z - b.hz), bt = b.z + b.hz - oz, m = Math.Min(Math.Min(l, rr), Math.Min(t, bt)); if (m == l) ox = b.x - b.hx - r; else if (m == rr) ox = b.x + b.hx + r; else if (m == t) oz = b.z - b.hz - r; else oz = b.z + b.hz + r; return true;
        }
        static double SegBox(double x0, double z0, double x1, double z1, Box b, double pad)
        {
            double t0 = 0, t1 = 1, dx = x1 - x0, dz = z1 - z0; for (int i = 0; i < 4; i++)
            {
                double p = i == 0 ? -dx : i == 1 ? dx : i == 2 ? -dz : dz, q = i == 0 ? x0 - (b.x - b.hx - pad) : i == 1 ? b.x + b.hx + pad - x0 : i == 2 ? z0 - (b.z - b.hz - pad) : b.z + b.hz + pad - z0;
                if (Math.Abs(p) < 1e-12) { if (q < 0) return -1; continue; } double t = q / p; if (p < 0) { if (t > t1) return -1; if (t > t0) t0 = t; } else { if (t < t0) return -1; if (t < t1) t1 = t; }
            }
            return t0;
        }
        public bool Clear(double x0, double z0, double x1, double z1, double pad) { foreach (var b in boxes) if (!b.low && SegBox(x0, z0, x1, z1, b, pad) >= 0) return false; return true; }
        static double SegDist(double px, double pz, double x0, double z0, double x1, double z1) { double dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz, t = l2 > 0 ? Clamp(((px - x0) * dx + (pz - z0) * dz) / l2, 0, 1) : 0; return Hyp(px - (x0 + dx * t), pz - (z0 + dz * t)); }

        // ------------------------------------------------------------------ rooms
        public ArrowRules(int ci) { this.ci = ci; C = Chapters[ci]; rand = new Lcg(C.seed + 999); EnterRoom(1); }
        void Say(Ev e, double x = 0, double z = 0, double d = 0, int id = 0, int n = 0, Kind kind = 0, bool big = false) => events.Add(new Event { e = e, x = x, z = z, d = d, id = id, n = n, kind = kind, big = big });
        void EnterRoom(int n)
        {
            arrows.Clear(); orbs.Clear(); foes.Clear(); room = n; boss = null; var R = new Lcg(C.seed * 100 + n * 7 + 1); bool isBoss = n % 5 == 0; int li = isBoss ? (n == ROOMS ? 3 : 0) : n == 1 ? 1 : 1 + (int)Math.Floor(R.F() * (Layouts.Length - 1)); layout = li;
            boxes = new List<Box>(); foreach (var b in Layouts[li]) boxes.Add(new Box { x = b[0], z = b[1], hx = b[2], hz = b[3], low = b[4] > 0 }); var plan = new List<(Kind k, double x, double z)>();
            if (isBoss) plan.Add((n == ROOMS ? Kind.King : Kind.Golem, 0, -5.6));
            else
            {
                int count = Math.Min(7, 2 + (int)Math.Floor(n * .5) + (ci > 0 ? 1 : 0)); for (int i = 0; i < count; i++)
                {
                    var kind = n == 1 ? Kind.Slime : C.mix[(int)Math.Floor(R.F() * C.mix.Length)]; double r = Kinds[(int)kind].r; for (int k = 0; k < 40; k++)
                    {
                        double x = (R.F() * 2 - 1) * (HW - .7), z = -7.6 + R.F() * 5.6; bool bad = false; foreach (var b in boxes) if (Math.Abs(x - b.x) < b.hx + r + .25 && Math.Abs(z - b.z) < b.hz + r + .25) bad = true;
                        if (!bad) foreach (var f in plan) if (Hyp(f.x - x, f.z - z) < 1.3) bad = true; if (bad) continue; plan.Add((kind, Round(x * 100) / 100, Round(z * 100) / 100)); break;
                    }
                }
            }
            foreach (var (k, x, z) in plan) AddFoe(k, x, z); hero.x = 0; hero.z = STARTZ; hero.face = 180; hero.cd = .5; hero.target = null; state = State.Enter; stateT = .9; doorOpen = false; used = 0; Say(Ev.Room, n: n, big: isBoss);
        }
        Foe AddFoe(Kind kind, double x, double z)
        {
            var K = Kinds[(int)kind]; var f = new Foe { id = nextId++, kind = kind, x = x, z = z, r = K.r, hp = Round(K.hp * C.hpK), maxHp = Round(K.hp * C.hpK), speed = K.speed * C.speedK, touch = Round(K.touch * C.dmgK), fly = kind == Kind.Bat, boss = kind >= Kind.Golem, gx = x, gz = z };
            f.modeT = .8 + rand.F() * 1.6; f.t = rand.F() * 6; foes.Add(f); if (f.boss) { boss = f; Say(Ev.Boss, x, z, kind: kind); } return f;
        }
        /// <summary>For the harness only: straight into a later room.</summary>
        public void Jump(int n) { events.Clear(); EnterRoom(n); }
        public double FireGap => FIRE * Math.Pow(.8, skills[(int)Skill.Speed]);

        bool Walls(ref double x, ref double z, double r, bool fly)
        {
            x = Clamp(x, -HW + r, HW - r); bool inDoor = doorOpen && Math.Abs(x) < DOOR - r * .5; z = Clamp(z, inDoor ? TOP - 3 : TOP + r, BOTTOM - r); bool hit = false; foreach (var b in boxes) { if (fly && b.low) continue; if (PushOut(ref x, ref z, r, b)) hit = true; } return hit;
        }
        public Foe Nearest(double x, double z, List<int> skip) { Foe best = null; double bd = 1e9; foreach (var f in foes) { if (skip != null && skip.Contains(f.id)) continue; double d = Hyp(f.x - x, f.z - z); if (skip == null && !Clear(x, z, f.x, f.z, .12)) d += 30; if (d < bd) { bd = d; best = f; } } return best; }

        // ------------------------------------------------------------------ hurting and being hurt
        void Shoot(Foe target)
        {
            var h = hero; int n = 1 + skills[0]; double a = Math.Atan2(target.x - h.x, target.z - h.z), dmg = C.arrow * (1 + .25 * skills[(int)Skill.Power]), sx = Math.Cos(a), sz = -Math.Sin(a);
            for (int i = 0; i < n; i++) { double off = (i - (n - 1) / 2.0) * .3; arrows.Add(new Arrow { id = nextId++, x = h.x + Math.Sin(a) * .4 + sx * off, z = h.z + Math.Cos(a) * .4 + sz * off, vx = Math.Sin(a) * ASPEED, vz = Math.Cos(a) * ASPEED, dmg = dmg, pierce = skills[2], bounce = skills[1], fire = skills[3] }); } shots++; Say(Ev.Shoot, h.x, h.z, n: n);
        }
        void HurtFoe(Foe f, double d, int fire) { f.hp -= d; Say(Ev.Hit, f.x, f.z, Round(d), f.id, kind: f.kind, big: fire > 0); if (fire > 0) { f.burn = 2; f.burnDmg = 1 + 2 * fire; } if (f.hp <= 0) Kill(f); }
        void Kill(Foe f)
        {
            if (!foes.Remove(f)) return; kills++; Say(Ev.Kill, f.x, f.z, id: f.id, kind: f.kind, big: f.boss); if (f.kind == Kind.Blob) for (int s = -1; s <= 1; s += 2) { var b = AddFoe(Kind.Blobling, f.x + s * .45, f.z); Walls(ref b.x, ref b.z, b.r, false); b.mode = Mode.Walk; b.modeT = .3; } if (f == boss) boss = null;
        }
        void HurtHero(double d) { var h = hero; if (h.inv > 0 || over) return; h.hp = Math.Max(0, h.hp - d); h.inv = INV; hurtTotal += d; Say(Ev.Hurt, h.x, h.z, d); if (h.hp <= 0) { over = true; won = false; Say(Ev.Dead, h.x, h.z); } }
        void Throw(double x, double z, double a, double speed) => orbs.Add(new Orb { id = nextId++, x = x, z = z, vx = Math.Sin(a) * speed, vz = Math.Cos(a) * speed });

        // ------------------------------------------------------------------ the enemies' heads
        void StepFoe(Foe f, double dt)
        {
            var h = hero; f.t += dt; f.modeT -= dt; double toH = Math.Atan2(h.x - f.x, h.z - f.z), dist = Hyp(h.x - f.x, h.z - f.z), mv = 0, a = toH, orbSpeed = 4.4 * C.speedK; switch (f.kind)
            {
                case Kind.Slime:
                    if (f.mode == Mode.Walk) { mv = f.speed; a = toH + Math.Sin(f.t * 1.3 + f.id) * .9; if (f.modeT <= 0 && dist < 7.5) { f.mode = Mode.Aim; f.modeT = .55; f.dx = Math.Sin(toH); f.dz = Math.Cos(toH); Say(Ev.Tell, f.x, f.z, id: f.id); } }
                    else if (f.mode == Mode.Aim) { if (f.modeT <= 0) { f.mode = Mode.Charge; f.modeT = .42; } }
                    else { mv = 7.2 * C.speedK; a = Math.Atan2(f.dx, f.dz); if (f.modeT <= 0) { f.mode = Mode.Walk; f.modeT = 1.6 + rand.F() * 1.4; } } break;
                case Kind.Mage:
                    if (f.mode == Mode.Walk)
                    {
                        if (Hyp(f.gx - f.x, f.gz - f.z) < .3 || f.t % 3 < dt) { double ga = rand.F() * Math.PI * 2, gd = 4 + rand.F() * 2.5; f.gx = Clamp(h.x + Math.Sin(ga) * gd, -HW + .6, HW - .6); f.gz = Clamp(h.z + Math.Cos(ga) * gd, TOP + .8, -.5); }
                        mv = f.speed; a = Math.Atan2(f.gx - f.x, f.gz - f.z); if (f.modeT <= 0) { f.mode = Mode.Cast; f.modeT = .5; Say(Ev.Tell, f.x, f.z, id: f.id); }
                    }
                    else if (f.modeT <= 0) { int n = ci == 0 ? 1 : 3; for (int i = 0; i < n; i++) Throw(f.x, f.z, toH + (i - (n - 1) / 2.0) * .26, orbSpeed); Say(Ev.Cast, f.x, f.z); f.mode = Mode.Walk; f.modeT = 2.2 + rand.F() * .8; } break;
                case Kind.Blob: case Kind.Blobling: mv = f.speed; a = toH + Math.Sin(f.t * 2 + f.id) * .25; break;
                case Kind.Bat: mv = f.speed; a = toH + Math.Sin(f.t * 3.1 + f.id) * .9; break;
                case Kind.Golem:
                    if (f.mode == Mode.Walk) { mv = f.speed; if (f.modeT <= 0) { f.step++; bool odd = f.step % 2 != 0; f.mode = odd ? Mode.Ring : Mode.Aim; f.modeT = odd ? .7 : .8; f.dx = Math.Sin(toH); f.dz = Math.Cos(toH); Say(Ev.Tell, f.x, f.z, id: f.id, big: true); } }
                    else if (f.mode == Mode.Ring) { if (f.modeT <= 0) { for (int i = 0; i < 12; i++) Throw(f.x, f.z, i / 12.0 * Math.PI * 2 + f.step * .13, orbSpeed * .9); Say(Ev.Slam, f.x, f.z); f.mode = Mode.Walk; f.modeT = 1.8; } }
                    else if (f.mode == Mode.Aim) { if (f.modeT <= 0) { f.mode = Mode.Charge; f.modeT = .6; } }
                    else { mv = 7.5 * C.speedK; a = Math.Atan2(f.dx, f.dz); if (f.modeT <= 0) { f.mode = Mode.Walk; f.modeT = 1.8; } } break;
                case Kind.King:
                    if (f.mode == Mode.Walk) { mv = f.speed; if (f.modeT <= 0) { f.step++; f.mode = Mode.Cast; f.modeT = .6; f.burst = 0; Say(Ev.Tell, f.x, f.z, id: f.id, big: true); } }
                    else if (f.mode == Mode.Cast && f.modeT <= 0)
                    {
                        int kind = f.step % 3; if (kind == 1) { for (int i = 0; i < 8; i++) Throw(f.x, f.z, i / 8.0 * Math.PI * 2 + f.burst * .26, orbSpeed * .85); f.burst++; if (f.burst < 3) { f.modeT = .28; Move(f, 0, a, dt); return; } }
                        else if (kind == 2) { for (int i = -2; i <= 2; i++) Throw(f.x, f.z, toH + i * .2, orbSpeed); }
                        else if (foes.Count < 6) { for (int s = -1; s <= 1; s += 2) { var m = AddFoe(Kind.Slime, Clamp(f.x + s * 1.8, -HW + .6, HW - .6), f.z + .5); m.modeT = 1.2; } Say(Ev.Summon, f.x, f.z); }
                        Say(Ev.Slam, f.x, f.z); f.mode = Mode.Walk; f.modeT = 1.9;
                    } break;
            }
            Move(f, mv, a, dt);
        }
        void Move(Foe f, double mv, double a, double dt)
        {
            if (f.avoid > 0) { f.avoid -= dt; if (f.mode != Mode.Charge) a += f.avoidDir * 1.35; } if (mv > 0) { f.x += Math.Sin(a) * mv * dt; f.z += Math.Cos(a) * mv * dt; f.face = a; }
            if (Walls(ref f.x, ref f.z, f.r, f.fly) && mv > 0 && !(f.avoid > 0)) { if (f.avoidDir != 0 && t - f.avoidEnd < .4) f.avoidDir = -f.avoidDir; f.avoid = .8; if (f.avoidDir == 0) f.avoidDir = rand.F() < .5 ? 1 : -1; f.avoidEnd = t + .8; }
            if (f.burn > 0) { f.burn -= dt; f.burnT -= dt; if (f.burnT <= 0) { f.burnT = .5; HurtFoe(f, f.burnDmg, 0); Say(Ev.Burn, f.x, f.z); } }
        }

        // ------------------------------------------------------------------ skills
        void Shuffle(List<Skill> l) { for (int i = l.Count - 1; i > 0; i--) { int j = (int)Math.Floor(rand.F() * (i + 1)); (l[i], l[j]) = (l[j], l[i]); } }
        Skill[] Offer()
        {
            var l = new List<Skill>(); for (int k = 0; k < 6; k++) if (skills[k] < Max[k] && !(k == (int)Skill.Heal && hero.hp >= hero.maxHp * .85)) l.Add((Skill)k); Shuffle(l); if (l.Count > 3) l.RemoveRange(3, l.Count - 3);
            var more = new List<Skill> { Skill.Power, Skill.Vitality }; Shuffle(more); foreach (var k in more) if (l.Count < 3) l.Add(k); if (l.Count < 3) l.Add(Skill.Heal); return l.ToArray();
        }
        public void Choose(int i)
        {
            if (state != State.Pick || choices == null) return; var k = choices[Math.Max(0, Math.Min(choices.Length - 1, i))]; var h = hero; skills[(int)k]++; if (k == Skill.Heal) h.hp = Math.Min(h.maxHp, h.hp + 35); if (k == Skill.Vitality) { h.maxHp += 20; h.hp += 20; }
            choices = null; state = State.Door; doorOpen = true; Say(Ev.Skill, h.x, h.z, n: (int)k);
        }

        // ------------------------------------------------------------------ one frame: ix, iz is the walking direction on the ground (0..1 long)
        public void Step(double dt, double ix, double iz)
        {
            if (over) return; t += dt; var h = hero; double len = Hyp(ix, iz), m = Math.Min(1, len); h.moving = m > .05 && state != State.Pick; h.inv = Math.Max(0, h.inv - dt);
            if (h.moving) { double k = m / len; h.x += ix * k * HSPEED * dt; h.z += iz * k * HSPEED * dt; h.face = Yaw(ix, iz); } Walls(ref h.x, ref h.z, HR, false);
            if (state == State.Enter) { stateT -= dt; if (stateT <= 0) state = State.Fight; } bool fighting = state == State.Fight;
            if (fighting) { foes2.Clear(); foes2.AddRange(foes); foreach (var f in foes2) if (foes.Contains(f)) StepFoe(f, dt); }
            for (int i = 0; i < foes.Count; i++) for (int j = i + 1; j < foes.Count; j++) { Foe a = foes[i], b = foes[j]; double dx = b.x - a.x, dz = b.z - a.z, d = Hyp(dx, dz), r = a.r + b.r; if (d > 1e-6 && d < r) { double k = (r - d) / d / 2; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; } }
            if (fighting) foreach (var f in foes)
            {
                double dx = f.x - h.x, dz = f.z - h.z, d = Hyp(dx, dz); if (d >= f.r + HR) continue; HurtHero(f.touch); if (!f.boss && d > 1e-6) { f.x += dx / d * .9; f.z += dz / d * .9; Walls(ref f.x, ref f.z, f.r, f.fly); } if (f.mode == Mode.Charge) { f.mode = Mode.Walk; f.modeT = 1.4; }
            }
            h.cd -= dt; h.target = null; if (fighting && !h.moving && foes.Count > 0) { var g = Nearest(h.x, h.z, null); if (g != null) { h.target = g; h.face = Yaw(g.x - h.x, g.z - h.z); if (h.cd <= 0) { Shoot(g); h.cd = FireGap; } } } else if (h.moving) h.cd = Math.Max(h.cd, .15);
            arrows2.Clear(); arrows2.AddRange(arrows); foreach (var ar in arrows2)
            {
                ar.life -= dt; double x0 = ar.x, z0 = ar.z; ar.x += ar.vx * dt; ar.z += ar.vz * dt; bool dead = ar.life <= 0 || Math.Abs(ar.x) > HW || ar.z < TOP || ar.z > BOTTOM; if (!dead) foreach (var b in boxes) if (!b.low && SegBox(x0, z0, ar.x, ar.z, b, .02) >= 0) { dead = true; break; }
                if (dead) { arrows.Remove(ar); Say(Ev.Thunk, ar.x, ar.z); continue; } foes2.Clear(); foes2.AddRange(foes); foreach (var f in foes2)
                {
                    if (ar.hit.Contains(f.id) || SegDist(f.x, f.z, x0, z0, ar.x, ar.z) > f.r + AR) continue; ar.hit.Add(f.id); HurtFoe(f, ar.dmg, ar.fire);
                    if (ar.bounce > 0) { var next = Nearest(ar.x, ar.z, ar.hit); if (next != null && Hyp(next.x - ar.x, next.z - ar.z) < 6) { ar.bounce--; double a = Math.Atan2(next.x - ar.x, next.z - ar.z); ar.vx = Math.Sin(a) * ASPEED; ar.vz = Math.Cos(a) * ASPEED; ar.life = 1; ar.turned = true; Say(Ev.Bounce, ar.x, ar.z); break; } }
                    if (ar.pierce > 0) { ar.pierce--; ar.dmg *= .8; continue; } arrows.Remove(ar); break;
                }
            }
            orbs2.Clear(); orbs2.AddRange(orbs); foreach (var o in orbs2)
            {
                o.life -= dt; o.x += o.vx * dt; o.z += o.vz * dt; bool dead = o.life <= 0 || Math.Abs(o.x) > HW + .2 || o.z < TOP - .2 || o.z > BOTTOM + .2; if (!dead) foreach (var b in boxes) if (!b.low && Math.Abs(o.x - b.x) < b.hx + .1 && Math.Abs(o.z - b.z) < b.hz + .1) { dead = true; break; }
                if (!dead && Hyp(o.x - h.x, o.z - h.z) < HR + .2) { HurtHero(Round(10 * C.dmgK)); dead = true; } if (dead) orbs.Remove(o);
            }
            if (fighting && foes.Count == 0 && !over) { state = State.Cleared; stateT = .9; orbs.Clear(); Say(Ev.Cleared, n: room); }
            else if (state == State.Cleared) { stateT -= dt; if (stateT <= 0) { if (room >= rooms) { over = true; won = true; Say(Ev.Won); } else { state = State.Pick; choices = Offer(); Say(Ev.Pick); } } }
            else if (state == State.Door && h.z < TOP + .2 && Math.Abs(h.x) < DOOR) EnterRoom(room + 1);
        }

        // ------------------------------------------------------------------ finding a way (a tap walks there), and the preview's archer
        double lastX = double.NaN, lastZ, stuckT; int side = 1;
        bool Fits(double x, double z) { const double r = HR + .04; if (Math.Abs(x) > HW - r || z > BOTTOM - r) return false; if (z < TOP + r && !(doorOpen && Math.Abs(x) < DOOR - r)) return false; foreach (var b in boxes) if (Math.Abs(x - b.x) < b.hx + r && Math.Abs(z - b.z) < b.hz + r) return false; return true; }
        /// <summary>Chapters 2 and 3 (nobody played them before) have walls as wide as half a room, before which the old way of turning aside goes to and fro for ever: there the way leads round the nearest corner. A corner once reached is not offered again for the same goal, or he would go to and fro at it.</summary>
        int used; double usedX, usedZ, usedT;
        void Around(ref double tx, ref double tz)
        {
            if (tx != usedX || tz != usedZ || t - usedT > .1) used = 0; usedX = tx; usedZ = tz; usedT = t; var h = hero; for (int n = 0; n < boxes.Count; n++)
            {
                var b = boxes[n];
                const double pad = HR + .02, off = HR + .16; if (Math.Abs(tx - b.x) < b.hx + pad && Math.Abs(tz - b.z) < b.hz + pad || SegBox(h.x, h.z, tx, tz, b, pad) < 0) continue; double best = 1e9, bx = tx, bz = tz;
                for (int i = 0; i < 4; i++) { double cx = b.x + (i % 2 == 0 ? -1 : 1) * (b.hx + off), cz = b.z + (i < 2 ? -1 : 1) * (b.hz + off), way = Hyp(cx - h.x, cz - h.z); int bit = 1 << (n * 4 + i); if (way < .12) used |= bit; if ((used & bit) != 0 || !Fits(cx, cz) || SegBox(h.x, h.z, cx, cz, b, pad) >= 0) continue; way += Hyp(tx - cx, tz - cz); if (way < best) { best = way; bx = cx; bz = cz; } } if (best < 1e9) { tx = bx; tz = bz; return; }
            }
        }
        /// <summary>A walking direction towards a place that turns round the blocks in the way; false once there.</summary>
        public bool Steer(double tx, double tz, double dt, out double ix, out double iz)
        {
            var h = hero; ix = iz = 0; double d = Hyp(tx - h.x, tz - h.z); if (d < .2) return false; if (ci > 0) { Around(ref tx, ref tz); d = Math.Max(1e-6, Hyp(tx - h.x, tz - h.z)); } double moved = double.IsNaN(lastX) ? 0 : Hyp(h.x - lastX, h.z - lastZ); lastX = h.x; lastZ = h.z; stuckT = moved < HSPEED * dt * .25 ? stuckT + dt : 0; if (stuckT > .35) { side = -side; stuckT = 0; }
            double a0 = Math.Atan2(tx - h.x, tz - h.z), step = Math.Min(.6, d); int sd = side; for (int i = 0; i < 7; i++) for (int q = 0; q < (i == 0 ? 1 : 2); q++) { int s = i == 0 ? 1 : q == 0 ? sd : -sd; double a = a0 + i * .4 * s; if (Fits(h.x + Math.Sin(a) * step, h.z + Math.Cos(a) * step)) { if (i > 0) side = s; ix = Math.Sin(a); iz = Math.Cos(a); return true; } }
            ix = Math.Sin(a0); iz = Math.Cos(a0); return true;
        }
        public void Demo(double dt, out double ix, out double iz)
        {
            var h = hero; ix = iz = 0; if (state == State.Door) { Steer(0, TOP - .6, dt, out ix, out iz); return; } if (state != State.Fight) return; double ax = 0, az = 0;
            foreach (var f in foes)
            {
                double dx = h.x - f.x, dz = h.z - f.z, d = Hyp(dx, dz); if (d == 0) d = 1e-3; bool wind = f.mode is Mode.Aim or Mode.Charge; double reach = f.r + HR + (wind ? 1.8 : f.boss ? 1.6 : .9); if (d < reach) { double k = (reach - d) / reach * 2; ax += dx / d * k; az += dz / d * k; }
                if (wind) { double ahead = dx * f.dx + dz * f.dz, off = dx * f.dz - dz * f.dx; if (ahead > 0 && ahead < 6 && Math.Abs(off) < f.r + HR + .5) { int s = off >= 0 ? 1 : -1; ax += f.dz * s * 1.5; az -= f.dx * s * 1.5; } }
            }
            foreach (var o in orbs) { double dx = h.x - o.x, dz = h.z - o.z, sp = Hyp(o.vx, o.vz), ahead = (dx * o.vx + dz * o.vz) / sp, off = (dx * o.vz - dz * o.vx) / sp; if (ahead < -.3 || ahead > 3 || Math.Abs(off) > HR + .45) continue; int s = off >= 0 ? 1 : -1; ax += o.vz / sp * s * 1.2; az -= o.vx / sp * s * 1.2; }
            if (Hyp(ax, az) > .3) { ax -= Clamp(h.x / HW, -1, 1) * .4; az -= Clamp((h.z - (TOP + BOTTOM) / 2) / 6, -1, 1) * .4; double m = Hyp(ax, az); if (m == 0) m = 1; Steer(h.x + ax / m * 1.5, h.z + az / m * 1.5, dt, out ix, out iz); return; }
            var t = Nearest(h.x, h.z, null); if (t != null && !Clear(h.x, h.z, t.x, t.z, .12)) Steer(t.x, t.z, dt, out ix, out iz);
        }
        static readonly Skill[] Taste = { Skill.Multishot, Skill.Speed, Skill.Ricochet, Skill.Piercing, Skill.Fire, Skill.Power, Skill.Heal, Skill.Vitality };
        public int DemoChoice() { var c = choices; if (c == null) return 0; if (hero.hp < hero.maxHp * .5) { int i = Array.IndexOf(c, Skill.Heal); if (i >= 0) return i; } int best = 0; for (int i = 0; i < c.Length; i++) if (Array.IndexOf(Taste, c[i]) < Array.IndexOf(Taste, c[best])) best = i; return best; }
    }
}
