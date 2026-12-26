using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// One throw, then one run. Three catchers run their routes and each wears a badge: green with the yards when a throw now would arrive, a red cross when it would be blocked.
    /// A tap throws; then the thumb steers the runner past the defenders, who throw themselves at where he is heading. Three tries; the yellow line and a touchdown each give one back.
    /// Every route and every guard is worked out before the play begins, so the badge does not guess. Later drives only run faster. One unit is one yard; downfield is +z.
    /// </summary>
    public sealed partial class Gridiron : Game
    {
        enum Phase { Set, Pocket, Flight, Run, Down, Touch, Out }
        enum Mode { Cover, Stand, Track, Dive, Lie, Chase, Idle }
        sealed class Def { public Mode m; public Vector2 p, v, from, to; public float t, stride, tired; public bool real, beaten; public int who; }
        enum End { Tackled, Blocked, Sacked }

        public const float LEN = 50, SIDE = 9.2f; const int TRIES = 3, N = 240; const float FIRST = 18, SACK = 4.4f, FAST = 7.5f, ACROSS = 8.4f, REACH = 1.35f, DIVE = .68f, NEAR = 6.4f, WIDEST = 2.3f, GAIN = .072f, TICK = 1 / 30f;

        readonly Vector2[][] path = { new Vector2[N], new Vector2[N], new Vector2[N] }, guard = { new Vector2[N], new Vector2[N], new Vector2[N] }; readonly List<Def> defs = new(); readonly bool[] open = new bool[3]; readonly float[] red = { 9, 9, 9 }; const float LATE = .1f;
        Phase phase; float phaseT, playT, line, first, best, aim, vx, flyT, flyFor, hintT; Vector2 me, ballFrom, ballTo; int level, tries, plays, throws, target, touchdowns, chain, steered; End end; bool willCatch, passedLine;
        Vector2 last1, last2; bool on1, on2; int tapped; Vector2 tapAt;
        /// <summary>For the harness: `set.from=6` starts with that drive.</summary>
        public static float from;
        float Pace => 1 + .075f * level + .005f * level * level;

        protected override float OverDelay => 2.2f; public override string Hand => "drag";

        protected override void Begin()
        {
            level = preview ? 2 : Mathf.Max(0, (int)from - 1); tries = TRIES; plays = throws = touchdowns = chain = steered = tapped = 0; hintT = vx = aim = botWait = botAim = 0; on1 = on2 = false; last1 = last2 = tapAt = default; end = End.Tackled; willCatch = passedLine = false; flyT = flyFor = 0; botSaw = null; System.Array.Clear(open, 0, 3); ballFrom = ballTo = default; target = 0; LookBegin(); Drive(); NewPlay();
        }
        void Drive() { line = 0; first = FIRST; best = 0; }

        // ------------------------------------------------------------------ a play: routes, guards and the men further back
        void NewPlay()
        {
            phase = Phase.Set; phaseT = playT = 0; red[0] = red[1] = red[2] = 9; me = new Vector2(0, line - 5); vx = 0; passedLine = false; target = -1; int bestRoll = -1, chosen = 1;
            for (int roll = 0; roll < 24; roll++) { int seed = 1 + rng.I(1 << 20); Routes(new Rng(seed)); int s = Worth(); if (s > bestRoll) { bestRoll = s; chosen = seed; } if (s >= 3) break; }
            Routes(new Rng(chosen)); defs.Clear(); for (int i = 0; i < 3; i++) defs.Add(new Def { m = Mode.Cover, who = i, p = guard[i][0], v = Vector2.down });
            float step = Mathf.Max(7.5f, 12f - level * 1.1f), z = line + 14.5f; int side = rng.Chance(.5f) ? 1 : -1; for (int i = 0; i < 6 && z < LEN + 2; i++, z += step + rng.R(-1f, 1f)) { defs.Add(new Def { m = Mode.Stand, who = -1, p = new Vector2(side * rng.R(.5f, 5.5f), z), v = Vector2.down }); side = -side; } SetUp();
        }
        void Routes(Rng r)
        {
            float mid = r.Chance(.5f) ? 2.6f : -2.6f; for (int i = 0; i < 3; i++)
            {
                float x0 = i == 0 ? -7.2f : i == 1 ? mid : 7.2f, inn = x0 > 0 ? -1 : 1, v = 6.3f; int kind = r.I(5); float cut = kind switch { 0 => 99, 1 => r.R(5f, 11f), 2 => r.R(2f, 5f), 3 => r.R(8f, 12f), _ => r.R(6f, 10f) }; Vector2 dir = kind switch { 1 => new Vector2(i == 1 && r.Chance(.5f) ? -inn : inn, .22f), 2 => new Vector2(inn * .72f, .68f), 3 => new Vector2(inn * .5f, .86f), 4 => new Vector2(inn * .15f, -.55f), _ => Vector2.up }; if (kind == 1) dir.Normalize();
                Vector2 p = new Vector2(x0, line + .4f), g = new Vector2(x0 * .94f, line + r.R(3.5f, 5.5f)); float lag = Mathf.Lerp(.42f, .24f, level / 9f) * r.R(.7f, 1.35f), cushion = r.R(.5f, 1.3f), done = 0; for (int n = 0; n < N; n++)
                {
                    path[i][n] = p; guard[i][n] = g; float s = v * TICK; done += s; p += (done < cut ? Vector2.up : kind == 4 && done > cut + 4 ? Vector2.zero : dir) * s; p.x = Mathf.Clamp(p.x, -SIDE + .5f, SIDE - .5f); p.y = Mathf.Min(p.y, LEN + 5.5f);
                    var see = path[i][Mathf.Max(0, n - (int)(lag / TICK))] + new Vector2(inn * .25f, cushion); if (n * TICK < .45f) see = new Vector2(g.x, g.y + .5f); g = Vector2.MoveTowards(g, see, 6.7f * TICK);
                }
            }
        }
        /// <summary>How good a set of routes is: a free catcher early enough, for long enough, and not always the same answer.</summary>
        int Worth() { int most = 0, some = 0; for (int i = 0; i < 3; i++) { int run = 0, top = 0; for (int n = 24; n < 110; n++) { if (Free(i, n * TICK, out _) && path[i][n].y > line + 3) { run++; top = Mathf.Max(top, run); } else run = 0; } if (top > most) most = top; if (top > 8) some++; } return (most > 22 ? 2 : most > 12 ? 1 : 0) + (some is 1 or 2 ? 1 : 0); }
        static Vector2 On(Vector2[] way, float t) { float n = Mathf.Clamp(t / TICK, 0, N - 1.001f); int i = (int)n; return Vector2.Lerp(way[i], way[i + 1], n - i); }
        float Fly(int i, float t) { var qb = new Vector2(0, line - 5); float f = .5f; for (int k = 0; k < 2; k++) f = .22f + (On(path[i], t + f) - qb).magnitude / 26; return f; }
        /// <summary>Would a throw at time t reach catcher i? The badge, the throw and the check all ask here.</summary>
        bool Free(int i, float t, out float flight) { flight = Fly(i, t); return (On(path[i], t + flight) - On(guard[i], t + flight)).magnitude > REACH; }

        // ------------------------------------------------------------------ the thumb: a touch near a badge throws, moving it steers; both thumbs count
        protected override void Halted() { on1 = on2 = false; tapped = 0; }
        protected override void TouchedBack() { on1 = finger.held; last1 = finger.pos; }
        void Taps()
        {
            foreach (var e in touches)
            {
                var p = new Vector2(e.x, e.y); switch (e.type)
                {
                    case Bridge.Ev.Down: on1 = true; last1 = p; tapped = 1; tapAt = new Vector2(p.x, Hud.H - p.y); break; case Bridge.Ev.Down2: on2 = true; last2 = p; tapped = 1; tapAt = new Vector2(p.x, Hud.H - p.y); break;
                    case Bridge.Ev.Move: if (on1) Steer(p.x - last1.x); last1 = p; break; case Bridge.Ev.Move2: if (on2) Steer(p.x - last2.x); last2 = p; break;
                    case Bridge.Ev.Up: case Bridge.Ev.Cancel: on1 = false; break; case Bridge.Ev.Up2: case Bridge.Ev.Cancel2: on2 = false; break;
                }
            }
        }
        void Steer(float px) { if (phase != Phase.Run) return; aim = Mathf.Clamp(aim + px * GAIN, -SIDE + .4f, SIDE - .4f); if (Mathf.Abs(px) > .5f) steered++; }
        Vector2 Badge(int i) { var p = On(path[i], playT); var v = cam.WorldToViewportPoint(new Vector3(p.x, 3.1f, p.y)); return new Vector2(Mathf.Clamp(v.x * 412, 26, 386), (1 - v.y) * Hud.H); }
        int Nearest(Vector2 at, float within) { int k = -1; for (int i = 0; i < 3; i++) { var b = Badge(i); float d = Mathf.Min((b - at).magnitude, (b + new Vector2(0, 40) - at).magnitude) + (Ok(i) ? 0 : 20); if (d < within) { within = d; k = i; } } return k; }
        /// <summary>Green as it was drawn, or until a moment ago: a thumb is always a little late.</summary>
        bool Ok(int i) => open[i] || red[i] < LATE;
        void Throw(int i) { willCatch = Free(i, playT, out flyFor) || Ok(i); target = i; throws++; ballFrom = new Vector2(.5f, line - 5); ballTo = On(path[i], playT + flyFor); flyT = 0; phase = Phase.Flight; phaseT = 0; Thrown(); }

        protected override void Step(float dt)
        {
            phaseT += dt; Lively(dt); if (phase == Phase.Out) { if (preview && phaseT > 2.4f) Restart(true); return; } if (!Bot) Taps(); if (dt <= 0) return; float k = Pace; if (Bot) Demo(dt);
            // the first throw and the first dodge wait for the thumb a little
            if (!Bot && level == 0 && hintT < 3.2f) { if (phase == Phase.Pocket && throws == 0 && Hint() >= 0) { k *= .12f; hintT += dt; } else if (phase == Phase.Run && steered < 6 && Diver() != null) { k *= .3f; hintT += dt; } }
            float h = dt * k; switch (phase)
            {
                case Phase.Set: tapped = 0; if (phaseT > .55f) { phase = Phase.Pocket; phaseT = playT = 0; Hike(); } return;
                case Phase.Pocket: if (tapped > 0) { tapped = 0; int i = Nearest(tapAt, 62); if (i >= 0) { Throw(i); return; } Miss(); } playT += h; Follow(dt); if (playT > SACK) Finish(End.Sacked); return;
                case Phase.Flight: tapped = 0; playT += h; Follow(dt); flyT += h; if (flyT < flyFor) return; if (!willCatch) { Finish(End.Blocked); return; } Catch(); return;
                case Phase.Run: tapped = 0; playT += h; int n = Mathf.Max(1, Mathf.CeilToInt(h / .0125f)); for (int i = 0; i < n && phase == Phase.Run; i++) Go(h / n); return;
                case Phase.Down: tapped = 0; if (phaseT > 1.05f) { if (tries <= 0) { phase = Phase.Out; phaseT = 0; Lost(); EndRun(); return; } NewPlay(); } return;
                case Phase.Touch: tapped = 0; if (phaseT > 2.3f) { level++; Drive(); NewPlay(); } return;
            }
        }
        int Hint() { int k = -1; for (int i = 0; i < 3; i++) if (open[i] && playT > .8f && (k < 0 || On(path[i], playT).y > On(path[k], playT).y)) k = i; return k; }
        Def Diver() { foreach (var d in defs) if (d.m == Mode.Dive || d.m == Mode.Track && d.p.y - me.y is > 0 and < NEAR + 1.5f) return d; return null; }
        void Follow(float dt) { for (int i = 0; i < 3; i++) { open[i] = playT > .35f && Free(i, playT, out _); red[i] = open[i] ? 0 : red[i] + dt; var d = defs[i]; var p = On(guard[i], playT); d.v = (p - d.p) * 20; d.p = p; } }
        void Catch()
        {
            me = ballTo; aim = me.x; vx = 0; phase = Phase.Run; phaseT = 0; for (int i = 0; i < 3; i++) { var d = defs[i]; if (i == target) { d.m = Mode.Lie; d.t = 0; } else d.m = d.p.y > me.y + 1 ? Mode.Track : Mode.Chase; } Caught(); Gain(); if (me.y >= LEN) Score_();
        }
        /// <summary>Yards pay once in a drive: only ground that nobody has reached yet.</summary>
        void Gain() { int was = Mathf.FloorToInt(best), now = Mathf.FloorToInt(Mathf.Min(LEN, me.y)); if (now > was) AddScore((now - was) * 10); best = Mathf.Max(best, Mathf.Min(LEN, me.y)); if (!passedLine && first < LEN && me.y >= first) { passedLine = true; bool more = tries < TRIES; if (more) tries++; Passed(more); } }

        /// <summary>Running across costs speed: who only weaves is caught from behind.</summary>
        float Ahead => FAST - .28f * Mathf.Abs(vx);
        void Go(float h)
        {
            vx = Mathf.MoveTowards(vx, Mathf.Clamp((aim - me.x) * 11, -ACROSS, ACROSS), 95 * h); me.x = Mathf.Clamp(me.x + vx * h, -SIDE + .3f, SIDE - .3f); me.y += Ahead * h; Gain(); if (me.y >= LEN) { Score_(); return; }
            foreach (var d in defs)
            {
                d.t += h; float dz = d.p.y - me.y, dx = me.x - d.p.x; switch (d.m)
                {
                    case Mode.Stand: if (dz < 14) { d.m = Mode.Track; d.t = 0; } break;
                    case Mode.Track: d.v = new Vector2(Mathf.Clamp(dx * 4, -4.2f, 4.2f), dz > NEAR ? -2.2f : 0); if (dz < NEAR && dz > 1 && Mathf.Abs(dx) < 4.4f) { d.m = Mode.Dive; d.t = 0; d.from = d.p; d.to = new Vector2(d.p.x + Mathf.Clamp(dx + Mathf.Clamp(vx * DIVE, -3, 3), -WIDEST, WIDEST), me.y + Ahead * DIVE); d.real = true; Dives(d); } else if (dz < -.4f) { d.m = Mode.Chase; d.t = 0; } d.p += d.v * h; break;
                    case Mode.Dive: { float u = Mathf.Min(1, d.t / DIVE); var was = d.p; d.p = Vector2.Lerp(d.from, d.to, 1 - (1 - u) * (1 - u) * .6f - .4f * (1 - u)); d.v = (d.p - was) / h; if (d.t > DIVE + .16f) { d.m = Mode.Lie; d.t = 0; } break; }
                    case Mode.Chase: { var go = me + new Vector2(vx * .15f, 1.2f) - d.p; d.v = Vector2.MoveTowards(d.v, go.normalized * 6.7f, 30 * h); d.p += d.v * h; break; }
                    case Mode.Lie: d.v = Vector2.zero; break;
                }
                d.p.x = Mathf.Clamp(d.p.x, -SIDE, SIDE); var a = d.p - me; if (d.m != Mode.Lie && Mathf.Abs(a.x) < (d.m == Mode.Dive ? .95f : .78f) && Mathf.Abs(a.y) < .72f) { Finish(End.Tackled); hitBy = d; return; }
                if (d.real && !d.beaten && a.y < -.9f) { d.beaten = true; chain++; int pay = 25 * (level + 1) * Mathf.Min(4, chain); AddScore(pay); Beat(d, pay); }
            }
        }
        Def hitBy;
        void Finish(End e)
        {
            end = e; phase = Phase.Down; phaseT = 0; chain = 0; tries--; plays++; float gain = 0; if (e == End.Tackled) { gain = Mathf.Max(0, me.y - line); if (gain > 0) line = me.y; if (line >= first - .001f) { first = Mathf.Min(LEN, line + FIRST); } } Stopped(e, Mathf.FloorToInt(gain));
        }
        void Score_() { phase = Phase.Touch; phaseT = 0; touchdowns++; plays++; chain = 0; tries = Mathf.Min(TRIES, tries + 1); int pay = 300 + 200 * level; AddScore(pay); Scored(pay); }

        // ------------------------------------------------------------------ the demo, and what a simulated player goes by
        float botWait, botAim; Def botSaw;
        void Demo(float dt)
        {
            if (phase == Phase.Pocket && playT > 1.0f) { int b = Choice(.18f); if (b >= 0 && (path[b][0].y + 6 < On(path[b], playT).y || playT > 2.4f)) Throw(b); }
            if (phase == Phase.Run) aim = Dodge(dt, .16f, 0);
        }
        /// <summary>The furthest catcher who is free now and still will be in `slack` seconds.</summary>
        int Choice(float slack) { int b = -1; for (int i = 0; i < 3; i++) if (open[i] && Free(i, playT + slack * Pace, out _) && (b < 0 || On(path[i], playT).y > On(path[b], playT).y)) b = i; return b; }
        float Dodge(float dt, float react, float wrong)
        {
            Def d = null; foreach (var q in defs) if (q.m is Mode.Dive or Mode.Track && q.p.y > me.y - .3f && q.p.y < me.y + 9 && (d == null || q.p.y < d.p.y)) d = q; if (d == null) { botSaw = null; return Mathf.MoveTowards(aim, me.x * .5f, dt * 5); } if (d.m != Mode.Dive) return aim;
            if (botSaw != d) { botSaw = d; botWait = react; float s = me.x >= d.to.x ? 1 : -1; if (d.to.x + s * 1.9f > SIDE - .4f || d.to.x + s * 1.9f < -SIDE + .4f) s = -s; if (rng.F() < wrong) s = -s; botAim = d.to.x + s * 2.6f; } botWait -= dt; return botWait > 0 ? aim : Mathf.Clamp(botAim, -SIDE + .4f, SIDE - .4f);
        }
    }
}
