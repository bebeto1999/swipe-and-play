using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A sprout with a lantern in a night garden. The swarm comes out of the dark towards the light; the lantern throws sparks by itself at whatever is inside
    /// its light. The fallen leave dew; enough dew and two flowers open in the grass: walking into one takes its gift. At dawn the swarm goes up in petals, and
    /// the next night is worse. Places are in metres: x to the right, y up the screen.
    /// </summary>
    public sealed partial class NightSwarm : Game
    {
        enum K { Mote, Hop, Dash, Puff, Queen }
        enum G { Spark, Bees, Thorns, Seeds, Light, Heart, Dew }
        enum Phase { Night, Dawn, Out }
        sealed class Foe { public K k; public Vector2 p, v, push, dir; public float hp, max, r, t, hit, cd, seed, say, yaw, seedHit = -9; public int mode; }
        struct Shot { public Vector2 p, v; public float t; public int through; public Foe last; }
        struct Drop { public Vector2 p; public float t; public bool fly; public int n; }
        struct Seed { public Vector2 p; public float t; }
        struct Flower { public Vector2 p; public G g; public float t; public int gone; }

        const float NIGHT = 45, DAWN = 3.6f, WALK = 3.35f, ME = .27f, SAFE = 1.7f; const int MOST = 5, HEARTS = 3;
        static readonly float[] HP = { 1, 2.2f, 3.2f, 6, 62 }, SIZE = { .27f, .33f, .38f, .50f, .95f }; static readonly int[] PAY = { 10, 20, 30, 50, 500 }, WET = { 1, 1, 2, 3, 14 };

        readonly List<Foe> foes = new(); readonly List<Shot> shots = new(); readonly List<Drop> dew = new(); readonly List<Seed> seeds = new(); readonly List<Flower> flowers = new(); readonly int[] have = new int[7];
        Phase phase; float phaseT, clock, spawnT, sparkT, thornT, orbit, walked, safe, slow, hurtT; int level, hearts, wet, need, owed, picks, sent, queens; Vector2 me, vel, face; bool first; int keepA, keepB; float restT;

        protected override float OverDelay => 2.4f;
        /// <summary>How far the lantern shines, which is also how far the sparks reach.</summary>
        float Reach => 3.0f + .28f * have[(int)G.Light];
        float Pull => 1.15f + .40f * have[(int)G.Light];
        float Pace => WALK * (1 + .05f * have[(int)G.Light]);
        float Worse => Mathf.Pow(1.95f, level);

        protected override void Begin()
        {
            foes.Clear(); shots.Clear(); dew.Clear(); seeds.Clear(); flowers.Clear(); System.Array.Clear(have, 0, 7); have[0] = 1; phase = Phase.Night; phaseT = clock = 0; spawnT = .6f; sparkT = .5f; thornT = 1.5f; orbit = walked = safe = slow = hurtT = 0; level = owed = picks = sent = queens = 0;
            hearts = HEARTS; wet = 0; need = 5; me = vel = Vector2.zero; face = Vector2.up; first = true; stick = stick2 = default; keepA = keepB = -1; restT = 0; botT = 0; botDir = Vector2.zero; if (Bot) { level = 0; clock = 21; have[0] = 2; have[1] = 2; have[3] = 1; need = 12; } LookBegin();
            // a few to begin with, in sight but not near
            for (int i = 0; i < 4; i++) Add(K.Mote, Turn(new Vector2(0, 5), i * 90 + 40));
            if (preview) for (int i = 0; i < 16; i++) { var f = Add(i % 5 == 4 ? K.Dash : i % 3 == 2 ? K.Hop : K.Mote, Turn(new Vector2(0, 4.2f + i % 4 * 1.1f), i * 67)); f.t = 1; } if (preview) for (int i = 0; i < 9; i++) dew.Add(new Drop { p = Turn(new Vector2(0, 1.8f + i % 3 * .6f), i * 43), t = 1, n = 1 });
        }
        static Vector2 Turn(Vector2 v, float deg) { float a = deg * Mathf.Deg2Rad, c = Mathf.Cos(a), s = Mathf.Sin(a); return new Vector2(v.x * c - v.y * s, v.x * s + v.y * c); }

        // ------------------------------------------------------------------ the thumb: a floating stick that follows
        struct Stick { public bool on; public Vector2 from, at; }
        Stick stick, stick2; const float FULL = 34, SLACK = 5;
        void Thumbs()
        {
            foreach (var e in touches)
            {
                var p = new Vector2(e.x, e.y); switch (e.type)
                {
                    case Bridge.Ev.Down: stick = new Stick { on = true, from = p, at = p }; break;
                    case Bridge.Ev.Move: Pull_(ref stick, p); break;
                    case Bridge.Ev.Up: case Bridge.Ev.Cancel: stick.on = false; break;
                    case Bridge.Ev.Down2: stick2 = new Stick { on = true, from = p, at = p }; break;
                    case Bridge.Ev.Move2: Pull_(ref stick2, p); break;
                    case Bridge.Ev.Up2: case Bridge.Ev.Cancel2: stick2.on = false; break;
                }
            }
            if (!finger.held && !stick2.on) stick.on = false;
        }
        // a pause forgets the thumbs; the touch that goes on is a thumb again from its first moment
        protected override void Halted() { stick = stick2 = default; }
        protected override void TouchedBack() { if (finger.held) stick = new Stick { on = true, from = finger.start, at = finger.pos }; }
        static void Pull_(ref Stick s, Vector2 p) { if (!s.on) return; s.at = p; var d = p - s.from; if (d.magnitude > FULL * 1.5f) s.from = p - d.normalized * FULL * 1.5f; }
        /// <summary>The thumb that pulls hardest leads, so that changing hands leaves no gap.</summary>
        Vector2 Wish() { Vector2 a = stick.on ? stick.at - stick.from : default, b = stick2.on ? stick2.at - stick2.from : default; if (b.sqrMagnitude > a.sqrMagnitude) a = b; float m = a.magnitude; return m < SLACK ? default : a / m * Mathf.Min(1, (m - SLACK) / (FULL - SLACK) + .25f); }

        // ------------------------------------------------------------------ the swarm
        Foe Add(K k, Vector2 off) { var f = new Foe { k = k, p = me + off, r = SIZE[(int)k], seed = rng.F() * 10, cd = rng.R(.6f, 1.8f) }; f.hp = f.max = HP[(int)k] * (k == K.Mote ? 1 + .6f * (Worse - 1) : Worse); f.dir = -off.normalized; foes.Add(f); return f; }
        /// <summary>Just outside what any phone shows, more often on the side the sprout walks to.</summary>
        Vector2 Edge() { for (int i = 0; i < 12; i++) { float a = rng.R(0, 360); var d = Turn(Vector2.up, a); if (vel.sqrMagnitude > 1 && Vector2.Dot(d, vel.normalized) < rng.R(-1.3f, .7f)) continue; float k = Mathf.Min(5.3f / Mathf.Max(.01f, Mathf.Abs(d.x)), (d.y > 0 ? 8.2f : 6.2f) / Mathf.Max(.01f, Mathf.Abs(d.y))); return d * k; } return new Vector2(0, 8.2f); }
        K Kind() { float n = clock / NIGHT + level * .8f, u = rng.F(); if (n > .66f && u < .07f + .05f * level) return K.Puff; if (n > .46f && u < .20f + .06f * level) return K.Dash; if (n > .22f && u < .48f) return K.Hop; return K.Mote; }
        void Come(float dt)
        {
            if (phase != Phase.Night) return; clock += dt; int cap = Mathf.Min(130, 40 + 30 * level); float rate = (1.2f + 3.4f * clock / NIGHT) * (1 + .95f * level); spawnT -= dt * rate;
            while (spawnT <= 0) { spawnT += 1; if (foes.Count < cap) Add(Kind(), Edge()); }
            if (queens <= level && clock > NIGHT * .60f) { queens++; Add(K.Queen, new Vector2(0, 8.2f)); QueenComes(); }
            if (clock >= NIGHT) Morning();
        }
        void Morning()
        {
            phase = Phase.Dawn; phaseT = 0; foreach (var f in foes) { AddScore(PAY[(int)f.k] / 2); sent++; Gone(f, true); } foes.Clear(); shots.Clear(); seeds.Clear(); AddScore(1000 * (level + 1)); if (hearts < MOST) hearts++; for (int i = 0; i < dew.Count; i++) { var d = dew[i]; d.fly = true; dew[i] = d; } Dawned();
        }
        void Evening() { level++; phase = Phase.Night; phaseT = clock = 0; spawnT = .4f; Night(); }

        void Hurt(Foe f, float dmg, Vector2 push) { f.hp -= dmg; f.hit = .12f; f.push += push * (f.k == K.Queen ? .12f : f.k == K.Puff ? .5f : 1); if (f.hp > 0) Struck(f); }
        void Clean()
        {
            for (int i = foes.Count - 1; i >= 0; i--) if (foes[i].hp <= 0)
            {
                var f = foes[i]; foes[i] = foes[^1]; foes.RemoveAt(foes.Count - 1); sent++; AddScore(PAY[(int)f.k] * (level + 1)); Gone(f, false); int n = WET[(int)f.k]; for (int j = 0; j < n; j++) dew.Add(new Drop { p = f.p + (n > 1 ? rng.Disc() * (.3f + .06f * n) : default), n = 1 });
                if (f.k == K.Puff) for (int j = 0; j < 3; j++) { var m = Add(K.Mote, f.p - me + Turn(new Vector2(0, .4f), j * 120 + f.seed * 36)); m.push = Turn(new Vector2(0, 5), j * 120 + f.seed * 36); }
            }
        }
        void Swarm(float dt)
        {
            for (int i = 0; i < foes.Count; i++)
            {
                var f = foes[i]; f.t += dt; f.hit -= dt; f.cd -= dt; f.say -= dt; var to = me - f.p; float d = to.magnitude; var u = to / Mathf.Max(.01f, d); float quick = level == 0 ? .66f + .36f * Mathf.Min(1, clock / 32) : 1.05f + .15f * (level - 1); Vector2 go = default;
                switch (f.k)
                {
                    case K.Mote: go = (u + new Vector2(-u.y, u.x) * .55f * Mathf.Sin(f.t * 3 + f.seed * 6)) * (1.55f + .45f * Mathf.Repeat(f.seed, 1)) * quick; break;
                    // hops: a rest, then a leap that cannot turn
                    case K.Hop: if (f.cd <= 0) { f.mode ^= 1; f.cd = f.mode == 1 ? .42f : .55f + .3f * Mathf.Repeat(f.seed, 1); f.dir = u; } go = f.mode == 1 ? f.dir * 4.3f * quick : default; break;
                    // walks up, stops and points, then rushes straight on
                    case K.Dash: if (f.mode == 0) { go = u * 1.35f * quick; if (d < 3.6f && f.cd <= 0) { f.mode = 1; f.cd = .62f; f.dir = u; Points(f); } } else if (f.mode == 1) { if (f.cd > .22f) f.dir = u; if (f.cd <= 0) { f.mode = 2; f.cd = .62f; } } else { go = f.dir * 7.6f; if (f.cd <= 0) { f.mode = 0; f.cd = 1.6f; } } break;
                    case K.Puff: go = u * 1.05f * quick; break;
                    case K.Queen: if (f.mode == 0) { go = u * 1.25f; if (f.cd <= 0) { f.mode = 1; f.cd = .8f; f.dir = u; Points(f); } } else if (f.mode == 1) { if (f.cd > .25f) f.dir = u; if (f.cd <= 0) { f.mode = 2; f.cd = .75f; } } else { go = f.dir * 6.2f; if (f.cd <= 0) { f.mode = 0; f.cd = 2.2f; for (int j = 0; j < 4; j++) if (foes.Count < 150) { var m = Add(K.Mote, f.p - me); m.push = Turn(f.dir * 5, j * 90 + 45); } } } break;
                }
                f.v = go; f.p += (go + f.push) * dt; f.push *= Mathf.Exp(-7 * dt);
                // nobody is left behind: who falls too far back comes round to the other side
                if (d > 11 && f.k != K.Queen) f.p = me + Edge(); else if (d > 12) f.p = me + u * -8;
            }
            // they keep a little apart
            for (int i = 0; i < foes.Count; i++) for (int j = i + 1; j < foes.Count; j++) { var a = foes[i]; var b = foes[j]; float dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, r = (a.r + b.r) * .85f, q = dx * dx + dy * dy; if (q > r * r || q < 1e-6f) continue; q = Mathf.Sqrt(q); float o = (r - q) * Mathf.Min(1, dt * 12) * .5f / q; if (a.k != K.Queen) a.p -= new Vector2(dx, dy) * o; if (b.k != K.Queen) b.p += new Vector2(dx, dy) * o; }
            if (safe > 0 || phase != Phase.Night) return; foreach (var f in foes) if (f.hp > 0 && (f.p - me).magnitude < f.r * .82f + ME) { Ouch(); break; }
        }
        void Ouch()
        {
            hearts--; safe = SAFE; hurtT = 0; foreach (var f in foes) { var d = f.p - me; float m = d.magnitude; if (m < 3.2f) { f.push += d / Mathf.Max(.1f, m) * (9 - 1.8f * m); if (f.k == K.Dash || f.k == K.Queen) { f.mode = 0; f.cd = 1.2f; } } }
            Hit(); if (hearts > 0) return; phase = Phase.Out; phaseT = 0; flowers.Clear(); stick = stick2 = default; Lost(); EndRun();
        }

        // ------------------------------------------------------------------ what the lantern and its helpers do by themselves
        void Fight(float dt)
        {
            if (phase != Phase.Night) return; int n = have[0]; sparkT -= dt; if (sparkT <= 0)
            {
                int sent0 = 0; float reach = Reach; for (int i = 0; i < n; i++) { Foe b = null; float bd = reach; foreach (var f in foes) { if (f.say > 0) continue; float d = (f.p - me).magnitude - f.r; if (d < bd) { bd = d; b = f; } } if (b == null) { if (i == 0) break; foreach (var f in foes) { float d = (f.p - me).magnitude - f.r; if (d < bd) { bd = d; b = f; } } if (b == null) break; } b.say = .3f; var at = Lantern; float fly = (b.p - at).magnitude / 11; shots.Add(new Shot { p = at, v = (b.p + b.v * fly * .8f - at).normalized * 11, through = n >= 4 ? 1 : 0 }); sent0++; }
                foreach (var f in foes) f.say = 0; if (sent0 > 0) { sparkT = .62f - .035f * n; Shoot(sent0); } else sparkT = .05f;
            }
            float dmg = 1 + .22f * (n - 1); for (int i = shots.Count - 1; i >= 0; i--)
            {
                var s = shots[i]; s.t += dt; var a = s.p; s.p += s.v * dt; bool end = s.t > .55f; foreach (var f in foes) { if (f.hp <= 0 || f == s.last) continue; var ab = s.p - a; float u = Mathf.Clamp01(Vector2.Dot(f.p - a, ab) / Mathf.Max(1e-5f, ab.sqrMagnitude)); if ((a + ab * u - f.p).magnitude < f.r + .14f) { Hurt(f, dmg, s.v.normalized * 2.4f); s.last = f; if (s.through-- <= 0) { end = true; break; } } }
                if (end) { shots[i] = shots[^1]; shots.RemoveAt(shots.Count - 1); } else shots[i] = s;
            }
            int bees = have[1]; if (bees > 0) { orbit += dt * 3.6f; for (int i = 0; i < Bees; i++) { var b = Bee(i); foreach (var f in foes) if (f.hp > 0 && f.t - f.seedHit > .38f && (f.p - b).magnitude < f.r + .20f) { f.seedHit = f.t; Hurt(f, 1 + .28f * bees, (f.p - me).normalized * 3); Stung(b); } } }
            int th = have[2]; if (th > 0 && (thornT -= dt) <= 0) { thornT = 2.3f - .12f * th; float r = Thorn; Ring(r); foreach (var f in foes) { var d = f.p - me; float m = d.magnitude; if (m < r + f.r) Hurt(f, 1.4f + .75f * th, d / Mathf.Max(.1f, m) * 5); } }
            int se = have[3]; if (se > 0 && walked > 1.35f - .11f * se) { walked = 0; seeds.Add(new Seed { p = me }); }
            for (int i = seeds.Count - 1; i >= 0; i--) { var s = seeds[i]; s.t += dt; bool pop = s.t > 4; if (s.t > .3f) foreach (var f in foes) if ((f.p - s.p).magnitude < f.r + .42f) { pop = true; break; } if (pop) { float r = 1.0f + .10f * se; Pop(s.p, r); foreach (var f in foes) { var d = f.p - s.p; if (d.magnitude < r + f.r) Hurt(f, 1.5f + .6f * se, d.normalized * 4); } seeds.RemoveAt(i); } else seeds[i] = s; }
        }
        int Bees => 1 + have[1]; Vector2 Bee(int i) => me + Turn(new Vector2(1.28f + .07f * have[1], 0), orbit * Mathf.Rad2Deg + i * 360f / Bees); float Thorn => 1.55f + .17f * have[2];
        Vector2 Lantern => me + new Vector2(face.x >= 0 ? .42f : -.42f, .1f);

        // ------------------------------------------------------------------ dew and flowers
        void Gather(float dt)
        {
            for (int i = dew.Count - 1; i >= 0; i--)
            {
                var d = dew[i]; d.t += dt; var to = me - d.p; float m = to.magnitude; if (d.t > .25f && m < Pull) d.fly = true; if (d.fly) d.p += to / Mathf.Max(.01f, m) * Mathf.Min(m, (5 + 14 * Mathf.Min(1, d.t)) * dt);
                if (d.fly && m < .35f) { AddScore(5); wet++; Drink(); dew[i] = dew[^1]; dew.RemoveAt(dew.Count - 1); if (wet >= need) { wet -= need; picks++; need = 5 + 5 * picks; owed++; } } else dew[i] = d;
            }
            if (dew.Count > 90) dew.RemoveAt(0);
            if (owed > 0 && flowers.Count == 0 && phase != Phase.Out && (restT -= dt) <= 0) Open();
            for (int i = flowers.Count - 1; i >= 0; i--)
            {
                var f = flowers[i]; f.t += dt; if (f.gone == 0 && f.t > .35f && (f.p - me).magnitude < .72f) { f.gone = 1; for (int j = 0; j < flowers.Count; j++) if (j != i) { var o = flowers[j]; o.gone = 2; o.t = 0; flowers[j] = o; } f.t = 0; flowers[i] = f; owed--; slow = 0; keepA = keepB = -1; restT = 0; Take(f.g, f.p); return; }
                if (f.gone == 0 && (f.p - me).magnitude > 6.5f) { flowers.Clear(); restT = 4; return; } if (f.gone > 0 && f.t > .4f) flowers.RemoveAt(i); else flowers[i] = f;
            }
        }
        /// <summary>Two flowers open, one on each side, at the same distance; time all but stands while there is a choice to read, once for each gift. Who walks away finds the same two again after a while, in full time.</summary>
        void Open()
        {
            if (keepA >= 0) { Flowers(); return; } var bag = new List<G>(); for (int i = 0; i < 5; i++) if (have[i] < MOST) { bag.Add((G)i); if (have[i] > 0 && i > 0) bag.Add((G)i); } if (hearts < HEARTS) { bag.Add(G.Heart); bag.Add(G.Heart); } if (picks == 1) { bag.Clear(); bag.Add(G.Bees); bag.Add(G.Thorns); } while (bag.Count < 1) bag.Add(G.Dew);
            var a = bag[rng.I(bag.Count)]; bag.RemoveAll(g => g == a); var b = bag.Count > 0 ? bag[rng.I(bag.Count)] : a == G.Dew ? G.Heart : G.Dew; if (b == G.Heart && hearts >= MOST) b = G.Dew;
            keepA = (int)a; keepB = (int)b; slow = 2.6f; Flowers();
        }
        void Flowers() { flowers.Add(new Flower { p = me + new Vector2(-2.05f, .75f), g = (G)keepA }); flowers.Add(new Flower { p = me + new Vector2(2.05f, .75f), g = (G)keepB }); Opens(); }
        void Take(G g, Vector2 at) { if (g == G.Heart) hearts = Mathf.Min(MOST, hearts + 1); else if (g == G.Dew) AddScore(500 * (level + 1)); else have[(int)g]++; if (g == G.Thorns) thornT = .15f; first = false; Taken(g, at); }

        protected override void Step(float dt)
        {
            Lively(dt); phaseT += dt; if (phase == Phase.Out) { if (Bot && !autoplay && phaseT > 2.6f) Restart(true); Drift(dt); return; }
            Thumbs(); if (dt <= 0) return; var wish = Bot ? BotWish(dt) : Wish(); slow = Mathf.Max(0, slow - dt); float world = slow > 0 ? .16f : 1, mine = slow > 0 ? .62f : 1; int n = Mathf.Max(1, Mathf.CeilToInt(dt / .0168f)); float h = dt / n;
            for (int i = 0; i < n && phase != Phase.Out; i++)
            {
                vel = Vector2.Lerp(vel, wish * Pace, Ease.K(16, h)); if (vel.sqrMagnitude > .04f) face = vel.normalized; me += vel * mine * h; walked += vel.magnitude * mine * h; safe = Mathf.Max(0, safe - h * world); hurtT += h;
                Come(h * world); if (phase == Phase.Dawn && phaseT > DAWN) Evening(); Fight(h * world); Clean(); Swarm(h * world); Gather(h);
            }
        }
        void Drift(float dt) { foreach (var f in foes) { var d = f.p - me; f.t += dt; f.hit -= dt; if (d.magnitude > 1.3f + f.r) f.p -= d.normalized * dt * .8f; } }

        // ------------------------------------------------------------------ the demo's own way through: of sixteen ways the one with the most room and the most dew
        float botT; Vector2 botDir;
        Vector2 BotWish(float dt) { botT -= dt; if (botT <= 0) { botT = .10f + .25f * clumsy; botDir = Think(clumsy * .3f, 1); } return botDir; }
        Vector2 Think(float noise, float far)
        {
            Vector2 goal = default; float gw = 0; if (flowers.Count > 1 && flowers[0].gone == 0) { int a = Rank(flowers[0].g), b = Rank(flowers[1].g); goal = flowers[a >= b ? 0 : 1].p - me; gw = 3; } else { float bs = 0; foreach (var d in dew) { var o = d.p - me; float m = o.magnitude; float s = 1 / (1 + m); foreach (var e in dew) if ((e.p - d.p).sqrMagnitude < 1) s += .06f / (1 + m); if (s > bs) { bs = s; goal = o; } } gw = bs > 0 ? 1.1f : 0; }
            Vector2 best = default; float bv = -1e9f; for (int i = 0; i <= 16; i++)
            {
                var w = i == 16 ? Vector2.zero : Turn(Vector2.up, i * 22.5f); float v = w.magnitude > 0 ? gw * Vector2.Dot(w, goal.normalized) + .25f * Vector2.Dot(w, vel) / WALK : -.1f; for (int k = 1; k <= 3; k++) { float t = k * .22f * far; var p = me + w * Pace * t; foreach (var f in foes) { var q = f.p + (f.k == K.Dash && f.mode > 0 || f.k == K.Queen && f.mode > 0 ? f.dir * 7 * Mathf.Max(0, t - (f.mode == 1 ? f.cd : 0)) : f.v * t); float m = (q - p).magnitude - f.r - ME; if (m < 1.6f) v -= (f.k == K.Queen ? 1.6f : .9f) * (1.6f - m) * (1.6f - m) * (m < .15f ? 3 : 1) / k; } } v += noise * rng.G() * 3; if (v > bv) { bv = v; best = w; }
            }
            return best;
        }
        int Rank(G g) => g == G.Heart ? hearts < 2 ? 9 : 3 : g == G.Dew ? 0 : g == G.Light ? 2 : g == G.Spark ? 5 : 4;
    }
}
