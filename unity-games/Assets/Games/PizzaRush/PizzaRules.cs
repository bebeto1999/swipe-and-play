using System;
using System.Collections.Generic;

namespace Sap
{
    /// <summary>
    /// The shop's rules, taken over line by line from the game this one replaces (packages/mminer/src/examples/sim/pizzarush.ts): chef, ovens, counter, customers, tables, drive-thru, things to buy, days.
    /// Nothing here draws or sounds. `shot game=PizzaRush check=Port` plays whole days beside the old source and compares every frame. x is to the right, z towards the door, in doubles as in the old one.
    /// </summary>
    public sealed class PizzaRules
    {
        public const double DAY_LEN = 150, PATIENCE = 50, CAR_PATIENCE = 60, R = .35, X0 = -5.6, X1 = 5.6, Z0 = -9, Z1 = 7, PICKUPZ = -7.1, PADX = 0, PADZ = -4.1, DOORX = 0, DOORZ = 8.2, WINX = -5.05, WINZ = -5.6, SILLX = -5.75, LANEX = -6.9, CARZ = -5.6, QX = 0, QZ = -1.75, QSTEP = 1.05, COUNTERZ = -3, COUNTERW = 4, COUNTERD = .9;
        public const int PRICE = 5, CAR_PRICE = 8, TIP = 2, OVEN_MAX = 5, COUNTER_MAX = 10, WINDOW_MAX = 8, HELPER_CAP = 4;
        public enum Buy { Oven2, Table1, Tray, Table2, Helper, Drive, Oven3, Cashier, Fast, Tables34, Shoes, Sign }
        public sealed class Unlock { public Buy id; public string name; public int cost; public double x, z; }
        public static readonly Unlock[] UNLOCKS = { U(Buy.Oven2, "Oven 2", 30, -.5, -6), U(Buy.Table1, "A table", 40, 3.6, 1.9), U(Buy.Tray, "Bigger tray", 60, -2.65, -5) /* in the old game at -2.2, under the lamp over the counter */, U(Buy.Table2, "Table 2", 80, 3.6, 4.9), U(Buy.Helper, "Kitchen helper", 150, -4.3, -6), U(Buy.Drive, "Drive-thru", 200, -4.4, -4.3), U(Buy.Oven3, "Oven 3", 260, 2.5, -6), U(Buy.Cashier, "Cashier", 320, 1.3, -5), U(Buy.Fast, "Faster ovens", 380, 4.4, -6), U(Buy.Tables34, "Tables 3 & 4", 450, -3.6, 1.9), U(Buy.Shoes, "Speed shoes", 520, 4.4, -4.4), U(Buy.Sign, "Neon sign", 800, -1.8, 5.4) };
        static Unlock U(Buy id, string name, int cost, double x, double z) => new() { id = id, name = name, cost = cost, x = x, z = z };
        public static readonly double[] OVENX = { -3.5, -.5, 2.5 }, TABLEX = { 3.6, 3.6, -3.6, -3.6 }, TABLEZ = { .6, 3.6, .6, 3.6 }; public const double OVENZ = -8.4;

        public sealed class Walker { public double x, z, yaw, cd; public bool moving, full; public readonly List<int> stack = new(); }
        public sealed class Oven { public readonly List<int> stack = new(); public double t; }
        public sealed class Pile { public double x, z; public int amt; }
        public enum Is { Queue, ToTable, Eat, Leave }
        public sealed class Guest { public int id, look, want, table = -1; public readonly List<int> got = new(); public double x, z, yaw = 180, wait, eat, mood = 1; public Is state; public bool moving = true, gone; }
        public sealed class Car { public int id, look, want; public readonly List<int> got = new(); public double z = 11, wait; public bool leaving; }
        public enum Ev { Take, HelperTake, Drop, HelperDrop, WindowDrop, HelperWindowDrop, PayPad, Unlock, Collect, Bake, Arrive, Serve, Paid, Angry, Tip, Gone, Car, CarServe, CarPaid, CarAngry, DayOver }
        public struct Happened { public Ev e; public int n, id; public double x, z; }

