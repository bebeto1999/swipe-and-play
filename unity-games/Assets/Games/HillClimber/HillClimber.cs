using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A clay jeep on a slice of land. Hold to drive, let go to brake; in the air holding turns the jeep over backwards and letting go levels it for the landing.
    /// Time empties the tank. Cans, flags, soft landings and flips fill it, so every jump is a choice. Behind each flag lies another land with its own ground and weight.
    /// </summary>
    public sealed partial class HillClimber : Game
    {
        enum Phase { Drive, Crash, Out }
        struct Knot { public float x, y; public int ease; } // how the ground comes here from the knot before: 0 soft, 1 straight, 2 steeper and steeper
        sealed class Thing { public bool star; public Vector2 p; public bool got; public float t; }

        const float H = 1 / 240f, R = .42f, AXLE = .98f, LOW = -.34f, K = 95, DAMP = 9, TOP = 10.5f, PULL = 8.6f, BRAKE = 11, FLIP = 7.6f, CAN = .34f, FLAG = .45f, CRASH = .36f, SPIN = 15, LOWGEAR = .5f; const int LANDS = 5;
        static readonly float[] Weight = { 15, 15, 15, 15, 7.5f }, Grip = { 1.35f, 1.35f, .72f, 1.05f, 1.2f };

        readonly List<Knot> knots = new(); readonly List<Thing> things = new(); readonly List<float> flags = new(); Phase phase; float phaseT, acc, fuel, best, idleT, dryT, airT, turned, paid, flagT, roll; Vector2 p, v; float a, w; int level, flips, softs, crashes, at_; bool on1, on2, on, begun; float parkT; readonly float[] press = new float[2]; readonly bool[] down = new bool[2];
        /// <summary>For the harness: `set.from=3` starts in that land.</summary>
        public static float from;

        protected override float OverDelay => 2f; public override string Hand => "hold"; protected override bool DragMode => false;
        static int Land(int n) => n % LANDS;
        int Here => Land(level); bool Air => airT > .06f;
        /// <summary>How long a full tank lasts: shorter with every flag.</summary>
        float Tank => Mathf.Max(7.5f, 25 - 2.1f * level);

        protected override void Begin()
        {
            level = preview ? 3 : Mathf.Max(0, (int)from - 1); knots.Clear(); things.Clear(); flags.Clear(); knots.Add(new Knot { x = -40, y = 9 }); knots.Add(new Knot { x = -7, y = 0 }); knots.Add(new Knot { x = 9, y = 0 }); made = level; seek = 0; Extend(); Extend();
            p = new Vector2(0, .9f); v = Vector2.zero; a = w = 0; fuel = 1; best = paid = 0; phase = Phase.Drive; phaseT = acc = idleT = dryT = airT = turned = roll = 0; flagT = 9; flips = softs = crashes = 0; on = begun = on2 = false; on1 = finger.held; press[0] = press[1] = 0; down[0] = down[1] = false; at_ = 0; parkT = 0; botHold = false; botT = 0; LookBegin();
        }

        // ------------------------------------------------------------------ the land: a line of knots, longer by one land whenever the next flag comes near
        int made, seek;
        void Knee(float dx, float dy, int ease = 0) { var k = knots[^1]; knots.Add(new Knot { x = k.x + dx, y = k.y + dy, ease = ease }); }
        void Extend()
        {
            int n = made++, land = Land(n); float x0 = knots[^1].x, end = x0 + (n == 0 ? 84 : Mathf.Min(130, 92 + 7 * n)), rough = Mathf.Min(1, n / 9f), steep = land == 2 ? .52f : .80f; bool can = false; int last = -1;
            for (int go = 0; knots[^1].x < end - 16; go++)
            {
                float x = knots[^1].x; if (!can && x > x0 + (end - x0) * .42f) { can = true; Knee(3, 0); things.Add(new Thing { p = new Vector2(x + 1.5f, Ground(x + 1.5f) + .9f) }); }
                int kind = n == 0 ? new[] { 0, 1, 0, 1, 0, 0, 0 }[Mathf.Min(6, go)] : rng.F() < .40f ? 1 : land == 1 && rng.F() < .5f ? 2 : rng.F() < .45f ? 3 : 0; if (kind == last && kind != 0) kind = 0; last = kind; switch (kind)
                {
                    case 0: { float h = rng.R(1.0f, 1.9f + 1.6f * rough), l = Mathf.Max(6.5f, 1.5f * h / steep); Knee(l, h); Knee(l * rng.R(.9f, 1.2f), -h * rng.R(.8f, 1.15f)); break; }
                    case 1: { float h = n == 0 ? 1.25f : rng.R(1.3f, 1.8f + .7f * rough), l = 2 * h / (land == 2 ? .50f : .56f); Knee(3, 0); float bx = knots[^1].x + l, by = knots[^1].y + h; Knee(l, h, 2); Knee(.7f, -h * .9f, 1); Knee(3.5f, -.4f); Knee(9, -h * .9f); Knee(4, 0); for (int i = 0; i < 3; i++) things.Add(new Thing { star = true, p = new Vector2(bx + 1.8f + i * 1.7f, by + 1.25f + (i == 1 ? .30f : 0)) }); break; }
                    case 2: { int many = 3 + rng.I(3); for (int i = 0; i < many; i++) { Knee(1.15f, .34f + .1f * rough); Knee(1.15f, -.34f - .1f * rough); } Knee(2, 0); break; }
                    default: { float h = rng.R(2.6f, 3.6f + 2.4f * rough), l = 1.5f * h / steep; Knee(l, h); Knee(3, .1f); Knee(l * 1.25f, -h * rng.R(.7f, 1)); break; }
                }
            }
            Knee(5, 0); flags.Add(knots[^1].x); Knee(9, 0);
        }
        int Seg(float x) { seek = Mathf.Clamp(seek, 1, knots.Count - 1); while (seek < knots.Count - 1 && knots[seek].x < x) seek++; while (seek > 1 && knots[seek - 1].x > x) seek--; return seek; }
        float Ground(float x) { int i = Seg(x); var b = knots[i]; var c = knots[i - 1]; float u = Mathf.Clamp01((x - c.x) / (b.x - c.x)); return c.y + (b.y - c.y) * (b.ease == 0 ? u * u * (3 - 2 * u) : b.ease == 1 ? u : u * u); }
        float Slope(float x) { int i = Seg(x); var b = knots[i]; var c = knots[i - 1]; float u = Mathf.Clamp01((x - c.x) / (b.x - c.x)); return (b.y - c.y) / (b.x - c.x) * (b.ease == 0 ? 6 * u * (1 - u) : b.ease == 1 ? 1 : 2 * u); }

        // ------------------------------------------------------------------ the thumb: either one holds
        protected override void Halted() => on1 = on2 = false;
        protected override void TouchedBack() => on1 = finger.held;
        void Taps() { foreach (var e in touches) switch (e.type) { case Bridge.Ev.Down: on1 = tapped = true; break; case Bridge.Ev.Down2: on2 = tapped = true; break; case Bridge.Ev.Up: case Bridge.Ev.Cancel: on1 = false; break; case Bridge.Ev.Up2: case Bridge.Ev.Cancel2: on2 = false; break; } }
        bool tapped;

        // ------------------------------------------------------------------ the jeep: a body on two springy wheels, always stepped in the same small steps
        static Vector2 Turn(Vector2 q, float a) { float c = Mathf.Cos(a), s = Mathf.Sin(a); return new Vector2(q.x * c - q.y * s, q.x * s + q.y * c); }
        static float Wrap(float r) => Mathf.Repeat(r + Mathf.PI, 2 * Mathf.PI) - Mathf.PI;
        /// <summary>One small step. At walking pace the jeep has a low gear and bites: from rest it climbs the steepest slope there is, so nobody stays stuck on a hill.</summary>
        void Small()
        {
            float g = Weight[Here], mu = Grip[Here]; var f = new Vector2(0, -g); float tq = 0; bool dry = fuel <= 0, gas = on && !dry; int feet = 0; if (gas || dry) parkT = 0; else if (parkT > .25f) { v = Vector2.zero; w = 0; return; }
            for (int i = 0; i < 2; i++)
            {
                var r = Turn(new Vector2(i == 0 ? -AXLE : AXLE, LOW), a); var c = p + r; float s = Slope(c.x), q = 1 / Mathf.Sqrt(1 + s * s); var n = new Vector2(-s * q, q); var t = new Vector2(q, s * q); float d = R - (c.y - Ground(c.x)) * q; down[i] = d > 0; press[i] = Mathf.Max(0, d); if (d <= 0) continue; feet++;
                var vc = v + w * new Vector2(-r.y, r.x); float vn = Vector2.Dot(vc, n), vt = Vector2.Dot(vc, t), N = Mathf.Max(0, K * d + (d > .22f ? 420 * (d - .22f) : 0) - DAMP * vn), slow = Mathf.Clamp01(1 - vt / 3.5f), F = gas ? PULL * .5f * (Mathf.Clamp(1.25f - vt / TOP, -.2f, 1) + LOWGEAR * slow) * (g / 15 * .5f + .5f) : dry ? -vt * .12f : Mathf.Clamp(-vt * 60, -BRAKE * .5f, BRAKE * .5f);
                float hold = gas ? Mathf.Lerp(mu, Mathf.Max(mu, 1.5f), slow) : mu; F = Mathf.Clamp(F, -hold * N, hold * N); f += n * N + t * F; tq += (r.x * n.y - r.y * n.x) * N + (r.x * t.y - r.y * t.x) * F * .55f;
            }
            // bumper and belly only scrape; hung up on a sharp lip the belly carries straight up and the gas drags the jeep off it
            for (int i = 0; i < 3; i++) { var r = Turn(new Vector2(i == 0 ? -1.35f : i == 1 ? 1.4f : 0, i == 2 ? -.38f : -.05f), a); var c = p + r; float s = Slope(c.x), q = 1 / Mathf.Sqrt(1 + s * s), d = (Ground(c.x) - c.y) * q; if (d <= 0) continue; bool hung = i == 2 && gas && feet < 2 && v.x < 2; var n = hung ? Vector2.up : new Vector2(-s * q, q); if (hung) f.x += 7; var vc = v + w * new Vector2(-r.y, r.x); float N = Mathf.Max(0, 300 * d - 10 * Vector2.Dot(vc, n)); f += n * N; tq += (r.x * n.y - r.y * n.x) * N; }
            if (feet > 0) { if (airT > .06f) Landed(); airT = 0; turned = 0; w += tq * 1.35f * H; w *= 1 - 1.6f * H; }
            else
            {
                airT += H; if (gas && Air) w = Mathf.MoveTowards(w, FLIP, SPIN * H); else if (Air) { float to = Mathf.Atan(Slope(p.x + Mathf.Clamp(v.x * .28f, -3, 3))); w += Mathf.Clamp(Wrap(to - a) * 34 - w * 10, -30, 30) * H; } w += tq * H; turned += w * H;
            }
            parkT = feet == 2 && !gas && !dry && v.sqrMagnitude < .02f && Mathf.Abs(w) < .1f ? parkT + H : 0; v += f * H; v.x = Mathf.Clamp(v.x, -9, 15); p += v * H; a += w * H; if (p.x < -4) { p.x = -4; v.x = Mathf.Max(0, v.x); } roll += v.x / R * H;
            for (int i = 0; i < 3; i++) { var c = p + Turn(new Vector2(i == 0 ? -.75f : i == 1 ? .45f : -.15f, i == 2 ? .98f : .92f), a); if (c.y < Ground(c.x) + .02f) { Crashed(); return; } }
        }
        void Landed()
        {
            float off = Mathf.Abs(Wrap(a - Mathf.Atan(Slope(p.x)))); if (off > .75f || phase != Phase.Drive) return; int round = Mathf.FloorToInt((Mathf.Abs(turned) + 1.1f) / (2 * Mathf.PI)); if (round > 0) { flips += round; int pay = 100 * round * round; AddScore(pay); Fill(.16f * round); Flipped(round, pay); } else if (airT > .5f && off < .24f) { softs++; AddScore(40); Fill(.09f); Soft(); } else if (airT > .25f) Thud(off);
        }
        void Fill(float by) { fuel = Mathf.Min(1, fuel + by); dryT = 0; }
        void Crashed() { crashes++; fuel = Mathf.Max(0, fuel - CRASH); phase = Phase.Crash; phaseT = 0; crashA = Wrap(a); crashP = p; v = Vector2.zero; w = 0; Bump(); }
        float crashA; Vector2 crashP;
        void Upright() { phase = Phase.Drive; phaseT = 0; a = Mathf.Atan(Slope(p.x)); p.y = Ground(p.x) + 1.0f; v = w == 0 ? Vector2.zero : v; airT = turned = 0; }

        protected override void Step(float dt)
        {
            phaseT += dt; flagT += dt; tapped = false; if (!Bot) Taps(); Lively(dt); if (phase == Phase.Out) { if (preview && phaseT > 2.4f) Restart(true); return; } if (dt <= 0) return; if (Bot) Demo(dt); on = Bot ? botHold : on1 || on2 || tapped; if (on) begun = true; idleT += dt;
            if (phase == Phase.Crash) { float u = Mathf.Min(1, phaseT / .8f); p = crashP + new Vector2(0, 1.5f * Mathf.Sin(u * 3.14f)); a = Mathf.Lerp(crashA, Mathf.Atan(Slope(p.x)), Ease.S(u)); if (u >= 1) Upright(); Burn(dt); return; }
            acc = Mathf.Min(acc + dt, .1f); while (acc >= H && phase == Phase.Drive) { acc -= H; Small(); }
            if (p.x > best) { best = p.x; int m = Mathf.FloorToInt(best); if (m > paid) { AddScore((m - (int)paid) * 5); paid = m; } }
            foreach (var t in things) { t.t += t.got ? dt : 0; if (t.got || Mathf.Abs(t.p.x - p.x) > (t.star ? .95f : 1.4f) || Mathf.Abs(t.p.y - p.y) > (t.star ? 1.15f : 7)) continue; t.got = true; if (t.star) { AddScore(20); Star(t.p); } else { Fill(CAN); Can(t.p); } }
            if (p.x > flags[at_ = Mathf.Min(level - made + flags.Count, flags.Count - 1)]) { level++; flagT = 0; int pay = 100 * level; AddScore(pay); Fill(FLAG); Extend(); Flagged(pay); }
            Burn(dt);
        }
        void Burn(float dt)
        {
            if (!begun && idleT < 5) return; if (fuel > 0) { fuel = Mathf.Max(0, fuel - dt / Tank); if (fuel <= 0) Dry(); return; } dryT += dt; if (phase == Phase.Drive && (dryT > .8f && v.magnitude < .35f && !Air || dryT > 6)) { phase = Phase.Out; phaseT = 0; Lost(); EndRun(); }
        }

        // ------------------------------------------------------------------ the demo, and what a simulated player goes by
        bool botHold; float botT;
        /// <summary>Seconds until the jeep comes down if nothing touches it.</summary>
        float Fall() { var q = p; var u = v; float g = Weight[Here]; for (float t = 0; t < 3; t += .02f) { q += u * .02f; u.y -= g * .02f; if (q.y < Ground(q.x) + .75f) return t; } return 3; }
        /// <summary>Hold? On the ground yes; in the air only for a turn that will be finished in time. `spare` is how much time a player wants to have left.</summary>
        bool Want(float spare)
        {
            if (!Air) return true; if (turned > .9f) return turned < 2 * Mathf.PI - .85f; float up = Mathf.Max(0, FLIP - w) / SPIN, togo = 2 * Mathf.PI - .6f - turned - (w + FLIP) * .5f * up; return Fall() > up + togo / FLIP + spare;
        }
        void Demo(float dt) => botHold = Want(.02f);
    }
}
