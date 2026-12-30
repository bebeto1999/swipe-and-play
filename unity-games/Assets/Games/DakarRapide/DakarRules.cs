using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// What the run is about, without a picture: clients wait at the roadside, each wants to the place of its colour; stop beside them, stop at the place, get paid. Fast, without a bump and with a full car pays more.
    /// Francs are the score. Fuel runs out ever faster and costs more every time, and when it is gone the run is over. Money comes only from clients who arrive and from what lies on the road, so standing still or driving in circles earns nothing.
    /// </summary>
    public sealed class DakarRules
    {
        public enum Ev { Board, Drop, Coin, Mango, Cafe, Crash, Scrape, Bump, Drift, Push, Pump, Pumped, Low, Empty, Over, NoSeat, Gone }
        public struct Event { public Ev kind; public int n, pay; public Vector2 at; public Color c; public bool fast, smooth, full; }
        public const int SEATS = 4; public const float RING = 6.5f, /* who stands still this near has arrived too: clients walk the last steps */ NEAR = 11.5f, SLOW = 4.5f, CALL = 15;
        public struct Client { public bool on; public DakarMap.Spot at; public Vector2 stop, stand, p; public bool runs; public int to; public float fare, far, wait, seed; }
        public struct Rider { public int to; public float fare, far, t, seed; public bool smooth, full; }
        public struct Thing { public int kind; /* 0 coin, 1 mango, 2 café Touba */ public Vector2 p; public float gone; }
        public struct Other { public int e; public bool back; public float s, v, h, stun; public Vector2 p, push; public int kind; }

        public readonly DakarMap map; public readonly DakarCar car = new(); public readonly Rng rng; public readonly List<Event> events = new();
        public const int WAIT = 5; public readonly Client[] clients = new Client[WAIT]; public readonly List<Rider> riders = new(); public readonly List<Thing> things = new(); public readonly Other[] others;
        public readonly DakarMap.Spot[] places, pumps; public readonly Vector2[] placeAt, placeStand, pumpAt, pumpStand;
        public float T, fuel = 100, stars, since; /** <summary>How many clients in a row arrived fast and unshaken: each makes the next one pay a quarter more, up to double.</summary> */ public int streak; public int francs, earned, spent, visits, served, crashes; public bool over, empty, pumping, low; float purse, still, sinceHit = 9; int spawned;

        public DakarRules(DakarMap map, int seed, bool traffic = true)
        {
            this.map = map; rng = new Rng(seed);
            places = new[] { Mid(6, 11, .5f, -1), Mid(1, 2, .5f, -1), Mid(3, 4, .55f, -1), Mid(17, 18, .5f, 1), Mid(10, 15, .5f, 1) }; pumps = new[] { Mid(7, 8, .5f, 1), Mid(14, 19, .45f, -1) };
            placeAt = new Vector2[places.Length]; placeStand = new Vector2[places.Length]; for (int i = 0; i < places.Length; i++) { placeAt[i] = map.At(places[i]); placeStand[i] = Kerb(places[i], 2.4f); } pumpAt = new Vector2[pumps.Length]; pumpStand = new Vector2[pumps.Length]; for (int i = 0; i < pumps.Length; i++) { pumpAt[i] = map.At(pumps[i]); pumpStand[i] = Kerb(pumps[i], 3); }
            car.Set(map.On(EdgeOf(5, 6), 3, out _) + new Vector2(2.6f, 0), 0);
            for (int i = 0; i < WAIT; i++) Wait(i); others = new Other[traffic ? 13 : 0]; for (int i = 0; i < others.Length; i++) { ref var o = ref others[i]; o.kind = i % 5 == 4 ? 2 : i % 3 == 0 ? 1 : 0; do { o.e = rng.I(map.edges.Count); o.s = rng.F() * map.edges[o.e].len; o.back = rng.Chance(.5f); Lane(ref o, 1); } while ((o.p - car.p).magnitude < 34); }
            for (int i = 0; i < 9; i++) Lay(0); for (int i = 0; i < 4; i++) Lay(1); for (int i = 0; i < 3; i++) Lay(2);
        }
        int EdgeOf(int a, int b) { for (int i = 0; i < map.edges.Count; i++) if (map.edges[i].a == a && map.edges[i].b == b) return i; throw new System.Exception($"no street {a}-{b}"); }
        /// <summary>A stop on the street between two crossings: side 1 is right of the way from a to b.</summary>
        DakarMap.Spot Mid(int a, int b, float t, int side) { int e = EdgeOf(a, b); return new DakarMap.Spot { e = e, s = t * map.edges[e].len, side = side * (map.edges[e].half - 3.2f) }; }
        Vector2 Kerb(DakarMap.Spot q, float beyond) { q.side = Mathf.Sign(q.side) * (map.edges[q.e].half + beyond); return map.At(q); }

        // ------------------------------------------------------------------ who waits where
        void Wait(int i)
        {
            ref var c = ref clients[i]; spawned++; for (int tries = 0; tries < 400; tries++)
            {
                DakarMap.Spot q; if (spawned == 1) q = Mid(5, 6, .52f, 1); else { int e = rng.I(map.edges.Count); var g = map.edges[e]; if (g.len < 30) continue; q = new DakarMap.Spot { e = e, s = rng.R(14, g.len - 14), side = (rng.Chance(.5f) ? 1 : -1) * (g.half - 3.2f) }; }
                var at = map.At(q); if (spawned > 1) { if ((at - car.p).magnitude < 32) continue; if (spawned % 5 != 0 && tries < 250 && map.Way(car.p, car.F, q, null) > 80) continue; } bool near = false; for (int k = 0; k < WAIT; k++) near |= k != i && clients[k].on && (clients[k].stop - at).magnitude < 30; foreach (var p in placeAt) near |= (p - at).magnitude < 20; foreach (var p in pumpAt) near |= (p - at).magnitude < 20; if (near && tries < 300) continue;
                int to = rng.I(places.Length); if (spawned == 1) to = 0; float far = map.Far(q, places[to]); if (spawned > 1 && (far < 40 || far > 105) && tries < 300) continue; bool same = false; for (int k = 0; k < WAIT; k++) same |= k != i && clients[k].on && clients[k].to == to; foreach (var r in riders) same |= r.to == to; if (same != rng.Chance(.4f) && tries < 200) continue;
                c = new Client { on = true, at = q, stop = at, stand = Kerb(q, 1.3f), p = Kerb(q, 1.3f), to = to, far = far, fare = Mathf.Round((70 + far * 1.5f) / 25) * 25, seed = rng.F() }; return;
            }
        }
        void Lay(int kind)
        {
            for (int tries = 0; tries < 60; tries++)
            {
                int e = rng.I(map.edges.Count); var g = map.edges[e]; float side = rng.R(-1, 1) * (g.half - 2.4f); if (kind == 0) { float s0 = rng.R(10, Mathf.Max(11, g.len - 26)); var q = map.At(new DakarMap.Spot { e = e, s = s0, side = side }); if ((q - car.p).magnitude < 30 || Crowded(q)) continue; float sway = rng.R(-1.6f, 1.6f); for (int i = 0; i < 5; i++) things.Add(new Thing { kind = 0, p = map.At(new DakarMap.Spot { e = e, s = s0 + i * 3.4f, side = Mathf.Clamp(side + sway * Mathf.Sin(i * .9f), -g.half + 1.6f, g.half - 1.6f) }) }); return; }
                var p = map.At(new DakarMap.Spot { e = e, s = rng.R(10, g.len - 10), side = side }); if ((p - car.p).magnitude < 30 || Crowded(p)) continue; things.Add(new Thing { kind = kind, p = p }); return;
            }
        }
        bool Crowded(Vector2 p) { foreach (var t in things) if ((t.p - p).sqrMagnitude < 90) return true; return false; }

        // ------------------------------------------------------------------ the others on the road
        void Lane(ref Other o, float k)
        {
            var g = map.edges[o.e]; var p = map.On(o.e, o.back ? g.len - o.s : o.s, out var dir); if (o.back) dir = -dir; float side = g.half * .48f; var q = p + new Vector2(dir.y, -dir.x) * side; var c = DakarMap.N[DakarMap.ROUND]; var f = q - c; if (f.magnitude < 14.5f) q = c + (f.sqrMagnitude < 1 ? Vector2.up : f.normalized) * 14.5f; q += o.push; o.p = Vector2.Lerp(o.p, q, k);
            float want = Mathf.Atan2(dir.x, dir.y), off = Mathf.Repeat(want - o.h + Mathf.PI, 2 * Mathf.PI) - Mathf.PI; o.h += off * k;
        }
        void Drive(float dt)
        {
            for (int i = 0; i < others.Length; i++)
            {
                ref var o = ref others[i]; var g = map.edges[o.e]; float top = o.kind == 2 ? 2.6f : o.kind == 1 ? 7 : 6; o.stun = Mathf.Max(0, o.stun - dt); var f = new Vector2(Mathf.Sin(o.h), Mathf.Cos(o.h)); bool stop = o.stun > 0; var to = car.p - o.p; float ahead = Vector2.Dot(to, f), aside = Mathf.Abs(to.x * f.y - to.y * f.x); if (ahead > 0 && ahead < 9 && aside < 2.6f) stop = true;
                for (int k = 0; k < others.Length && !stop; k++) if (k != i) { var u = others[k].p - o.p; float a = Vector2.Dot(u, f); if (a > 0 && a < 6.5f && Mathf.Abs(u.x * f.y - u.y * f.x) < 1.8f && (k < i || Vector2.Dot(f, new Vector2(Mathf.Sin(others[k].h), Mathf.Cos(others[k].h))) > .3f)) stop = true; }
                o.v = Mathf.MoveTowards(o.v, stop ? 0 : top, (stop ? 16 : 5) * dt); o.s += o.v * dt; o.push *= Mathf.Exp(-1.6f * dt); if (o.s >= g.len) { o.s -= g.len; int n = o.back ? g.a : g.b; int pick = -1, seen = 0; for (int k = 0; k < map.edges.Count; k++) if (k != o.e && (map.edges[k].a == n || map.edges[k].b == n)) { seen++; if (rng.I(seen) == 0) pick = k; } o.e = pick; o.back = map.edges[pick].b == n; }
                Lane(ref o, Ease.K(5, dt));
                // against the car rapide
                for (int k = -1; k <= 1; k += 2) for (int j = -1; j <= 1; j += 2) { var q = car.p + car.F * (1.35f * k); var d = o.p + f * ((o.kind == 2 ? 1.2f : .95f) * j) - q; float r = 2.3f, l = d.magnitude; if (l >= r || l < .01f) continue; d /= l; float vn = Vector2.Dot(car.v - f * o.v, d); var off = d * (r - l); o.push += off * .7f; o.p += off * .7f; car.p -= off * .4f; if (vn > 0 && o.stun <= .2f) { o.push += d * (1 + vn * .16f); car.v -= d * vn * .45f; car.sp = Vector2.Dot(car.v, new Vector2(Mathf.Sin(car.a), Mathf.Cos(car.a))); if (car.sp < 0) car.sp = 0; if (vn > 4 && sinceHit > .5f) { o.stun = 1.6f; car.roll.v += (Vector2.Dot(d, car.R) > 0 ? 1 : -1) * 1.2f; Hurt(Ev.Bump, q + d, vn); } } }
            }
        }
        void Hurt(Ev kind, Vector2 at, float how) { sinceHit = 0; crashes++; if (riders.Count > 0) streak = Mathf.Max(0, streak - 1); for (int i = 0; i < riders.Count; i++) { var r = riders[i]; r.smooth = false; riders[i] = r; } events.Add(new Event { kind = kind, at = at, n = Mathf.RoundToInt(how) }); }

        // ------------------------------------------------------------------ one step
        public float Burn => (car.gas ? 1.2f : .45f) * (1 + T / 85); public float Price => 3.2f * (1 + .65f * visits);
        bool aiming;
        /// <summary>The thumb has just gone up: is there a stop ahead that somebody wants? Then the brakes are measured for it.</summary>
        float Ahead()
        {
            float best = 0, bd = 99; void Look(Vector2 at) { var d = at - car.p; var f = new Vector2(Mathf.Sin(car.a), Mathf.Cos(car.a)); float ah = Vector2.Dot(d, f), si = Mathf.Abs(d.x * f.y - d.y * f.x), need = car.sp * car.sp / 92; if (ah > 1 && ah > need - 4 && ah < 9 + car.sp * .75f && si < 6.2f && ah < bd) { bd = ah; best = Mathf.Max(ah, need); } }
            foreach (var r in riders) Look(placeAt[r.to]); if (riders.Count < SEATS) for (int i = 0; i < WAIT; i++) if (clients[i].on) Look(clients[i].stop); if (fuel < 80 && purse > 40) foreach (var p in pumpAt) Look(p); return best;
        }
        public void Step(float dt, bool gas, float steer)
        {
            events.Clear(); if (over || dt <= 0) return; T += dt; sinceHit += dt; since += dt; if (fuel <= 0) gas = false; if (gas || fuel <= 0) aiming = false; else if (!aiming) { aiming = true; car.goal = Ahead(); } if (!aiming) car.goal = 0; car.ease = Mathf.Lerp(.80f, 1, T / 25); car.Step(dt, gas, steer, map, riders.Count / (float)SEATS); if (car.began) events.Add(new Event { kind = Ev.Drift, at = car.p }); if (car.pushed > 0) events.Add(new Event { kind = Ev.Push, n = car.pushed, at = car.p });
            if (car.hit > 8 && sinceHit > .5f) Hurt(Ev.Crash, car.hitAt, car.hit); else if (car.hit > 1.2f) events.Add(new Event { kind = Ev.Scrape, at = car.hitAt, n = (int)car.hit }); Drive(dt);
            for (int i = 0; i < riders.Count; i++) { var r = riders[i]; r.t += dt; if (riders.Count == SEATS) r.full = true; riders[i] = r; }
            // stops
            if (car.sp < SLOW)
            {
                for (int i = 0; i < places.Length; i++) if ((car.p - placeAt[i]).magnitude < (car.sp < .8f ? NEAR : RING)) for (int k = riders.Count - 1; k >= 0; k--) if (riders[k].to == i)
                {
                    var r = riders[k]; riders.RemoveAt(k); bool fast = r.t < r.far / 8.2f + 4; int pay = Mathf.RoundToInt(r.fare * (1 + (fast ? .5f : 0) + (r.smooth ? .25f : 0) + (r.full ? .5f : 0)) * (1 + .25f * Mathf.Min(4, streak)) / 5) * 5; streak = fast && r.smooth ? streak + 1 : fast || r.smooth ? streak : 0; served++; stars += 1 + (fast ? 1 : 0) + (r.smooth ? .5f : 0) + (r.full ? 1 : 0); Earn(pay); fuel = Mathf.Min(100, fuel + (fast ? 13 : 7)); empty = false; events.Add(new Event { kind = Ev.Drop, n = i, pay = pay, at = placeAt[i], fast = fast, smooth = r.smooth, full = r.full });
                }
                for (int i = 0; i < WAIT; i++) if (clients[i].on && (car.p - clients[i].p).magnitude < 3.4f) { if (riders.Count >= SEATS) { if (still < .1f) events.Add(new Event { kind = Ev.NoSeat, at = clients[i].stop }); continue; } var c = clients[i]; riders.Add(new Rider { to = c.to, fare = c.fare, far = c.far, smooth = true, seed = c.seed }); clients[i].on = false; events.Add(new Event { kind = Ev.Board, n = i, at = c.p }); Wait(i); }
            }
            for (int i = 0; i < WAIT; i++) if (clients[i].on) { ref var c = ref clients[i]; bool call = car.sp < 7 && riders.Count < SEATS && (car.p - c.stop).magnitude < CALL; var goal = call ? car.p : c.stand; var d = goal - c.p; float gap = d.magnitude; c.runs = gap > .3f; if (c.runs) c.p += d / gap * Mathf.Min(gap, (call ? 9.5f : 3) * dt); }
            still = car.sp < .4f ? still + dt : 0; bool was = pumping; pumping = false; for (int i = 0; i < pumps.Length; i++) if (car.sp < SLOW && (car.p - pumpAt[i]).magnitude < (car.sp < .8f ? NEAR : RING) && fuel < (was ? 100 : 90) && purse >= 1) { pumping = true; float n = Mathf.Min(60 * dt, Mathf.Min(100 - fuel, purse / Price)); fuel += n; purse = Mathf.Max(0, purse - n * Price); spent = Mathf.RoundToInt(earned - purse); francs = Mathf.FloorToInt(purse); empty = false; }
            if (pumping && !was) events.Add(new Event { kind = Ev.Pump, at = car.p }); if (was && !pumping) { visits++; events.Add(new Event { kind = Ev.Pumped, at = car.p }); } if (!pumping) fuel = Mathf.Max(0, fuel - Burn * dt); bool l = fuel < 28; if (l && !low) events.Add(new Event { kind = Ev.Low }); low = l;
            if (fuel <= 0 && !empty) { empty = true; events.Add(new Event { kind = Ev.Empty, at = car.p }); } if (empty && car.sp < .3f) { over = true; events.Add(new Event { kind = Ev.Over, at = car.p }); }
            // what lies on the road
            int coins = 0, mango = 0, cafe = 0; for (int i = things.Count - 1; i >= 0; i--) { var t = things[i]; if (Mathf.Min((t.p - car.p - car.F * 1.2f).sqrMagnitude, (t.p - car.p + car.F * 1.2f).sqrMagnitude) < 4.4f) { things.RemoveAt(i); if (t.kind == 0) Earn(5); else if (t.kind == 1) Earn(25); else car.push = Mathf.Max(car.push, 2.2f); events.Add(new Event { kind = t.kind == 0 ? Ev.Coin : t.kind == 1 ? Ev.Mango : Ev.Cafe, at = t.p }); } else { if (t.kind == 0) coins++; else if (t.kind == 1) mango++; else cafe++; } }
            if (since > 2) { since = 0; if (coins < 32) Lay(0); if (mango < 4) Lay(1); if (cafe < 3) Lay(2); }
        }
        void Earn(int n) { purse += n; earned += n; francs = Mathf.FloorToInt(purse); }

        // ------------------------------------------------------------------ where to go next: what the arrows on the road show
        /// <summary>0 to 4 a place, 10 to 12 a client, 20 and up a filling station, -1 nothing.</summary>
        public int Aim(int was, List<Vector2> way)
        {
            int best = -1; float bd = 1e9f; void Look(int id, DakarMap.Spot q, float k) { float l = map.Way(car.p, car.F, q, null) * k - (id == was ? 45 : 0); if (l < bd) { bd = l; best = id; } }
            bool need = fuel < 30 && purse > 60; if (need) for (int i = 0; i < pumps.Length; i++) Look(20 + i, pumps[i], .5f); if (!need || fuel > 14) { for (int k = 0; k < riders.Count; k++) Look(riders[k].to, places[riders[k].to], 1); if (riders.Count < SEATS) for (int i = 0; i < WAIT; i++) if (clients[i].on) Look(10 + i, clients[i].at, riders.Count == 0 ? 1 : 1.9f); }
            if (best >= 0 && way != null) map.Way(car.p, car.F, SpotOf(best), way); return best;
        }
        public DakarMap.Spot SpotOf(int id) => id >= 20 ? pumps[id - 20] : id >= 10 ? clients[id - 10].at : places[id]; public Vector2 StopOf(int id) => id >= 20 ? pumpAt[id - 20] : id >= 10 ? clients[id - 10].stop : placeAt[id];
    }
}
