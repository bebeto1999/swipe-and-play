using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Penalties against an octopus. One swipe is the kick: where it points is the aim, how long it is the height, and its bow bends the
    /// ball the same way. Every two goals the keeper grows an arm. One formula places an arm for the picture and for the ball.
    /// </summary>
    public sealed class Octogoal : Game
    {
        enum Sfx { Kick = 1, Whoosh, Slap, Net, Cheer, Aww, Goal, Pop, Limp, Sneeze, Post, Clock, Over, Ring, Crowd = 20 }
        enum St { Aim, Fly, After }
        enum End { None, Goal, Save, Miss, Late }
        struct Arm { public float sway, curl, ph, fwd, mid; public int k; public float grow, limp; public int limpFor; }
        struct Shot { public Vector2 to; public float bend, secs, from; }

        public const float GZ = 11, GW = 3.5f, GH = 3.5f, BALL = .32f; const float LOOP = 3.2f, BENDK = 7f, STRAIGHT = .025f;
        const int KICKS = 30, RINGS = 8;
        // The arms in the order they grow: where they start round the body (degrees, 0 is right) and how long they are.
        static readonly float[] slot = { 172, 8, 106, 48, 132, 74, 206, -26 }, reach = { 3.45f, 3.45f, 3.1f, 3.4f, 3.4f, 3.1f, 2.75f, 2.75f };
        static readonly Vector3 C = new(0, 1.15f, GZ - .25f);

        readonly Arm[] arms = new Arm[8], old = new Arm[8]; float blend; float armT, pace, stT, clock, ft, clear; St st; End end; int level, kicks, goals, balls, streak, row; Shot shot, gap; Vector3 ball, ballV; bool ring, ringHit, bent;
        readonly List<Vector2> path = new(); readonly List<Vector3> trail = new(); float pathT; bool drawing; float bx, open;

        protected override float OverDelay => 1.6f;
        public override string Hand => "swipe";
        int Arms => Mathf.Min(8, 2 + goals / 2);

        // ------------------------------------------------------------------ the arms: the picture and the ball use the same points
        static Vector3 Point(in Arm a, int i, float s, float t)
        {
            float w = a.k * 6.2832f / LOOP * t + a.ph, d = slot[i] + a.mid + a.sway * Mathf.Sin(w) * (.4f + .6f * s) + a.curl * s * s * Mathf.Sin(w + 1.1f); float len = reach[i] * a.grow;
            if (a.limp > 0) { d = Mathf.LerpAngle(d, slot[i] > 90 ? 250 : -70, a.limp); len *= 1 - .45f * a.limp; }
            d *= Mathf.Deg2Rad; var p = C + new Vector3(Mathf.Cos(d) * len * s, Mathf.Sin(d) * len * s, -.1f - a.fwd * (i > 1 && slot[i] > 40 && slot[i] < 140 ? -.24f : 1) * Mathf.Sin(s * 2.3f)); if (p.y < .16f) p.y = .16f; return p;
        }
        public static float Thick(float s) => s > .95f ? .25f : Mathf.Lerp(.36f, .15f, s);
        /// <summary>Where arm i is now, for the picture and for the ball. After a kick it goes over from its old swing to the new one: the points are mixed, so nothing jumps.</summary>
        Vector3 At(int i, float s, float t, float grow)
        {
            var a = arms[i]; a.grow = grow; var p = Point(a, i, s, t); if (blend >= 1) return p; var o = old[i]; o.grow = grow; o.limp = a.limp; return Vector3.Lerp(Point(o, i, s, t), p, Ease.S(blend));
        }
        Vector3 Path(in Shot s, float u) => new(Mathf.LerpUnclamped(s.from, s.to.x, u) + s.bend * 4 * u * (1 - u), Mathf.LerpUnclamped(BALL, s.to.y, u) + .55f * 4 * u * (1 - u), GZ * u);
        /// <summary>How much room the ball has beside this arm on its whole way, if it is kicked at time t (negative: it hits).</summary>
        float Room(in Arm a, int i, in Shot s, float t, float pace)
        {
            float best = 9; if (a.grow < .1f) return best; for (int q = 0; q <= 7; q++) { float u = .72f + q * .04f; var p = Path(s, u); float at = t + u * s.secs * pace; for (int j = 1; j <= RINGS; j++) { float f = j / (float)RINGS; best = Mathf.Min(best, (Point(a, i, f, at) - p).magnitude - Thick(f) - BALL); } } return best;
        }
        // One arm's whole swing as a table, so that the search can ask about many shots without working the arm out again.
        const int TAB = 96; readonly Vector3[] tab = new Vector3[TAB * RINGS];
        void Fill(in Arm a, int i) { for (int q = 0; q < TAB; q++) for (int j = 0; j < RINGS; j++) tab[q * RINGS + j] = Point(a, i, (j + 1) / (float)RINGS, q * LOOP / TAB); }
        /// <summary>Is the arm in the table in the way of the shot, kicked at time t? With this much room to spare.</summary>
        bool Blocks(in Shot s, float t, float pace, float room)
        {
            for (int q = 0; q <= 5; q++) { float u = .75f + q * .05f; var p = Path(s, u); int row = Mathf.RoundToInt((t + u * s.secs * pace) / LOOP * TAB) % TAB * RINGS; for (int j = 2; j < RINGS; j++) { float r = Thick((j + 1) / (float)RINGS) + BALL + room; if ((tab[row + j] - p).sqrMagnitude < r * r) return true; } } return false;
        }
        static float Body(Vector3 p) => Mathf.Min((p - C - new Vector3(0, -.78f, 0)).magnitude - .50f, (p - C - new Vector3(0, -.1f, 0)).magnitude - .72f, (p - C - new Vector3(0, .85f, -.05f)).magnitude - .72f) - BALL;

        // ------------------------------------------------------------------ a kick is made backwards: the gap first, then arms that leave it open
        /// <summary>How good the best plan so far is; from 0.5 on there is a way through that stays open long enough.</summary>
        float planGood; IEnumerator<int> NewPlan() { planGood = -1; planDone = false; return Plan(); }
        bool planDone; int lateSteps; IEnumerator<int> plan; readonly List<Shot> known = new(); const int KNOWN = 3; Shot nextGap; float nextBx, nextOpen; readonly Arm[] made = new Arm[8], keep = new Arm[8];
        /// <summary>
        /// Looks for the next kick's gap and arms, a few poses at a time, so that the search never holds up a picture. The keeper remembers the
        /// last kicks and holds its arms where they went: the same stroke again works only at the right moment, the new gap is somewhere else.
        /// </summary>
        IEnumerator<int> Plan()
        {
            int next = Mathf.Min(KICKS, kicks + 1), n = next == KICKS ? 8 : Arms; float pc = PaceAt(goals); nextBx = goals < 10 ? 0 : rng.R(1.1f, 2.1f) * (rng.Chance(.5f) ? 1 : -1); nextOpen = -1; const int PH = 32; var shut = new bool[PH]; float need = .5f + .5f * Mathf.Clamp01(1 - goals / 8f), best = planGood = -1; const int GP = 8;
            var watch = new List<Shot>(); for (int i = known.Count - 1; i >= 0; i--) { var s = known[i]; s.from = nextBx; watch.Add(s); } foreach (float y in new[] { 3.08f, 2.3f, .42f }) for (int sg = -1; sg <= 1; sg += 2) watch.Add(new Shot { from = nextBx, secs = .85f, to = new Vector2(sg * 3.06f, y), bend = sg * 1.6f }); var held = new bool[watch.Count, GP]; float Worth(int w) => w < known.Count ? 6 - w * 1.5f : 2;
            for (int tries = 0; tries < 12 && best < .92f; tries++)
            {
                float side = rng.Chance(.5f) ? 1 : -1; var g = new Shot { from = nextBx, secs = .85f, to = new Vector2(side * rng.R(1.55f, 2.8f), rng.R(.7f, 2.85f)), bend = next < 3 ? 0 : rng.R(.8f, 1.6f) * (rng.Chance(.75f) ? side : -side) }; System.Array.Clear(shut, 0, PH); System.Array.Clear(held, 0, held.Length); foreach (var s in known) if ((s.to - g.to).sqrMagnitude < 1.4f) { g.to.x = -g.to.x; g.bend = -g.bend; break; }
                for (int i = 0; i < 8; i++)
                {
                    var a = arms[i]; bool on = i < n; Arm pick = a; float pickCost = 9999; for (int k = 0; k < (on ? 12 : 1); k++)
                    {
                        a.k = goals < 3 ? 1 : 1 + rng.I(2); a.sway = rng.R(16, 30) / a.k; a.curl = rng.R(10, 26); a.ph = rng.R(0, 6.28f); a.fwd = goals < 3 ? rng.R(.2f, .7f) : rng.R(.3f, 1.7f); a.mid = rng.R(-26, 26); if (!on) { pick = a; break; }
                        var full = a; full.grow = 1; full.limp = 0; Fill(full, i); int c = 0; for (int f = 0; f < PH; f++) if (!shut[f] && Blocks(g, f * LOOP / PH, pc, .08f)) c++;
                        /* Some arm has to be in the way now and then, or there is nothing to time. */
                        float cost = c == 0 ? 3 : c < PH / 4 ? c - PH / 4 : c * 3; for (int w = 0; w < watch.Count; w++) for (int f = 0; f < GP; f++) if (!held[w, f] && Blocks(watch[w], f * LOOP / GP, pc, -.05f)) cost -= Worth(w); if (cost < pickCost) { pickCost = cost; pick = a; } if (k % 3 == 2) yield return i;
                    }
                    if (on) { var full = pick; full.grow = 1; full.limp = 0; Fill(full, i); for (int f = 0; f < PH; f++) if (Room(full, i, g, f * LOOP / PH, pc) < .05f) shut[f] = true; for (int w = 0; w < watch.Count; w++) for (int f = 0; f < GP; f++) held[w, f] |= Blocks(watch[w], f * LOOP / GP, pc, -.05f); } made[i] = pick; yield return i;
                }
                int run = 0, most = 0; for (int f = 0; f < PH * 2; f++) { if (shut[f % PH]) run = 0; else most = Mathf.Max(most, ++run); } float secs = Mathf.Min(most, PH) * LOOP / PH / pc; float guard = 1; for (int w = 0; w < watch.Count; w++) { int c = 0; for (int f = 0; f < GP; f++) if (held[w, f]) c++; float want = (w < known.Count ? .75f : .5f) * Mathf.Clamp01(n / 5f); guard = Mathf.Min(guard, c / (float)GP / want); }
                /* First of all there has to be a way through; then the known shots have to be watched. */
                float good = secs < need ? secs / need * .5f : .5f + .5f * guard; if (good > best) { best = planGood = good; nextOpen = secs; nextGap = g; System.Array.Copy(made, keep, 8); }
            }
            planDone = true;
        }
        static float PaceAt(int goals) => Mathf.Min(2, Mathf.Pow(1.05f, goals)) * .72f;
        void NewKick()
        {
            if (plan == null) { plan = NewPlan(); while (plan.MoveNext()) { } }
            /* On a slow phone the best plan so far has to do: the picture must not wait for the rest. */ lateSteps = 0; while (planGood < .5f && plan.MoveNext()) lateSteps++; plan = null; st = St.Aim; stT = 0; end = End.None; kicks = Mathf.Min(KICKS, kicks + 1); pace = PaceAt(goals); clock = full = Mathf.Lerp(6, 3, (kicks - 1) / 18f); bx = nextBx; gap = nextGap; open = nextOpen; ball = new Vector3(bx, BALL + 1.6f, 0); drop = 0; ballV = Vector3.zero; trail.Clear(); if (Bot) { path.Clear(); drawing = false; } else if (drawing && restT > .04f) Fresh2(finger.pos); planned = ringHit = slowed = false;
            System.Array.Copy(arms, old, 8); blend = 0; for (int i = 0; i < 8; i++) { var a = keep[i]; a.grow = arms[i].grow; a.limp = arms[i].limp; a.limpFor = Mathf.Max(0, arms[i].limpFor - 1); arms[i] = a; } ring = kicks >= 3; if (kicks == KICKS) { Hud.PopHud("LAST KICK!", 206, Hud.H * .62f, 40, Gfx.Hex("#ffe14a"), Ink, 1.4f, 10); Snd.Play((int)Sfx.Cheer, .8f); }
        }

        // ------------------------------------------------------------------ the swipe
        Vector2 Screen2(Vector3 w) { var v = cam.WorldToViewportPoint(w); return new Vector2(v.x * 412, v.y * Hud.H); }
        static float Bow(List<Vector2> p) { Vector2 s = p[0], d = p[p.Count - 1] - s; float l = d.magnitude; if (l < 1) return 0; var r = new Vector2(d.y, -d.x) / l; float m = 0; foreach (var q in p) { float e = Vector2.Dot(q - s, r); if (Mathf.Abs(e) > Mathf.Abs(m)) m = e; } return m / l; }
        /// <summary>A thumb never draws quite straight: the first bit of bow is forgiven.</summary>
        static float Bend(float bow) => Mathf.Sign(bow) * Mathf.Clamp((Mathf.Abs(bow) - STRAIGHT) * BENDK, 0, 2.6f);
        /// <summary>From the finger's path to a kick; false while it is too short or points down.</summary>
        bool Read(List<Vector2> p, float secs, out Shot s)
        {
            s = default; if (p.Count < 2) return false; var d = p[p.Count - 1] - p[0]; float l = d.magnitude; if (l < 44 || d.y < l * .3f) return false;
            float y = l < 460 ? Mathf.Lerp(.42f, 3.08f, (l - 60) / 290) : Mathf.Lerp(3.08f, 4.2f, (l - 460) / 120); var b = Screen2(new Vector3(bx, BALL, 0)); Vector2 o = Screen2(new Vector3(0, y, GZ)), e = Screen2(new Vector3(1, y, GZ)); float k = (o.y - b.y) / d.y, x = (b.x + d.x * k - o.x) / (e.x - o.x);
            float edge = GW - BALL - .12f; if (kicks <= 3) { x = Mathf.Clamp(x, -edge, edge); y = Mathf.Min(y, 2.9f); } else if (Mathf.Abs(x) < GW + .22f) x = Mathf.Clamp(x, -edge, edge);
            s = new Shot { from = bx, to = new Vector2(Mathf.Clamp(x, -7, 7), y), bend = Bend(Bow(p)), secs = Mathf.Lerp(1, .7f, (l / Mathf.Max(.05f, secs) - 400) / 1200) }; return true;
        }
        void Kick(Shot s) { shot = s; known.Add(s); if (known.Count > KNOWN) known.RemoveAt(0); pend = false; st = St.Fly; ft = stT = 0; clear = 9; bent = Mathf.Abs(s.bend) > .7f; drawing = false; trail.Clear(); trail.Add(ball); Fx.Burst(new Vector3(ball.x, .1f, ball.z), 16, Gfx.Hex("#ffe0a6"), 4.2f, .16f, .55f, 1, 11, 0, Vector3.up, .8f); Rig.Kick(new Vector3(0, 0, .5f)); Snd.Play((int)Sfx.Kick, 1, Mathf.Lerp(.9f, 1.2f, 1 - (s.secs - .7f) / .3f)); Snd.Play((int)Sfx.Whoosh, .5f, 1, .03f, Mathf.Clamp(s.bend * .3f, -.8f, .8f)); }

        protected override void Build()
        {
            sky = Shapes.Sphere(24, 16); ground = new Mesh { name = "beach" }; ground.vertices = new[] { new Vector3(-90, 0, -12), new Vector3(-90, 0, 200), new Vector3(90, 0, 200), new Vector3(90, 0, -12) }; ground.triangles = new[] { 0, 1, 2, 0, 2, 3 }; ground.bounds = new Bounds(Vector3.zero, Vector3.one * 9999); for (int i = 0; i < 8; i++) tubes[i] = new Tube(12, 20);
        }
        protected override void Begin()
        {
            level = kicks = goals = streak = row = 0; plan = null; known.Clear(); path.Clear(); drawing = pend = false; pathT = restT = 0; bx = 0; net = headX = headY = eyes = default; cheer = sneeze = hitArm = 0; struck = -1; crowdOn = bent = swiping = false; blink = 2; ft = clear = crowdVol = botAt = botT = botPatience = botErrX = botErrY = 0; shot = botShot = default; botPath.Clear(); netAt = default; look = default; spin = Quaternion.identity; balls = 3; armT = 0; for (int i = 0; i < 8; i++) arms[i] = new Arm { k = 1, grow = i < 2 ? 1 : 0 }; if (preview) { goals = 7; kicks = 6; for (int i = 0; i < Arms; i++) arms[i].grow = 1; } LookAt(1); Rig.Step(cam, 0); NewKick(); blend = 1;
        }

        // ------------------------------------------------------------------ one frame
        protected override void Step(float dt)
        {
            stT += dt; Lively(dt); if (st == St.After && !Over && balls > 0 && kicks < KICKS && plan != null) for (int i = Mathf.CeilToInt(dt * 560); i > 0; i--) if (!plan.MoveNext()) break; armT += dt * pace; blend = Mathf.Min(1, blend + dt * 2.5f); int n = kicks == KICKS ? 8 : Arms;
            for (int i = 0; i < 8; i++) { float to = i < n ? 1 : 0; if (to > arms[i].grow && arms[i].grow == 0) { Snd.Play((int)Sfx.Pop, .9f); headY.v += 5; var p = Point(new Arm { grow = 1, k = 1 }, i, .5f, 0); Fx.Burst(p + Vector3.back * .5f, 14, Gfx.Hex("#ffe14a"), 5, .2f, .6f, 6, 6, 0); Fx.Ring(p + Vector3.back * .5f, Color.white, .2f, 1.5f, .4f); } arms[i].grow = Mathf.MoveTowards(arms[i].grow, to, dt * 3); arms[i].limp = Mathf.MoveTowards(arms[i].limp, arms[i].limpFor > 0 ? 1 : 0, dt * 3); }
            if (!Bot) Trace(dt); switch (st)
            {
                case St.Aim: Aim(dt); break;
                case St.Fly: Fly(dt); break;
                case St.After: ballV.y -= 9 * dt; ball += ballV * dt; if (ball.y < BALL) { ball.y = BALL; ballV.y *= -.5f; ballV.x *= .8f; ballV.z *= .8f; } if (end == End.Goal) { if (ball.z > GZ + 1.3f) { ball.z = GZ + 1.3f; ballV.z = -.5f; ballV.x *= .4f; } } if (stT > .95f && !Over) Go(); else if (Over && preview && stT > 2) Restart(true); break;
            }
            LookAt(Ease.K(4, dt));
        }
        void Go() { if (balls <= 0 || kicks >= KICKS) { Snd.Play((int)Sfx.Over, .9f); EndRun(); return; } NewKick(); }
        void Aim(float dt)
        {
            float was = clock; clock -= dt; if (clock < 2.2f && !drawing && Mathf.Floor(was * 2) != Mathf.Floor(clock * 2)) Snd.Play((int)Sfx.Clock, .5f, clock < 1 ? 1.3f : 1); if (Bot) BotStep(dt);
            else if (pend && drop >= DOWN) { pend = false; if (Read(path, strokeT, out var s)) { Kick(s); return; } path.Clear(); }
            /* A stroke that has begun may be finished. */
            if (st == St.Aim && clock <= 0 && !pend && !(drawing && (Bot || pathT > 0 && pathT <= STROKE))) { Lose(End.Late); ballV = new Vector3(1.5f, 0, -2); }
        }
        const float DOWN = .34f, STROKE = .6f; bool pend; float restT, strokeT; Vector2 rest;
        void Fresh2(Vector2 at) { path.Clear(); path.Add(at); rest = at; pathT = restT = 0; drawing = true; pend = false; }
        /// <summary>
        /// Follows the finger. A resting thumb is no stroke: the path and its time begin when it really moves. A stroke ends when the finger
        /// lifts, stops, or after 0.6 s. It counts if it ends while a ball is there: a swipe finished before that was not aimed at anything.
        /// </summary>
        void Trace(float dt)
        {
            if (Over || st == St.Fly) return; var p = finger.pos;
            if (finger.down) Fresh2(finger.start); else if (finger.held && !drawing && !pend) Fresh2(p); if (!drawing) return;
            /* A thumb on its way back to the ball: the kick begins where it turns. */
            if (finger.held && p.y < path[0].y - 8) Fresh2(p);
            /* Upwards even a slow stroke counts; to the side or down only a quick one does. */
            var step = p - rest; float far = step.sqrMagnitude; if (far > (step.y > .3f * step.magnitude ? 64 : 324)) { rest = p; restT = 0; } else restT += dt; if (pathT > 0 || (p - path[0]).sqrMagnitude > 64) { pathT += dt; if ((p - path[path.Count - 1]).sqrMagnitude > 9) path.Add(p); }
            if (finger.held && restT < .15f && pathT <= STROKE) return; bool soon = st == St.Aim, ok = pathT > 0 && Read(path, strokeT = Mathf.Max(.04f, pathT - restT), out _);
            if (ok && soon) { drawing = false; pend = true; } else if (!finger.held) { drawing = false; path.Clear(); } else Fresh2(p);
        }
        void Fly(float dt)
        {
            /* In small steps, so that a slow phone judges the ball like a quick one; at the line it is judged on the line. */
            int steps = Mathf.Max(1, Mathf.CeilToInt(dt * 120)); for (int q = 1; q <= steps; q++) if (Fly(dt / steps, armT - dt * pace * (1 - q / (float)steps))) return; trail.Add(ball);
        }
        bool Fly(float dt, float at)
        {
            ft += dt; float u = ft / shot.secs; ball = Path(shot, Mathf.Min(u, 1));
            if (ball.z > 7.2f) for (int i = 0; i < 8; i++)
            {
                if (arms[i].grow < .1f) continue; for (int j = 1; j <= RINGS; j++) { float s = j / (float)RINGS; var a = At(i, s, at, arms[i].grow); float d = (a - ball).magnitude - Thick(s) - BALL; clear = Mathf.Min(clear, d); if (d < 0) { trail.Add(ball); struck = i; hitArm = 1; Saved(a); return true; } }
            }
            if (!slowed && u > .74f && clear < .3f) { slowed = true; Slow(.28f, 2.6f); }
            if (Body(ball) < 0) { trail.Add(ball); Saved(C + Vector3.up * .5f); return true; }
            if (u < 1) return false; trail.Add(ball); bool inside = Mathf.Abs(ball.x) < GW - BALL * .6f && ball.y < GH - BALL * .6f;
            if (inside) Goal(); else { bool post = Mathf.Abs(ball.x) < GW + BALL + .1f && ball.y < GH + BALL + .1f; Lose(End.Miss); ballV = post ? new Vector3(shot.to.x > 0 ? 2 : -2, 1, -6) : new Vector3((shot.to.x - shot.from) * .8f, 1, 9); if (post) Snd.Play((int)Sfx.Post, .8f); } return true;
        }
        void Saved(Vector3 by) { Lose(End.Save); var d = (ball - by).normalized; ballV = new Vector3(d.x * 4, 2.5f + d.y * 2, -6); Snd.Play((int)Sfx.Slap, 1); Rig.Shake(.35f); headX.v += d.x * 4; headY.v -= 5; Fx.Burst(ball, 18, Color.white, 7, .2f, .45f, 3, 4); Fx.Ring(ball, Color.white, .3f, 1.7f, .3f); Say("SAVED!", "#ff5f70"); }
        void Lose(End why) { end = why; st = St.After; stT = 0; if (kicks > 2 || why == End.Late) balls--; streak = row = 0; Snd.Play((int)Sfx.Aww, .6f); if (why == End.Miss) Say("MISSED!", "#ff5f70"); else if (why == End.Late) Say("TOO LATE!", "#ff5f70"); if (balls > 0 && kicks < KICKS) plan = NewPlan(); }
        void Say(string s, string c, float size = 40) => Hud.PopHud(s, 206, Hud.H * .60f, size, Gfx.Hex(c), c == "#ff5f70" ? Color.white : Ink, 1, 16);
        void Goal()
        {
            end = End.Goal; st = St.After; stT = 0; ringHit = ring && (new Vector2(ball.x, ball.y) - gap.to).magnitude < .62f; int mult = Mathf.Min(5, 1 + streak / 4), pts = 10 * (bent ? 2 : 1) * (ringHit ? 3 : 1) * mult; streak++; goals++; level = goals; row++; AddScore(pts);
            if (row >= 5) { row = 0; if (balls < 3 && goals < 20) balls++; } ballV = new Vector3((shot.to.x - shot.from) * .3f, 0, 7); Snd.Play((int)Sfx.Net, .8f); Snd.Play((int)Sfx.Goal, .8f, Snd.Step5(streak)); Snd.Play((int)Sfx.Cheer, .7f); Hud.PopWorld("+" + pts, ball + new Vector3(0, .5f, -1.4f), .8f, Color.white, Ink, 1, 1.6f); Say(ringHit ? "GOLDEN x3!" : bent ? "BENT GOAL!" : "GOAL!", ringHit ? "#ffe14a" : bent ? "#ff9ac0" : "#ffffff", ringHit ? 44 : 40); cheer = 1; netAt = new Vector2(ball.x, ball.y); net.v += 17; headY.v -= 4; Rig.Shake(.15f); for (int i = 0; i < 34; i++) Fx.Add(new Fx.P { pos = new Vector3(Random.Range(-5f, 5f), Random.Range(5f, 8f), Random.Range(9f, 14f)), vel = new Vector3(Random.Range(-1f, 1f), Random.Range(-1f, 3f), 0), grav = 3.4f, drag = 1.2f, life = Random.Range(.9f, 1.7f), s0 = .13f, s1 = .1f, rot = Random.value * 6, spin = Random.Range(-7f, 7f), col = Gfx.Hex(shell[i % 6]), kind = 6, floor = -99 });
            if (ringHit) { int n = Arms, i = rng.I(n); arms[i].limpFor = 3; sneeze = .85f; Snd.Play((int)Sfx.Sneeze, .9f); Snd.Play((int)Sfx.Limp, .5f, 1, .03f, .2f); Snd.Play((int)Sfx.Ring, .8f); Fx.Burst(new Vector3(gap.to.x, gap.to.y, GZ - .2f), 26, Gfx.Hex("#ffd21c"), 7, .24f, .7f, 3, 3); Fx.Glow(new Vector3(gap.to.x, gap.to.y, GZ - .2f), Gfx.Hex("#ffd21c"), 2.4f, .4f); }
            if (balls > 0 && kicks < KICKS) plan = NewPlan();
        }
        float lean, fitFor; Vector3 fitBy; static readonly Vector3 EYE = new(0, 3.1f, -4.6f);
        /// <summary>On short and wide screens the camera steps back, until the ball, the goal and the board are in the picture.</summary>
        void FitTo(float asp)
        {
            if (fitFor == asp) return; fitFor = asp; var inv = Quaternion.Inverse(Quaternion.LookRotation(new Vector3(0, 1, GZ) - EYE)); Vector3 b = inv * (Vector3.zero - EYE), t = inv * (new Vector3(0, 8.7f, 19.8f) - EYE); float tv = Mathf.Tan(15.5f * Mathf.Deg2Rad) / Mathf.Min(asp, .72f);
            const float LOW = 1 - 2 * .088f, TOP = 1 - 2 * .165f; float d = Mathf.Max(0, (t.y - b.y - tv * (TOP * t.z + LOW * b.z)) / ((TOP + LOW) * tv)), hi = b.y + LOW * tv * (b.z + d), lo = t.y - TOP * tv * (t.z + d); fitBy = Quaternion.Inverse(inv) * new Vector3(0, Mathf.Clamp(0, lo, hi), -d);
        }
        void LookAt(float k) { lean = Mathf.Lerp(lean, st == St.Fly ? shot.bend * .8f : 0, k); float x = Mathf.Lerp(Rig.pos.x, bx * .8f, k); if (k >= 1) { x = 0; lean = 0; } FitTo(cam.aspect); var from = new Vector3(x, 3.1f, -4.6f); Rig.hfov = 31; Rig.pos = from + fitBy; Rig.rot = Quaternion.LookRotation(new Vector3(x * .25f, 1.0f, GZ) - from, Vector3.up) * Quaternion.Euler(0, 0, -lean); }

        // ------------------------------------------------------------------ the demo player draws a swipe like everybody else
        bool planned, swiping; public static int stroke = -1; public static string strokeName; float botAt, botT, botErrX, botErrY, botPatience; Shot botShot; const float SWIPE = .26f; readonly List<Vector2> botPath = new();
        /// <summary>For the harness: one of 24 strokes, the same at every kick, at any moment. The first 16 always go to one place (the near side once the ball lies aside), the last 8 swap sides every time.</summary>
        void Repeat()
        {
            float[] xs = { 3.06f, 3.06f, 3.06f, 3.06f, 2.4f, 1.6f, .8f, 3.06f }, ys = { 3.08f, 3.08f, 3.08f, 2.4f, 3.08f, 3.08f, 3.08f, .42f }, bs = { 1.6f, .8f, 2.6f, 1.6f, 1.6f, -1.6f, -1.6f, 1.6f }; int k = stroke % 8, set = stroke / 8 % 3; float side = set == 2 ? kicks % 2 == 0 ? 1 : -1 : (set == 0 ? 1 : -1) * (bx < 0 ? -1 : 1);
            botShot = new Shot { to = new Vector2(xs[k] * side, ys[k]), bend = bs[k] * side }; botAt = rng.R(.4f, 2.2f); strokeName = $"({xs[k]:0.0}, {ys[k]:0.0}) bend {bs[k]:0.0} " + (set == 0 ? "one side" : set == 1 ? "other side" : "swapping sides");
        }
        void BotStep(float dt)
        {
            if (!planned)
            {
                planned = true; swiping = false; botShot = gap; float e = clumsy <= 0 ? .05f : clumsy < 1.5f ? .32f : .6f; if (clumsy > 1.5f && rng.Chance(.45f)) { botShot.to = new Vector2(rng.R(-3.2f, 3.2f), rng.R(.5f, 3)); botShot.bend = rng.R(-1, 1); }
                botShot.to += new Vector2(rng.G() * e, rng.G() * e * .8f); botShot.bend += rng.G() * e; botAt = clumsy <= 0 ? rng.R(.5f, .8f) : rng.R(.6f, 1.6f); botPatience = clumsy <= 0 ? 9 : clumsy < 1.5f ? 1.2f : .25f;
            }
            if (stroke >= 0 && !swiping && stT < .02f) Repeat();
            if (!swiping)
            {
                if (stT < botAt || blend < 1) return; bool free = true; float early = SWIPE + (clumsy > 0 ? rng.G() * .12f * clumsy : 0); for (int i = 0; i < 8 && free; i++) free = Room(arms[i], i, botShot, armT + early * pace, pace) > .08f; if (stroke < 0 && !free && stT < botAt + botPatience && clock > .6f) return;
                swiping = true; botT = 0; path.Clear(); botPath.Clear(); var a = Screen2(new Vector3(bx, BALL, 0)); var o = Screen2(new Vector3(botShot.to.x, botShot.to.y, GZ)); var d = (o - a).normalized * (60 + 290 * Mathf.Clamp01((botShot.to.y - .42f) / 2.66f)); var r = new Vector2(d.y, -d.x) * (Mathf.Abs(botShot.bend) < .02f ? 0 : botShot.bend / BENDK + Mathf.Sign(botShot.bend) * STRAIGHT); for (int i = 0; i <= 14; i++) { float w = i / 14f; botPath.Add(a + d * w + r * (4 * w * (1 - w))); }
            }
            botT += dt; int upTo = Mathf.Clamp(Mathf.CeilToInt(botT / SWIPE * 14), 1, 14); path.Clear(); for (int i = 0; i <= upTo; i++) path.Add(botPath[i]); drawing = true; if (botT >= SWIPE && Read(path, SWIPE, out var s)) { swiping = false; Kick(s); }
        }

        protected override void DefineSounds(Synth s)
        {
            float k1 = 0; s.Sfx((int)Sfx.Kick, .3f, t => { k1 += (Synth.Noise() - k1) * .3f; return Synth.Slide(t, 230, 74, 34) * Mathf.Exp(-t * 17) * .95f + k1 * Mathf.Exp(-t * 60) * .8f; });
            float w1 = 0, w2 = 0; s.Sfx((int)Sfx.Whoosh, .7f, t => { float f = .06f + .22f * Mathf.Sin(Mathf.Clamp01(t / .7f) * 3.14f); w1 += (Synth.Noise() - w1) * f; w2 += (w1 - w2) * f * 1.6f; return w2 * Mathf.Sin(Mathf.Clamp01(t / .7f) * 3.14f) * 2.2f; });
            s.Sfx((int)Sfx.Slap, .45f, t => (t < .006f ? Synth.Noise() : 0) + Synth.Noise() * Mathf.Exp(-t * 80) * .6f + Synth.Slide(t, 420, 130, 16) * Mathf.Exp(-t * 11) * (.55f + .3f * Synth.Sin(t, 31)));
            float n1 = 0; s.Sfx((int)Sfx.Net, .55f, t => { float n = Synth.Noise(), o = n - n1; n1 = n; return o * Synth.Env(t, .012f, .13f) * .5f * (1 + .4f * Synth.Sin(t, 24)); });
            float c1 = 0, c2 = 0, c3 = 0; s.Sfx((int)Sfx.Cheer, 1.9f, t => { float n = Synth.Noise(); c1 += (n - c1) * .30f; c2 += (c1 - c2) * .12f; c3 += (n - c3) * .05f; float o = (c1 - c2) * .9f + c3 * .7f; for (int i = 0; i < 5; i++) o += Mathf.Sin(6.2832f * ((300 + i * 61) * t + 22 * Mathf.Sin(t * (3 + i * .7f)))) * .035f; return o * Synth.Env(t, .12f, .55f) * 1.25f; });
            float a1 = 0; s.Sfx((int)Sfx.Aww, 1.1f, t => { a1 += (Synth.Noise() - a1) * .09f; float o = a1 * .9f; for (int i = 0; i < 4; i++) o += Synth.Slide(t, 330 + i * 47, 190 + i * 30, 2.4f) * .10f; return o * Synth.Env(t, .09f, .34f); });
            s.Sfx((int)Sfx.Goal, .9f, t => Pan(t, 523) + Pan(t - .07f, 659) * .7f + Pan(t - .14f, 784) * .7f);
            s.Sfx((int)Sfx.Pop, .3f, t => (t < .004f ? .9f : 0) + Synth.Slide(t, 260, 1250, 46) * Mathf.Exp(-t * 24) * .75f + Synth.Noise() * Mathf.Exp(-t * 120) * .5f);
            s.Sfx((int)Sfx.Limp, .9f, t => Synth.Slide(t, 980, 240, 2.6f) * Synth.Env(t, .03f, .4f) * .34f + Synth.Slide(t, 1960, 480, 2.6f) * Synth.Env(t, .03f, .3f) * .08f);
            float z1 = 0; s.Sfx((int)Sfx.Sneeze, .6f, t => { z1 += (Synth.Noise() - z1) * .5f; float a = t < .24f ? Synth.Slide(t, 300, 620, 6) * t * 2.2f : 0; float q = t - .26f; return a + (q > 0 ? z1 * Synth.Env(q, .008f, .09f) * 1.3f + Synth.Slide(q, 520, 180, 14) * Mathf.Exp(-q * 12) * .4f : 0); });
            s.Sfx((int)Sfx.Post, .5f, t => (Synth.Sin(t, 740) + .5f * Synth.Sin(t, 1190) + .3f * Synth.Sin(t, 1710)) * Mathf.Exp(-t * 13) * .45f + Synth.Noise() * Mathf.Exp(-t * 130) * .4f);
            s.Sfx((int)Sfx.Clock, .07f, t => Synth.Sin(t, 1450) * Mathf.Exp(-t * 90) * .5f);
            s.Sfx((int)Sfx.Ring, 1.1f, t => { float o = 0; int[] n = { 76, 79, 84, 88, 91 }; for (int i = 0; i < 5; i++) o += Synth.Bell(t - i * .055f, Synth.Hz(n[i]), 3.5f, 1.3f, .35f) * .26f; return o; });
            float o1 = 0; s.Sfx((int)Sfx.Over, 1.7f, t => { o1 += (Synth.Noise() - o1) * .2f; float w = (Synth.Sin(t, 2050) + Synth.Sin(t, 2310)) * (.6f + .4f * Synth.Sin(t, 38)); float on = t < .22f || t > .32f && t < .54f || t > .64f && t < 1.25f ? 1 : 0; return w * on * .22f + o1 * Synth.Env(t, .3f, .5f) * .3f; });
            float r1 = 0, r2 = 0; s.Sfx((int)Sfx.Crowd, 3f, t => { r1 += (Synth.Noise() - r1) * .10f; r2 += (r1 - r2) * .02f; return (r1 - r2) * (1.1f + .25f * Synth.Sin(t, 1.3333f) + .2f * Synth.Sin(t, 2.3333f)) * Mathf.Min(1, Mathf.Min(t, 3 - t) * 6 + .5f); });
            // A steel band on the beach.
            Song.Voice pan = (t, hz, len) => Pan(t, hz), low = (t, hz, len) => Synth.Slide(t, hz * 1.5f, hz, 40) * Mathf.Exp(-t * 15); var m = new Song { bpm = 116, bars = 8, gain = .40f }; int[][] ch = { new[] { 60, 64, 67, 72 }, new[] { 65, 69, 72, 77 }, new[] { 67, 71, 74, 79 }, new[] { 60, 64, 67, 72 } }; int[] mel = { 79, 0, 76, 79, 0, 81, 79, 0, 77, 0, 81, 0, 84, 81, 0, 77, 79, 0, 83, 86, 0, 83, 79, 0, 76, 0, 79, 76, 0, 72, 0, 0, 79, 0, 76, 79, 0, 84, 83, 0, 81, 0, 77, 81, 0, 84, 0, 0, 86, 0, 83, 79, 0, 74, 77, 0, 76, 0, 72, 0, 72, 0, 0, 0 };
            for (int b = 0; b < 8; b++)
            {
                var c = ch[b % 4]; int[] at = { 0, 3, 6 }; foreach (int i in at) m.Add(Song.Bass, b * 4 + i * .5f, .6f, c[i == 6 ? 2 : 0] - 24 + (i == 6 ? 0 : 0), .55f); for (int i = 0; i < 8; i++) { m.Add(Song.Shaker, b * 4 + i * .5f, .1f, 60, i % 2 == 1 ? .28f : .16f); if (i % 2 == 1) foreach (int n in new[] { c[1], c[2] }) m.Add(pan, b * 4 + i * .5f, .3f, n, .10f, .2f); int q = mel[b * 8 + i]; if (q > 0) m.Add(pan, b * 4 + i * .5f, .5f, q, .34f, .4f); }
                m.Add(Song.Kick, b * 4, .2f, 40, .42f); m.Add(Song.Kick, b * 4 + 2, .2f, 40, .42f); foreach (float h in new[] { .75f, 1.5f, 2.75f, 3f, 3.5f }) m.Add(low, b * 4 + h, .1f, h > 2.8f ? 62 : 55, .22f); m.Add(Song.Clap, b * 4 + 1, .1f, 60, .16f); m.Add(Song.Clap, b * 4 + 3, .1f, 60, .16f);
            }
            s.Music(Snd.MUSIC, m);
        }
        /// <summary>One note of a steel pan: the octave comes in a little late and rings longer.</summary>
        static float Pan(float t, float hz) => t < 0 ? 0 : (Synth.Sin(t, hz) * Mathf.Exp(-t * 5) + .5f * Synth.Sin(t, hz * 2.003f) * Mathf.Exp(-t * 6.5f) * Mathf.Min(1, t * 60) + .22f * Synth.Sin(t, hz * 3.01f) * Mathf.Exp(-t * 14)) * .55f * Mathf.Min(1, t * 420);

        // ------------------------------------------------------------------ the picture
        static readonly Color Ink = Gfx.Hex("#0d4a66"); static readonly string[] shell = { "#ff7a6b", "#ffb84a", "#ff8fb4", "#8f7bff", "#35c9b0", "#ffd84a" }, gloveCol = { "#ffc72e", "#35c9b0" };
        Mesh sky, ground; readonly Tube[] tubes = new Tube[8]; Spring net, headY, headX, eyes; Vector2 netAt; float drop, full = 6, cheer, blink = 2, sneeze, hitArm, crowdVol; int struck = -1; bool slowed, crowdOn, ticked; Quaternion spin = Quaternion.identity; Vector3 look;
        void Lively(float dt)
        {
            if (!crowdOn && Snd.ready && !Snd.muted) { crowdOn = true; Snd.StartLoop((int)Sfx.Crowd); } crowdVol = Mathf.Lerp(crowdVol, st == St.Fly ? .5f : .16f + cheer * .3f, Ease.K(5, dt)); if (crowdOn) Snd.Loop((int)Sfx.Crowd, Over ? .1f : crowdVol, 1 + cheer * .12f);
            cheer = Mathf.MoveTowards(cheer, 0, dt * .7f); net.Step(0, 2.6f, .22f, dt); headY.Step(0, 3, .25f, dt); headX.Step(0, 2.4f, .3f, dt); eyes.Step(st == St.After && end == End.Save ? 1 : 0, 2.5f, .5f, dt); hitArm = Mathf.Max(0, hitArm - dt * 1.4f); if ((blink -= dt) < -.13f) blink = Random.Range(1.4f, 4); sneeze = Mathf.Max(0, sneeze - dt); look = Vector3.Lerp(look, ball, Ease.K(12, dt));
            if (st == St.Aim) { drop += dt; float y = BALL + Mathf.Max(0, 1.6f - 11 * drop * drop); if (drop > .38f) y = BALL + Mathf.Abs(Mathf.Sin((drop - .38f) * 11)) * .35f * Mathf.Exp(-(drop - .38f) * 7); ball.y = y; } var ax = st == St.Fly ? new Vector3(9, 0, -shot.bend * 6) : new Vector3(ballV.z, 0, -ballV.x) * 1.6f; if (ax.sqrMagnitude > .01f) spin = Quaternion.AngleAxis(ax.magnitude * 57 * dt, ax.normalized) * spin; spin.Normalize();
        }

        protected override void Draw()
        {
            Gfx.World(Gfx.Hex("#bfe6ff").Mul(.60f), Gfx.Hex("#ffd9a0").Mul(.46f), Gfx.Hex("#fff6dc").Mul(.55f), Gfx.Hex("#2f7aa8").Mul(.26f), Gfx.Hex("#a6ecf2"), Gfx.Hex("#c4f2ff"), 34, 130); Gfx.Sun(new Vector3(-.42f, -.86f, .46f), Gfx.Hex("#fff1cf"), 1.2f, .72f); Gfx.Lamp(Vector3.zero, 1, Color.black, 0); art.extra.SetFloat("_Now", Real);
            Gfx.One(sky, Matrix4x4.identity, art.sky, false, false); Gfx.One(ground, Matrix4x4.identity, art.extra, false); Stadium(); Goalmouth(); Keeper(); var id = Quaternion.identity;
            if (ring && !(ringHit && st == St.After)) { float p = 1 + .05f * Mathf.Sin(Real * 5); var at = new Vector3(gap.to.x, gap.to.y, GZ); Gfx.Mesh("hoop", at, Quaternion.Euler(Mathf.Sin(Real * 2.1f) * 9, Mathf.Sin(Real * 1.7f) * 16, 0), Vector3.one * p, Gfx.Hex("#ffd21c"), new Vector4(0, .35f + .25f * Mathf.Sin(Real * 6), 0, 0), false); Fx.Quad(at, 1.35f, Gfx.Hex("#ffd21c").A(.16f), 0, 1); for (int i = 0; i < 2; i++) { float a = Real * 2.4f + i * 3.14f; Fx.Quad(at + new Vector3(Mathf.Cos(a), Mathf.Sin(a), -.1f) * .8f, .17f, Color.white, 3, 1, a); } }
            Gfx.Mesh("ball", ball, spin, Vector3.one * BALL, Color.white); Ribbon(); Thumb(); Panel();
        }
        /// <summary>Where the ball has been: it stays until the next kick, so that the bend can be read.</summary>
        void Ribbon()
        {
            var col = bent ? Gfx.Hex("#ff5f9c") : Gfx.Hex("#fffaf0"); float a = st == St.After ? Mathf.Clamp01(1.4f - stT) : 1; for (int i = 1; i < trail.Count; i++) { float k = i / (float)trail.Count; Fx.Line(trail[Mathf.Max(0, i - 4)], trail[i], .06f + .15f * k, Color.Lerp(col, Color.white, k * .3f).A(a * (.5f + .35f * k)), 0, .3f); }
        }
        void Thumb()
        {
            if (!drawing && st != St.Fly || path.Count < 2) return; float fade = st == St.Fly ? Mathf.Clamp01(1 - ft * 3) : 1; if (fade <= 0) return; Vector3 last = default; for (int i = 0; i < path.Count; i++) { var w = cam.ViewportToWorldPoint(new Vector3(path[i].x / 412, path[i].y / Hud.H, 2)); if (i > 0) Fx.Line(last, w, .010f + .012f * i / path.Count, Color.Lerp(Gfx.Hex("#ffe14a"), Color.white, .4f).A(fade * .9f), 1, .4f); last = w; } Fx.Quad(last, .045f, Color.white.A(fade * .8f), 0, 1);
            if (st == St.Aim && kicks <= 3 && !preview && Read(path, pathT, out var s)) for (float u = .06f; u < 1; u += .06f) Fx.Quad(Path(s, u), .09f, Color.white.A(.75f), 1, .3f);
        }
        void Stadium()
        {
            var id = Quaternion.identity; var back = Quaternion.Euler(0, 180, 0); Gfx.Mesh("hill", new Vector3(-13, 1, 62), id, Vector3.one * 4.6f, Color.white, default, false); Gfx.Mesh("hill", new Vector3(17, .5f, 78), Quaternion.Euler(0, 160, 0), Vector3.one * 5.4f, Color.white, default, false);
            for (int i = 0; i < 5; i++) Gfx.Mesh("cloud", new Vector3(Mathf.Repeat(i * 13.7f + Real * .25f, 60) - 30, 21 + i % 3 * 7.5f, 72 + i * 5), id, Vector3.one * (3.4f + i % 3), Color.white, new Vector4(0, .12f, 0, 0), false);
            // Steps behind the goal, a row of shellfish on each.
            for (int r = 0; r < 4; r++)
            {
                float y = 1.5f + r * 1.02f, z = 15.2f + r * 1.15f; for (int k = -3; k <= 3; k++) Gfx.Mesh("step", new Vector3(k * 2.02f, y - .5f, z), id, Vector3.one * 1.02f, Gfx.Hex((r + k) % 2 == 0 ? "#fff1dc" : "#8fe0dc"), default, false);
                for (int c = 0; c < 11; c++)
                {
                    int h = (r * 37 + c * 53 + r * c * 7) % 97; float jump = Mathf.Abs(Mathf.Sin(Real * (2.2f + h % 5 * .35f + cheer * 5) + h)) * (.07f + .55f * cheer), sad = st == St.After && end != End.Goal ? Mathf.Clamp01(stT * 3) : 0; var at = new Vector3((c - 5) * 1.02f + (r % 2) * .35f, y + jump * (1 - sad), z - .15f);
                    Gfx.Mesh(h % 5 < 2 ? "crab" : h % 5 < 4 ? "star" : "snail", at, back * Quaternion.Euler(sad * 16, Mathf.Sin(Real * 1.3f + h) * 14, Mathf.Sin(Real * 2.6f + h) * (5 + 9 * cheer)), Vector3.one * (.98f + h % 3 * .07f), Gfx.Hex(shell[h % 6]), default, false);
                }
            }
            Gfx.Mesh("palm", new Vector3(-6.4f, 0, 14.5f), Quaternion.Euler(0, 170, Mathf.Sin(Real * .8f) * 1.5f), Vector3.one * 1.95f, Color.white); Gfx.Mesh("palm", new Vector3(6.2f, 0, 14), Quaternion.Euler(0, 15 + 180, Mathf.Sin(Real * .7f + 1) * 1.5f) * Quaternion.Euler(0, 180, 0), Vector3.one * 1.8f, Color.white);
            Gfx.Mesh("parasol", new Vector3(-4.5f, 0, 6.6f), Quaternion.Euler(4, 20, 9), Vector3.one * .95f, Gfx.Hex("#ff6f73")); Gfx.Mesh("parasol", new Vector3(4.7f, 0, 7.6f), Quaternion.Euler(3, 70, -8), Vector3.one, Gfx.Hex("#16b3b0")); Gfx.Mesh("crab", new Vector3(-3.6f, 0, 5.4f), Quaternion.Euler(0, 200 + 20 * Mathf.Sin(Real), 0), Vector3.one * .8f, Gfx.Hex("#ff7a6b")); Gfx.Mesh("snail", new Vector3(3.7f, 0, 6.2f), Quaternion.Euler(0, 160, 0), Vector3.one * .9f, Gfx.Hex("#8f7bff"));
            // The board says what it all came to.
            var bp = new Vector3(0, 7.6f + Mathf.Sin(Real * 1.1f) * .04f, 19.8f); Gfx.Mesh("board", bp, back, Vector3.one * 1.12f, Color.white, default, false); var on = bp + new Vector3(0, 0, -.34f); Hud.On(Score.ToString(), on + new Vector3(0, .28f, 0), Vector3.right, Vector3.up, 1.02f, Gfx.Hex("#ffe14a"), Gfx.Hex("#073349")); int mult = Mathf.Min(5, 1 + streak / 4); Hud.On(preview ? "OCTOGOAL" : mult > 1 ? "GOALS x" + mult : "KICK " + kicks + "/" + KICKS, on + new Vector3(0, -.62f, 0), Vector3.right, Vector3.up, .36f, Color.white, Gfx.Hex("#073349"));
            for (int i = 0; i < 13; i++) { float u = i / 12f * 2 - 1; Gfx.Mesh("flag", new Vector3(u * 6.3f, 7.1f - (1 - u * u) * 1.05f + 1.2f * u * u, 14.2f), Quaternion.Euler(Mathf.Sin(Real * 3 + i) * 16, 0, -u * 18), Vector3.one * .85f, Gfx.Hex(shell[i % 6]), default, false); }
        }
        /// <summary>The net is a few lines that all follow one bulge.</summary>
        void Goalmouth()
        {
            void Bar(Vector3 a, Vector3 b, Color c) => Gfx.Mesh("post", (a + b) / 2, Quaternion.FromToRotation(Vector3.up, b - a), new Vector3(1, (b - a).magnitude, 1), c); var w = Gfx.Hex("#fffaf0"); var red = Gfx.Hex("#ff5f70");
            for (int k = -1; k <= 1; k += 2) for (int i = 0; i < 6; i++) Bar(new Vector3(k * (GW + .11f), i * (GH + .2f) / 6, GZ), new Vector3(k * (GW + .11f), (i + 1) * (GH + .2f) / 6, GZ), i % 2 == 0 ? red : w); for (int i = 0; i < 11; i++) { float x0 = -GW - .2f + i * (2 * GW + .4f) / 11; Bar(new Vector3(x0, GH + .11f, GZ), new Vector3(x0 + (2 * GW + .4f) / 11, GH + .11f, GZ), i % 2 == 0 ? red : w); }
            Vector3 B(float x, float y) { float d = new Vector2(x - netAt.x, y - netAt.y).sqrMagnitude; return new Vector3(x, y, GZ + 1.35f - y * .12f + net.x * Mathf.Exp(-d * .55f)); } var c1 = Color.white.A(.62f); const float LW = .022f;
            for (int i = 0; i <= 12; i++) { float x = Mathf.Lerp(-GW, GW, i / 12f); for (int j = 0; j < 6; j++) Fx.Line(B(x, GH * j / 6), B(x, GH * (j + 1) / 6), LW, c1, 1, 0); Fx.Line(new Vector3(x, GH, GZ), B(x, GH), LW, c1, 1, 0); } for (int j = 0; j <= 6; j++) { float y = GH * j / 6; for (int i = 0; i < 12; i++) Fx.Line(B(Mathf.Lerp(-GW, GW, i / 12f), y), B(Mathf.Lerp(-GW, GW, (i + 1) / 12f), y), LW, c1, 1, 0); for (int k = -1; k <= 1; k += 2) Fx.Line(new Vector3(k * GW, y, GZ), B(k * GW, y), LW, c1, 1, 0); }
        }

        void Keeper()
        {
            var id = Quaternion.identity; int n = kicks == KICKS ? 8 : Arms; float busy = Mathf.Sin(armT * 6.2832f / LOOP); bool sad = st == St.After && end == End.Goal, glad = st == St.After && end == End.Save, sn = sneeze > 0 && sneeze < .45f;
            for (int i = 0; i < 8; i++)
            {
                var a = arms[i]; if (a.grow <= .02f) continue; a.grow = Ease.Back(a.grow); var t = tubes[i]; const int R = 18; t.Begin(R + 1); var cA = Color.Lerp(Gfx.Hex("#ff6673"), Gfx.Hex("#b7a0d8"), a.limp); var cB = Color.Lerp(Gfx.Hex("#ffd2c0"), Gfx.Hex("#ddd2ea"), a.limp); float flash = struck == i ? hitArm : 0; cA = Color.Lerp(cA, Color.white, flash * .5f); Vector3 end3 = default, dir = Vector3.up;
                for (int r = 0; r <= R; r++)
                {
                    float s = r / (float)R; var p = At(i, s, armT, a.grow); var f = (At(i, Mathf.Min(1, s + .03f), armT, a.grow) - At(i, Mathf.Max(0, s - .03f), armT, a.grow)).normalized; float th = Tube01(s) * (1 + flash * .35f * Mathf.Sin(s * 18 - T * 30)); var up = Vector3.back - f * Vector3.Dot(Vector3.back, f); up.Normalize(); bool dot = r % 2 == 1 && s > .2f; t.Ring(p, f, up, th, th, -.2f, cA, .6f, .02f, u => { float d = Mathf.Abs(u - .25f); return d < .085f && dot ? cB : d < .15f ? Color.Lerp(cA, cB, .45f) : cA; }); end3 = p; dir = f;
                }
                t.End(); Gfx.One(t.mesh, Matrix4x4.identity, art.clay); float side = slot[i] > 90 ? -1 : 1; Gfx.Mesh(side > 0 ? "gloveR" : "gloveL", end3 - dir * .06f, Quaternion.LookRotation(Vector3.back - dir * Vector3.Dot(Vector3.back, dir), dir), Vector3.one * (1.12f * Mathf.Min(1.1f, a.grow)), Color.Lerp(Gfx.Hex(gloveCol[i / 2 % 2]), Gfx.Hex("#cfc6dc"), a.limp));
            }
            var lean = new Vector3(headX.x * .25f + busy * .04f, headY.x * .3f, 0); float q = headY.x * .35f, puff = sneeze > .45f ? (0.85f - sneeze) * .3f : 0; var rot = Quaternion.Euler(sn ? 22 : -4 + busy * 2, 180 - (look.x - 0) * 3, headX.x * 12 + busy * 3); var at = C + lean; var sc = new Vector3(1 - q * .5f + puff, 1 + q + puff * .5f, 1 - q * .5f + puff); var w = Color.white;
            Gfx.Mesh("bucket", new Vector3(0, 0, C.z), Quaternion.Euler(0, 0, headX.x * 5), Vector3.one * 1.08f, w); Gfx.Mesh("head", at, rot, sc, w); Gfx.Mesh("whites", at, rot, sc, w, default, false); Gfx.Mesh(sn || glad || sad ? sad ? "sad" : sn ? "oh" : "grin" : st == St.Fly ? "oh" : "grin", at, rot, sc, w, default, false);
            for (int k = -1; k <= 1; k += 2) { var eye = new Vector3(k * .27f, .90f, .635f); var to = Quaternion.Inverse(rot) * (look - at - rot * eye).normalized; var o = new Vector2(Mathf.Clamp(to.x * .6f, -.4f, .4f), Mathf.Clamp(to.y * .55f, -.45f, .45f)); o = Vector2.Lerp(o, new Vector2(-k * .55f, -.1f), Mathf.Clamp01(eyes.x)); var lp = eye + new Vector3(o.x * .2f, o.y * .22f, -.09f * o.sqrMagnitude); Gfx.Mesh("pupil", at + rot * Vector3.Scale(sc, lp), rot, Vector3.one, w, default, false); }
            if (blink < 0 || sn) Gfx.Mesh("lid", at, rot, sc, w, default, false); else if (sad) Gfx.Mesh("lid", at + rot * new Vector3(0, .10f, 0), rot, sc, w, default, false);
            if (glad && stT < .9f) for (int i = 0; i < 3; i++) { float a2 = Real * 5 + i * 2.1f; Fx.Quad(at + new Vector3(Mathf.Cos(a2) * .75f, 1.75f + Mathf.Sin(a2) * .12f, -.2f), .15f, Gfx.Hex("#ffe14a"), 3, .7f, Real * 3); }
        }
        /// <summary>The arm as drawn: exactly as thick as the ball feels it, down to the glove.</summary>
        static float Tube01(float s) => Mathf.Lerp(.36f, .15f, s);
        void Panel()
        {
            if (preview || Over) return; float y = Hud.Top + 26; for (int i = 0; i < 3; i++) { bool on = i < balls; float x = 34 + i * 27; Hud.Box(x, y, 24, 24, 12, on ? Gfx.Hex("#ff7a2e") : Color.white.A(.25f), Gfx.Hex("#fffaf0").A(on ? 1 : .5f)); if (on) Hud.Box(x, y, 7, 22, 3.5f, Gfx.Hex("#fffaf0"), Gfx.Hex("#fffaf0")); }
            if (st == St.Aim) { float k = Mathf.Clamp01(clock / full); Hud.Box(62, y + 26, 82, 11, 5.5f, Ink.A(.45f), Color.white.A(.9f)); if (k > .06f) Hud.Box(23 + 78 * k * .5f, y + 26, 78 * k, 7, 3.5f, Color.Lerp(Gfx.Hex("#ff4f5e"), Gfx.Hex("#ffe14a"), k * 1.6f), Color.clear); }
            if (kicks <= 2 && st == St.Aim && !drawing)
            {
                float cy = Hud.H * .945f; Hud.Text(kicks == 1 ? "SWIPE UP" : "NOW BEND IT", 206, cy, 28 * (1 + .04f * Mathf.Sin(Real * 7)), Color.white, Ink); float u = Mathf.Repeat(Real * .8f, 1.35f); if (u < 1) { var a = Screen2(ball); Vector2 P(float k) => a + new Vector2((kicks == 1 ? -.10f : .06f) * k + (kicks == 1 ? 0 : .28f) * 4 * k * (1 - k) * .5f, k) * 230; for (int i = 0; i < 9; i++) { float k = u - i * .035f; if (k > 0) { var p = P(k); float r = 26 - i * 2.4f; Hud.Box(p.x, Hud.H - p.y, r, r, r / 2, Color.white.A(.75f - i * .08f), Color.white.A(i == 0 ? 1 : 0)); } } }
            }
        }

#if UNITY_EDITOR
        /// <summary>Does this shot go in against the arms as they stand now, kicked at time t? The same rules as Fly().</summary>
        const int FINE = 320; readonly Vector3[] all8 = new Vector3[FINE * 8 * RINGS]; readonly float[] reachR = new float[RINGS]; double planMs, planMax; int plans;
        /// <summary>All arms at 320 moments of their swing, 10 ms apart, so that thousands of shots can be tried quickly.</summary>
        void Table() { for (int j = 0; j < RINGS; j++) { float r = Thick((j + 1) / (float)RINGS) + BALL; reachR[j] = r * r; } for (int q = 0; q < FINE; q++) for (int i = 0; i < 8; i++) if (arms[i].grow > .1f) for (int j = 0; j < RINGS; j++) all8[(q * 8 + i) * RINGS + j] = Point(arms[i], i, (j + 1) / (float)RINGS, q * LOOP / FINE); }
        IEnumerator<int> Timed(IEnumerator<int> p) { var w = new System.Diagnostics.Stopwatch(); while (true) { w.Restart(); bool on = p.MoveNext(); double ms = w.Elapsed.TotalMilliseconds; planMs += ms; planMax = System.Math.Max(planMax, ms); if (!on) { plans++; yield break; } yield return p.Current; } }
        bool Scores(in Shot s, float t)
        {
            for (float u = .6f; u < 1; u += .0125f) { var p = Path(s, u); if (Body(p) < 0) return false; if (p.z > 7.2f) { int q = Mathf.RoundToInt((t + u * s.secs * pace) / LOOP * FINE) % FINE * 8; for (int i = 0; i < 8; i++) if (arms[i].grow > .1f) for (int j = 0; j < RINGS; j++) if ((all8[(q + i) * RINGS + j] - p).sqrMagnitude < reachR[j]) return false; } }
            var e = Path(s, 1); return Mathf.Abs(e.x) < GW - BALL * .6f && e.y < GH - BALL * .6f;
        }
        void Fresh(int g) { known.Clear(); balls = 3; bx = 0; preview = false; for (int k = 0; k < 8; k++) arms[k] = new Arm { k = 1 }; goals = g; kicks = Mathf.Max(3, g); for (int k = 0; k < 8; k++) arms[k].grow = k < Arms ? 1 : 0; if (again is Shot s) { /* the side it lies on is drawn inside Plan: give both */ for (int k = 0; k < (g < 10 ? 1 : 2); k++) { var t = s; if (k == 1) { t.to.x = -t.to.x; t.bend = -t.bend; } known.Add(t); } } planGood = -1; plan = Timed(Plan()); while (plan.MoveNext()) { } NewKick(); blend = 1; for (int k = 0; k < 8; k++) arms[k].limp = 0; Table(); } Shot? again;
        /// <summary>For the harness: 315 strokes, each kicked blindly at random moments against many different kicks: how often does the best of them score? From the side the corners are mirrored, as a player would do.</summary>
        public static float half; public void Strokes(System.Action<string> log)
        {
            var all = new List<Shot>(); foreach (float x in new[] { 0, .8f, 1.6f, 2.4f, 3.06f, -.8f, -1.6f, -2.4f, -3.06f }) foreach (float y in new[] { .42f, 1.1f, 1.8f, 2.5f, 3.08f }) foreach (float b in new[] { -2.6f, -1.6f, -.8f, 0, .8f, 1.6f, 2.6f }) all.Add(new Shot { to = new Vector2(x, y), bend = b, secs = .85f });
            foreach (int g in half == 0 ? new[] { 0, 2, 4, 6 } : new[] { 9, 10, 14, 28 })
            {
                known.Clear(); var hit = new int[all.Count]; const int N = 16, M = 5; var sw0 = System.Diagnostics.Stopwatch.StartNew(); planMs = planMax = 0; plans = 0; for (int n = 0; n < N; n++) { rng = new Rng(500 + n * 31 + g); Fresh(g); float m = bx < 0 ? -1 : 1; var when = new float[all.Count * M]; for (int i = 0; i < when.Length; i++) when[i] = rng.R(0, 20); System.Threading.Tasks.Parallel.For(0, all.Count, i => { var s = all[i]; s.to.x *= m; s.bend *= m; s.from = bx; for (int q = 0; q < M; q++) if (Scores(s, when[i * M + q])) hit[i]++; }); }
                var order = new List<int>(); for (int i = 0; i < all.Count; i++) order.Add(i); order.Sort((a, b) => hit[b].CompareTo(hit[a])); float sum = 0; foreach (int h in hit) sum += h; string S(int i) => $"{hit[i] * 100f / (N * M):0} % to ({all[i].to.x:0.0}, {all[i].to.y:0.0}) bend {all[i].bend:0.0}"; int sure = 0; foreach (int h in hit) if (h >= N * M * .8f) sure++; log($"STROKES after {g} goals, {Arms} arms: best {S(order[0])}; {S(order[1])}; {S(order[2])}; {sure} of {all.Count} score 80 % or more; all together {sum * 100 / (N * M * all.Count):0} %");
                /* The ten best again, now against a keeper that has just seen them. */
                float top = 0, mean = 0; string name = ""; for (int c = 0; c < 10; c++) { var s0 = all[order[c]]; int got = 0; for (int n = 0; n < N; n++) { rng = new Rng(900 + n * 17 + g); again = s0; Fresh(g); again = null; var s = s0; float m = bx < 0 ? -1 : 1; s.to.x *= m; s.bend *= m; s.from = bx; for (int q = 0; q < M; q++) if (Scores(s, rng.R(0, 20))) got++; } float pct = got * 100f / (N * M); mean += pct / 10; if (pct > top) { top = pct; name = S(order[c]); } } log($"STROKES      ({sw0.Elapsed.TotalSeconds:0} s; a search takes {planMs / Mathf.Max(1, plans):0} ms in all, one step at most {planMax:0.0} ms) the ten best repeated: {mean:0} % on average, the best {top:0} % (was {name})");
            }
        }
        static void Send(Bridge.Ev e, float x, float y) => Bridge.queue.Enqueue(new Bridge.Event { type = e, x = x, y = y });
        /// <summary>For the harness: fingers that rest, come early or are still drawing when the clock runs out, all with the same stroke of 300 px in 0.2 s.</summary>
        public void Fingers(System.Action<string> log)
        {
            string Try(float rest, float at, float wobble, bool lift = true) { autoplay = false; seedOverride = 5; Bridge.queue.Clear(); Restart(false); kicks = 5; for (int i = 0; i < 8; i++) arms[i].grow = i < 2 ? 1 : 0; float t = -1; bool down = false; string got = "no kick"; var r = new Rng(3); if (at < 0) { end = End.Miss; st = St.After; stT = .95f + at; plan = NewPlan(); } for (int f = 0; f < 700; f++) { float now = f / 60f, s = at < 0 ? 0 : at; if (now >= s) { if (!down) { down = true; Send(Bridge.Ev.Down, 206, 150); t = now; } float u = Mathf.Clamp01((now - t - rest) / .2f); if (u <= 0) Send(Bridge.Ev.Move, 206 + r.R(-wobble, wobble), 150 + r.R(-wobble, wobble)); else { Send(Bridge.Ev.Move, 206 + 40 * u, 150 + 297 * u); if (u >= 1 && lift) Send(Bridge.Ev.Up, 246, 447); } } int k = kicks; Sim(1 / 60f); if (st == St.Fly) { got = $"kick at height {shot.to.y:0.00}, {shot.secs:0.00} s, {(now - t - rest):0.00} s after the finger moved"; break; } if (end == End.Late) { got = "TOO LATE"; break; } } return got; }
            foreach (float rest in new[] { 0f, .3f, .7f, 1.5f, 3f }) log($"FINGER rests {rest:0.0} s on the ball (trembling 2 px), then swipes: " + Try(rest, 1, 2)); log("FINGER swipes and stays on the glass: " + Try(0, 1, 0, false)); foreach (float e in new[] { -.25f, -.1f, -.02f }) log($"FINGER goes down {-e:0.00} s before the next ball: " + Try(0, e, 0)); foreach (float l in new[] { .15f, .05f }) log($"FINGER starts {l:0.00} s before the clock runs out: " + Try(0, Mathf.Lerp(6, 3, 0 / 18f) - l, 0));
        }
        /// <summary>For the harness: a thumb that drifts before it swipes, a swipe that is over before the next ball is there, and how much of the search is left for one picture.</summary>
        public void Drift(System.Action<string> log)
        {
            string Try(float before, Vector2 drift, float secs, float at, bool held = false, float up = .2f)
            {
                autoplay = false; seedOverride = 5; Bridge.queue.Clear(); Restart(false); kicks = 5; for (int i = 0; i < 8; i++) arms[i].grow = i < 2 ? 1 : 0; if (at < .95f) { end = End.Miss; st = St.After; stT = 0; plan = NewPlan(); } float t0 = at < .95f ? at : 1; bool down = false, gone = false; int k0 = kicks;
                for (int f = 0; f < 500; f++)
                {
                    float now = f / 60f - t0; if (now >= 0 && !gone) { var p = new Vector2(206, 250) + (secs > 0 ? drift * Mathf.Clamp01(now / secs) : Vector2.zero); float u = Mathf.Clamp01((now - secs) / up); p += new Vector2(40, 297) * u; if (!down) { down = true; Send(Bridge.Ev.Down, p.x, p.y); } else Send(Bridge.Ev.Move, p.x, p.y); if (u >= 1 && !held) { gone = true; Send(Bridge.Ev.Up, p.x, p.y); } }
                    var was = st; float wasT = stT; Sim(1 / 60f); if (st == St.Fly && was != St.Fly) return $"kick at height {shot.to.y:0.00}, {shot.secs:0.00} s in the air, {(now - secs) * 1000:0} ms after the swipe began, {wasT:0.00} s after the ball came"; if (at >= .95f && st == St.After) return $"no kick, the ball is lost after {f / 60f:0.0} s";
                }
                return "no kick";
            }
            log("DRIFT none: " + Try(0, default, 0, 1)); foreach (var (d, s) in new[] { (new Vector2(0, -80), .6f), (new Vector2(0, -80), .5f), (new Vector2(0, -80), .9f), (new Vector2(60, 0), 1f), (new Vector2(60, 0), .5f), (new Vector2(-50, -50), .8f), (new Vector2(30, 20), 1f), (new Vector2(120, 0), 1f) }) log($"DRIFT ({d.x}, {d.y}) px in {s:0.0} s, then the swipe: " + Try(0, d, s, 1));
            foreach (float u in new[] { .35f, .6f, 1f, 1.6f }) log($"SLOW a swipe of 300 px in {u:0.00} s: " + Try(0, default, 0, 1, false, u));
            foreach (float a in new[] { .3f, .45f, .6f, .7f, .8f, .9f }) log($"EARLY a swipe from {a:0.00} to {a + .2f:0.00} s after a kick (the ball comes at 0.95): " + Try(0, default, 0, a) + " | finger stays: " + Try(0, default, 0, a, true));
            foreach (int fps in new[] { 20, 30, 45, 60 }) { int most = 0, some = 0, cut = 0; float ms = 0, good = 9, least = 9, sum = 0; const int N = 40; for (int i = 0; i < N; i++) { rng = new Rng(70 + i); Fresh(8 + i % 20); end = End.Miss; st = St.After; stT = 0; balls = 3; finger = default; plan = NewPlan(); autoplay = false; var sw = new System.Diagnostics.Stopwatch(); float one = 0; for (int f = 0; f < 90 && st == St.After; f++) { sw.Restart(); Sim(1f / fps); one = (float)sw.Elapsed.TotalMilliseconds; } ms = Mathf.Max(ms, one); most = Mathf.Max(most, lateSteps); if (lateSteps > 0) some++; if (!planDone) cut++; good = Mathf.Min(good, planGood); least = Mathf.Min(least, open); sum += open; } log($"SEARCH at {fps} pictures a second: {cut} of {N} searches were cut short, the worst plan used has mark {good:0.00}, at most {most} steps left for one picture, that picture took {ms:0} ms at worst; the gap is open {sum / N:0.00} s, at least {least:0.00} s"); }
        }
        /// <summary>For the harness: bent kicks into the far corner without arms at three frame rates, and how far the gloves move in the first picture of a new kick.</summary>
        public void Rates(System.Action<string> log)
        {
            foreach (int fps in new[] { 30, 60, 120 }) { int bad = 0, n = 0; var r = new Rng(9); for (int i = 0; i < 1500; i++) { Fresh(12); for (int k = 0; k < 8; k++) arms[k].grow = 0; float far = bx < 0 ? 1 : -1; if (i == 0) known.Clear(); Kick(new Shot { from = bx, to = new Vector2(far * 3.06f, r.R(1, 3)), bend = -far * r.R(1.5f, 2.6f) * -1, secs = r.R(.7f, 1) }); for (int f = 0; f < 200 && st == St.Fly; f++) Fly(1f / fps); n++; if (end == End.Miss) bad++; if (i > 250) break; } log($"LINE at {fps} pictures a second: {bad} of {n} good bent kicks called a miss"); }
            var jump = new List<float>(); for (int i = 0; i < 120; i++) { rng = new Rng(40 + i); Fresh(8); for (int q = 0; q < 60; q++) armT += pace / 60; var was = new Vector3[8]; for (int k = 0; k < 8; k++) was[k] = At(k, 1, armT, 1); plan = NewPlan(); while (plan.MoveNext()) { } NewKick(); for (int k = 0; k < Arms; k++) jump.Add((At(k, 1, armT, 1) - was[k]).magnitude); } jump.Sort(); log($"ARMS a glove moves {jump[jump.Count / 2]:0.00} m (one in ten {jump[jump.Count * 9 / 10]:0.00} m) in the picture in which a new kick begins");
            seedOverride = 0; autoplay = false; Restart(true); string s = ""; int last = -1, kickN = 0, wasK = -1; for (float t = 0; t < 260; t += 1 / 60f) { Sim(1 / 60f); if (kicks != wasK) { kickN++; wasK = kicks; } if (Score < last) s += $" {t:0} s ({last})"; last = Score; } log($"DEMO the live preview starts again at{s}; {kickN} kicks in 260 s");
        }
        /// <summary>For the harness: where ball, crossbar and board are on screens of many shapes, in shares of the height from the bottom.</summary>
        public void Shapes2(System.Action<string> log)
        {
            foreach (var (w, h) in new[] { (412f, 892f), (390f, 844f), (360f, 740f), (375f, 667f), (360f, 640f), (390f, 664f), (375f, 553f), (640f, 800f), (640f, 900f) }) { cam.aspect = w / h; Restart(false); LookAt(1); Rig.Step(cam, 0); float Y(float y, float z) => cam.WorldToViewportPoint(new Vector3(0, y, z)).y * h; var post = cam.WorldToViewportPoint(new Vector3(GW + .3f, 0, GZ)); log($"SHAPE {w} x {h}: the ball from {Y(0, 0):0} to {Y(2 * BALL, 0):0} px above the bottom edge, the crossbar {h - Y(GH + .2f, GZ):0} px and the board {h - Y(8.7f, 19.8f):0} px below the top, the post at {post.x * 100:0} % of the width"); } cam.ResetAspect();
        }
        /// <summary>For the harness: how close the ball's path on the screen comes to the path the finger drew (both as a share of their own length), and how long the gaps stay open.</summary>
        public void BendCheck(System.Action<string> log)
        {
            foreach (float len in new[] { 120f, 220f, 330f }) foreach (float bow in new[] { .05f, .1f, .2f, .3f })
            {
                float sum = 0, side = 0; int n = 0; for (int q = -2; q <= 2; q++) foreach (int sg in new[] { -1, 1 })
                {
                    Begin(); float an = q * .12f; var a = Screen2(new Vector3(bx, BALL, 0)); var d = new Vector2(Mathf.Sin(an), Mathf.Cos(an)) * len; var r = new Vector2(d.y, -d.x) * bow * sg; path.Clear(); for (int i = 0; i <= 14; i++) { float w = i / 14f; path.Add(a + d * w + r * (4 * w * (1 - w))); }
                    kicks = 9; Read(path, .3f, out var s); var onScreen = new List<Vector2>(); for (int i = 0; i <= 20; i++) onScreen.Add(Screen2(Path(s, i / 20f))); float b = Bow(onScreen); sum += b * sg; side += b * sg > 0 ? 1 : 0; n++;
                }
                log($"BEND swipe {len} px with a bow of {bow:0.00}: the ball's path on the screen bows {sum / n:0.000}, to the same side in {side}/{n}");
            }
            for (int g = 0; g <= 28; g += 4) { float min = 9, sum = 0, ms = 0; for (int i = 0; i < 40; i++) { Begin(); goals = g; kicks = g; for (int k = 0; k < 8; k++) arms[k].grow = k < Arms ? 1 : 0; plan = NewPlan(); while (true) { var sw = System.Diagnostics.Stopwatch.StartNew(); if (!plan.MoveNext()) break; ms = Mathf.Max(ms, (float)sw.Elapsed.TotalMilliseconds); } NewKick(); min = Mathf.Min(min, open); sum += open; } log($"GAP after {g} goals, {Arms} arms, pace {pace:0.00}: open {sum / 40:0.00} s of every {LOOP / pace:0.00} s, never less than {min:0.00} s; the longest piece of the search takes {ms:0.0} ms"); }
        }
#endif
    }
}
