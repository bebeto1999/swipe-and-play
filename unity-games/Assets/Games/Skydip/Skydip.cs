using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A round penguin falls from globe of water to globe of water. Hold: it tucks and spins; let go: it stretches and keeps its
    /// angle. Head first goes in clean, anything else is a belly flop and costs a rubber ring.
    /// </summary>
    public sealed class Skydip : Game
    {
        enum Sfx { Turn = 1, Plip, Good, Flop, Under, Ring, Out, Over, Sea, Tuck, Wind = 20 }
        enum St { Fall, In, Flop, Cloud, Sea }
        /// <summary>Kinds: 0 blue (turns it half round), 1 swirl (lets it out at another angle), 2 tea (slow), 3 fizz (throws it up).</summary>
        sealed class Globe { public Vector2 p; public float r, fall, exit = 180, v0 = V0, seed, hit = -9; public int n, kind; public bool sea, gone, flop; }
        struct Crown { public Vector2 p; public float t, up, s; public Color c; }

        const float SPIN = 420, DRIFT = 10, EASE = 75, LINE = 30, REACH = 1.28f, VT = 5.6f, V0 = 3.2f, ACC = 4;
        const int LAST = 24, FREE = 2;

        readonly List<Globe> globes = new(); Globe g; St st; float stT, ft, v, x0, ang, spun, need, a0, tuck; Vector2 pos, vel; int level, rings, streak, hoops; bool holding, clean, tucked, slowed;
        float camY, camX, camD, camLead, endY, bedX; bool landed, windOn;
        Mesh sky, ball; readonly List<Crown> crowns = new(); Spring squash, ringJig, bedY; Vector3 popP, popV; float popped, streaks, bub, blink = 2, beakGlow, seaT, perfectT; readonly float[] hoopT = new float[8];

        protected override bool DragMode => false;
        protected override float OverDelay => 1.7f;
        public override string Hand => "hold";
        protected override float OnlyBack => .3f;

        // ------------------------------------------------------------------ the way down
        /// <summary>How far it falls in t seconds when it leaves a globe at v0.</summary>
        static float Drop(float v0, float t) { float t1 = (VT - v0) / ACC; return t < t1 ? v0 * t + ACC * t * t / 2 : v0 * t1 + ACC * t1 * t1 / 2 + VT * (t - t1); }
        /// <summary>The good angle narrows down to globe 12; perfect stays the same.</summary>
        float Tol(int n) => n < FREE ? 60 : Mathf.Lerp(55, 30, (n - FREE) / 10f);

        int longAt;
        void Add()
        {
            var last = globes.Count > 0 ? globes[globes.Count - 1] : null; int n = last == null ? 0 : last.n + 1; var q = new Globe { n = n, seed = rng.F() * 9 };
            if (n >= LAST) { q.sea = true; q.fall = 3.5f; q.r = 0; }
            else
            {
                q.r = n < FREE ? 2.7f : rng.R(2.1f, 2.35f); if (n % 3 == 2) longAt = n + rng.I(3);
                float h = Mathf.Clamp01((n - 2) / 14f); q.fall = n == 0 ? 1.7f : n == 1 ? 1.8f : n == longAt ? rng.R(2.75f, 3.2f) : Mathf.Lerp(1.65f, 1.35f, h) + rng.R(0, .3f);
                if (n >= 3 && rng.Chance(.5f)) { q.kind = 1; q.exit = rng.Pick(new[] { 95f, 130f, 230f, 265f }); } else if (n >= 10 && rng.Chance(.4f)) { q.kind = rng.Chance(.5f) ? 2 : 3; q.v0 = q.kind == 2 ? 1.2f : -3.4f; }
            }
            float from = last == null ? 180 : last.exit, vo = last == null ? V0 : last.v0; q.fall = Mathf.Max(q.fall, (360 - from) / SPIN + .45f); if (vo < 0) q.fall = Mathf.Max(q.fall, 2.1f);
            if (preview && n < 4) { q.fall = n == 0 ? 2.75f : n == 1 ? 1.75f : n == 2 ? 2.9f : 1.7f; q.kind = n == 1 ? 1 : 0; q.exit = n == 1 ? 130 : 180; q.v0 = V0; }
            float top = last == null ? 0 : last.p.y - last.r - .2f; q.p = new Vector2(last == null ? 0 : Mathf.Clamp(last.p.x + rng.R(.7f, 1.6f) * (last.p.x > 0 ? -1 : 1), -1.3f, 1.3f), top - Drop(vo, q.fall) - REACH - q.r); if (q.sea) q.p.x = 0; globes.Add(q);
        }

        protected override void Build()
        {
            sky = Shapes.Sphere(24, 16); Shapes.Ico(4, out var v0, out var t0); ball = new Mesh { name = "water" }; ball.SetVertices(v0); ball.SetTriangles(t0, 0); ball.bounds = new Bounds(Vector3.zero, Vector3.one * 9999);
        }
        protected override void Begin()
        {
            globes.Clear(); level = 0; rings = 3; streak = 0; longAt = -1; crowns.Clear(); squash = ringJig = bedY = default; popped = seaT = perfectT = beakGlow = 0; landed = windOn = holding = botHold = false; blink = 2; streaks = bub = botAt = botTurn = away = a0 = endY = bedX = camLead = 0; popP = popV = default; vel = default; System.Array.Clear(hoopT, 0, hoopT.Length); for (int i = 0; i < 3; i++) Add(); pos = Vector2.zero; Leave(180, V0, 0); camX = 0; camY = -4; camD = 24; tuck = 0;
        }
        void Leave(float angle, float v0, float x) { st = St.Fall; stT = ft = 0; ang = angle; need = 360 - angle; spun = 0; hoops = 0; slowed = tucked = false; v = v0; x0 = x; g = globes[level]; clean = false; planned = false; }

        // ------------------------------------------------------------------ one frame
        protected override void Step(float dt)
        {
            if (!windOn && Snd.ready && !Snd.muted) { windOn = true; Snd.StartLoop((int)Sfx.Wind); } if (windOn) Snd.Loop((int)Sfx.Wind, st == St.In || Over ? .02f : .10f + .16f * Mathf.InverseLerp(2, VT, v), .8f + v * .05f + tuck * .2f);
            perfectT -= dt; ringJig.Step(0, 4, .25f, dt); bedY.Step(0, 2.2f, .3f, dt); Lines(dt); stT += dt; if (Bot) BotStep(dt); holding = Bot ? botHold : finger.held; bool t = holding && st == St.Fall; tuck = Mathf.Lerp(tuck, t ? 1 : 0, Ease.K(22, dt));
            switch (st)
            {
                case St.Fall:
                    ft += dt; v = Mathf.Min(VT, v + ACC * dt); pos.y -= v * dt; pos.x = Mathf.Lerp(x0, g.p.x, Ease.S(ft / g.fall));
                    if (holding)
                    {
                        if (tuck < .2f && !tucked) { squash.v -= 3.2f; tucked = true; } if (!clean) { clean = true; Snd.Play((int)Sfx.Tuck, .5f); }
                        ang += SPIN * dt; spun += SPIN * dt; if ((int)(spun / 360) > hoops) { hoopT[Mathf.Min(hoops, 7)] = T; hoops++; ringJig.v += 9; Snd.Play((int)Sfx.Turn, .8f, Snd.Step5(hoops)); }
                    }
                    else { if (tucked) { tucked = false; squash.v += 3.6f; } float a = Mathf.DeltaAngle(0, ang); if (Mathf.Abs(a) < 18 && hoops >= 2 && !slowed && pos.y - REACH - g.p.y - g.r < v * .22f) { slowed = true; Slow(.3f, 2.1f); } if (Mathf.Abs(a) < LINE) ang = Mathf.MoveTowards(a, 0, EASE * dt); else ang += DRIFT * dt; }
                    if (pos.y - REACH <= g.p.y + g.r) Enter(); break;
                case St.In:
                {
                    float d = g.kind == 2 ? 1.05f : .64f, k = Mathf.Clamp01(stT / d), e = Ease.S(k); pos = new Vector2(Mathf.Lerp(x0, g.p.x, Ease.S(k * 2)), Mathf.Lerp(g.p.y + g.r + REACH, g.p.y - g.r - .2f, Mathf.Lerp(k, e, .35f))); ang = Mathf.Lerp(a0, g.exit, e);
                    if (k >= 1) { Splash(new Vector2(pos.x, g.p.y - g.r), -1, .62f, Gfx.Hex(water[g.kind]), 9); squash.v += 3; Snd.Play((int)Sfx.Out, .5f); Snd.Duck(1, 1, .25f); if (g.kind == 3) Burst(); Next(g.exit, g.v0); } break;
                }
                case St.Flop:
                {
                    float k = Mathf.Clamp01((stT - .16f) / .62f), a = Mathf.Lerp(90, -84, Ease.S(k)) * Mathf.Deg2Rad, r = g.r + .42f; if (g.sea) { if (stT > .5f) EndRun(); break; }
                    pos = g.p + new Vector2(Mathf.Cos(a) * r, Mathf.Sin(a) * r); ang = Mathf.Lerp(270, 180, Ease.S(k)); if (k >= 1) { if (rings <= 0) { st = St.Cloud; stT = 0; bedX = pos.x; endY = pos.y - 4.4f; v = V0; } else { /* It leaves as fast as after a clean dive: the next globe was hung for that. */ if (g.kind == 3) Burst(); Next(180, g.v0); } } break;
                }
                case St.Cloud: /* The globes below make room for the cloud. */ foreach (var q in globes) if (q.n > g.n && !q.sea && !q.gone && (q.r -= dt * 8) < .15f) { q.gone = true; Splash(q.p, -1, .6f, Gfx.Hex(water[q.kind]), 10); }
                    if (pos.y > endY) { v = Mathf.Min(VT, v + ACC * dt); pos.y = Mathf.Max(endY, pos.y - v * dt); if (pos.y <= endY) { landed = true; stT = 0; squash.v -= 7; bedY.v -= 7; Rig.Shake(.25f); Fx.Burst(new Vector3(pos.x, endY - 1, -1), 16, Color.white, 4, .55f, .8f, 7, -1, 0, Vector3.up, 1.2f); Snd.Duck(.3f, .85f, .8f); Snd.Play((int)Sfx.Over, .9f); EndRun(); } } else if (preview && stT > 2.4f) Restart(true); break;
                case St.Sea: if (preview && stT > 2) Restart(true); break;
            }
            Follow(dt);
        }
        void Burst() { Fx.Burst(new Vector3(g.p.x, g.p.y, -.5f), 40, Gfx.Hex(water[3]), 9, .22f, .8f, 4, 9, .3f); Fx.Ring(new Vector3(g.p.x, g.p.y, 0), Color.white, g.r * .7f, g.r * 1.7f, .4f); Rig.Shake(.3f); }
        void Next(float angle, float v0) { float x = pos.x; if (g.kind == 3) g.gone = true; level++; while (globes.Count < level + 3 && !globes[globes.Count - 1].sea) Add(); Leave(angle, v0, x); }

        void Enter()
        {
            float a = Mathf.DeltaAngle(0, ang), off = Mathf.Abs(a); bool flop = holding || off > Tol(g.n), perfect = !flop && off <= 18; g.hit = T; x0 = pos.x; a0 = a; stT = 0;
            if (flop)
            {
                st = St.Flop; streak = 0; g.flop = true; Snd.Play((int)Sfx.Flop, 1); Rig.Shake(.6f); Freeze(.07f); squash.v -= 2; ringJig.v += 16; var top = new Vector2(pos.x, g.p.y + g.r); Splash(top, 1, 1.5f, Gfx.Hex(water[g.kind]), 34); Fx.Ring(new Vector3(top.x, top.y, -1), Color.white, .8f, 4.2f, .45f); Hud.PopWorld(rng.Pick(new[] { "SPLAT!", "OUCH!", "FLOP!" }), new Vector3(pos.x, pos.y + 1.4f, -2), .95f, Gfx.Hex("#ff6f7d"), Color.white);
                if (g.n >= FREE && rings > 0 && !preview) { rings--; popped = .9f; popP = new Vector3(pos.x, pos.y + .4f, -1.4f); popV = new Vector3(pos.x > 0 ? -5 : 5, 9, -3); Snd.Play((int)Sfx.Ring, .7f); } if (g.sea) rings = 0; return;
            }
            int extra = Mathf.Max(0, Mathf.RoundToInt((spun - need) / 360)); if (perfect) streak++; int mult = Mathf.Clamp(streak, 1, 5) * (g.sea ? 3 : 1), pts = ((perfect ? 30 : 10) + 20 * extra) * mult; AddScore(pts);
            var spot = new Vector2(pos.x, g.p.y + g.r); var wet = Gfx.Hex(water[g.kind]); Splash(spot, 1, g.sea ? 2.4f : perfect ? 1 : 1.2f, wet, g.sea ? 60 : perfect ? 16 : 24); squash.v += 2.4f; ringJig.v -= 9; perfectT = perfect ? 1.1f : 0; for (int i = 0; i < hoops; i++) Fx.Ring(new Vector3(pos.x, pos.y, -.5f), Gfx.Hex(hoopCol[i % 4]), 1.7f + i * .3f, 4f + i * .7f, .5f); Snd.Play((int)Sfx.Under, .5f); if (!g.sea) Snd.Duck(.35f, .92f, .12f);
            Snd.Play(perfect ? (int)Sfx.Plip : (int)Sfx.Good, .9f, Snd.Step5(Mathf.Min(streak, 12))); if (perfect) { Fx.Glow(new Vector3(spot.x, spot.y, -.6f), Gfx.Hex("#ffe48a"), 2.2f, .35f); Fx.Burst(new Vector3(spot.x, spot.y, -.6f), 10, Gfx.Hex("#ffe48a"), 6, .16f, .5f, 3, 4); Hud.PopHud(streak > 1 ? "PERFECT x" + Mathf.Clamp(streak, 1, 5) : "PERFECT", 206, Hud.H * .50f, 28 + 2 * Mathf.Min(streak, 5), Gfx.Hex("#ffe14a"), Gfx.Hex("#24407c"), .9f, 18); } Hud.PopWorld("+" + pts, new Vector3(pos.x, pos.y + .6f, -2), perfect ? .75f : .55f, Color.white, Gfx.Hex("#17305e"));
            if (g.sea) { st = St.Sea; Rig.Shake(.5f); Snd.Play((int)Sfx.Sea, 1); EndRun(); } else st = St.In;
        }

        /// <summary>The penguin near the top, the next globe whole at the bottom: how far the fall is can be seen, so turns can be planned.</summary>
        void Follow(float dt)
        {
            float asp = Mathf.Min(cam.aspect, .72f), th = Mathf.Tan(HF * .5f * Mathf.Deg2Rad) / asp; float a = st == St.Cloud ? pos.y : Mathf.Max(pos.y, st == St.Fall ? -9999 : pos.y), b = st == St.Cloud ? endY - 2 : (st == St.Fall ? g : level + 1 < globes.Count ? globes[level + 1] : g).p.y - g.r - (g.sea ? 4 : .6f);
            float view = Mathf.Clamp(a + 3.2f - b, 15.5f, 40), d = view * .5f / th, y = (a + 3.2f + b) / 2; if (view <= 15.6f) y = Mathf.Lerp(a, b, .5f) + .6f;
            camD = Mathf.Lerp(camD, d, Ease.K(d > camD ? 3.4f : 1.1f, dt)); camY = Mathf.Lerp(camY, y, Ease.K(5, dt)); camX = Mathf.Lerp(camX, pos.x * .5f, Ease.K(3, dt));
            Rig.hfov = HF; Rig.Look(new Vector3(camX, camY + camD * .06f, -camD), new Vector3(camX, camY, 0), Vector3.up);
        }
        const float HF = 30;

        // ------------------------------------------------------------------ the demo player: plans its turns, and misses by some milliseconds
        float away; bool planned, botHold; float botAt, botTurn;
        void BotStep(float dt)
        {
            if (st != St.Fall) { botHold = false; return; }
            if (!planned)
            {
                planned = true; float spare = g.fall - .3f - need / SPIN; int most = Mathf.Max(0, Mathf.FloorToInt(spare / (360 / SPIN))); int turns = clumsy <= 0 ? most : clumsy < 1.5f ? rng.I(most + 1) : rng.I(most + 1) + (rng.Chance(.1f) ? 1 : 0);
                float ms = clumsy <= 0 ? 12 : clumsy < 1.5f ? 45 : 90; botTurn = need + turns * 360 + rng.G() * ms * .001f * SPIN; if (preview && g.n == 3) botTurn = need - 92; botAt = rng.R(.05f, Mathf.Max(.06f, Mathf.Min(.5f, spare - turns * 360 / SPIN)));
            }
            // slips: the app takes the touch away in the middle of a hold (the thumb wandered), and the thumb needs a moment to come back
            if (slips > 0) { if (away > 0) away -= dt; else if (botHold && rng.Chance(slips * dt)) away = rng.R(.22f, .4f); }
            botHold = ft >= botAt && spun < botTurn && away <= 0;
        }

        protected override void DefineSounds(Synth s)
        {
            float w1 = 0, w2 = 0; s.Sfx((int)Sfx.Wind, 2.4f, t => { w1 += (Synth.Noise() - w1) * .16f; w2 += (w1 - w2) * .22f; return w2 * 1.9f * Mathf.Min(1, Mathf.Min(t, 2.4f - t) * 7 + .45f); });
            float lp = 0; s.Sfx((int)Sfx.Turn, .34f, t => { lp += (Synth.Noise() - lp) * .3f; return lp * Synth.Env(t, .04f, .06f) * .8f + Synth.Bell(t, 523, 2, .9f, .16f) * .42f; });
            float hp = 0; s.Sfx((int)Sfx.Tuck, .2f, t => { hp += (Synth.Noise() - hp) * (.1f + t); return hp * Synth.Env(t, .03f, .05f) * 1.3f + Synth.Slide(t, 300, 520, 18) * Mathf.Exp(-t * 26) * .22f; });
            s.Sfx((int)Sfx.Plip, .5f, t => Synth.Slide(t, 380, 1500, 26) * Mathf.Exp(-t * 24) * .6f + Synth.Bell(t - .03f, 784, 3.5f, 1.2f, .26f) * .5f + Synth.Noise() * Mathf.Exp(-t * 46) * .16f);
            float g1 = 0; s.Sfx((int)Sfx.Good, .45f, t => { g1 += (Synth.Noise() - g1) * .35f; return g1 * Synth.Env(t, .01f, .1f) * .9f + Synth.Slide(t, 260, 720, 20) * Mathf.Exp(-t * 20) * .45f; });
            float s1 = 0; s.Sfx((int)Sfx.Flop, .8f, t => { s1 += (Synth.Noise() - s1) * Mathf.Lerp(.9f, .12f, Mathf.Clamp01(t * 6)); return (t < .012f ? Synth.Noise() * .9f : 0) + s1 * Mathf.Exp(-t * 9) * .95f + Synth.Slide(t, 210, 62, 22) * Mathf.Exp(-t * 13) * .8f; });
            float u = 0; s.Sfx((int)Sfx.Under, .8f, t => { u += (Synth.Noise() - u) * .05f; float o = u * 1.6f * Mathf.Sin(Mathf.Clamp01(t / .8f) * 3.14f); for (int i = 0; i < 5; i++) { float q = t - .05f - i * .13f; if (q > 0) o += Synth.Slide(q, 210 + i * 40, 520 + i * 70, 16) * Mathf.Exp(-q * 34) * .26f; } return o; });
            float o1 = 0; s.Sfx((int)Sfx.Out, .35f, t => { o1 += (Synth.Noise() - o1) * .5f; return o1 * Synth.Env(t, .015f, .07f) * .6f + Synth.Slide(t, 620, 1150, 22) * Mathf.Exp(-t * 30) * .3f; });
            s.Sfx((int)Sfx.Ring, .55f, t => (t < .01f ? Synth.Noise() * .8f : 0) + Synth.Slide(t, 900, 190, 7) * Mathf.Exp(-t * 6) * (.4f + .25f * Synth.Sin(t, 23)));
            s.Sfx((int)Sfx.Over, 1.3f, t => Synth.Slide(t, 340, 120, 3.4f) * Mathf.Exp(-t * 3.2f) * .5f + Synth.Bell(t - .05f, 196, 2, 1, .5f) * .35f + Synth.Bell(t - .22f, 165, 2, 1, .6f) * .35f + Synth.Noise() * Mathf.Exp(-t * 14) * .14f);
            float se = 0; s.Sfx((int)Sfx.Sea, 2.2f, t => { se += (Synth.Noise() - se) * Mathf.Lerp(.5f, .07f, Mathf.Clamp01(t)); int[] n = { 65, 69, 72, 77, 81, 84 }; float o = se * Mathf.Exp(-t * 2.4f) * 1.1f + Synth.Slide(t, 130, 44, 9) * Mathf.Exp(-t * 6) * .7f; for (int i = 0; i < 6; i++) o += Synth.Bell(t - .28f - i * .085f, Synth.Hz(n[i]), 2, 1.4f, .5f) * .22f; return o; });
            // Light on its feet: marimba and glass over long chords, brushes, a bass that walks down.
            var m = new Song { bpm = 104, bars = 8, gain = .42f }; int[][] ch = { new[] { 53, 60, 64, 69 }, new[] { 52, 60, 64, 67 }, new[] { 50, 57, 60, 65 }, new[] { 48, 58, 62, 65 } }; int[] mel = { 81, 0, 0, 79, 0, 77, 0, 72, 0, 76, 0, 79, 0, 0, 72, 0, 77, 0, 0, 76, 0, 74, 0, 69, 0, 74, 0, 77, 0, 79, 0, 0 };
            for (int b = 0; b < 8; b++)
            {
                var c = ch[b % 4]; for (int i = 0; i < 4; i++) m.Add(Song.Pad, b * 4, 3.8f, c[i] + (i == 0 ? 0 : 0), .10f, .9f); m.Add(Song.Bass, b * 4, 1.4f, c[0] - 12, .5f); m.Add(Song.Bass, b * 4 + 2.5f, .9f, c[0] - 5, .36f); m.Add(Song.Kick, b * 4, .2f, 40, .34f); m.Add(Song.Kick, b * 4 + 2.5f, .2f, 40, .26f); m.Add(Song.Snap, b * 4 + 2, .1f, 60, .26f);
                for (int i = 0; i < 8; i++) { m.Add(Song.Shaker, b * 4 + i * .5f, .1f, 60, i % 2 == 1 ? .26f : .13f); m.Add(Song.Pluck, b * 4 + i * .5f, .4f, c[(i * 3 + b) % 4] + 12, .12f, .4f); int n = mel[(b * 8 + i) % 32]; if (n > 0) { m.Add(Song.Marimba, b * 4 + i * .5f, .5f, n, .30f, .3f); if (b >= 4) m.Add(Song.Glass, b * 4 + i * .5f, .5f, n + 12, .07f, .8f); } }
            }
            s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ the picture
        static readonly string[] water = { "#2f9dff", "#1fcf9a", "#ff9420", "#ff5fa8" }, hoopCol = { "#ffd23a", "#ff7db8", "#5ff0d0", "#ffffff" }, ringCol = { "#ff4f5e", "#ffb52e", "#22b8a6" }, fishCol = { "#ff8a3c", "#ffd84a", "#ff6f9c", "#8a6bff" };
        void Splash(Vector2 at, float up, float size, Color col, int drops) { crowns.Add(new Crown { p = at, up = up, s = size, c = col }); for (int i = 0; i < drops; i++) { float a = Random.Range(-1.15f, 1.15f); Fx.Add(new Fx.P { pos = new Vector3(at.x + a * .5f * size, at.y, Random.Range(-.6f, .1f)), vel = new Vector3(a * 3.4f, up * Random.Range(3f, 8.5f) * (1.15f - Mathf.Abs(a) * .5f), Random.Range(-2f, 0)) * size, grav = 13, drag = .4f, life = Random.Range(.5f, 1.05f), s0 = Random.Range(.07f, .17f) * size, s1 = .02f, col = Color.Lerp(col, Color.white, .55f), kind = 4, add = .25f, stretch = .035f, floor = -9999 }); } }
        void Lines(float dt)
        {
            for (int i = crowns.Count - 1; i >= 0; i--) { var c = crowns[i]; c.t += dt; if (c.t > .62f) crowns.RemoveAt(i); else crowns[i] = c; }
            if (popped > 0) { popped -= dt; popV.y -= 15 * dt; popP += popV * dt; }
            if ((st == St.Fall || st == St.Cloud) && (streaks += dt * v * 2.6f) > 1) { streaks -= 1; float x = Random.Range(-4.6f, 4.6f); if (Mathf.Abs(x - pos.x) > 1) Fx.Add(new Fx.P { pos = new Vector3(x, camY - camD * .62f + Random.Range(0, 3f), Random.Range(-3f, 3f)), vel = new Vector3(0, 11, 0), life = 1.1f, s0 = .022f, s1 = .012f, stretch = .11f, col = Color.white.A(.42f), kind = 0, add = .5f, floor = -9999 }); }
            if (st == St.In && (bub += dt * 30) > 1) { bub = 0; Fx.Add(new Fx.P { pos = new Vector3(pos.x + Random.Range(-.6f, .6f), pos.y + .4f, -1.2f), vel = new Vector3(Random.Range(-.3f, .3f), Random.Range(1f, 2.4f), 0), life = Random.Range(.3f, .6f), s0 = Random.Range(.05f, .13f), s1 = .1f, col = Color.white.A(.85f), kind = 2, add = .5f, floor = -9999 }); }
            blink -= dt; if (blink < -.12f) blink = Random.Range(1.2f, 3.4f); squash.Step(0, 3.4f, .32f, dt); beakGlow = Mathf.Lerp(beakGlow, st == St.Fall && Mathf.Abs(Mathf.DeltaAngle(0, ang)) < 18 ? 1 : 0, Ease.K(20, dt)); seaT += st == St.Sea ? dt : 0;
        }

        /// <summary>Peach, then a pink hour, then blue: straight from peach to blue would go through grey.</summary>
        static Color Way(float t, string a, string b, string c) => t < .5f ? Color.Lerp(Gfx.Hex(a), Gfx.Hex(b), t * 2) : Color.Lerp(Gfx.Hex(b), Gfx.Hex(c), t * 2 - 1);
        protected override void Draw()
        {
            // The morning gets brighter on the way down.
            float day = Mathf.Clamp01((g.n + (st == St.Fall ? 0 : .5f)) / LAST); var hi = Way(day, "#3f8cf2", "#6f8df5", "#2f9cf4"); var mid = Way(day, "#ffe9d2", "#ffe6f4", "#d8f3ff"); var lo = Way(day, "#ffc6ad", "#f0bdf0", "#8fd8ff");
            art.sky.SetColor("_Top", hi); art.sky.SetColor("_Mid", mid); art.sky.SetColor("_Low", lo); art.extra.SetColor("_Up", Color.Lerp(hi, Color.white, .15f)); art.extra.SetColor("_Down", Color.Lerp(mid, Color.white, .25f)); art.extra.SetFloat("_Now", Real);
            Gfx.World(Color.Lerp(Gfx.Hex("#cfe0ff"), Color.white, day * .5f).Mul(.62f), Color.Lerp(Gfx.Hex("#ffd0cc"), Gfx.Hex("#b4e0ff"), day).Mul(.72f), Gfx.Hex("#fff2dc").Mul(.6f), Gfx.Hex("#7a4a9a").Mul(.22f), Color.Lerp(mid, lo, .25f), mid, 46, 150); Gfx.Sun(new Vector3(.45f, -.75f, .62f), Gfx.Hex("#fff0d6"), 1.15f, .5f); Gfx.Lamp(Vector3.zero, 1, Color.black, 0);
            Gfx.One(sky, Matrix4x4.identity, art.sky, false, false); Clouds(day); var id = Quaternion.identity;
            foreach (var q in globes)
            {
                if (q.gone || q.p.y - q.r > camY + camD * .62f || q.p.y + q.r < camY - camD * .62f) continue; if (q.sea) { Sea(q); continue; }
                float hit = T - q.hit, wob = q.flop ? .34f * Mathf.Exp(-hit * 2.3f) : .07f * Mathf.Exp(-hit * 3), dent = q.flop ? .38f * Mathf.Exp(-hit * 6) * Mathf.Cos(hit * 16) : .16f * Mathf.Exp(-hit * 7); if (hit > 5) wob = dent = 0; var at = new Vector3(q.p.x, q.p.y + Mathf.Sin(Real * 1.1f + q.seed) * .05f, 0);
                for (int i = 0; i < 3; i++) { float a = Real * (.55f + .2f * i) * (i % 2 == 0 ? 1 : -1) + q.seed * 3 + i * 2.1f, scare = 1 + 1.2f * Mathf.Exp(-Mathf.Max(0, hit) * 2) * (hit < 3 ? 1 : 0), rr = q.r * Mathf.Min(.78f, .52f * scare); var fp = at + new Vector3(Mathf.Cos(a) * rr, (i - 1) * q.r * .36f + Mathf.Sin(Real * 1.6f + i) * .1f, Mathf.Sin(a) * rr * .7f); float yaw = -(a * Mathf.Rad2Deg + 90 * (i % 2 == 0 ? 1 : -1)) + 0; Gfx.Mesh("fish", fp, Quaternion.Euler(0, yaw, Mathf.Sin(Real * 9 + i) * 5), Vector3.one * q.r * (.36f + .05f * i) * (scare > 1.25f ? 1.15f : 1), Gfx.Hex(fishCol[(int)(q.seed * 7 + i) % 4]), new Vector4(0, .18f, 0, 0), false); }
                if (q.kind == 3) for (int i = 0; i < 12; i++) { float u = Mathf.Repeat(Real * (.5f + i % 4 * .12f) + i * .37f, 1), x = Mathf.Sin(i * 5.3f + q.seed) * .75f; Fx.Quad(at + new Vector3(x * q.r * .8f, (u * 2 - 1) * q.r * Mathf.Sqrt(Mathf.Max(0, 1 - x * x)) * .92f, -q.r), .05f + .03f * (i % 3), Color.white.A(.8f), 2, .4f); }
                Gfx.Mesh(ball, Matrix4x4.TRS(at, id, Vector3.one * q.r), Gfx.Hex(water[q.kind]), new Vector4(wob, q.seed, q.kind == 1 ? 1 : 0, dent), art.extra, false);
                // The way in shines as long as it is ahead.
                if (q == g && st == St.Fall) for (int i = 1; i < 9; i++) { float y = Mathf.Lerp(pos.y - 1.9f, q.p.y + q.r + .2f, Mathf.Repeat(i / 8f + Real * .25f, 1)); if (y > pos.y - 1.9f) break; Fx.Quad(new Vector3(Mathf.Lerp(q.p.x, pos.x, Mathf.InverseLerp(q.p.y, pos.y, y) * .5f), y, .5f), .08f, Color.white.A(.75f), 1, .3f); }
            }
            foreach (var c in crowns) { float k = c.t / .62f, h = Mathf.Sin(Mathf.Min(1, k * 1.25f) * 2.6f); Gfx.Mesh("crown", new Vector3(c.p.x, c.p.y, 0), Quaternion.Euler(0, 20, c.up > 0 ? 0 : 180), new Vector3(.55f + k * .75f, .35f + 1.35f * h, .55f + k * .75f) * c.s, Color.Lerp(c.c, Color.white, .55f), new Vector4(0, .12f, Mathf.Clamp01(k * 1.7f - .7f), 0), false); }
            Penguin(); if (st == St.Cloud || Over && !g.sea) Gfx.Mesh("bed", new Vector3(bedX, endY - 2.05f + bedY.x, .3f), id, Vector3.one * 1.75f, Color.white, default, false);
            if (popped > 0) Gfx.Mesh("ring", popP, Quaternion.Euler(T * 500, 40, T * 300), Vector3.one * 1.4f, Gfx.Hex(ringCol[Mathf.Clamp(rings, 0, 2)]), new Vector4(0, .1f, Mathf.Clamp01(1 - popped * 2), 0), false); Panel();
        }

        /// <summary>Clouds stand in floors of the sky; each floor makes up its own from its number, so the sky never ends.</summary>
        void Clouds(float day)
        {
            for (int layer = 0; layer < 3; layer++)
            {
                float z = layer == 0 ? 15 : layer == 1 ? 38 : 74, d = camD + z, half = d * .60f, H = layer == 0 ? 17 : layer == 1 ? 15 : 19, wide = d * .30f; int a = Mathf.FloorToInt((camY - half - 5) / H), b = Mathf.CeilToInt((camY + half + 5) / H);
                for (int i = a; i <= b; i++)
                {
                    var r = new Rng(i * 7919 + layer * 131 + 5); float x = r.R(.62f, 1.1f) * wide * ((i & 1) == 0 ? 1 : -1), y = i * H + r.R(-3f, 3f), s = r.R(1.7f, 2.9f) * (1 + layer * .75f); int kind = r.I(10); var at = new Vector3(x + Mathf.Sin(Real * .12f + i) * .8f, y, z); var tint = Color.Lerp(Gfx.Hex("#fff3ea"), Color.white, day); if (globes[globes.Count - 1].sea && y < globes[globes.Count - 1].p.y + 3 + layer * 3) continue;
                    if (layer == 1 && kind == 0) Gfx.Mesh("balloon", at + Vector3.up * Mathf.Sin(Real * .6f + i) * .5f, Quaternion.Euler(0, Real * 9 + i * 40, Mathf.Sin(Real * .7f + i) * 4), Vector3.one * 2.3f, Color.white, default, false);
                    else Gfx.Mesh(layer == 2 && kind < 6 ? "tower" : kind % 2 == 0 ? "cloudA" : "cloudB", at, Quaternion.Euler(0, r.R(-25f, 25f) + (r.Chance(.5f) ? 180 : 0), 0), Vector3.one * s, tint, new Vector4(0, .10f, 0, 0), false);
                }
            }
        }
        void Sea(Globe q)
        {
            float hit = T - q.hit; Gfx.Mesh("isle", new Vector3(-5.2f, q.p.y - .7f, 9), Quaternion.Euler(0, 20, 0), Vector3.one * 1.7f, Color.white, default, false); Gfx.Mesh("isle", new Vector3(8.5f, q.p.y - 1.8f, 16), Quaternion.Euler(0, 200, 0), Vector3.one * 1.3f, Color.white, default, false);
            for (int i = 0; i < 4; i++) { float a = Real * .5f + i * 1.7f; Gfx.Mesh("fish", new Vector3(Mathf.Sin(a) * 4.4f, q.p.y - 1.1f - i * .8f, -2.5f + i), Quaternion.Euler(0, Mathf.Cos(a) > 0 ? 0 : 180, Mathf.Sin(Real * 8 + i) * 5), Vector3.one * (.6f + i * .06f), Gfx.Hex(fishCol[i]), new Vector4(0, .2f, 0, 0), false); }
            Gfx.Mesh(ball, Matrix4x4.TRS(new Vector3(0, q.p.y - 14, 0), Quaternion.identity, new Vector3(52, 14, 26)), Gfx.Hex("#1496f0"), new Vector4(.03f * Mathf.Exp(-Mathf.Max(0, hit)) + .003f, 1, 0, 0), art.extra, false);
        }

        void Penguin()
        {
            float off = Mathf.Abs(Mathf.DeltaAngle(0, ang)), flat = st == St.Flop ? Mathf.Exp(-Mathf.Max(0, stT - .1f) * 2.2f) : 0, bigness = 1.46f; bool sit = st == St.Cloud, sea = st == St.Sea, wet = st == St.In, sad = st == St.Flop || sit;
            var at = new Vector3(pos.x, pos.y, wet ? 0 : -.2f); var roll = Quaternion.Euler(0, 0, 180 - ang); float yaw = 146, stretch = st == St.Fall ? 1 - tuck : .4f;
            if (sit) { roll = Quaternion.Euler(0, 0, landed ? Mathf.Sin(Real * 2.2f) * 5 : Mathf.Sin(T * 13) * 14); yaw = 165; at.y += bedY.x; }
            if (sea) { float up = Ease.Back((seaT - .75f) / .5f), y = Mathf.Lerp(-3.4f, .28f, up); at = new Vector3(pos.x, g.p.y + y + Mathf.Sin(Real * 2.4f) * .1f, -1.5f); roll = Quaternion.Euler(0, 0, Mathf.Sin(Real * 1.7f) * 7); yaw = 160; }
            var rot = roll * Quaternion.Euler(0, yaw, 0); float sq = squash.x, y1 = (1 + .10f * stretch - .24f * tuck + sq) * bigness, xz = (1 - .06f * stretch + .10f * tuck - sq * .55f) * bigness; var scale = new Vector3(xz, y1, xz); if (flat > 0) { scale = new Vector3(xz * (1 + .3f * flat), y1 * (1 + .12f * flat), xz * (1 - .62f * flat)); }
            Vector3 W(Vector3 p) => at + rot * Vector3.Scale(scale, p); void Part(string n, Vector3 p, Quaternion q, float s, Color c, Vector4 fx = default) => Gfx.Mesh(n, W(p), rot * q, Vector3.one * (s * bigness), c, fx);
            var white = Color.white; var fxs = new Vector4(0, .10f, 0, 0); Gfx.Mesh("body", at, rot, scale, white, fxs); bool good = perfectT > 0 || sea; Gfx.Mesh(sad && !landed || sad && stT < 1.2f ? "dizzy" : good || blink < 0 || holding && st == St.Fall ? "happy" : "eyes", at, rot, scale, white, fxs);
            var gold = Gfx.Hex("#ffd21c"); Gfx.Mesh("beak", at, rot, scale, Color.Lerp(off < Tol(g.n) && st == St.Fall ? Gfx.Hex("#ffb02e") : Gfx.Hex("#ff8a2a"), gold, beakGlow), new Vector4(0, beakGlow * 1.5f, 0, 0)); if (beakGlow > .05f) Fx.Quad(W(new Vector3(0, .38f, .62f)), .75f * beakGlow, gold.A(.55f), 0, 1);
            // Wings: along the body while it dives, round the knees while it spins, everywhere else when things go wrong.
            float flap = Mathf.Sin(T * (sad ? 26 : 9)); float open = sad ? 95 + flap * 30 : sea ? 60 + flap * 25 : wet ? 24 + flap * 10 : Mathf.Lerp(16 + 5 * Mathf.Sin(T * 30), 40, tuck), swing = Mathf.Lerp(0, -62, tuck);
            foreach (int k in new[] { 1, -1 }) { Part("wing", new Vector3(k * .47f, .16f, .02f), Quaternion.Euler(swing, 0, k * open) * Quaternion.Euler(0, k > 0 ? 0 : 180, 0), 1, white, fxs); float kick = wet || sea ? Mathf.Sin(T * 22) * 30 * k : sad ? flap * 25 * k : 0; Part("foot", new Vector3(k * .2f, -.80f + .1f * tuck, .02f + .2f * tuck), Quaternion.Euler(Mathf.Lerp(68, -14, st == St.Fall ? tuck : sit || sea ? 1 : 0) + kick, k * 12, 0), 1.06f, white, fxs); }
            // The rubber rings are the lives it wears.
            for (int i = 0; i < rings; i++) { float y = -.46f + i * .235f, r = .56f * Mathf.Sqrt(1 - (y + .1f) * (y + .1f) / .55f), jig = ringJig.x * (i + 1) * .12f; Gfx.Mesh("ring", W(new Vector3(0, y + jig, 0)), rot * Quaternion.Euler(ringJig.x * 14 * (i % 2 == 0 ? 1 : -1), i * 34, 0), new Vector3(scale.x * r / .5f * .98f, bigness * .94f, scale.z * r / .5f * .98f), Gfx.Hex(ringCol[i]), fxs); }
            if (st == St.Fall) for (int i = 0; i < hoops; i++) { float born = Mathf.Clamp01((T - hoopT[Mathf.Min(i, 7)]) * 5), r = (1.78f + i * .30f) * Ease.Back(born); var c = Gfx.Hex(hoopCol[i % 4]); Gfx.Mesh("hoop", at + new Vector3(0, 0, .1f * i), Quaternion.Euler(90 + Mathf.Sin(T * 7 + i) * 9, Mathf.Sin(T * 5 + i * 2) * 9, 0), Vector3.one * r, c, new Vector4(0, .9f + Mathf.Exp(-(T - hoopT[Mathf.Min(i, 7)]) * 6) * 2, 0, 0), false); }
            if (st == St.Fall && holding) for (int i = 0; i < 2; i++) { float a = (90 - ang + i * 180) * Mathf.Deg2Rad; for (int j = 0; j < 7; j++) { float a0 = a + j * .16f, a1 = a0 + .17f; Fx.Line(at + new Vector3(Mathf.Cos(a0), Mathf.Sin(a0), 0) * 1.62f, at + new Vector3(Mathf.Cos(a1), Mathf.Sin(a1), 0) * 1.62f, .075f * (1 - j / 7f), white.A(.5f * (1 - j / 7f)), 0, .7f); } }
            if (sit && landed) for (int i = 0; i < 4; i++) { float a = Real * 3.4f + i * 1.571f; Fx.Quad(W(new Vector3(0, 1.12f, 0)) + new Vector3(Mathf.Cos(a) * .72f, Mathf.Sin(a) * .16f, Mathf.Sin(a) * .5f - .4f), .15f, Gfx.Hex("#ffe14a"), 3, .7f, Real * 4); }
        }
        void Panel()
        {
            float y = Hud.Top + 26; if (Over || preview) return; for (int i = 0; i < 3; i++) { bool on = i < rings; float x = 34 + i * 27; Hud.Box(x, y, 24, 24, 12, on ? Gfx.Hex(ringCol[i]) : Color.white.A(.25f), Gfx.Hex("#fffaf0").A(on ? 1 : .5f)); Hud.Box(x, y, 8, 8, 4, Color.Lerp(Gfx.Hex("#7fb0ea"), Color.white, .4f).A(on ? 1 : 0), Gfx.Hex("#fffaf0").A(on ? 1 : 0)); }
            Hud.Text(LAST - Mathf.Min(LAST, g.n) > 0 ? (LAST - g.n) + " TO THE SEA" : "THE SEA!", 24, y + 30, 11, Color.white, Gfx.Hex("#24407c"), 0);
            if (level < FREE && st == St.Fall)
            {
                float need2 = Mathf.DeltaAngle(0, ang); bool let = clean && Mathf.Abs(need2) < 40; string s = let ? "LET GO!" : "HOLD TO SPIN"; float pulse = 1 + .05f * Mathf.Sin(Real * 9), cy = Hud.H * .80f; Hud.Text(s, 206, cy, (let ? 34 : 26) * pulse, let ? Gfx.Hex("#ffe14a") : Color.white, Gfx.Hex("#24407c"));
                if (!let && !holding) { float r = 26 + 8 * Mathf.Sin(Real * 5); Hud.Box(206, cy + 58, r * 2, r * 2, r, Color.white.A(.28f), Color.white.A(.9f)); Hud.Box(206, cy + 58, 30, 30, 15, Color.white.A(.9f), Color.white); }
            }
        }

#if UNITY_EDITOR
        static void Send(Bridge.Ev e, float x, float y) => Bridge.queue.Enqueue(new Bridge.Event { type = e, x = x, y = y });
        /// <summary>For the harness: a flop on each kind of globe from number 10 on. How long until the next water, and how many lengths of hold (in frames of 60 a second) then give a dive?</summary>
        public void Flops(System.Action<string> log)
        {
            autoplay = false; for (int kind = 0; kind < 4; kind++) foreach (float wait in new[] { 0f, .25f })
            {
                float min = 99, sum = 0; int few = 999, n = 0, none = 0; for (int seed = 1; seed < 60 && n < 12; seed++)
                {
                    int ways = 0; float time = 0; bool found = true; for (int hold = 12; hold < 75; hold++)
                    {
                        seedOverride = seed; Bridge.queue.Clear(); Restart(false); while (globes.Count < LAST) Add(); int at = globes.FindIndex(q => q.n >= 10 && q.kind == kind); if (at < 0 || at + 1 >= LAST) { found = false; break; }
                        level = at; pos = globes[at].p; Leave(180, V0, pos.x); rings = 3; st = St.Flop; stT = 0; float t = 0; bool down = false; for (int f = 0; f < 600; f++) { Sim(1 / 60f); if (level == at) continue; t += 1 / 60f; if (!down && t >= wait) { down = true; Send(Bridge.Ev.Down, 200, 300); } if (down && t >= wait + hold / 60f) Send(Bridge.Ev.Up, 200, 300); if (st != St.Fall) break; } time = t; if (st == St.In) ways++;
                    }
                    if (!found) continue; n++; min = Mathf.Min(min, time); sum += time; few = Mathf.Min(few, ways); if (ways == 0) none++;
                }
                log($"FLOP on {new[] { "blue", "swirl", "tea", "fizz" }[kind]}, holding from {wait:0.00} s after it: {n} globes, next water after {sum / n:0.00} s (least {min:0.00}); {none} of them cannot be dived, at least {few} frames of release work");
            }
        }
        /// <summary>For the harness: the last ring goes on a fizz globe: does the cloud lie in water? And does the demo start again properly?</summary>
        public void Ends(System.Action<string> log)
        {
            autoplay = false; int n = 0, wet = 0; for (int seed = 1; seed < 80; seed++) { seedOverride = seed; Restart(false); while (globes.Count < LAST) Add(); int at = globes.FindIndex(q => q.n >= 10 && q.kind == 3); if (at < 0) continue; level = at; pos = globes[at].p; Leave(180, V0, pos.x); rings = 0; st = St.Flop; stT = 0; for (int f = 0; f < 240 && !landed; f++) Sim(1 / 60f); n++; foreach (var q in globes) if (!q.gone && !q.sea && q.n > at && (q.p - new Vector2(bedX, endY - 1)).magnitude < q.r + 1.5f) wet++; }
            log($"CLOUD {n} runs that end on a fizz globe: {wet} with water round the penguin"); seedOverride = 0; Restart(true); string s = ""; int was = -1; for (float t = 0; t < 260; t += 1 / 60f) { Sim(1 / 60f); if (Score < was) s += $" {t:0} s ({was})"; was = Score; } log("DEMO the live preview starts again at" + s);
        }
#endif
    }
}
