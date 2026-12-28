using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A small felt mouse rides wind-up toys over a play-mat road. Drag to steer, lift to leap; the circle ahead shows where the leap comes down.
    /// The key in the toy's back is the clock: land on a key and it winds up again.
    /// All toys ahead trot at one speed, so z is counted in their frame: they stand still in it, the ridden toy gains on them, and the road runs back.
    /// </summary>
    public sealed partial class TickTrot : Game
    {
        enum Sfx { Leap = 1, Land, Key, Honk, Quack, Croak, Bump, Blocks, Stutter, Tumble, Plane, Out }
        const float ROAD = 3.5f, AIR = .9f, SLOW = .62f, STOP = .8f, PX = 7.6f / 412;

        sealed class Toy { public int kind; public float x, z, y, yaw, phase, wind = 1, full = 5, still, born, fall, back, push, lean; public bool ridden, off, wound; }
        struct Block { public float x, z; public int kind; public bool gone; }
        readonly List<Toy> toys = new(); readonly List<Block> blocks = new();
        //                                  elephant  duck   frog
        static readonly float[] HW = { 1.10f, .78f, .74f }, HL = { 1.50f, 1.05f, .95f }, TOP = { 1.78f, 1.36f, 1.12f }, TURN = { 6.0f, 8.0f, 9.0f }, KEY = { .62f, .42f, .40f }; // KEY: how far behind the middle the key stands
        const float SEAT = .32f;

        Toy on; Vector3 m, slip; float want, runT, road, lastZ, nextBlock, sprint, sinceLand, moved, pace, lane; bool leaping, ended, dragged; float least = .08f; float leapT, reach, high, x0, y0, z0, zEnd; float help, keyHelp, yEnd; Toy fresh; int leaps, chain, metres, level, tumbles, keys; float rescue, endT; string why = ""; public string how => why;

        protected override bool DragMode => true;
        protected override bool AnyThumb => true; protected override void TouchedBack() { dragged = false; moved = 0; least = OnlyBack; } public override string Hand => "drag";
        protected override float OnlyBack => .5f; // the lift is the leap
        protected override float OverDelay => 1.6f;

        /// <summary>After the end everything on the road comes to rest together.</summary>
        float Halt => ended ? Mathf.Clamp01(1 - endT * 1.4f) : 1;
        float Hard => Mathf.Clamp01(runT / 90);
        float Trot => 9 + 6 * Hard;
        /// <summary>How much faster than the others the ridden toy is.</summary>
        float Gain => 1.5f + 1.9f * Hard + sprint;
        float Spring() { float s = 5 * Mathf.Exp(-runT / 76); if (runT > 95) s *= Mathf.Exp(-(runT - 95) / 22); return s; }
        float Reach(int kind) => 4.8f + 2.4f * Hard + (kind == 2 ? 1.2f : 0);
        float Help => Mathf.Lerp(1.0f, .22f, leaps / 4f);
        float KeyHelp => Mathf.Lerp(.95f, .42f, Mathf.Clamp01(leaps / 10f));

        protected override void Begin()
        {
            toys.Clear(); blocks.Clear(); runT = road = sprint = moved = lane = endT = rescue = 0; sinceLand = 9; there = -9; pace = 1; leaping = ended = dragged = markKey = false; markOn = null; leapT = reach = high = x0 = y0 = z0 = zEnd = 0; leaps = chain = metres = level = tumbles = keys = 0; why = ""; nextBlock = 260; botT = 0; aim = fresh = null; help = keyHelp = yEnd = 0; botOff = 0; hesitate = 0;
            on = new Toy { kind = 0, ridden = true, full = Spring(), y = 0, born = -9 }; toys.Add(on); lastZ = 0.6f; m = new Vector3(0, TOP[0], SEAT); slip = Vector3.zero; want = 0; Fill(); Dress(); SetCamera(1);
        }

        // ------------------------------------------------------------------ the toys ahead
        void Fill()
        {
            while (lastZ < m.z + 34)
            {
                float n = Hard; lastZ += Mathf.Lerp(4.5f, 5.0f, n) + rng.R(0, .5f); float range = Mathf.Lerp(1.2f, 2.6f, Mathf.Clamp01(runT / 40)); lane = Mathf.Clamp(lane + rng.R(-range, range), -ROAD + .9f, ROAD - .9f); int k = Pick(); float hw = HW[k]; lane = Mathf.Clamp(lane, -ROAD + hw, ROAD - hw); toys.Add(new Toy { kind = k, x = lane, z = lastZ, phase = rng.F() * 6.28f, born = T });
                if (rng.Chance(.30f)) { int j = Pick(); float side = lane > 0 ? -1 : 1, x = lane + side * (hw + HW[j] + rng.R(.5f, 1.6f)); if (Mathf.Abs(x) < ROAD - HW[j] + .2f) toys.Add(new Toy { kind = j, x = x, z = lastZ + rng.R(-.5f, .8f), phase = rng.F() * 6.28f, born = T }); }
            }
        }
        int Pick() { float f = rng.F(), few = Mathf.Lerp(.85f, .22f, Mathf.Clamp01(runT / 55)); if (runT < 6 && !preview) return f < .8f ? 0 : 1; return f < few ? 0 : f < few + (1 - few) * .55f ? 1 : 2; }
        float X(Toy t, float ahead = 0) => t.kind == 1 && !t.ridden && !t.off ? t.x + Mathf.Sin((T + ahead) * 2.4f + t.phase) * .45f * Halt : t.x;
        static float Hop(Toy t, float time) => t.kind == 2 && !t.off ? .34f * Mathf.Abs(Mathf.Sin(time * 6.5f + t.phase)) * (t.ridden ? Mathf.Clamp01(t.wind * 4) : 1) : 0;

        // ------------------------------------------------------------------ one step
        protected override void Step(float dt)
        {
            pace = Mathf.MoveTowards(pace, leaping ? SLOW : 1, dt * 6); if (leaping && leapT == 0) pace = SLOW; float w = dt * pace; sinceLand += dt; sprint = Mathf.MoveTowards(sprint, 0, w * 1.6f); if (!ended) runT += dt; road += Trot * w * Halt;
            Others(w); Animate(dt); if (ended) { endT += dt; m.z -= Trot * .5f * dt * Mathf.Clamp01(1 - endT * 1.4f); m.y = Mathf.Max(.35f, m.y - 5 * dt); if (preview && endT > 1.1f) { Restart(true); return; } SetCamera(dt); return; }
            bool lift; if (Bot) lift = BotPlay(dt); else { if (!finger.held && !finger.up) least = .08f; if (finger.held) { float d = finger.delta.x; moved += Mathf.Abs(d) + Mathf.Abs(finger.delta.y); if (moved > 7) dragged = true; want = Mathf.Clamp(want + d * PX, -ROAD, ROAD); } lift = finger.up && finger.heldTime > least && dragged; }
            if (rescue > 0) { Rescue(dt); return; }
            if (leaping) Fly(w); else Ride(w, lift); if (!ended && rescue <= 0) { Fill(); int at = Mathf.FloorToInt((road + m.z) * .5f); if (at > metres) { AddScore(at - metres); metres = at; } level = Mathf.FloorToInt(runT / 10); } SetCamera(dt);
        }

        void Ride(float w, bool lift)
        {
            var t = on; float left = t.wind * t.full; bool stopped = t.wind <= 0; t.wind = Mathf.Max(0, t.wind - w / t.full); float go = stopped ? Mathf.Clamp01(1 - t.still / STOP) : 1; t.z += (Gain * go - Trot * (1 - go) * .5f) * w;
            float x = t.x, vx = Mathf.Clamp((want - x) * 14, -TURN[t.kind], TURN[t.kind]) * (stopped ? .4f : 1); float edge = ROAD - HW[t.kind] * .7f; t.x = Mathf.Clamp(x + vx * w, -edge, edge); t.lean = Mathf.Lerp(t.lean, vx, Ease.K(10, w)); if (Mathf.Abs(want) > edge) want = Mathf.Sign(want) * edge; float wad = t.kind == 1 ? Mathf.Sin(T * 7) * .10f : 0;
            m = new Vector3(t.x + wad, TOP[t.kind] + Hop(t, T), t.z + SEAT) + slip; slip *= Mathf.Exp(-11 * w); if (stopped) { t.still += w; if (t.still > STOP) { Tumble("stopped"); return; } } else if (left > .9f && t.wind * t.full <= .9f) Stutter();
            foreach (var o in toys) { if (o == t || o.off) continue; float dz = o.z - t.z, dx = X(o) - t.x, min = HW[o.kind] + HW[t.kind]; if (Mathf.Abs(dz) < HL[o.kind] + HL[t.kind] - .2f && Mathf.Abs(dx) < min) { float s = dx >= 0 ? 1 : -1; o.x += s * (min - Mathf.Abs(dx)) * Ease.K(16, w); if (T - o.push > .6f) { o.push = T; Shove(o); } } }
            // the first three leaps only go where there is a back to land on; a back that was there a moment ago, when the player read LIFT NOW!, still counts
            if (leaps < 3) { if (Under(t.x, t.z + Reach(t.kind), Help, AIR, out _, out _) != null) there = T; if (lift && T - there > (Bot ? 0 : GRACE)) lift = false; }
            if (lift && sinceLand > .5f || lift && sinceLand > .25f && leaps == 0) Leap();
        }

        const float GRACE = .2f; float there = -9;
        void Leap()
        {
            leaping = true; leapT = 0; var t = on; t.ridden = false; t.off = true; t.back = 0; reach = Reach(t.kind); high = t.kind == 2 ? 2.3f : 1.7f; slip = Vector3.zero; x0 = m.x; y0 = m.y; z0 = m.z; zEnd = t.z + reach; want = m.x;
            // the whole leap keeps the kindness the circle showed at the lift
            help = Help; keyHelp = KeyHelp; var to = Under(m.x, zEnd, help, AIR, out _, out _); if (!Bot && leaps < 3) while (to == null && help < Help + .5f) { help += .05f; to = Under(m.x, zEnd, help, AIR, out _, out _); } yEnd = to != null ? TOP[to.kind] : .1f; leaps++; Leapt();
        }
        /// <summary>The toy under a point, and how well: 0 the key itself.</summary>
        Toy Under(float x, float z, float help, float ahead, out float dx, out float dz)
        {
            Toy best = null; float b = 9; dx = dz = 0; foreach (var t in toys) { if (t.off || t.ridden) continue; float ex = x - X(t, ahead), ez = z - t.z, ox = Mathf.Abs(ex) / (HW[t.kind] + help), oz = Mathf.Abs(ez) / (HL[t.kind] + help); if (ox > 1 || oz > 1 || Mathf.Max(ox, oz) >= b) continue; b = Mathf.Max(ox, oz); best = t; dx = ex; dz = ez; } return best;
        }
        void Fly(float w)
        {
            leapT += w; float D = AIR * SLOW, u = Mathf.Clamp01(leapT / D); float vx = Mathf.Clamp((want - m.x) * 13, -9, 9); m.x = Mathf.Clamp(m.x + vx * w, -ROAD - .5f, ROAD + .5f); var to = Under(m.x, zEnd, help, (D - leapT) / SLOW, out float dx, out float dz);
            // the key draws the mouse in over the last part of the leap, strongly at first
            if (to != null && u > .45f) { float pull = Ease.K(9, w), kz = dz + KEY[to.kind]; bool near = Mathf.Abs(dx) < keyHelp && Mathf.Abs(kz) < keyHelp + .15f; if (near) { m.x -= dx * pull; zEnd -= kz * pull; want = Mathf.Lerp(want, m.x, pull); } else { float ox = Mathf.Abs(dx) - HW[to.kind] * .8f, oz = Mathf.Abs(dz) - HL[to.kind] * .85f; if (ox > 0) m.x -= Mathf.Sign(dx) * ox * pull * 2; if (oz > 0) zEnd -= Mathf.Sign(dz) * oz * pull * 2; } }
            yEnd = Mathf.Lerp(yEnd, to != null ? TOP[to.kind] : .1f, Ease.K(14, w)); m.z = Mathf.Lerp(z0, zEnd, u); m.y = Mathf.Lerp(y0, yEnd, u) + high * 4 * u * (1 - u); if (u < 1) return;
            leaping = false; to = Under(m.x, zEnd, help, 0, out dx, out dz); if (to == null) { Tumble("floor"); return; } Sit(to, Mathf.Abs(dx) < keyHelp * .75f && Mathf.Abs(dz + KEY[to.kind]) < keyHelp * .75f + .1f);
        }
        void Sit(Toy t, bool key)
        {
            on = t; t.x = X(t); t.ridden = true; t.full = Spring(); t.wind = key ? 1 : .72f; t.still = 0; t.wound = key; want = t.x; sinceLand = 0; for (int i = toys.Count - 1; i >= 0; i--) if (toys[i].z < t.z - 14) toys.RemoveAt(i);
            if (key) { chain = Mathf.Min(5, chain + 1); keys++; sprint = 1.8f; AddScore(10 + 25 * chain); } else { chain = 0; AddScore(10); } slip = m - new Vector3(t.x, TOP[t.kind], t.z + SEAT); Landed(t, key);
        }
        void Tumble(string what)
        {
            leaping = false; on.ridden = false; on.off = true; tumbles++; chain = 0; Fell(what); if (tumbles == 1 && runT < 60 || preview) { rescue = 1.5f; x0 = m.x; y0 = m.y; z0 = m.z; toys.Add(fresh = new Toy { kind = 0, x = 0, z = z0 + 2.6f - SEAT, born = T }); return; } ended = true; why = what; trying ??= what; Snd.Play((int)Sfx.Out, .8f); Snd.Duck(.3f, .8f, .5f); EndRun();
        }
        /// <summary>A paper plane carries the mouse to a fresh elephant.</summary>
        void Rescue(float dt)
        {
            rescue -= dt; float u = 1 - rescue / 1.5f; m = new Vector3(Mathf.Lerp(x0, 0, Ease.S(u)), Mathf.Lerp(y0, TOP[0], Ease.S(u)) + 2.2f * Mathf.Sin(u * Mathf.PI), z0 + 2.6f * u); 
            // the toys around it make room while it flies
            foreach (var o in toys) if (o != fresh && !o.off && Mathf.Abs(o.z - fresh.z) < 3 && Mathf.Abs(o.x) < 2.5f) o.x = Mathf.Lerp(o.x, o.x >= 0 ? 2.52f : -2.52f, Ease.K(5, dt)); if (rescue <= 0) { rescue = 0; var t = fresh; fresh = null; Sit(t, false); t.wind = 1; } SetCamera(dt);
        }

        // ------------------------------------------------------------------ toys without the mouse, and things on the road
        void Others(float w)
        {
            for (int i = toys.Count - 1; i >= 0; i--) { var t = toys[i]; if (t.off) { t.back += w; t.z -= Trot * w * Halt * Mathf.Clamp01(t.back * 1.3f) * .8f; t.fall = Mathf.Clamp01((t.back - .5f) * 2); if (t.z < m.z - 16) toys.RemoveAt(i); } }
            float at = road + m.z + 45; if (runT > 14 && at > nextBlock) { nextBlock = at + Mathf.Lerp(20, 11, Hard) * rng.R(.8f, 1.3f); if (runT > 16) blocks.Add(new Block { x = rng.R(-ROAD + .8f, ROAD - .8f), z = m.z + 45, kind = rng.I(3) }); }
            for (int i = blocks.Count - 1; i >= 0; i--)
            {
                var b = blocks[i]; b.z -= Trot * w * Halt; blocks[i] = b; if (b.z < m.z - 12) { blocks.RemoveAt(i); continue; } if (b.gone) continue; foreach (var t in toys) { if (t.off || Mathf.Abs(b.z - t.z) > HL[t.kind] + .3f || Mathf.Abs(b.x - X(t)) > HW[t.kind] + .45f) continue; b.gone = true; blocks[i] = b; Scatter(b, t); if (!t.ridden) break; if (t.kind == 0) AddScore(5); else { t.wind = Mathf.Max(.02f, t.wind - .35f); Rig.Shake(.3f); } break; }
            }
        }

        // ------------------------------------------------------------------ the demo player
        float botT, botOff, hesitate; Toy aim; public static float late;
        bool BotPlay(float dt)
        {
            if (rescue > 0) return false; if (leaping) { if (aim != null && !aim.off) want = X(aim, AIR - leapT / SLOW) + botOff; return false; } if (sinceLand < .52f) { aim = null; return false; }
            float land = on.z + Reach(on.kind), gain = Gain; if (aim != null && (aim.off || aim.z < land - HL[aim.kind] * .6f)) aim = null;
            if (aim == null) { float best = 99; foreach (var t in toys) { if (t.off || t.ridden) continue; float ahead = t.z - land, need = Mathf.Abs(X(t) - on.x) / TURN[on.kind] * 1.2f; if (ahead < -HL[t.kind] * .3f) continue; float cost = Mathf.Max(ahead / gain, need) + (t.kind == 0 ? 0 : .15f); if (cost < best) { best = cost; aim = t; } } botOff = clumsy <= 0 ? 0 : rng.G() * .42f * clumsy; hesitate = clumsy <= 0 ? 0 : rng.R(-.18f, .24f) * clumsy; }
            if (aim == null) return false; want = Mathf.Clamp(X(aim, AIR) + botOff, -ROAD, ROAD); float dz = aim.z - KEY[aim.kind] - land + (hesitate + late) * gain, dx = Mathf.Abs(aim.x - on.x); if (slips > 0 && rng.Chance(slips * .25f * dt)) return true; bool hurry = on.wind <= 0 && on.still > .35f; return dx < 1.1f && dz < .22f || hurry && dz < HL[aim.kind];
        }
#if UNITY_EDITOR
        bool hd;
        public override bool Plays(string who, int run, float t)
        {
            late = who == "late" ? .35f : who == "early" ? -.35f : 0; if (who != "repeat" && who != "rest") return false; if (t < 0) { hd = false; return true; }
            if (who == "rest") { trying = "finger rests"; if (t < 1 / 60f) Send(Bridge.Ev.Down, 200, 300); return true; }
            float[] per = { .9f, 1.5f, 2.2f, 3f, 1.2f, 1.8f }; int k = run % 6; trying = $"wiggles, and leaps every {per[k]} s"; float u = Mathf.Repeat(t, per[k]); bool wantDown = u < per[k] - .2f; if (wantDown && !hd) { hd = true; Send(Bridge.Ev.Down, 200, 300); } else if (wantDown) Send(Bridge.Ev.Move, 200 + 30 * Mathf.Sin(t * 4 + run), 300); else if (hd) { hd = false; Send(Bridge.Ev.Up, 200, 300); } return true;
        }
#endif
    }
}
