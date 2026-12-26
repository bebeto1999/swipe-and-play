using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Three snowballs roll down a hill at dusk: legs, belly, head. Powder makes them grow, ice does not, rocks and fires cost snow, and what is
    /// smaller than the ball sticks to it. At the bottom each one flies off a ramp onto the last, and the snowman they make wakes up.
    /// </summary>
    public sealed partial class Snowplop : Game
    {
        enum Sfx { Pick = 1, Knock, Hiss, Plop, Fly, Gold, Wake, Tune, Pop, Thud }
        const int ROLL = 20;
        enum K { Twig, Carrot, Hat, Scarf, Sledge, Penguin, Rock, Fire, Fir, Kicker, Runaway }
        enum St { Roll, Fly, Plop, Wake }

        const float SLOPE = .21f, R0 = .25f, HF = 42;
        static readonly float[] SECS = { 18, 17, 16 }, VEL = { 7.5f, 9f, 10f }, GOLD = { 1.35f, 1.10f, .85f };
        static readonly float[] SIZE = { .20f, .20f, .40f, .36f, .75f, .80f }; static readonly int[] WORTH = { 3, 3, 5, 5, 10, 15 };

        sealed class Item { public K k; public float x, z, s, yaw, x0, amp, ph, hit = -9; public bool gone; }
        struct Patch { public float x, z, rx, rz; public bool ice; }
        struct Stuck { public K k; public Vector3 n; public float r0, spin, born; }
        sealed class Part { public float r; public Quaternion q = Quaternion.identity; public readonly List<Stuck> on = new(); public Spring sq; public float y; }

        readonly List<Item> items = new(); readonly List<Patch> patches = new(); readonly Part[] parts = { new(), new(), new() }; Part ball;
        St st; float stT, L, z, x, vx, aimX, r, fast, air, vy, safe, dip; int level, things, golds; bool gold, plopped; float cm, shownCm; readonly bool[] was = new bool[3];
        Vector3 flyA, flyB; float flyT; float lastPick; int row;

        protected override float OverDelay => 2.3f;

        // ------------------------------------------------------------------ the hill
        /// <summary>How big a ball that rolls well is at this point of the hill: the course is made to measure for it.</summary>
        float Good(float at) => Mathf.Lerp(R0, GOLD[level], Mathf.Pow(Mathf.Clamp01(at / L), .85f));
        /// <summary>Half the width of the run: it opens as the ball grows.</summary>
        float Wide(float at) => 1.7f + 3.9f * Good(at);
        static float Hill(float at) => -SLOPE * at + .16f * Mathf.Sin(at * .19f) + .10f * Mathf.Sin(at * .41f + 1);
        float Ground(float px, float at) { float o = Mathf.Max(0, Mathf.Abs(px) - Wide(at)); return Hill(at) + .30f * o * o / (1 + .22f * o); }
        float Speed => VEL[level] * (.6f + .8f * Mathf.Clamp01(z / L)) * (1 + .30f * fast) * (1 - .45f * dip);
        Vector3 Yard => new(0, Hill(L) - 1.6f - 2.2f, L + 15);

        /// <summary>Counts the hills made, so that the picture of the ground is made again for each one.</summary>
        int hillNo;
        void MakeHill()
        {
            hillNo++; items.Clear(); patches.Clear(); L = VEL[level] * SECS[level]; int[][] plan = { new[] { 0, 1, 2, 0, 1, 0 }, new[] { 0, 3, 2, 1, 3, 4 }, new[] { 0, 2, 5, 6, 3, 1 } }; var p = (int[])plan[level].Clone();
            for (int i = 4; i > 1; i--) { int j = 1 + rng.I(i); (p[i], p[j]) = (p[j], p[i]); }
            float side = rng.Chance(.5f) ? 1 : -1; for (int i = 0; i < 6; i++) { Piece(p[i], L * i / 6 + (i == 0 ? 4 : 0), L / 6 - (i == 0 ? 4 : i == 5 ? 6 : 0), side); side = rng.Chance(.7f) ? -side : side; }
            // firs line the run
            for (float at = -6; at < L + 26; at += 2.6f + Good(at) * 2.2f) for (int s = -1; s <= 1; s += 2) if (rng.Chance(.8f)) items.Add(new Item { k = K.Fir, x = s * (Wide(at) + rng.R(1.2f, 5.5f)), z = at + rng.R(-1, 1), s = rng.R(1.1f, 2.1f), yaw = rng.R(0, 360) });
            items.Sort((a, b) => a.z.CompareTo(b.z));
        }
        void Snow(float px, float at, float rx, float rz, bool ice) => patches.Add(new Patch { x = px, z = at, rx = rx, rz = rz, ice = ice });
        void Put(K k, float px, float at, float s = 1) => items.Add(new Item { k = k, x = px, z = at, s = s, yaw = rng.R(0, 360) });
        /// <summary>Things to pick up: mostly what fits the ball here, now and then something to grow for.</summary>
        void Gift(float px, float at)
        {
            float g = Good(at); int top = 0; for (int i = 0; i < 6; i++) if (SIZE[i] < g * (rng.Chance(.2f) ? 1.25f : .82f)) top = i; int k = rng.Chance(.6f) ? top : rng.I(top + 1); if (k == 0 && rng.Chance(.5f)) k = 1;
            if (g < .3f) k = rng.Chance(.65f) ? 1 : 0; Put((K)k, px, at, SIZE[k]);
        }
        void Piece(int kind, float a, float len, float sd)
        {
            float m = a + len / 2, w = Wide(m), g = Good(m), rock = Mathf.Clamp(g * .62f, .24f, .62f);
            switch (kind)
            {
                case 0: // open powder, and a tongue of ice beside it
                    Snow(sd * w * .28f, a + len * .30f, w * .46f, len * .26f, false); Snow(-sd * w * .30f, a + len * .74f, w * .44f, len * .22f, false); Snow(-sd * w * .62f, a + len * .30f, w * .26f, len * .24f, true);
                    for (int i = 0; i < 4; i++) { float u = (i + .5f) / 4; Gift((u < .5f ? sd * .28f : -sd * .30f) * w + rng.R(-.22f, .22f) * w, a + len * u); } if (level > 0 || a > 8) Put(K.Rock, -sd * w * .15f, a + len * .34f, rock); break;
                case 1: // a slalom: rocks on one side, powder on the other
                    for (int i = 0; i < 3; i++) { float at = a + len * (i + .5f) / 3, s = i % 2 == 0 ? sd : -sd; Snow(s * w * .46f, at, w * .36f, len * .15f, false); Put(K.Rock, -s * w * .10f, at, rock * rng.R(.9f, 1.15f)); Put(K.Rock, -s * w * .55f, at + rng.R(-.5f, .5f), rock * rng.R(.9f, 1.25f)); Gift(s * w * .46f, at + len * .03f); } break;
                case 2: // the fork: ice to one side, powder to the other, rocks where it parts
                    Snow(-sd * w * .42f, m, w * .50f, len * .46f, true); Snow(sd * w * .52f, a + len * .28f, w * .34f, len * .20f, false); Snow(sd * w * .46f, a + len * .72f, w * .38f, len * .22f, false); Put(K.Rock, 0, a + len * .14f, rock * 1.2f); if (level > 0) Put(K.Rock, sd * w * .12f, a + len * .5f, rock);
                    for (int i = 0; i < 3; i++) Gift(sd * w * .5f + rng.R(-.18f, .18f) * w, a + len * (.22f + .28f * i)); Gift(-sd * w * .4f, a + len * .6f); break;
                case 3: // campfires with one way through
                    for (int i = 0; i < 2; i++) { float at = a + len * (.26f + .46f * i), gap = (i == 0 ? sd : -sd) * w * .48f; Put(K.Fire, gap - Mathf.Sign(gap) * w * .55f, at, .30f + g * .35f); Put(K.Fire, gap - Mathf.Sign(gap) * w * 1.08f, at + rng.R(-.4f, .4f), .30f + g * .35f); Snow(gap, at + len * .10f, w * .34f, len * .17f, false); Gift(gap, at + len * .06f); Gift(gap + rng.R(-.15f, .15f) * w, at + len * .18f); } Snow(-sd * w * .3f, a + len * .48f, w * .22f, len * .12f, true); break;
                case 4: // a little wood
                    for (int i = 0; i < 6; i++) { float at = a + len * (i + .5f) / 6, s = i % 2 == 0 ? 1 : -1; Put(K.Fir, s * w * rng.R(.25f, .75f), at, rng.R(.8f, 1.1f)); if (i % 2 == 0) Snow(-s * w * .42f, at + len * .06f, w * .34f, len * .13f, false); Gift(-s * w * rng.R(.2f, .6f), at); } break;
                case 5: // sledges without a rider cross the run
                    Snow(sd * w * .34f, a + len * .28f, w * .40f, len * .22f, false); Snow(-sd * w * .34f, a + len * .72f, w * .40f, len * .22f, false); for (int i = 0; i < 3; i++) items.Add(new Item { k = K.Runaway, x0 = 0, amp = w * .85f, ph = rng.R(0, 6.28f), z = a + len * (.2f + .3f * i), s = .62f }); for (int i = 0; i < 3; i++) Gift((i < 2 ? sd : -sd) * w * .34f, a + len * (.2f + .28f * i)); break;
                case 6: // a kicker throws the ball over a row of rocks
                    Put(K.Kicker, 0, a + len * .28f, w * .34f); items[items.Count - 1].yaw = 0; for (int i = -2; i <= 2; i++) Put(K.Rock, i * w * .42f, a + len * .28f + 3.2f, rock * 1.1f); Snow(0, a + len * .74f, w * .62f, len * .24f, false); Snow(sd * w * .7f, a + len * .22f, w * .24f, len * .14f, true); for (int i = 0; i < 4; i++) Gift(rng.R(-.4f, .4f) * w, a + len * (.62f + .08f * i)); break;
            }
        }
        /// <summary>What lies under the ball: 1 powder, -1 ice, 0 packed snow.</summary>
        int Under(float px, float at) { int on = 0; foreach (var p in patches) { float dx = (px - p.x) / p.rx, dz = (at - p.z) / p.rz; if (dx * dx + dz * dz < 1) { if (p.ice) return -1; on = 1; } } return on; }
        /// <summary>The hill leans a little towards the ice: who does not steer ends up there.</summary>
        float Pull(float px, float at) { float best = 1e9f, to = 0; foreach (var p in patches) if (p.ice && p.z + p.rz > at) { float d = Mathf.Max(0, p.z - p.rz - at); if (d < best && d < 16) { best = d; to = p.x; } } return best > 1e8f ? 0 : Mathf.Clamp((to - px) * 1.4f, -1, 1) * .42f * Mathf.Sqrt(Wide(at)); }

        // ------------------------------------------------------------------ one run
        protected override void Begin()
        {
            level = 0; things = golds = row = 0; cm = shownCm = 0; flake = puff = flurry = ducked = dance = flyT = 0; eyes = measured = false; landed = 0; camR = R0; camP = camL = fly = flyA = flyB = default; for (int i = 0; i < 3; i++) { var p = parts[i]; p.on.Clear(); p.r = p.y = 0; p.sq = default; p.q = Quaternion.identity; was[i] = false; } showing = preview; NewRoll(); if (preview) Show(); SetCamera(1);
        }
        void NewRoll()
        {
            st = St.Roll; stT = 0; MakeHill(); ball = parts[level]; ball.on.Clear(); ball.q = Quaternion.identity; ball.sq = default; r = R0; z = 0; x = vx = aimX = 0; fast = air = vy = safe = dip = 0; gold = plopped = false; trailN = 0; seen = 0; lastPick = -9; botX = 0; botAt = 0; dragged = 0;
        }
        /// <summary>For the preview: the first thing to see is a finished snowman.</summary>
        void Show()
        {
            for (int i = 0; i < 3; i++) { var p = parts[i]; p.r = GOLD[i]; p.q = Quaternion.Euler(20 * i, 50 * i, 0); K[] got = { K.Scarf, K.Carrot, K.Twig, K.Sledge, K.Penguin, K.Carrot, K.Hat }; for (int k = 0; k < 7 - i * 2; k++) { var d = rng.Dir(); if (d.z < 0 && i == 2) d.z = -d.z; p.on.Add(new Stuck { k = got[k], n = d, r0 = p.r }); } }
            st = St.Wake; stT = 1.2f; golds = 3; Stack(); cm = 561;
        }
        bool showing;
        /// <summary>The preview goes on with the end of the third roll: the jump past the moon, the landing as a head, the dance.</summary>
        void LastRoll()
        {
            level = 2; golds = 2; was[0] = was[1] = true; shownCm = 0; cm = Mathf.RoundToInt(parts[0].r * 170) + Mathf.RoundToInt(parts[1].r * 170); flurry = 1; NewRoll(); z = L * .60f; r = Good(z) * .97f; camR = r; K[] got = { K.Carrot, K.Penguin, K.Hat, K.Carrot, K.Scarf }; foreach (var k in got) ball.on.Add(new Stuck { k = k, n = rng.Dir(), r0 = r, born = -9 });
        }
        void Stack() { var g = Yard.y; for (int i = 0; i < 3; i++) { var p = parts[i]; p.y = i == 0 ? g + p.r * .93f : parts[i - 1].y + parts[i - 1].r * .78f + p.r * .80f; } }
        Vector3 Centre => new(x, Ground(x, z) + r * .94f + air, z);

        protected override void Step(float dt)
        {
            stT += dt; if (!windOn && Snd.ready && !Snd.muted) { windOn = true; Snd.StartLoop(ROLL); } if (windOn) Snd.Loop(ROLL, st == St.Roll && air <= 0 ? .20f + .10f * r : 0, 1.5f - .6f * Mathf.Min(1, r)); foreach (var p in parts) p.sq.Step(0, 2.6f, .28f, dt); Lively(dt);
            switch (st)
            {
                case St.Roll: Roll(dt); break;
                case St.Fly:
                {
                    float u = Mathf.Clamp01(stT / flyT); var p = Vector3.Lerp(flyA, flyB, u); p.y += 4 * u * (1 - u) * (2.2f + 1.2f * level); fly = p; ball.q = Quaternion.AngleAxis(dt * 260, Vector3.right) * ball.q; if (u > .25f && u < .55f && !plopped) { plopped = true; Slow(.35f, .9f); }
                    if (u >= 1) Plop(); break;
                }
                case St.Plop: if (stT > .75f) { if (level < 2) { level++; NewRoll(); flurry = 1; } else { st = St.Wake; stT = 0; eyes = measured = false; dance = 0; landed = 0; } } break;
                case St.Wake: Wake(dt); break;
            }
            SetCamera(Ease.K(st == St.Roll ? 7 : 4.5f, dt));
        }
        bool windOn; Vector3 fly; float dragged;

        void Roll(float dt)
        {
            float w = Wide(z), v = Speed; if (Bot) BotStep(dt); else if (finger.held || finger.up) { float k = PerPixel(); aimX += finger.delta.x * k * 1.25f; dragged += Mathf.Abs(finger.delta.x); }
            aimX = Mathf.Clamp(aimX + Pull(x, z) * dt, -w * .96f, w * .96f); int on = air > 0 ? 0 : Under(x, z);
            // heavy balls come round slowly, on ice every ball does
            float slow = .07f + .09f * Mathf.Min(1.6f, r / GOLD[level]) + (r > GOLD[level] ? .10f : 0) + (on < 0 ? .22f : 0) + (air > 0 ? .3f : 0); float ox = x; float want = (aimX - x) / slow; vx = Mathf.Lerp(vx, want, Ease.K(16, dt)); vx = Mathf.Clamp(vx, -v * .9f, v * .9f); x = Mathf.Clamp(x + vx * dt, -w, w);
            float dz = v * dt; z += dz; fast = Mathf.MoveTowards(fast, on < 0 ? 1 : 0, dt * 1.6f); dip = Mathf.MoveTowards(dip, 0, dt * 1.8f); safe -= dt;
            if (air > 0 || vy > 0) { vy -= 15 * dt; air += vy * dt; if (air <= 0) { air = 0; vy = 0; ball.sq.v -= 5; Snd.Play((int)Sfx.Thud, .6f, 1.2f - .4f * r); Fx.Burst(Centre + Vector3.down * r * .6f, 14, Color.white, 4, .22f, .5f, 7, 2, 0, Vector3.up, 1); Rig.Shake(.2f); } }
            float grow = (GOLD[level] - R0) / (L * .55f) * (on > 0 ? 1 : on < 0 ? 0 : .13f); if (air <= 0 && r < GOLD[level] * 1.12f) r += grow * dz; if (on > 0 && air <= 0) Spray(dt);
            ball.q = Quaternion.AngleAxis(-(x - ox) / r * Mathf.Rad2Deg, Vector3.forward) * Quaternion.AngleAxis(dz / r * Mathf.Rad2Deg, Vector3.right) * ball.q; Trail(on);
            if (!gold && r >= GOLD[level]) { gold = true; Snd.Play((int)Sfx.Gold, .8f); Hud.PopHud("GOLDEN SIZE!", 206, Hud.H * .30f, 30, Gfx.Hex("#ffe14a"), Ink); }
            Sledges(); Touch(); if (z >= L) TakeOff();
        }
        /// <summary>The sledges cross the run all the time, so that one sees from far away where they go.</summary>
        void Sledges() { foreach (var i in items) if (i.k == K.Runaway) { float t = T * 1.1f + i.ph; i.x = i.x0 + Mathf.Sin(t) * i.amp; i.yaw = Mathf.Cos(t) > 0 ? 90 : -90; } }
        void Touch()
        {
            foreach (var i in items)
            {
                if (i.gone || i.z < z - 3) continue; if (i.z > z + r + 2.5f) break;
                float dx = i.x - x, dz = i.z - z, d2 = dx * dx + dz * dz;
                if (i.k <= K.Penguin)
                {
                    float reach = r * .95f + i.s * .45f; if (d2 > reach * reach || air > r) continue;
                    if (i.s < r) { Pick(i, new Vector3(dx, i.s * .4f - r, dz)); continue; } if (safe <= 0) { i.hit = T; Knock(i, dx, .94f, 0); } continue;
                }
                if (i.k == K.Kicker) { if (Mathf.Abs(dx) < i.s && Mathf.Abs(dz) < .5f && air <= 0) { vy = 6.2f; air = .01f; Snd.Play((int)Sfx.Fly, .7f, 1.1f); ball.sq.v += 4; } continue; }
                float body = i.k == K.Fir ? .30f * i.s : i.k == K.Fire ? i.s * 1.05f : i.k == K.Runaway ? .55f : i.s, hit = r * .72f + body * .8f; if (d2 > hit * hit || air > body * 1.1f || safe > 0) continue; i.hit = T;
                if (i.k == K.Fire) { r = Mathf.Max(R0 * .8f, r * .80f); safe = .5f; dip = .35f; Drop(1); row = 0; Snd.Play((int)Sfx.Hiss, .8f); Fx.Burst(Centre, 22, new Color(.9f, .95f, 1), 3.2f, .5f, 1, 7, -2, 0, Vector3.up, .8f); Rig.Shake(.3f); Say("HISS!", Centre + Vector3.up * r * 1.7f, 34, Gfx.Hex("#ff8a3a"), Color.white, .9f); } else Knock(i, dx, .85f, 2);
            }
        }
        void Knock(Item i, float dx, float keep, int lose)
        {
            r = Mathf.Max(R0 * .8f, r * keep); safe = .45f; dip = 1; row = 0; vx = -Mathf.Sign(dx == 0 ? 1 : dx) * (2.5f + r * 2); aimX = Mathf.Clamp(x + vx * .35f, -Wide(z), Wide(z)); Drop(lose); Snd.Play((int)Sfx.Knock, lose > 0 ? .9f : .5f, 1.35f - .5f * r); Freeze(lose > 0 ? .05f : 0); Rig.Shake(lose > 0 ? .45f : .2f); ball.sq.v -= 5;
            Fx.Burst(new Vector3(x + Mathf.Sign(dx) * r * .7f, Centre.y, z + r * .4f), lose > 0 ? 18 : 8, Color.white, 3 + 3 * r, .14f + .16f * r, .7f, 1, 9, 0, Vector3.up, 1); if (lose > 0) Say(rng.Pick(new[] { "BONK!", "OOF!", "CRUNCH!" }), Centre + Vector3.up * r * 1.7f, 34, Gfx.Hex("#ff5f70"), Color.white, .9f);
        }
        void Drop(int n) { for (; n > 0 && ball.on.Count > 0; n--) { ball.on.RemoveAt(rng.I(ball.on.Count)); Snd.Play((int)Sfx.Pop, .5f, .8f); } }
        void Pick(Item i, Vector3 at)
        {
            i.gone = true; var n = Quaternion.Inverse(ball.q) * at.normalized; ball.on.Add(new Stuck { k = i.k, n = n, r0 = r, spin = rng.R(0, 360), born = T }); if (ball.on.Count > 16) ball.on.RemoveAt(0); if (r < GOLD[level] * 1.12f) r += i.s * .03f; row = T - lastPick < 2.2f ? row + 1 : 0; lastPick = T; Snd.Play((int)Sfx.Pick, .6f, Snd.Step5(row)); ball.sq.v += 2;
            { int w = WORTH[(int)i.k] + Mathf.Min(row, 10); things++; AddScore(w); Say("+" + w, new Vector3(i.x, Ground(i.x, i.z) + r * 1.5f, z), 20 + Mathf.Min(w, 25) * .55f, w >= 15 ? Gfx.Hex("#ffe14a") : Color.white, Ink, .7f); }
        }
        /// <summary>Words stay where they appeared on the glass: the camera moves too fast for them to stand in the world.</summary>
        void Say(string s, Vector3 at, float size, Color c, Color e, float life) { var p = cam.WorldToViewportPoint(at); Hud.PopHud(s, Mathf.Clamp(p.x * 412, 60, 352), Mathf.Clamp((1 - p.y) * Hud.H, Hud.Top + 90, Hud.H - 60), size, c, e, life, 34); }

        // ------------------------------------------------------------------ down onto the last one
        void TakeOff()
        {
            st = St.Fly; stT = 0; ball.r = r; was[level] = gold; Stack(); fly = flyA = Centre; flyB = new Vector3(0, ball.y, Yard.z); flyT = 1.05f; plopped = false; Snd.Play((int)Sfx.Fly, .9f, 1.2f - .4f * r);
        }
        void Plop()
        {
            st = St.Plop; stT = 0; int add = Mathf.RoundToInt(Mathf.Min(r, GOLD[level]) * 170); cm += add; AddScore(add); if (gold) golds++; for (int i = 0; i <= level; i++) parts[i].sq.v -= 7 - (level - i) * 1.5f; Snd.Play((int)Sfx.Plop, 1, 1.25f - .5f * r); Rig.Shake(.35f + .3f * r); Snd.Duck(.4f, .9f, .1f); ducked = .5f;
            Fx.Burst(new Vector3(0, Yard.y + .3f, Yard.z - .4f), 30, Color.white, 5, .5f, .8f, 7, 1, 0, Vector3.up, 1.3f); Hud.PopHud("+" + add + " cm", 206, Mathf.Max(Hud.H * .27f, Hud.Top + 100), 40, gold ? Gfx.Hex("#ffe14a") : Color.white, Ink, 1.2f);
        }
        float ducked;

        // ------------------------------------------------------------------ the snowman
        bool eyes, measured; float dance;
        void Wake(float dt)
        {
            if (stT < dt * 1.5f || showing && !eyes) { eyes = measured = false; }
            if (!eyes && stT > .75f) { eyes = true; parts[2].sq.v += 5; Snd.Play((int)Sfx.Wake, .8f, 1.3f - cm / 1400); }
            if (eyes && !measured && stT > 1.0f) { shownCm = Mathf.MoveTowards(shownCm, cm, Mathf.Max(60, cm) * dt * 1.4f); if (shownCm >= cm - .5f) { measured = true; shownCm = cm; trying = trying ?? golds + " golden sizes"; Snd.Play((int)Sfx.Tune, 1, 1.25f - cm / 1400); if (golds == 3) { int more = Score / 4; AddScore(more); Hud.PopHud(more > 0 ? "ALL GOLDEN +" + more : "ALL GOLDEN!", 206, Mathf.Max(Hud.H * .30f, Hud.Top + 156), 32, Gfx.Hex("#ffe14a"), Ink, 1.8f); Confetti(60); } if (!preview) EndRun(); dance = 0; } }
            if (measured) dance += dt; if (preview && stT > (showing ? 3.6f : 5.4f)) { showing = false; LastRoll(); }
        }
        void Confetti(int n) { string[] c = { "#ff5f7d", "#ffd23a", "#5fd0ff", "#7be07b", "#ffffff" }; for (int i = 0; i < n; i++) Fx.Add(new Fx.P { pos = Yard + new Vector3(Random.Range(-3f, 3f), Random.Range(5f, 9f), Random.Range(-2f, 1f)), vel = new Vector3(Random.Range(-1f, 1f), Random.Range(-1f, 1f), 0), grav = 2.4f, drag = 1.1f, life = Random.Range(1.4f, 2.8f), s0 = .13f, s1 = .11f, rot = Random.value * 6, spin = Random.Range(-7f, 7f), col = Gfx.Hex(c[i % 5]), kind = 6, floor = Yard.y + .03f }); }

        // ------------------------------------------------------------------ the camera: the ball stays about the same size, the world shrinks round it
        Vector3 camP, camL; float camR = R0;
        float Back => 1.5f + 4.3f * camR;
        float PerPixel() => 2 * Back * Mathf.Tan(HF * .5f * Mathf.Deg2Rad) / 412f;
        void SetCamera(float k)
        {
            Vector3 p, l; camR = Mathf.Lerp(camR, st == St.Roll ? r : camR, k * .4f);
            if (st == St.Roll) { float d = Back; var c = Centre; p = new Vector3(x * .84f, Ground(0, z) + r * .6f + d * .56f, z - d); l = new Vector3(x * .84f, Ground(0, z + d * 1.15f) + r * .5f, z + d * 1.15f); if (stT < dtFirst) k = 1; }
            else if (st == St.Fly) { float u = Mathf.Clamp01(stT / flyT); var c = fly == default ? flyA : fly; p = Vector3.Lerp(new Vector3(flyA.x * .84f, flyA.y + 1.6f, flyA.z - 5), Yard + new Vector3(0, 3.0f, -11.5f), Ease.S(u)); l = Vector3.Lerp(c, Yard + Vector3.up * 2.3f, Ease.S(u) * .8f); }
            else { float top = .4f + cm * .0098f; float near = st == St.Wake ? 1 : 1.25f, d = 2.2f + top * 1.42f * near;
                // on short and wide screens it stands lower and further away, so that the height is written above its hat and not over its face; the balls may be bigger than the height counts.
                // On a phone held sideways there is no room for both: the snowman stays big enough to see and stands beside the words
                float th = Mathf.Tan(HF * .5f * Mathf.Deg2Rad) / Mathf.Min(cam.aspect, .72f), head = (Hud.Top + 122) / Hud.H, hat = top + .6f; var h = parts[st == St.Wake ? 2 : level]; if (h.r > 0) hat = Mathf.Max(hat, h.y - Yard.y + h.r * 1.75f + (golds >= 3 ? .54f : 0)); d = Mathf.Max(d, hat / (2 * th * Mathf.Max(.45f, .87f - head))); float mid = Mathf.Max(top * .56f, hat - d * th * (1 - 2 * Mathf.Min(head, .42f))); p = Yard + new Vector3(Mathf.Sin(stT * .5f) * (st == St.Wake ? .8f : 0), mid - top * .06f + .3f, -d); l = Yard + Vector3.up * mid; if (Hud.H < 400) l += Vector3.left * (d * th * cam.aspect * .68f); }
            if (k >= 1 || camP == default) { camP = p; camL = l; } else { camP = Vector3.Lerp(camP, p, st == St.Roll ? 1 : k); camL = Vector3.Lerp(camL, l, st == St.Roll ? 1 : k); }
            Rig.hfov = HF; Rig.Look(camP, camL, Vector3.up);
        }
        const float dtFirst = .05f;

        // ------------------------------------------------------------------ the demo player looks ahead and picks the best line
        float botX, botAt, botLag;
        /// <summary>Set by the harness: seconds by which this player steers too late (or, below zero, too early).</summary>
        public static float late;
        void BotStep(float dt)
        {
            botAt -= dt; if (botAt <= 0)
            {
                botAt = clumsy <= 0 ? .10f : .22f * clumsy; float v = Speed, best = -1e9f, w = Wide(z), z0 = z - v * late; float pickX = botX;
                for (int c = -7; c <= 7; c++)
                {
                    float tx = c / 7f * w * .9f, sum = -Mathf.Abs(tx - x) * .10f / Mathf.Max(.5f, r); for (int q = 1; q <= 14; q++) { float u = q / 14f, at = z0 + v * 1.9f * u, px = Mathf.Lerp(x, tx, Mathf.Clamp01(u * 8)); int on = Under(px, at); sum += (on > 0 ? .34f : on < 0 ? -.25f : 0) * (1.2f - u); foreach (var i in items) { if (i.gone || i.z < at - v * .07f || i.z > at + v * .07f) continue; float ix = i.k == K.Runaway ? i.x0 + Mathf.Sin((T + (i.z - z) / v) * 1.1f + i.ph) * i.amp : i.x, dx = Mathf.Abs(ix - px); if (i.k <= K.Penguin && i.s < r) { if (dx < r) sum += .30f; } else if (i.k == K.Kicker) { if (dx < i.s) sum += .8f; } else if (dx < r * 1.05f + (i.k == K.Fir ? .35f : i.k == K.Fire ? i.s * 1.2f : i.s)) sum -= 2.6f * (1.3f - u); } }
                    if (sum > best) { best = sum; pickX = tx; }
                }
                botX = pickX + rng.G() * clumsy * .20f * w;
            }
            aimX = Mathf.MoveTowards(aimX, botX, dt * (clumsy > 1.5f ? 3f : clumsy > 0 ? 5f : 9f) * Mathf.Max(.6f, Wide(z) * .3f));
        }
#if UNITY_EDITOR
        /// <summary>For the harness: thumbs that do one thing for ever, and thumbs that rest first.</summary>
        public override bool Plays(string who, int run, float t)
        {
            late = who == "late" ? .35f : who == "early" ? -.45f : 0; if (who != "repeat" && who != "rest") return false; if (t < 0) { finger = default; return true; }
            string[] name = { "holds still in the middle", "holds left", "holds right", "sways slowly", "sways quickly", "sways a little", "circles", "wipes to the left again and again" }; int k = run % 8; trying = name[k]; float x0 = 206, y0 = 200; if (t < 1 / 60f) { Send(Bridge.Ev.Down, x0, y0); return true; }
            if (who == "rest") { trying = "rests 2 s, then holds"; Send(Bridge.Ev.Move, x0 + (t < 2 ? Mathf.Sin(t * 40) * 2 : 60), y0); return true; }
            float px = k == 1 ? -150 : k == 2 ? 150 : k == 3 ? 150 * Mathf.Sin(t * 1.2f) : k == 4 ? 120 * Mathf.Sin(t * 5) : k == 5 ? 45 * Mathf.Sin(t * 2.2f) : k == 6 ? 80 * Mathf.Sin(t * 3) : 0; if (k == 7) { float u = t % .5f; if (u < 1 / 60f) { Send(Bridge.Ev.Up, x0 - 90, y0); Send(Bridge.Ev.Down, x0, y0); } else px = -180 * u; }
            Send(Bridge.Ev.Move, x0 + px, y0); return true;
        }
#endif
    }
}
