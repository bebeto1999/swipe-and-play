using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A castle cut open like a doll's house; the little king sleeps in the middle room. The thumb moves one warm light: ghosts melt in it, but where it touches the bed the king wakes.
    /// Whatever leaves the light grows whole again, so a light that only passes by does nothing. The red pumpkin must be left in the dark. Every morning brings one choice of two gifts.
    /// The king is at (0,0); the house is 8.4 wide and 9.3 high around him.
    /// </summary>
    public sealed partial class HauntedKeep : Game
    {
        enum K { Boo, Bat, Suit, Pump }
        enum Phase { Dusk, Night, Dawn, Gift, Out }
        public enum Gift_ { Wide, Hot, Candle, Fog, Heart, Cat }
        sealed class Ghost { public K k; public Vector2 p, home; public float hp, max, t, rage, seed, lit, speed; public bool angry, dead, shown; }

        public const float W = 4.2f, H2 = 4.65f, BED = .85f; const int HEARTS = 3; const float NIGHT = 13, GAIN = .0265f, KICK = 1.15f, WAIT = 7;
        static readonly Vector2[] Spots = { new(-1.95f, 0), new(1.95f, 0), new(0, 1.95f), new(0, -1.95f) };

        readonly List<Ghost> ghosts = new(); readonly List<(float at, K k)> plan = new(); readonly int[] gifts = new int[6], offer = new int[2]; Phase phase; float phaseT, nightT, wake, safe, catT, comboT, giftT, hintT, moved; Vector2 lamp, aim, last1, last2; bool on1, on2, calm; int level, hearts, popped, combo, streak, taken, tapped; Vector2 tapAt;
        /// <summary>For the harness: `set.from=6` starts with that night.</summary>
        public static float from;
        float Radius => 1.45f * (1 + .13f * gifts[0]); float Burn => 1 + .28f * gifts[1]; float Drift => (.80f + .068f * level + .004f * level * level) * Mathf.Pow(.92f, gifts[3]); float Tough => .52f * (1 + .07f * level + .006f * level * level);

        protected override float OverDelay => 2.3f; public override string Hand => "drag";

        protected override void Begin()
        {
            level = preview ? 3 : Mathf.Max(0, (int)from - 1); hearts = HEARTS; popped = combo = streak = tapped = 0; wake = safe = catT = comboT = giftT = hintT = moved = 0; taken = -1; System.Array.Clear(gifts, 0, 6); System.Array.Clear(offer, 0, 2); if (preview) gifts[0] = gifts[2] = 1; lamp = aim = new Vector2(-2.6f, -2.2f); on1 = on2 = false; last1 = last2 = tapAt = default; botGoal = default; botT = 0; LookBegin(); Dusk();
        }

        // ------------------------------------------------------------------ a night
        void Dusk()
        {
            phase = Phase.Dusk; phaseT = nightT = wake = 0; calm = true; ghosts.Clear(); plan.Clear(); int n = level + 1, many = n == 1 ? 4 : Mathf.Min(40, 4 + Mathf.RoundToInt(n * 1.35f)); float first = n == 1 ? .3f : .2f, span = NIGHT - 3.6f; for (int i = 0; i < many; i++)
            {
                float at = first + span * (i + (i > 0 ? rng.R(-.3f, .3f) : 0)) / many; K k = K.Boo; float r = rng.F(); if (n >= 2 && r < .22f) k = K.Bat; else if (n >= 4 && r < .22f + Mathf.Min(.25f, .04f * n)) k = K.Suit; if (n == 2 && i == 2) k = K.Bat; if (n == 4 && i == 2) k = K.Suit; plan.Add((at, k));
            }
            if (n >= 3) for (int i = 0; i < Mathf.Min(3, 1 + n / 6); i++) plan.Add((1.2f + i * 3.4f + rng.R(0f, .8f), K.Pump)); plan.Sort((a, b) => a.at.CompareTo(b.at));
        }
        Vector2 Edge() { float a = rng.F() * 6.2832f; for (int go = 0; go < 6; go++) { bool near = false; foreach (var g in ghosts) if (g.t < 1.2f && Mathf.Abs(Mathf.DeltaAngle(Mathf.Atan2(g.home.y, g.home.x) * 57.3f, a * 57.3f)) < 24) near = true; if (!near) break; a += 1.1f; } var d = new Vector2(Mathf.Cos(a), Mathf.Sin(a)); float s = Mathf.Min((W - .15f) / Mathf.Max(.01f, Mathf.Abs(d.x)), (H2 - .15f) / Mathf.Max(.01f, Mathf.Abs(d.y))); return d * s; }
        void Come(K k)
        {
            var g = new Ghost { k = k, seed = rng.R(0f, 9f) }; g.p = g.home = k == K.Pump ? Rest() : Edge(); if (level == 0 && popped == 0 && ghosts.Count == 0) g.p = g.home = new Vector2(-W + .15f, 1.2f); g.max = g.hp = Tough * k switch { K.Bat => .42f, K.Suit => 2.5f, K.Pump => 2.6f, _ => 1 }; g.speed = k switch { K.Bat => 1.55f, K.Suit => .66f, K.Pump => 3, _ => rng.R(.9f, 1.1f) }; ghosts.Add(g); Comes(g);
        }
        Vector2 Rest() { for (int go = 0; go < 20; go++) { var p = new Vector2(rng.R(-3.3f, 3.3f), rng.R(-3.7f, 3.7f)); if (p.magnitude is > 2.6f and < 3.9f && (p - lamp).magnitude > Radius + .9f) return p; } return new Vector2(lamp.x > 0 ? -3 : 3, lamp.y > 0 ? -1.6f : 1.6f); }

        // ------------------------------------------------------------------ the thumb moves the light, wherever it is put down; in the morning a touch takes a gift
        protected override void Halted() { on1 = on2 = false; tapped = 0; }
        protected override void TouchedBack() { on1 = finger.held; last1 = finger.pos; }
        void Taps()
        {
            foreach (var e in touches)
            {
                var p = new Vector2(e.x, e.y); switch (e.type)
                {
                    case Bridge.Ev.Down: on1 = true; last1 = tapAt = p; tapped = 1; break; case Bridge.Ev.Down2: on2 = true; last2 = tapAt = p; tapped = 1; break;
                    case Bridge.Ev.Move: if (on1) Shift(p - last1); last1 = p; break; case Bridge.Ev.Move2: if (on2) Shift(p - last2); last2 = p; break;
                    case Bridge.Ev.Up: case Bridge.Ev.Cancel: on1 = false; break; case Bridge.Ev.Up2: case Bridge.Ev.Cancel2: on2 = false; break;
                }
            }
        }
        void Shift(Vector2 px) { if (phase is not (Phase.Night or Phase.Dusk)) return; aim += px * GAIN; aim.x = Mathf.Clamp(aim.x, -W, W); aim.y = Mathf.Clamp(aim.y, -H2, H2); moved += px.magnitude; }

        protected override void Step(float dt)
        {
            phaseT += dt; if (!Bot) Taps(); else Demo(dt); lamp = Vector2.MoveTowards(Vector2.Lerp(lamp, aim, Ease.K(26, dt)), aim, dt * 1.5f); Lively(dt); if (phase == Phase.Out) { if (preview && phaseT > 2.6f) Restart(true); return; } if (dt <= 0) return; switch (phase)
            {
                case Phase.Dusk: tapped = 0; if (phaseT > .9f) { phase = Phase.Night; phaseT = 0; } return;
                case Phase.Night: tapped = 0; float k = 1; if (!Bot && level == 0 && moved < 60 && hintT < 3 && ghosts.Count > 0 && ghosts[0].t > .7f) { k = .15f; hintT += dt; } int n = Mathf.Max(1, Mathf.CeilToInt(dt / .017f)); for (int i = 0; i < n && phase == Phase.Night; i++) Haunt(dt * k / n); return;
                case Phase.Dawn: tapped = 0; if (phaseT > 1.35f) Gifts(); return;
                case Phase.Gift: giftT += dt; if (taken >= 0 || giftT > WAIT) { if (taken < 0) { taken = 2; phaseT = 0; } if (phaseT > .55f) { level++; Dusk(); } tapped = 0; return; } if (tapped > 0) { tapped = 0; int c = giftT < .4f ? -1 : CardAt(tapAt); if (c >= 0) Take(c); } return;
            }
        }

        void Haunt(float h)
        {
            nightT += h; safe = Mathf.Max(0, safe - h); if ((comboT -= h) <= 0) combo = 0; while (plan.Count > 0 && plan[0].at <= nightT) { var k = plan[0].k; plan.RemoveAt(0); Come(k); }
            float R = Radius; bool wakes = lamp.magnitude < R + BED - .02f; wake = safe > 0 ? 0 : Mathf.Clamp01(wake + (wakes ? h / 1.0f : -h / .8f)); if (wake >= 1) { Hurt(null); if (phase != Phase.Night) return; }
            if (gifts[5] > 0 && (catT -= h) <= 0) { Ghost near = null; foreach (var g in ghosts) if (g.t > .6f && (g.k != K.Pump || g.angry) && g.p.magnitude < 2.7f && (near == null || g.p.sqrMagnitude < near.p.sqrMagnitude)) near = g; if (near != null) { catT = 7.5f - 1.5f * gifts[5]; Pounce(near); Pop(near); } else catT = .1f; }
            foreach (var g in ghosts)
            {
                if (g.dead) continue; g.t += h; float heat = (g.p - lamp).magnitude < R + .12f ? Burn : 0; for (int i = 0; i < gifts[2]; i++) if ((g.p - Spots[i]).magnitude < 1.05f) heat += .55f; bool lit = (g.p - lamp).magnitude < R + .12f; g.lit = Mathf.MoveTowards(g.lit, heat > 0 ? 1 : 0, h * 7); if (g.t < .6f) continue; g.shown = true;
                if (g.k == K.Pump && !g.angry) { if (lit) g.rage += h; else g.rage = Mathf.Max(0, g.rage - h * .4f); if (g.rage > .32f) { g.angry = true; g.t = 1; Angry(g); } else if (g.t > 6.5f) { g.dead = true; Leaves(g); } continue; }
                if (heat > 0) { g.hp -= heat * h; if (g.hp <= 0) { Pop(g); continue; } } else g.hp = Mathf.Min(g.max, g.hp + h * g.max * .8f);
                float v = Drift * g.speed * (heat > 0 && g.k != K.Pump ? .62f : 1) * (level == 0 ? .82f : 1); var to = -g.p; float d = to.magnitude; if (d < BED * .8f) { g.dead = true; Hurt(g); if (phase != Phase.Night) return; continue; } to /= Mathf.Max(d, .01f); var side = new Vector2(-to.y, to.x); float sway = g.k switch { K.Bat => 1.5f * Mathf.Sin(g.t * 5 + g.seed), K.Boo => .45f * Mathf.Sin(g.t * 2 + g.seed), _ => 0 } * Mathf.Min(1, (d - .5f) * .6f); g.p += (to + side * sway) * v * h; g.p.x = Mathf.Clamp(g.p.x, -W, W); g.p.y = Mathf.Clamp(g.p.y, -H2, H2);
            }
            ghosts.RemoveAll(g => g.dead); if (plan.Count == 0 && ghosts.TrueForAll(g => g.k == K.Pump && !g.angry)) Dawn();
        }
        void Pop(Ghost g) { g.dead = true; popped++; combo = comboT > 0 ? combo + 1 : 1; comboT = 1.1f; int pay = g.k switch { K.Bat => 15, K.Suit => 40, K.Pump => 30, _ => 20 } * (level + 1) * Mathf.Min(4, combo); AddScore(pay); Popped(g, pay); }
        /// <summary>The king wakes: a ghost got to him, or the light did. The others are startled back a little.</summary>
        void Hurt(Ghost by) { if (by != null && safe > 0) { Gone(by); return; } hearts--; calm = false; wake = 0; safe = KICK; combo = 0; foreach (var g in ghosts) if (g != by && g.p.magnitude < 2.6f && (g.k != K.Pump || g.angry)) g.p = g.p.normalized * 2.6f; Woke(by); if (hearts > 0) return; phase = Phase.Out; phaseT = 0; Lost(); EndRun(); }
        void Dawn() { phase = Phase.Dawn; phaseT = 0; foreach (var g in ghosts) Leaves(g); ghosts.Clear(); streak = calm ? streak + 1 : 0; int pay = 100 * (level + 1) * (calm ? 2 : 1); AddScore(pay); Morning(pay); }

        // ------------------------------------------------------------------ the morning: one of two
        void Gifts()
        {
            phase = Phase.Gift; phaseT = giftT = 0; taken = -1; tapped = 0; var pool = new List<int>(); for (int i = 0; i < 6; i++) if (gifts[i] < (Gift_)i switch { Gift_.Wide => 4, Gift_.Hot => 6, Gift_.Candle => 4, Gift_.Fog => 5, Gift_.Heart => hearts < HEARTS ? 99 : 0, _ => 3 }) pool.Add(i);
            if (pool.Count < 2) { pool.Clear(); pool.Add(0); pool.Add(1); } int a = rng.I(pool.Count), b = rng.I(pool.Count - 1); if (b >= a) b++; offer[0] = pool[a]; offer[1] = pool[b]; if (hearts == 1 && offer[0] != 4 && offer[1] != 4) offer[1] = 4; Offered();
        }
        /// <summary>Where the cards are drawn, y from above; a touch comes with y from below.</summary>
        static float CardY => Mathf.Max(Hud.H * .43f, Hud.Top + 190); static float CardX(int i) => i == 0 ? 108 : 276;
        int CardAt(Vector2 p) { for (int i = 0; i < 2; i++) if (Mathf.Abs(p.x - CardX(i)) < 78 && Mathf.Abs(Hud.H - p.y - CardY) < 100) return i; return -1; }
        void Take(int c) { taken = c; phaseT = 0; int k = offer[c]; if (k == 4) hearts = Mathf.Min(HEARTS, hearts + 1); else gifts[k]++; Took(k); }

        // ------------------------------------------------------------------ the demo, and what a simulated player goes by
        Vector2 botGoal; float botT;
        void Demo(float dt) { if (phase == Phase.Gift && taken < 0 && giftT > 1.3f) Take(Better()); aim = Vector2.MoveTowards(aim, Round(Goal(dt, .10f, true)), dt * 10); }
        /// <summary>The demo shows how it is meant: around the bed, never across it.</summary>
        Vector2 Round(Vector2 to)
        {
            float min = Radius + BED + .08f; var way = to - aim; float u = way.sqrMagnitude < .001f ? 0 : Mathf.Clamp01(Vector2.Dot(-aim, way) / way.sqrMagnitude); if ((aim + way * u).magnitude > min - .06f || aim.sqrMagnitude < .01f) return to;
            var d = aim.normalized; float s = d.x * to.y - d.y * to.x >= 0 ? 1 : -1; return (d + new Vector2(-d.y, d.x) * (s * .35f)).normalized * Mathf.Max(min + .05f, aim.magnitude * .97f);
        }
        int Better() { int V(int k) => k switch { 4 => hearts < 2 ? 9 : 4, 1 => 6, 2 => 5, 5 => 5, 3 => 4, _ => 3 }; return V(offer[1]) > V(offer[0]) ? 1 : 0; }
        /// <summary>Where a careful thumb would put the light: on the ghost that will be at the bed first, on its far side, never on the bed and not on the pumpkin.</summary>
        Vector2 Goal(float dt, float react, bool careful)
        {
            if ((botT -= dt) > 0) return botGoal; botT = react; Ghost b = null; float best = 99; foreach (var g in ghosts) { if (g.t < .45f || g.k == K.Pump && !g.angry) continue; float eta = g.p.magnitude / (Drift * g.speed) - g.hp / g.max * .2f - ((g.p - lamp).magnitude < Radius ? .6f : 0); if (eta < best) { best = eta; b = g; } } if (b == null) return botGoal = lamp.magnitude < Radius + BED + .4f ? lamp.normalized * (Radius + BED + .5f) : lamp;
            float R = Radius; var p = b.p; var dir = p.sqrMagnitude > .01f ? p.normalized : Vector2.up; float min = R + BED + .12f; if (p.magnitude < min) p = dir * min; if (careful) { foreach (var g in ghosts) if (g.k == K.Pump && !g.angry && (g.p - p).magnitude < R + .3f) { var off = p - g.p; p = g.p + (off.sqrMagnitude > .01f ? off.normalized : Vector2.right) * (R + .35f); if (p.magnitude < min) p = p.normalized * min; } } return botGoal = p;
        }
    }
}
