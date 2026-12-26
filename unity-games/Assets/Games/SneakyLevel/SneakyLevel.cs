using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A toy theatre whose stage is out to trick you. The puppet walks by itself down four boards to the door; a tap makes it jump. Every trick gives itself away:
    /// pins need a jump, a duck under a lamp must be walked into, a spring must be stepped on, a door may be made of cardboard, and the real one may run off.
    /// A room is always the same size; later rooms only run faster. Places are in units: the stage is nine wide, the boards a little over three apart.
    /// </summary>
    public sealed partial class SneakyLevel : Game
    {
        enum K { Pins, Duck, Ball, Fake, Spring, Wheels }
        enum Phase { Open, Play, Flop, Enter, Shut, Out }
        sealed class Trap { public K k; public int floor; public float x0, x, t, pop, roll, late, miss; public bool on, passed, gone, hurt; }
        struct Ticket { public Vector2 p; public int floor; public bool got; public float t; }

        const float WIDE = 4.5f, GAP = 3.3f, TOP = 13.5f, END = 7.9f, WALK = 4, G = 23.9f, UP = 7.42f, HIGH = 8, BOOST = 1.6f, STRIP0 = .6f, STRIP1 = 3.5f, ROLL = 1.3f, BALL = 2.6f; const int FLOORS = 4, HEARTS = 3;
        static float Y(int f) => (FLOORS - 1 - f) * GAP; static int Dir(int f) => f % 2 == 0 ? 1 : -1; static float X(int f, float s) => Dir(f) * (s - WIDE);

        readonly List<Trap> traps = new(); readonly List<Ticket> tickets = new(); Phase phase; float phaseT, x, y, vy, boost, want, doorX, doorT, airT, hintT; int level, hearts, floor, dir, streak, jumps, doors, fooled; bool ground, clean, drop, doorRuns, doorRan, dark; readonly bool[] met = new bool[8], told = new bool[8]; float slow = 1; K lesson; float lessonT = 9;
        /// <summary>For the harness: `set.from=6` starts in that room.</summary>
        public static float from;
        float Pace => 1 + .055f * level + .001f * level * level;

        protected override float OverDelay => 2.2f; protected override float OnlyBack => 99; public override string Hand => "tap"; protected override bool DragMode => false;

        protected override void Begin()
        {
            level = preview ? 6 : Mathf.Max(0, (int)from - 1); hearts = HEARTS; streak = jumps = doors = fooled = 0; want = hintT = flopX = flopY = 0; System.Array.Clear(met, 0, met.Length); System.Array.Clear(told, 0, told.Length); slow = 1; lessonT = 9; lesson = K.Pins; botT = 0; LookBegin(); Room(); phase = Phase.Open; phaseT = .15f;
        }

        // ------------------------------------------------------------------ a room: which tricks stand where
        void Room()
        {
            traps.Clear(); tickets.Clear(); int n = level + 1; floor = 0; dir = 1; x = X(0, .7f); y = Y(0); vy = boost = airT = 0; drop = false; ground = clean = true; doorT = 9; doorRan = false; doorRuns = n == 8 || n > 9 && rng.Chance(.35f); dark = n == 6 || n > 9 && n % 5 == 1; doorX = X(3, 8.3f);
            var known = new List<K> { K.Pins }; if (n > 2) known.Add(K.Duck); if (n > 3 && !dark) known.Add(K.Ball); if (n > 4) known.Add(K.Fake); if (n > 5) known.Add(K.Spring); if (n > 7) known.Add(K.Wheels); int fresh = n switch { 2 => (int)K.Duck, 3 => (int)K.Ball, 4 => (int)K.Fake, 5 => (int)K.Spring, 7 => (int)K.Wheels, _ => -1 };
            int many = n == 1 ? 2 : Mathf.Min(7, 2 + Mathf.CeilToInt(n * .6f)); var per = new int[FLOORS]; if (n == 1) { per[1] = per[2] = 1; } else { if (fresh >= 0) { per[1] = -1; many--; } for (int go = 0; go < 60 && many > 0; go++) { int f = rng.I(FLOORS); if (per[f] < 0 || per[f] > 1 || f == 0 && per[0] > 0 || f == 3 && doorRuns && per[3] > 0 || go < 12 && per[f] > 0) continue; per[f]++; many--; } }
            K last = K.Pins; for (int f = 0; f < FLOORS; f++)
            {
                if (per[f] == 0) { if (n == 1 || rng.Chance(.7f)) tickets.Add(new Ticket { floor = f, p = new Vector2(X(f, f == 3 ? 4.2f : 4.6f), Y(f) + 1.85f) }); continue; }
                if (per[f] < 0) { Put((K)fresh, f, fresh == (int)K.Spring ? 2.3f : 5); continue; }
                for (int i = 0; i < per[f]; i++)
                {
                    K k = known[rng.I(known.Count)]; if (k == last && rng.Chance(.6f)) k = known[rng.I(known.Count)]; bool two = per[f] == 2; if (two && k is K.Ball or K.Spring) k = rng.Chance(.5f) && n > 2 ? K.Duck : K.Pins; if (f == 3 && doorRuns && k is K.Ball or K.Spring or K.Wheels) k = K.Pins; if (two && k == K.Wheels && i == 0) k = K.Pins; last = k;
                    Put(k, f, k == K.Spring ? 2.3f : two ? i == 0 ? rng.R(2.7f, 3.0f) : rng.R(6.0f, 6.4f) - (k == K.Wheels ? ROLL : 0) : f == 3 && doorRuns ? 4.5f : rng.R(3.6f, 5.6f) - (k == K.Wheels ? .8f : 0));
                }
            }
        }
        void Put(K k, int f, float s)
        {
            var t = new Trap { k = k, floor = f, late = rng.G(), miss = rng.F() }; t.x = t.x0 = X(f, k == K.Ball ? 7.4f : s); t.roll = k == K.Ball ? rng.R(.9f, 2.2f) : 0; t.pop = k == K.Pins ? 0 : 1; traps.Add(t);
            if ((k is K.Pins or K.Fake) && rng.Chance(.45f)) Hang(f, t.x); if (k == K.Duck && s > 4 && rng.Chance(.7f)) Hang(f, X(f, s - 2.35f));
        }
        void Hang(int f, float at)
        {
            foreach (var k in tickets) if (k.floor == f && Mathf.Abs(k.p.x - at) < 1.3f) return; tickets.Add(new Ticket { floor = f, p = new Vector2(at, Y(f) + 1.85f) });
        }

        // ------------------------------------------------------------------ the thumb: every touch is a jump, remembered for a moment if it comes a little early
        void Taps() { foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) want = .13f; }
        protected override void Halted() => want = 0;
        void Jump() { want = 0; vy = UP; ground = false; airT = 9; jumps++; Hop(); }

        // ------------------------------------------------------------------ the walk
        void Go(float h)
        {
            foreach (var t in traps) Trick(t, h); doorT += h; float before = x; bool fell = drop; if (drop) x = Mathf.MoveTowards(x, X(floor, .4f), WALK * h); else x += dir * WALK * (boost > 0 ? BOOST : 1) * h; if (ground)
            {
                airT = 0; if ((x - X(floor, END)) * Dir(floor) > 0 && floor < FLOORS - 1) { ground = false; vy = 0; airT = h; }
            }
            else
            {
                airT += h; y += vy * h - .5f * G * h * h; vy -= G * h; bool past = floor < FLOORS - 1 && (x - X(floor, END)) * Dir(floor) > 0; if (past && y < Y(floor) - .05f) { floor++; dir = Dir(floor); boost = 0; drop = true; } else if (!past && vy < 0 && y <= Y(floor)) Land();
            }
            x = Mathf.Clamp(x, -WIDE + .4f, WIDE - .4f);
            if (floor == FLOORS - 1) { if (doorRuns && !doorRan && Mathf.Abs(doorX - x) < 1.75f) { doorRan = true; doorT = 0; RanOff(); } if (doorRan && doorT < .7f) doorX = Mathf.Lerp(X(3, 8.3f), X(3, .8f), Ease.S(doorT / .7f)); else if (Mathf.Abs(doorX - x) < .4f && y < Y(3) + 1) { Entered(); return; } if (x == before && ground && !fell) dir = -dir; }
            for (int i = 0; i < tickets.Count; i++) { var k = tickets[i]; if (k.got || k.floor != floor || (k.p - new Vector2(x, y + .6f)).magnitude > .66f) continue; k.got = true; k.t = 0; tickets[i] = k; AddScore(50); Took(k.p); }
            foreach (var t in traps) if (t.floor == floor && !t.gone && phase == Phase.Play) Meets(t);
        }
        void Land() { drop = false; y = Y(floor); vy = 0; ground = true; boost = 0; airT = 0; Landed(); }
        /// <summary>What a trick does as the puppet comes nearer. All of them start at a distance, so that a faster room gives the same picture in less time.</summary>
        void Trick(Trap t, float h)
        {
            t.t += h; float a = (t.x - x) * dir; bool here = t.floor == floor; switch (t.k)
            {
                case K.Pins: if (!t.on && here && a < 2.6f && ground | a < 1.6f) { t.on = true; t.t = 0; Springs(t); } if (t.on) t.pop = Mathf.Min(1, t.pop + h * 9); break;
                case K.Wheels: if (!t.on && here && a < 2.5f) { t.on = true; t.t = 0; Rolls(t); } if (t.on && t.roll < ROLL) { float d = Mathf.Min(ROLL - t.roll, h * 7.5f); t.roll += d; t.x += dir * d; } break;
                case K.Ball: if (!t.on && here && !t.passed && (x - X(t.floor, 0)) * Dir(t.floor) > t.roll) { t.on = true; Rolls(t); } if (t.on && !t.gone) { t.x -= Dir(t.floor) * BALL * h; if ((t.x - X(t.floor, -.6f)) * Dir(t.floor) < 0) t.gone = true; } break;
            }
        }
        void Meets(Trap t)
        {
            float a = (t.x - x) * dir, h = y - Y(floor), m = Mathf.Abs(a); switch (t.k)
            {
                case K.Pins: case K.Wheels: if (m < .42f && h < .5f && t.pop > .6f) { Fooled(t); return; } break;
                case K.Ball: if (t.on && m < .48f && h < .58f) { Fooled(t); return; } break;
                case K.Fake: if (m < .36f && h < .55f) { t.gone = true; t.t = 0; Fooled(t); return; } break;
                case K.Duck: if (m < .55f && h > .32f) { Fooled(t); return; } if (m < .3f && !t.on) { t.on = true; t.t = 0; Squeak(t); } break;
                case K.Spring: if (a < .06f && a > -.3f && h < .05f && ground) { ground = false; vy = HIGH; boost = 1; t.on = true; t.t = 0; Boing(t); } else if (a < -STRIP0 + .12f && a > -STRIP1 - .12f && h < .5f) { Fooled(t); return; } break;
            }
            if (!t.passed && a < (t.k == K.Spring ? -STRIP1 - .3f : -.75f)) { t.passed = true; if (!met[(int)t.k]) { met[(int)t.k] = true; hintT = 0; if (lesson == t.k) lessonT = 9; } int pay = 10 + 5 * level; AddScore(pay); Past(t, pay); }
        }
        /// <summary>The first fall on a trick never seen before is the joke, not the price: it costs no heart, and a line says what to do.</summary>
        void Fooled(Trap t)
        {
            bool free = !met[(int)t.k] && !told[(int)t.k]; told[(int)t.k] = true; lesson = t.k; lessonT = 0; hintT = 0; if (!free) hearts--; fooled++; clean = false; streak = 0; t.hurt = true; want = 0; phase = Phase.Flop; phaseT = 0; flopX = x; flopY = y; ground = false; boost = 0; Bonk(t, free); if (hearts > 0) return; phase = Phase.Out; Lost(); EndRun();
        }
        float flopX, flopY;
        /// <summary>The strings pull the puppet back to where this board began. What has shown itself stays seen; a ball rolls again, and the first cardboard door is put up again to be jumped.</summary>
        void Again() { x = -dir * 3.95f; y = Y(floor); vy = 0; drop = false; ground = true; phase = Phase.Play; phaseT = 0; foreach (var t in traps) if (t.floor == floor) { t.late = rng.G(); t.miss = rng.F(); if (t.k == K.Ball && !t.passed) { t.on = t.gone = false; t.x = t.x0; } if (t.k == K.Fake && !met[(int)t.k]) t.gone = false; } }
        void Entered()
        {
            phase = Phase.Enter; phaseT = 0; doors++; int pay = 100 * (level + 1); if (clean) { streak++; pay += 50 * (level + 1) * Mathf.Min(5, streak); } bool heart = (level + 1) % 5 == 0 && hearts < HEARTS; if (heart) hearts++; AddScore(pay); Through(pay, heart);
        }

        protected override void Step(float dt)
        {
            float real = dt; phaseT += dt; if (phase != Phase.Flop) lessonT += dt; Lively(dt); if (phase == Phase.Out) { if (preview && phaseT > 2.4f) Restart(true); return; } if (!Bot) Taps(); if (dt <= 0) return; switch (phase)
            {
                case Phase.Open: want = Mathf.Max(0, want - dt); if (phaseT > .5f) { phase = Phase.Play; phaseT = 0; } return;
                case Phase.Flop: want = 0; if (phaseT > .95f) Again(); return;
                case Phase.Enter: want = 0; if (phaseT > .45f) { phase = Phase.Shut; phaseT = 0; Falls(); } return;
                case Phase.Shut: want = 0; if (phaseT > .85f) { level++; Room(); phase = Phase.Open; phaseT = 0; Rises(); } return;
            }
            // the very first pins wait for the thumb, and so does every trick on the second try: the world slows down until it is passed
            slow = 1; if (!Bot && ground && hintT < 2.2f) foreach (var t in traps) if (t.floor == floor && !t.gone && !t.passed && Waits(t)) { slow = .22f / Pace; hintT += real; break; } float k = Pace * slow;
            if (Bot) { if (Due(true)) want = .05f; } int n = Mathf.Max(1, Mathf.CeilToInt(dt * k / .0125f)); float h = dt * k / n; for (int i = 0; i < n && phase == Phase.Play; i++) { if (want > 0 && (ground || airT < .07f)) Jump(); want = Mathf.Max(0, want - dt / n); Go(h); }
        }

        bool Waits(Trap t) => !met[(int)t.k] && (told[(int)t.k] || level == 0 && t.k == K.Pins) && (t.on || t.k is K.Duck or K.Fake or K.Spring) && (t.x - x) * dir is var a && a > .5f && a < (t.k == K.Ball ? 2.8f : 1.9f);

        // ------------------------------------------------------------------ the demo, and what a simulated player goes by
        float botT;
        /// <summary>Is it time to jump? `late` and `miss` were rolled for each trick: how far off the thumb is, and whether this one is fallen for.</summary>
        float heeds = .5f;
        bool Due(bool demo, float sigma = .030f, float fall = 0)
        {
            if (!ground) return false; float v = WALK * Pace * slow; bool calm = true; foreach (var t in traps)
            {
                if (t.floor != floor || t.gone) continue; float a = (t.x - x) * dir, off = t.late * sigma * v; if (a > -.6f && a < 3.6f || t.k == K.Ball && !t.passed) calm = false; if (a < .1f || a > 3.4f) continue; bool fool = t.miss < fall * (met[(int)t.k] ? .35f : told[(int)t.k] ? heeds : 1);
                float at = t.k switch { K.Pins => t.on ? 1.25f : -9, K.Fake => fool ? -9 : 1.25f, K.Wheels => t.on && t.roll >= ROLL || fool ? 1.25f : -9, K.Ball => t.on ? 1.25f * (WALK + BALL) / WALK : -9, _ => fool ? 1.25f : -9 }; if (at > 0 && a <= Mathf.Max(.55f, at + off)) return true;
            }
            foreach (var k in tickets) if (!k.got && k.floor == floor) { float a = (k.p.x - x) * dir; if (a > .3f && a < 1.2f) { bool ok = calm; if (!ok) { ok = true; foreach (var t in traps) if (t.floor == floor && !t.gone) { float b = (t.x - x) * dir; if (t.k != K.Duck || b > -.6f && b < 2.9f) ok &= b < -.6f; } } if (ok) return true; } }
            return false;
        }
    }
}