        public int day, goal, served, lost, stars, cash, next, paid, swept; public double t; public bool over;
        public readonly Walker me = new() { x = .8, z = -5.8, yaw = 180 }, helper = new() { x = -4.6, z = -6.6 }; public readonly Oven[] ovens = { new(), new(), new() }; public readonly List<int> counter = new(), window = new(), queue = new(); public readonly Pile[] piles = new Pile[6]; public readonly int[] tables = new int[4];
        public readonly List<Guest> cust = new(); public readonly List<Car> cars = new(); public readonly List<Happened> events = new();
        double serveCd, carCd, spawnT = 1.5, carT = 4; int custN, carN, pid; uint seed; double[][] boxes; int boxesFor = -1;

        public PizzaRules(int day, int cash, int next, int seed)
        {
            this.day = day; this.cash = cash; this.next = next; goal = 6 + 2 * day; this.seed = seed == 0 ? (uint)(day * 7919 + 17) : (uint)seed; piles[0] = new Pile { x = 2.9, z = -4 }; piles[1] = new Pile { x = -4.3, z = -6.9 }; for (int k = 0; k < 4; k++) piles[2 + k] = new Pile { x = TABLEX[k], z = TABLEZ[k] + 1.15 };
        }
        double Rnd() { seed = seed * 1664525u + 1013904223u; return seed / 4294967296.0; }
        static double Hyp(double x, double z) => Math.Sqrt(x * x + z * z);
        static double Dist(double ax, double az, double bx, double bz) => Hyp(ax - bx, az - bz);
        static double Clamp(double v, double a, double b) => Math.Max(a, Math.Min(b, v));
        public bool Has(Buy b) => (int)b < next;
        public int Cap => Has(Buy.Tray) ? 6 : 4; public double OvenTime => Has(Buy.Fast) ? 2.2 : 3.2; double Speed => Has(Buy.Shoes) ? 5.6 : 4.3;
        public bool OvenOpen(int k) => k == 0 || k == 1 && Has(Buy.Oven2) || k == 2 && Has(Buy.Oven3); public bool TableOpen(int k) => k == 0 ? Has(Buy.Table1) : k == 1 ? Has(Buy.Table2) : Has(Buy.Tables34);
        public Unlock Next => next < UNLOCKS.Length ? UNLOCKS[next] : null;
        double SpawnGap => Math.Max(3.2, 8.4 - .5 * (day - 1)) * (Has(Buy.Sign) ? .7 : 1);
        void Say(Ev e, int n = 0, int id = 0, double x = 0, double z = 0) => events.Add(new Happened { e = e, n = n, id = id, x = x, z = z });
        static int Pop(List<int> l) { int v = l[^1]; l.RemoveAt(l.Count - 1); return v; }
        public Guest Front { get { if (queue.Count > 0) foreach (var c in cust) if (c.id == queue[0]) return c; return null; } }

