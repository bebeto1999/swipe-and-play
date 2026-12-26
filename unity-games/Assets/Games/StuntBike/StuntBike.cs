using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A stunt show with a hen on a motorbike. Hold for speed and leave the ramp inside the green band; in the air slide the thumb to turn over, bring it back to level out.
    /// Every jump is wider and its landing shorter. The crowd wishes for a trick that pays double. Three crashes end the show, or the grand finale after thirty jumps.
    /// </summary>
    public sealed partial class StuntBike : Game
    {
        enum Phase { Run, Air, Roll, Crash, Out } enum Wish { None, Back, Front, Double }
        /// <summary>One jump. x counts from the lip of its ramp.</summary>
        struct Jump { public float gap, wide, run, v0, v1, mid; public int thing; public Wish wish; }
        const float G = 7.5f, SLOWEST = .6f, FASTEST = 1.24f, GAS = 1 / 3.8f, COAST = 1 / 11f, LIP = 3, RAMP = 8, TAN = 2 * LIP / RAMP, SPIN = 8.2f, STEP = 1 / 240f, SOFT = .85f, NICE = .20f, FREE = 12, FULL = 62; const int LIVES = 3, THINGS = 5, JUMPS = 30;

        Jump j; Phase phase; float phaseT, x, y, v, vy, a, w, turned, most, least, acc, x0; int n, level, lives, landed, streak, flips, nice; bool held, begun; float thumb, home, wasX; string how = ""; Jump was; bool again;
        /// <summary>For the harness: `set.from=8` starts at that jump.</summary>
        public static float from;
        protected override float OverDelay => 2f; public override string Hand => "hold"; protected override bool DragMode => true;

        protected override void Begin()
        {
            n = preview ? 3 : Mathf.Max(0, (int)from - 1); lives = LIVES; landed = streak = flips = nice = 0; x0 = 0; begun = false; on1 = held = finger.held; on2 = second = false; x1 = thumb = home = finger.pos.x; restT = 0; botGas = false; botLean = 0; botPlan = 0; j = Make(n); phase = Phase.Run; phaseT = acc = 0; how = ""; Line(); v = j.mid * SLOWEST; LookBegin();
        }
        void Line() { x = -j.run; y = 0; vy = 0; a = w = turned = most = least = 0; }

        // ------------------------------------------------------------------ the jumps
        Jump Make(int i)
        {
            level = i; var q = new Jump { gap = Mathf.Min(46, 12 + 2.1f * i), wide = Mathf.Max(3.2f, i < 6 ? 15 - 1.15f * i : 11.4f - .42f * i), thing = i % THINGS }; float lo = 0, hi = 0; for (float t = 6; t < 40; t += .05f) { float at = Lands(q, t); if (at >= q.gap + .25f && at <= q.gap + q.wide * .92f) { if (lo == 0) lo = t; hi = t; } }
            q.v0 = lo; q.v1 = hi; q.mid = (lo + hi) / 2; q.run = q.mid * 2.5f + RAMP; q.wish = i == 0 ? Wish.None : i == 1 ? Wish.Back : i == 2 ? Wish.Front : i % 3 == 2 ? Wish.Double : rng.F() < .5f ? Wish.Back : Wish.Front; return q;
        }
        /// <summary>Height of the way: ramp, hole, landing slope, ground.</summary>
        static float High(in Jump q, float x) { if (x < -RAMP) return 0; if (x <= 0) { float u = 1 + x / RAMP; return LIP * u * u; } if (x < q.gap) return 0; float d = (x - q.gap) / q.wide; return d >= 1 ? 0 : Top(q) * (1 - d) * (1 - d); }
        static float Top(in Jump q) => Mathf.Min(LIP, q.wide * .40f);
        static float Lean(in Jump q, float x) { if (x < -RAMP || x > q.gap + q.wide || x > 0 && x < q.gap) return 0; return x <= 0 ? TAN * (1 + x / RAMP) : -2 * Top(q) / q.wide * (1 - (x - q.gap) / q.wide); }
        /// <summary>Where the bike comes down when it leaves the ramp at this speed. Before the slope it hits its wall or the things in the hole.</summary>
        static float Lands(in Jump q, float v)
        {
            float c = 1 / Mathf.Sqrt(1 + TAN * TAN), vx = v * c, vy = v * c * TAN, x = 0, y = LIP; for (int i = 0; i < 3000; i++) { x += vx * STEP; vy -= G * STEP; y += vy * STEP; if (y <= High(q, x) && x >= q.gap || y <= 0) return x; } return x;
        }

        // ------------------------------------------------------------------ the thumb
        protected override void Halted() => held = on1 = on2 = second = false;
        protected override void TouchedBack() { on1 = held = finger.held; second = false; x1 = thumb = home = finger.pos.x; }
        bool on1, on2, second; float x1, x2, restT, restX;
        void Touch()
        {
            foreach (var e in touches)
            {
                bool two = second; switch (e.type) { case Bridge.Ev.Down: on1 = tapped = true; x1 = e.x; if (!held) { second = false; home = x1; } break; case Bridge.Ev.Down2: on2 = tapped = true; x2 = e.x; if (!held) { second = true; home = x2; } break; case Bridge.Ev.Move: x1 = e.x; break; case Bridge.Ev.Move2: x2 = e.x; break; case Bridge.Ev.Up: case Bridge.Ev.Cancel: on1 = false; break; case Bridge.Ev.Up2: case Bridge.Ev.Cancel2: on2 = false; break; }
                // the thumb that stays takes over, from where it rests
                if (second ? !on2 && on1 : !on1 && on2) second = !second; held = on1 || on2; thumb = second ? x2 : x1; if (second != two) home = thumb;
            }
        }
        bool tapped;
        /// <summary>The middle is where the thumb rests: on the ground it follows a thumb that creeps or has come to rest, and stays behind when a slide begins, so a slide begun before the lip counts whole.</summary>
        void Rest(float dt)
        {
            if (Mathf.Abs(thumb - restX) > 3) { restX = thumb; restT = 0; } else restT += dt; if (phase == Phase.Air) return; if (restT > .4f) home = Mathf.MoveTowards(home, thumb, 500 * dt); else if (Mathf.Abs(thumb - home) < FREE) home = Mathf.MoveTowards(home, thumb, 40 * dt);
        }
        /// <summary>-1 turns over backwards (thumb to the left), 1 forwards.</summary>
        float Slide() { float d = thumb - home; return !held || Mathf.Abs(d) < FREE ? 0 : Mathf.Clamp((d - Mathf.Sign(d) * FREE) / (FULL - FREE), -1, 1); }

        protected override void Step(float dt)
        {
            tapped = false; if (!Bot) Touch(); if (dt > 0 && held) Rest(dt); Lively(dt); phaseT += dt; if (phase == Phase.Out) { if (lives > 0) { v = Mathf.MoveTowards(v, 0, 5 * dt); x += v * dt; } if (preview && phaseT > 2.4f) Restart(true); return; } if (dt <= 0) return; if (Bot) Demo(); bool gas = Bot ? botGas : held || tapped; float lean = Bot ? botLean : Slide(); if (gas) begun = true;
            acc = Mathf.Min(acc + dt, .1f); while (acc >= STEP) { acc -= STEP; Small(gas, lean); }
        }
        void Small(bool gas, float lean)
        {
            const float h = STEP; switch (phase)
            {
                case Phase.Run:
                    v = Mathf.Clamp(v + (gas ? j.mid * GAS : -j.mid * COAST) * h, j.mid * SLOWEST, j.mid * FASTEST); x += v * h / Mathf.Sqrt(1 + Lean(j, x) * Lean(j, x)); y = High(j, x); a = Mathf.Atan(Lean(j, Mathf.Min(0, x)));
                    if (x >= 0) { float c = 1 / Mathf.Sqrt(1 + TAN * TAN); vy = v * c * TAN; v *= c; y = LIP; phase = Phase.Air; phaseT = 0; w = turned = most = least = 0; Off(); } break;
                case Phase.Air:
                    x += v * h; vy -= G * h; y += vy * h; // the bike levels itself out; a small slide only weakens that, a real one turns it over
                    { float off = Off(Mathf.Atan2(vy, v) * .9f), turn = Mathf.SmoothStep(0, 1, Mathf.InverseLerp(.15f, .5f, Mathf.Abs(lean))); bool near = Mathf.Abs(off) < 1.7f; w = Mathf.MoveTowards(w, Mathf.Lerp(near ? Mathf.Clamp(-off * 7, -7, 7) : Mathf.Sign(w) * 5, -lean * SPIN, turn), Mathf.Lerp(near ? 70 : 14, 46, turn) * h); }
                    a += w * h; turned = a - Mathf.Atan2(vy, v); most = Mathf.Max(most, turned); least = Mathf.Min(least, turned); if (y <= High(j, x) && x >= j.gap || y <= 0) Down(); break;
                case Phase.Roll:
                    v = Mathf.MoveTowards(v, j.mid * .8f, 6 * h); x += v * h; y = High(j, x); a = Mathf.LerpAngle(a * Mathf.Rad2Deg, Mathf.Atan(Lean(j, x)) * Mathf.Rad2Deg, 9 * h) * Mathf.Deg2Rad; if (x > j.gap + j.wide + 7 && phaseT > .75f) Next(n + 1); break;
                case Phase.Crash: v *= 1 - 1.3f * h; vy -= 20 * h; x += v * h; y += vy * h; a -= 7 * h * Mathf.Min(1, v * .3f); if (y < 0) { y = 0; vy = vy < -3 ? -vy * .42f : 0; } if (phaseT > 1.5f) { if (lives > 0) Next(n); else { phase = Phase.Out; phaseT = 0; Lost(); EndRun(); return; } } break;
            }
        }
        /// <summary>How far the bike is turned away from an angle, the short way round.</summary>
        float Off(float to) => Mathf.Repeat(a - to + Mathf.PI, 2 * Mathf.PI) - Mathf.PI;
        void Down()
        {
            float off = Mathf.Abs(Off(Mathf.Atan(Lean(j, x)))); bool fits = x > j.gap + .12f && x <= j.gap + j.wide * .97f; if (!fits || off > SOFT) { how = !fits ? x < j.gap + .2f ? "TOO SHORT" : "TOO FAR" : "UPSIDE DOWN"; if (fits && off < 1.6f) how = "TOO STEEP"; lives--; streak = 0; phase = Phase.Crash; phaseT = 0; vy = 6; v = Mathf.Min(v, 9); y = Mathf.Max(y, .05f); Bump(); return; }
            // whole turns against the way it flew, or as it stands on the slope: whichever saw more
            int stands = Mathf.RoundToInt((a - Mathf.Atan(Lean(j, x))) / (2 * Mathf.PI)), back = Mathf.Max(stands, Mathf.FloorToInt((most + SOFT) / (2 * Mathf.PI))), front = Mathf.Max(-stands, Mathf.FloorToInt((-least + SOFT) / (2 * Mathf.PI))), all = back + front; bool wished = j.wish switch { Wish.Back => back > 0, Wish.Front => front > 0, Wish.Double => all > 1, _ => false }; bool good = off < NICE; int trick = 100 * all * all * (wished ? 2 : 1), pay = 100 + 20 * n + trick;
            if (good) { streak++; nice++; pay += 25 * Mathf.Min(streak, 4); } else streak = 0; landed++; flips += all; AddScore(pay); float mid = Mathf.Atan(Lean(j, x)); a = mid + Off(mid); phase = Phase.Roll; phaseT = 0; y = High(j, x); Landed(all, back > 0, wished, good, pay);
        }
        void Next(int i) { if (i >= JUMPS) { how = "GRAND FINALE"; AddScore(1000 * lives); phase = Phase.Out; phaseT = 0; Finale(); EndRun(); return; } float at = x; was = j; wasX = x0; again = i == n; n = i; x0 += at; j = Make(i); Line(); x0 += j.run; phase = Phase.Run; phaseT = 0; v = Mathf.Max(j.mid * SLOWEST, Mathf.Min(v, j.mid * .85f)); acc = 0; Dressed(); }

        // ------------------------------------------------------------------ the demo, and what a simulated player goes by
        bool botGas; float botLean; int botPlan;
        /// <summary>Speed the bike would have at the lip if the thumb let go now.</summary>
        float Coast() { float t = Mathf.Max(0, -x) / Mathf.Max(1, v); return v - j.mid * COAST * t; }
        float Left() { float px = x, py = y, q = vy; for (float t = 0; t < 6; t += .02f) { px += v * .02f; q -= G * .02f; py += q * .02f; if (py <= High(j, px) && px >= j.gap || py <= 0) return t; } return 6; }
        /// <summary>Which way the thumb should be: turn while a whole turn still fits, with `spare` seconds to level out.</summary>
        float Turn(int dir, float spare, float early = 0)
        {
            float full = 2 * Mathf.PI, stop = full - 1.1f - early * SPIN, done = Mathf.Repeat(-dir * turned, full); if (done > .5f && done < stop) return dir; return Left() > (stop - (done > .5f ? done - full : done)) / SPIN + .30f + early + spare ? dir : 0;
        }
        int Wanted => j.wish == Wish.Front ? 1 : -1;
        void Demo() { botGas = phase == Phase.Run && Coast() < j.mid; botLean = phase == Phase.Air ? Turn(Wanted, .10f) : 0; }
    }
}