        // ------------------------------------------------------------------ walking about
        double[][] Boxes()
        {
            if (boxesFor == next) return boxes; boxesFor = next; var o = new List<double[]> { new[] { -COUNTERW / 2, COUNTERW / 2, COUNTERZ - COUNTERD / 2, COUNTERZ + COUNTERD / 2 } }; for (int k = 0; k < 3; k++) if (OvenOpen(k)) o.Add(new[] { OVENX[k] - .9, OVENX[k] + .9, OVENZ - .7, OVENZ + .75 }); for (int k = 0; k < 4; k++) if (TableOpen(k)) o.Add(new[] { TABLEX[k] - .7, TABLEX[k] + .7, TABLEZ[k] - .7, TABLEZ[k] + .7 }); return boxes = o.ToArray();
        }
        void Collide(ref double x, ref double z)
        {
            x = Clamp(x, X0 + R, X1 - R); z = Clamp(z, Z0 + R, Z1 - R);
            foreach (var b in Boxes())
            {
                double nx = Clamp(x, b[0], b[1]), nz = Clamp(z, b[2], b[3]), dx = x - nx, dz = z - nz, d = Hyp(dx, dz); if (d >= R) continue; if (d > 1e-6) { x = nx + dx / d * R; z = nz + dz / d * R; continue; }
                double p0 = x - b[0] + R, p1 = b[1] - x + R, p2 = z - b[2] + R, p3 = b[3] - z + R, m = Math.Min(Math.Min(p0, p1), Math.Min(p2, p3)); if (m == p0) x -= p0; else if (m == p1) x += p1; else if (m == p2) z -= p2; else z += p3;
            }
        }
        void Walk(Walker p, double dx, double dz, double speed, double dt) { double len = Hyp(dx, dz); p.moving = len > .05; if (!p.moving) return; double k = Math.Min(1, len); p.x += dx / len * speed * k * dt; p.z += dz / len * speed * k * dt; p.yaw = Math.Atan2(dx, dz) * 180 / Math.PI; Collide(ref p.x, ref p.z); }
        static bool HitBox(double ax, double az, double bx, double bz, double[] b, double pad) { for (int i = 1; i <= 16; i++) { double x = ax + (bx - ax) * i / 16, z = az + (bz - az) * i / 16; if (x > b[0] - pad && x < b[1] + pad && z > b[2] - pad && z < b[3] + pad) return true; } return false; }
        readonly double[] nx_ = new double[6], nz_ = new double[6], far = new double[6]; readonly int[] from = new int[6]; readonly bool[] done = new bool[6];
        /// <summary>A step towards a point, round the corners of whatever furniture is in the way.</summary>
        public void Steer(double px, double pz, double tx, double tz, out double vx, out double vz)
        {
            const double m = R + .3, pad = R - .05; foreach (var b in Boxes())
            {
                if (tx > b[0] - R - .15 && tx < b[1] + R + .15 && tz > b[2] - R - .15 && tz < b[3] + R + .15) continue; if (!HitBox(px, pz, tx, tz, b, pad)) continue; int n = 0; nx_[0] = px; nz_[0] = pz; n = 1;
                for (int c = 0; c < 4; c++) { double cx = c is 0 or 3 ? b[0] - m : b[1] + m, cz = c < 2 ? b[2] - m : b[3] + m; if (cx < X0 + R || cx > X1 - R || cz < Z0 + R || cz > Z1 - R) continue; if (Hyp(cx - px, cz - pz) < .2) continue; nx_[n] = cx; nz_[n++] = cz; }
                nx_[n] = tx; nz_[n++] = tz; for (int k = 0; k < n; k++) { far[k] = 1e9; from[k] = -1; done[k] = false; } far[0] = 0;
                for (int it = 0; it < n; it++)
                {
                    int u = -1; for (int k = 0; k < n; k++) if (!done[k] && (u < 0 || far[k] < far[u])) u = k; if (u < 0 || far[u] >= 1e9) break; done[u] = true;
                    for (int v = 0; v < n; v++) { if (done[v] || HitBox(nx_[u], nz_[u], nx_[v], nz_[v], b, pad)) continue; double d = far[u] + Hyp(nx_[v] - nx_[u], nz_[v] - nz_[u]); if (d < far[v]) { far[v] = d; from[v] = u; } }
                }
                int q = n - 1; if (from[q] < 0) continue; while (from[q] > 0) q = from[q]; vx = nx_[q] - px; vz = nz_[q] - pz; return;
            }
            vx = tx - px; vz = tz - pz;
        }

        // ------------------------------------------------------------------ the day
        public void Step(double dt, double ix, double iz) { double left = Math.Max(0, dt); while (left > 1e-9) { double d = Math.Min(.05, left); Tick(d, ix, iz); left -= d; } }
        void Tick(double dt, double ix, double iz)
        {
            if (over) return; t += dt; Walk(me, ix, iz, Speed, dt); me.cd -= dt;
            // the chef's hands: take from an oven, put out on the counter or the window, pay a pad, pick up cash
            if (me.cd <= 0)
            {
                bool did = false; for (int k = 0; k < 3 && !did; k++) if (OvenOpen(k) && ovens[k].stack.Count > 0 && me.stack.Count < Cap && Dist(me.x, me.z, OVENX[k], PICKUPZ) < 1.3) { me.stack.Add(Pop(ovens[k].stack)); Say(Ev.Take); did = true; }
                if (!did && me.stack.Count > 0 && counter.Count < COUNTER_MAX && Dist(me.x, me.z, PADX, PADZ) < 1.2) { counter.Add(Pop(me.stack)); Say(Ev.Drop); did = true; }
                if (!did && Has(Buy.Drive) && me.stack.Count > 0 && window.Count < WINDOW_MAX && Dist(me.x, me.z, WINX, WINZ) < 1.1) { window.Add(Pop(me.stack)); Say(Ev.WindowDrop); did = true; } if (did) me.cd = .1;
            }
            var u = Next; if (u != null && cash > 0 && Dist(me.x, me.z, u.x, u.z) < .9) { int pay = Math.Min(Math.Min(cash, u.cost - paid), Math.Max(1, (int)Math.Floor(u.cost * .6 * dt + .5))); cash -= pay; paid += pay; Say(Ev.PayPad, pay); if (paid >= u.cost) { next++; paid = 0; Say(Ev.Unlock, 0, (int)u.id, u.x, u.z); } }
            foreach (var p in piles) if (p.amt > 0 && Dist(me.x, me.z, p.x, p.z) < 1.1) { cash += p.amt; Say(Ev.Collect, p.amt, 0, p.x, p.z); p.amt = 0; }
            for (int k = 0; k < 3; k++) { var o = ovens[k]; if (!OvenOpen(k) || o.stack.Count >= OVEN_MAX) { o.t = 0; continue; } o.t += dt; if (o.t >= OvenTime) { o.t = 0; o.stack.Add(++pid); Say(Ev.Bake, 0, k); } }
            Help(dt); Guests(dt); Cars(dt); if (t >= DAY_LEN) EndDay();
        }
        void Help(double dt)
        {
            if (!Has(Buy.Helper)) return; var h = helper; h.cd -= dt; double tx = h.x, tz = h.z;
            if (h.stack.Count < HELPER_CAP && !h.full)
            {
                int best = -1, most = 0; for (int k = 0; k < 3; k++) if (OvenOpen(k) && ovens[k].stack.Count > most) { most = ovens[k].stack.Count; best = k; }
                if (best < 0 && h.stack.Count > 0) h.full = true; else if (best >= 0) { tx = OVENX[best] + .4; tz = PICKUPZ; if (Dist(h.x, h.z, tx, tz) < .5 && h.cd <= 0) { h.stack.Add(Pop(ovens[best].stack)); h.cd = .15; Say(Ev.HelperTake); if (h.stack.Count >= HELPER_CAP) h.full = true; } } else { tx = -4.6; tz = -6.6; }
            }
            else
            {
                bool win = Has(Buy.Drive) && (counter.Count >= COUNTER_MAX || window.Count < 2 && cars.Count > 0 && counter.Count >= 4); tx = win ? WINX + .3 : PADX - .6; tz = win ? WINZ - .4 : PADZ - .2;
                if (Dist(h.x, h.z, tx, tz) < .5 && h.cd <= 0) { if (win && window.Count < WINDOW_MAX) { window.Add(Pop(h.stack)); h.cd = .15; Say(Ev.HelperWindowDrop); } else if (!win && counter.Count < COUNTER_MAX) { counter.Add(Pop(h.stack)); h.cd = .15; Say(Ev.HelperDrop); } } if (h.stack.Count == 0) h.full = false;
            }
            Steer(h.x, h.z, tx, tz, out double vx, out double vz); double d = Hyp(vx, vz); if (d > .08) Walk(h, vx / Math.Max(d, 1), vz / Math.Max(d, 1), 3, dt); else h.moving = false;
        }
        void Guests(double dt)
        {
            if (t < DAY_LEN) { spawnT -= dt; if (spawnT <= 0 && queue.Count < 6) { int want = 1 + (int)Math.Floor(Rnd() * (day >= 3 ? 3 : 2)); var c = new Guest { id = ++custN, look = custN % 4, want = want, x = DOORX + (Rnd() - .5) * 1.2, z = DOORZ }; cust.Add(c); queue.Add(c.id); spawnT = SpawnGap * (.75 + Rnd() * .5); Say(Ev.Arrive, 0, c.id); } }
            var front = Front; bool server = Has(Buy.Cashier) || Dist(me.x, me.z, PADX, PADZ) < 1.2; serveCd -= dt;
            if (front != null && server && counter.Count > 0 && serveCd <= 0 && Dist(front.x, front.z, QX, QZ) < .25 && front.got.Count < front.want)
            {
                front.got.Add(Pop(counter)); serveCd = .25; Say(Ev.Serve, 0, front.id); if (front.got.Count >= front.want)
                {
                    piles[0].amt += front.want * PRICE; served++; Say(Ev.Paid, front.want * PRICE, front.id); queue.RemoveAt(0); int free = -1; for (int k = 0; k < 4 && free < 0; k++) if (TableOpen(k) && tables[k] == 0) free = k; if (free >= 0) { front.state = Is.ToTable; front.table = free; tables[free] = front.id; } else front.state = Is.Leave;
                }
            }
            foreach (var c in cust)
            {
                double tx, tz, speed = 2.4; if (c.state == Is.Queue) { int k = queue.IndexOf(c.id); tx = QX; tz = QZ + k * QSTEP; c.wait += dt; c.mood = Math.Max(0, 1 - c.wait / PATIENCE); if (c.wait > PATIENCE) { c.state = Is.Leave; queue.RemoveAt(k); lost++; Say(Ev.Angry, 0, c.id); continue; } }
                else if (c.state == Is.ToTable) { double s = TABLEX[c.table]; tx = s + (s > 0 ? -.95 : .95); tz = TABLEZ[c.table] + .05; if (Dist(c.x, c.z, tx, tz) < .15) { c.state = Is.Eat; c.eat = 6; c.x = tx; c.z = tz; c.yaw = s > 0 ? 90 : -90; } }
                else if (c.state == Is.Eat) { c.moving = false; c.eat -= dt; if (c.eat <= 0) { piles[2 + c.table].amt += TIP * c.want; Say(Ev.Tip, TIP * c.want, c.table); tables[c.table] = 0; c.got.Clear(); c.state = Is.Leave; } continue; }
                else { tx = DOORX; tz = DOORZ + .5; speed = 2.8; }
                double vx, vz; if (c.state == Is.Queue) { vx = tx - c.x; vz = tz - c.z; } else Steer(c.x, c.z, tx, tz, out vx, out vz); double d = Hyp(vx, vz);
                if (d > .05) { double m = Math.Min(d, speed * dt); c.x += vx / d * m; c.z += vz / d * m; c.yaw = Math.Atan2(vx, vz) * 180 / Math.PI; c.moving = true; } else { c.moving = false; if (c.state == Is.Queue) c.yaw = 180; } if (c.state == Is.Leave && c.z >= DOORZ) c.gone = true;
            }
            for (int i = 0; i < cust.Count; i++) if (cust[i].gone) { Say(Ev.Gone, 0, cust[i].id); cust.RemoveAt(i--); }
        }
        void Cars(double dt)
        {
            if (!Has(Buy.Drive)) return; if (t < DAY_LEN) { carT -= dt; if (carT <= 0 && cars.Count < 2) { cars.Add(new Car { id = ++carN, look = carN % 2, want = 2 + (int)Math.Floor(Rnd() * 3) }); carT = 15 * (Has(Buy.Sign) ? .75 : 1); Say(Ev.Car, 0, carN); } } carCd -= dt;
            for (int k = 0; k < cars.Count; k++)
            {
                var c = cars[k]; if (c.leaving) { c.z -= 7 * dt; continue; } double stop = CARZ + (k == 0 ? 0 : 4.6); c.z = Math.Max(stop, c.z - 6 * dt); if (k != 0 || c.z > stop + 1e-6) continue; c.wait += dt;
                if (window.Count > 0 && carCd <= 0 && c.got.Count < c.want) { c.got.Add(Pop(window)); carCd = .3; Say(Ev.CarServe, 0, c.id); } if (c.got.Count >= c.want) { piles[1].amt += c.want * CAR_PRICE; served++; c.leaving = true; Say(Ev.CarPaid, c.want * CAR_PRICE, c.id); } else if (c.wait > CAR_PATIENCE) { c.leaving = true; lost++; Say(Ev.CarAngry, 0, c.id); }
            }
            cars.RemoveAll(c => c.z <= -14);
        }
        void EndDay() { if (over) return; over = true; swept = 0; foreach (var p in piles) { swept += p.amt; p.amt = 0; } cash += swept; stars = served >= Math.Ceiling(goal * 1.7) ? 3 : served >= Math.Ceiling(goal * 1.35) ? 2 : served >= goal ? 1 : 0; Say(Ev.DayOver); }

        // ------------------------------------------------------------------ a sensible chef: the preview's, and the tests'
        Pile NearPile(int min) { Pile best = null; double bd = 0; foreach (var p in piles) { if (p.amt < min) continue; double d = Dist(me.x, me.z, p.x, p.z); if (best == null || d < bd) { best = p; bd = d; } } return best; }
        public void AutoChef(out double ix, out double iz)
        {
            int cap = Cap, demand = 0, ready = 0; var u = Next; var front = Front; bool drive = Has(Buy.Drive); foreach (var c in cust) if (c.state == Is.Queue) demand += c.want - c.got.Count; if (drive) foreach (var c in cars) demand += c.want - c.got.Count; for (int k = 0; k < 3; k++) if (OvenOpen(k)) ready += ovens[k].stack.Count;
            bool needs = drive && cars.Count > 0 && window.Count < cars[0].want - cars[0].got.Count, win = needs && window.Count < WINDOW_MAX && counter.Count >= 3, can = counter.Count < COUNTER_MAX || win, afford = u != null && cash >= u.cost - paid; double wx = win ? WINX : PADX, wz = win ? WINZ : PADZ, tx = PADX, tz = PADZ; bool set = false; void To(double x, double z) { tx = x; tz = z; set = true; }
            if (!Has(Buy.Cashier) && front != null && counter.Count > 0 && Dist(front.x, front.z, QX, QZ) < .3) To(PADX, PADZ); else if (me.stack.Count > 0 && can && (me.stack.Count >= cap || ready == 0 || counter.Count + me.stack.Count >= demand + 2)) To(wx, wz); else if (afford && counter.Count >= 2) To(u.x, u.z); else if (counter.Count >= 2 && NearPile(15) is { } big) To(big.x, big.z);
            else if (me.stack.Count < cap && ready > 0 && counter.Count < COUNTER_MAX - 2) { double bd = 1e9; for (int k = 0; k < 3; k++) if (OvenOpen(k) && ovens[k].stack.Count > 0) { double d = Dist(me.x, me.z, OVENX[k], PICKUPZ) - ovens[k].stack.Count * .6; if (d < bd) { bd = d; To(OVENX[k], PICKUPZ + .25); } } }
            if (!set) { if (NearPile(1) is { } p) To(p.x, p.z); else if (afford) To(u.x, u.z); else if (me.stack.Count > 0 && can) To(wx, wz); else To(PADX, PADZ); }
            Towards(tx, tz, .12, out ix, out iz);
        }
        /// <summary>As a push of the stick towards a place; false: there already.</summary>
        public bool Towards(double tx, double tz, double near, out double ix, out double iz) { Steer(me.x, me.z, tx, tz, out ix, out iz); double d = Hyp(ix, iz); if (d < near) { ix = iz = 0; return false; } ix /= Math.Max(d, .6); iz /= Math.Max(d, .6); return true; }
    }
}
