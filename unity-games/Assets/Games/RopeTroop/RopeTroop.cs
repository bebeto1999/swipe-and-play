using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A row of animals and a long rope between two flamingos. One tap and all of them jump. The rope hangs higher towards its ends, so
    /// the outer animals trip first; every four clean turns somebody joins.
    /// </summary>
    public sealed class RopeTroop : Game
    {
        enum Sfx { Whoosh = 1, Tick, Jump, Land, Perfect, Trip, Join, Party, Puff, Over, Wind, Cheer, Voice, Bass, Clap, Pluck, Shake }
        sealed class Pal { public int kind; public float x, wantX, y, vy, seed, born, outT = -1; public Vector3 o; public Spring sqS, ear; }

        public const float HAND = 1.55f, PEAK = 1.0f, FEET = .13f, JUMP = .42f, LIFT = .3f, SPACE = .92f; const float END = 90;
        readonly List<Pal> line = new(), seats = new(); float phase, turnT, wantT, holdT, jumpT, jumpD, puff, len, stop, runT, windUp, lastErr; bool airborne, swept, fun, finale; int level, turns, clean, row, free, joined, party; float partyT;

        protected override bool DragMode => false;
        protected override float OverDelay => 1.5f;
        public override string Hand => "tap";
        protected override float OnlyBack => 99; // a touch is a jump: this one never

        // ------------------------------------------------------------------ the rope is one arc, turned by one angle
        /// <summary>How high above the ground the rope passes at x when it is at the bottom.</summary>
        public static float Low(float x, float len, float lift) { float e = HAND * Mathf.Pow(Mathf.Clamp01(Mathf.Abs(x) / len), 2); return Mathf.Sqrt(e * e + lift * lift) + FEET; }
        public static Vector3 Rope(float x, float len, float lift, float phase) { float hand = Mathf.Sqrt(HAND * HAND + lift * lift), r = hand - (Low(x, len, lift) - FEET) - .06f * (1 - Mathf.Abs(x) / len), a = phase * 6.2832f; return new Vector3(x, hand + Mathf.Cos(a) * r * (Mathf.Cos(a) > 0 ? 1.12f : 1), -Mathf.Sin(a) * r); }
        float Height(float t) { float k = t / jumpD; return k <= 0 || k >= 1 ? 0 : PEAK * 4 * k * (1 - k); }

        protected override void Build()
        {
            sky = Shapes.Sphere(24, 16); rope = new Tube(10, 112); Vector3 F = Vector3.up, Z = Vector3.back, L = Vector3.left; yard = new Mesh { name = "yard" };
            yard.vertices = new[] { new Vector3(-40, 0, -30), new Vector3(-40, 0, WZ), new Vector3(WX, 0, WZ), new Vector3(WX, 0, -30), new Vector3(-40, 0, WZ), new Vector3(-40, WH, WZ), new Vector3(WX, WH, WZ), new Vector3(WX, 0, WZ), new Vector3(WX, 0, WZ), new Vector3(WX, WH - 2.2f, WZ), new Vector3(WX, WH - 2.2f, -30), new Vector3(WX, 0, -30) };
            yard.normals = new[] { F, F, F, F, Z, Z, Z, Z, L, L, L, L }; yard.triangles = new[] { 0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11 }; yard.bounds = new Bounds(Vector3.zero, Vector3.one * 9999);
        }
        protected override void Begin()
        {
            line.Clear(); seats.Clear(); phase = .1f; turnT = wantT = 1.4f; holdT = puff = stop = runT = windUp = perfectT = shock = partyT = 0; fakes = 0; restT = 0; panic = -1; botStop = -1; for (int i = 0; i < 3; i++) laneT[i] = -9; sway = default; airborne = finale = swept = false; blink = 2; jumpT = jumpD = lastErr = botErr = leadT = 0; botTurn = -1; turns = clean = row = joined = 0; free = 3; party = 0; level = 0; n0 = 0; rows = 0; wide = 1.4f; Join(); Join(); level = 2; if (preview) { for (int i = 0; i < 5; i++) Join(); turns = 14; clean = 1; row = 7; wantT = turnT = 1.05f; free = 0; } else { phase = .02f; holdT = 1.1f; } foreach (var p in line) p.x = p.wantX; len = WantLen; lift = preview ? .13f : 0; planned = false; wasT = turnT; View();
        }
        /// <summary>The camera: also set at the start, or the first picture of a run would still be the last run's.</summary>
        void View() { Rig.hfov = 36; Rig.rot = Quaternion.Euler(PITCH, YAW, 0); fit[0] = new Vector3(-len - .75f, 1.4f, .3f); fit[1] = new Vector3(len + .5f, 0, 0); fit[2] = new Vector3(-len - .3f, 2.75f, 0); fit[3] = new Vector3(len + .3f, 2.75f, 0); fit[4] = new Vector3(-len + .6f, 0, -2.1f); fit[5] = new Vector3(0, HAND * 2.1f, 0); /* The more animals rest in front, the further the camera steps back: everybody stays in the picture. */ fit[6] = Vector3.Lerp(fit[4], Spot(wide, 1.05f + .8f * (Mathf.Max(1, rows) - 1)) + Vector3.up * 1.15f, rows); Rig.pos = Rig.Fit(fit, 7, Rig.rot, Rig.hfov, cam.aspect, .92f, .62f, .60f); }
        int n0; float lift; float WantLen => Mathf.Max(2.5f, line.Count * SPACE * .5f + 1.75f);
        void Join()
        {
            /* Whoever sits out comes back first; then somebody new. */
            Pal p; if (seats.Count > 0) { p = seats[0]; seats.RemoveAt(0); p.outT = -1; } else p = new Pal { kind = n0++ % 9, seed = rng.F() * 9, o = new Vector3(line.Count * .5f * SPACE + 3.6f, 0, 2.6f) }; p.born = T; p.x = (line.Count + 1) * .5f * SPACE; line.Add(p); joined++; Places();
        }
        void Places() { for (int i = 0; i < line.Count; i++) line[i].wantX = (i - (line.Count - 1) * .5f) * SPACE; }

        // ------------------------------------------------------------------ one frame
        protected override void Step(float dt)
        {
            runT += dt; Lively(dt); bool tap = Bot ? BotStep(dt) : finger.down; if (Over && preview && (restT += dt) > 3) { Restart(true); return; } if (finale) { foreach (var p in line) { p.y = Mathf.Abs(Mathf.Sin(Real * 6 + p.seed)) * .4f; } return; }
            for (int i = 0; i < line.Count; i++) { var p = line[i]; p.x = Mathf.MoveTowards(p.x, p.wantX, dt * 2.6f); }
            len = Mathf.MoveTowards(len, WantLen, dt * 1.2f); lift = Mathf.MoveTowards(lift, Mathf.Lerp(0, LIFT, turns / 45f), dt * .1f);
            // ---- the jump: always the same share of a turn
            /* While the rope lies on the ground a tap is only a late one: it must not spoil the next jump. In the wait before the first turn they may
               hop for fun, as long as they are down again before the rope comes. */
            bool idle = stop > 0 || turns == 0 && holdT > 0; if (idle && (stop > 0 || holdT < .4f)) tap = false;
            if (tap && !Over) { if (!airborne && puff <= 0) { fun = idle; airborne = true; swept = false; jumpT = 0; jumpD = turnT * JUMP; Snd.Play((int)Sfx.Jump, .5f, .9f + .3f * (1.4f - turnT)); foreach (var p in line) p.sqS.v += 2.2f; } else { puff = Mathf.Max(puff, turnT * .3f); if (!airborne) Snd.Play((int)Sfx.Puff, .8f, 1.1f, .12f); } }
            if (airborne) { jumpT += dt; if (jumpT >= jumpD) { airborne = false; if (!swept && !fun && stop <= 0) { puff = Mathf.Max(puff, turnT * .33f); Snd.Play((int)Sfx.Puff, .8f); } Landed(); } } else puff = Mathf.Max(0, puff - dt);
            foreach (var p in line) { p.y = airborne ? Height(jumpT) : 0; p.vy = airborne ? PEAK * 4 * (1 - 2 * jumpT / jumpD) / jumpD : 0; }
            // ---- the rope
            if (stop > 0) { if (Over) return; stop -= dt; if (stop <= 0) { phase = .02f; puff = 0; } return; }
            if (holdT > 0) { holdT -= dt; if (holdT > 0) return; }
            float was = phase; turnT = Mathf.MoveTowards(turnT, wantT, dt * 2.2f); phase += dt / turnT;
            Band(was, phase); if (was < .30f && phase >= .30f) Snd.Play((int)Sfx.Whoosh, .55f, Mathf.Clamp(1.25f / turnT, .8f, 1.6f)); if (was < .5f && phase >= .5f) Sweep(); if (phase >= 1) { phase -= 1; Top(); }
            if (runT > END && !finale && phase > .6f) { finale = true; runT = 0; Say("BRAVO!", "#ffe14a", 56); Confetti(90); Snd.Play((int)Sfx.Party, .9f); Snd.Play((int)Sfx.Cheer, .9f); EndRun(); }
        }
        void Landed() { Snd.Play((int)Sfx.Land, .6f); int[] ch = { 0, 4, 7, 12, 16, 19, 24, 7, 12 }; for (int i = 0; i < Mathf.Min(5, line.Count); i++) Snd.Play((int)Sfx.Voice, .20f, Mathf.Pow(2, (ch[i] + new[] { 0, 5, 7, 0 }[turns % 4] - 5) / 12f), 0, (i - 2) * .2f); Rig.Kick(new Vector3(0, -.25f - .05f * line.Count, 0)); foreach (var p in line) { p.sqS.v -= 6; Fx.Burst(new Vector3(p.x, .05f, -.1f), 3, Gfx.Hex("#eafff0"), 1.6f, .11f, .35f, 7, 0, 0, Vector3.up, 1.4f); } }
        /// <summary>At the top it may hold its breath for half a beat: long before anybody has to jump.</summary>
        void Top() { if (turns >= 18 && fakes > 0) { fakes--; holdT = turnT * .5f; Snd.Play((int)Sfx.Wind, .7f); Say("WAIT...", "#ffffff"); } }
        int fakes; float wasT;
        void Sweep()
        {
            swept = true; turns++; float h = airborne ? Height(jumpT) : 0; lastErr = airborne ? (jumpT - jumpD * .5f) : 9; Snd.Play((int)Sfx.Tick, .75f); Fx.Burst(new Vector3(0, .05f, 0), 5, Gfx.Hex("#e8ffe8"), 1.8f, .10f, .35f, 7, 0, 0, Vector3.up, 1.6f); var down = new List<Pal>(); foreach (var p in line) if (h < Low(p.x, len, lift)) down.Add(p);
            if (down.Count > 0)
            {
                clean = row = party = 0; if (free > 0) { free--; stop = .7f; wantT = turnT = 1.6f; Snd.Play((int)Sfx.Trip, .6f); sway.v += 4; foreach (var p in line) p.sqS.v -= 5; Say("OOPS! AGAIN", "#ffffff"); return; }
                if (down.Count == line.Count) { down.Clear(); int n = (line.Count + 1) / 2; for (int i = 0; i < n; i++) down.Add(i % 2 == 0 ? line[line.Count - 1 - i / 2] : line[i / 2]); }
                foreach (var p in down) { line.Remove(p); p.outT = 0; seats.Add(p); Fx.Burst(new Vector3(p.x, .5f, -.4f), 10, Gfx.Hex("#ffe14a"), 5, .16f, .5f, 3, 4); } sway.v += 6; partyT = 0; Say(line.Count == 0 ? "ALL DOWN!" : down.Count == 1 ? "TRIPPED!" : down.Count + " DOWN!", "#ff8f9c", 38); Places(); Snd.Play((int)Sfx.Trip, .9f); Rig.Shake(.4f); stop = .85f; level = line.Count; if (line.Count == 0) { Snd.Play((int)Sfx.Over, .9f); EndRun(); stop = 99; } else Pace(true); return;
            }
            bool perfect = Mathf.Abs(lastErr) < .05f; clean++; row++; if (row == 10) { party = 1; Confetti(50); Say("PARTY x2!", "#ffe14a", 44); Snd.Play((int)Sfx.Party, .8f); } int pts = line.Count * (perfect ? 2 : 1) * (party > 0 ? 2 : 1); AddScore(pts); Hud.PopHud("+" + pts, 206, Hud.H * (Hud.H < 750 ? .73f : .655f), perfect ? 40 : 30, perfect ? Gfx.Hex("#ffe14a") : Color.white, Ink, .75f, 34);
            if (perfect) { perfectT = .5f; Freeze(.05f); Snd.Play((int)Sfx.Perfect, .6f, Snd.Step5(Mathf.Min(row, 12))); foreach (var p in line) Fx.Add(new Fx.P { pos = new Vector3(p.x, .04f, 0), vel = Vector3.zero, life = .35f, s0 = .25f, s1 = .8f, col = Gfx.Hex("#fff3b0"), kind = 2, add = .7f, floor = -9 }); }
            if (clean % 4 == 0 && line.Count < 9) { Join(); level = line.Count; Snd.Play((int)Sfx.Join, .8f); Say("+1 JUMPER", "#a8ffd8", 28); } Pace(false);
        }
        /// <summary>A change of pace starts just behind the feet, so there is three quarters of a turn to see it.</summary>
        void Pace(bool calm)
        {
            float to = Mathf.Lerp(1.4f, .75f, Mathf.Clamp01(turns / 60f)); wasT = turnT; if (turns < 6 || calm) { wantT = to + (calm ? .12f : 0); return; }
            if (rng.Chance(.42f)) { wantT = Mathf.Max(.75f, to * (rng.Chance(.5f) ? rng.R(1.18f, 1.4f) : rng.R(.78f, .88f))); if (Mathf.Abs(wantT - turnT) > .1f) { bool quick = wantT < turnT; Say(quick ? "FASTER!" : "SLOWER...", quick ? "#ffb52e" : "#a8e4ff"); sway.v += quick ? -3 : 3; } } if (turns >= 18 && rng.Chance(.22f)) fakes = 1;
        }

        // ------------------------------------------------------------------ the demo player
        bool planned; int botStop; float panic; float botErr; int botTurn = -1; float early;
        bool BotStep(float dt)
        {
            if (botTurn != turns) { botTurn = turns; float ms = clumsy <= 0 ? 14 : clumsy < 1.5f ? 42 : 80; botErr = preview && turns == 19 ? -.115f : rng.G() * ms * .001f + (clumsy > 0 ? (wasT - turnT) * .12f * clumsy : 0); planned = false; early = clumsy > .5f && rng.Chance(.12f * clumsy) ? 1 : 0; }
            /* Careless players also tap a moment too late, or because they cannot wait. */
            if (clumsy > 0 && (stop > 0 || turns == 0 && holdT > 0)) { int at = turns * 2 + (stop > 0 ? 1 : 0); if (botStop != at) { botStop = at; panic = rng.Chance(.4f * clumsy) ? rng.R(.04f, .8f) : -1; } if (panic > 0 && (panic -= dt) <= 0) return true; return false; }
            if (planned || airborne || puff > 0 || stop > 0) return false; if (holdT > 0) { if (early > 0 && holdT < turnT * .15f) { planned = true; return true; } return false; }
            if (phase >= .5f) return false; float left = (.5f - phase) * turnT; if (left <= turnT * JUMP * .5f + botErr) { planned = true; return true; } return false;
        }

        protected override void DefineSounds(Synth s)
        {
            float w1 = 0; s.Sfx((int)Sfx.Whoosh, .42f, t => { float e = Mathf.Sin(Mathf.Clamp01(t / .42f) * 3.14f); w1 += (Synth.Noise() - w1) * (.05f + .28f * e * e); return w1 * e * e * 1.3f; });
            s.Sfx((int)Sfx.Tick, .16f, t => (t < .004f ? Synth.Noise() * .9f : 0) + Synth.Noise() * Mathf.Exp(-t * 85) * .45f + Synth.Slide(t, 420, 190, 50) * Mathf.Exp(-t * 42) * .6f);
            s.Sfx((int)Sfx.Jump, .24f, t => Synth.Slide(t, 260, 620, 14) * Synth.Env(t, .012f, .07f) * .4f);
            s.Sfx((int)Sfx.Land, .3f, t => Synth.Slide(t, 150, 58, 30) * Mathf.Exp(-t * 17) * .95f + Synth.Noise() * Mathf.Exp(-t * 60) * .25f);
            s.Sfx((int)Sfx.Voice, .42f, t => { float v = Synth.Slide(t, 540, 523, 12); return (v + .35f * Synth.Sin(t, 1046) * Mathf.Exp(-t * 9) + .2f * Synth.Sin(t, 1569) * Mathf.Exp(-t * 16)) * Synth.Env(t, .018f, .11f) * .5f; });
            s.Sfx((int)Sfx.Perfect, .6f, t => Synth.Bell(t, 1046, 3.5f, 1.1f, .22f) * .4f + Synth.Bell(t - .04f, 1568, 3.5f, 1, .18f) * .25f);
            s.Sfx((int)Sfx.Trip, .95f, t => { float wob = 1 + .22f * Mathf.Sin(t * 46) * Mathf.Exp(-t * 5); float p = 150 * wob; return Synth.Sin(t, p) * Mathf.Exp(-t * 6) * .8f + (t < .01f ? Synth.Noise() * .5f : 0) + Kazoo(t - .16f, 311, .16f) + Kazoo(t - .36f, 294, .16f) + Kazoo(t - .56f, 233, .32f); });
            s.Sfx((int)Sfx.Join, .5f, t => { float o = 0; int[] n = { 72, 76, 79 }; for (int i = 0; i < 3; i++) o += Synth.Bell(t - i * .07f, Synth.Hz(n[i]), 2, 1.2f, .16f) * .36f; return o; });
            s.Sfx((int)Sfx.Party, 1.4f, t => { float o = Synth.Noise() * Mathf.Exp(-t * 40) * .4f; int[] n = { 72, 76, 79, 84, 88, 91 }; for (int i = 0; i < 6; i++) o += Synth.Bell(t - i * .06f, Synth.Hz(n[i]), 2, 1.4f, .35f) * .24f; return o; });
            float p1 = 0; s.Sfx((int)Sfx.Puff, .3f, t => { p1 += (Synth.Noise() - p1) * .15f; return p1 * Synth.Env(t, .03f, .08f) * 1.3f; });
            s.Sfx((int)Sfx.Over, 1.5f, t => Kazoo(t, 392, .2f) + Kazoo(t - .24f, 370, .2f) + Kazoo(t - .48f, 349, .2f) + Kazoo(t - .72f, 330 + 8 * Mathf.Sin(t * 30), .7f));
            float h1 = 0; s.Sfx((int)Sfx.Wind, .6f, t => { h1 += (Synth.Noise() - h1) * .2f; return h1 * Synth.Env(t, .22f, .12f) * .8f + Synth.Slide(t, 300, 760, 2.4f) * Synth.Env(t, .2f, .1f) * .22f; });
            float q1 = 0, q2 = 0; s.Sfx((int)Sfx.Cheer, 1.9f, t => { float n = Synth.Noise(); q1 += (n - q1) * .3f; q2 += (q1 - q2) * .12f; float o = (q1 - q2) * 1.1f; for (int i = 0; i < 5; i++) o += Mathf.Sin(6.2832f * ((420 + i * 83) * t + 26 * Mathf.Sin(t * (4 + i * .8f)))) * .05f; return o * Synth.Env(t, .1f, .55f); });
            // The band hangs on the rope: these are played by its angle, so the music is always as fast as the rope.
            s.Sfx((int)Sfx.Bass, .5f, t => Song.Bass(t, 130.8f, .3f) * .8f); s.Sfx((int)Sfx.Clap, .22f, t => Song.Clap(t, 0, 0) * 1.1f); s.Sfx((int)Sfx.Pluck, .4f, t => Song.Pluck(t, 523.25f, .3f) * .5f); s.Sfx((int)Sfx.Shake, .1f, t => Song.Shaker(t, 0, 0) * 1.3f);
            var m = new Song { bpm = 60, bars = 4, gain = .36f }; foreach (int b in new[] { 0, 8 }) foreach (int n in new[] { 60, 64, 67, 72 }) m.Add(Song.Pad, b, 7.4f, n, .16f, 1.2f); s.Music(Snd.MUSIC, m);
        }
        static float Kazoo(float t, float hz, float len) { if (t < 0 || t > len) return 0; float p = t * hz * (1 + .012f * Mathf.Sin(t * 38)); p -= Mathf.Floor(p); return ((p < .32f ? .5f : -.24f) + .2f * Synth.Sin(t, hz)) * Mathf.Min(1, Mathf.Min(t, len - t) * 60) * .42f; }
        /// <summary>One eighth of a turn at a time: bass, claps and a small tune that climbs with the clean turns.</summary>
        void Band(float was, float now)
        {
            int a = Mathf.FloorToInt(was * 8), b = Mathf.FloorToInt(now * 8); if (a == b) return; int st8 = b % 8, bar = turns % 4; int[] root = { 0, 5, 7, 0 }; int[] tune = { 0, 4, 7, 12, 7, 4, 9, 7 }; float P(int semi) => Mathf.Pow(2, semi / 12f); bool quick = turnT < .95f;
            if (st8 == 0 || st8 == 4 || st8 == 7 && !quick) Snd.Play((int)Sfx.Bass, .55f, P(root[bar] - (st8 == 7 ? 5 : 0) - 0), 0); if (st8 == 2 || st8 == 6) Snd.Play((int)Sfx.Clap, .3f + .12f * party, 1, 0); if (st8 % 2 == 1 && (!quick || party > 0)) Snd.Play((int)Sfx.Shake, .4f, 1, 0); if (st8 % 2 == 0 || party > 0) Snd.Play((int)Sfx.Pluck, .30f, P(root[bar] + tune[(st8 + turns * 3) % 8] + (party > 0 ? 12 : 0)), 0);
        }

        // ------------------------------------------------------------------ the picture
        static readonly string[] coat = { "#d99a62", "#fbeef4", "#7fd06a", "#ff9fb6", "#8fb4f2", "#ffd84f", "#ff9d52", "#b9a2ee", "#3a3550" }, shoe = { "#ff5f6d", "#18b7a6", "#ffc72e", "#5f8df0" }, bunting = { "#ff5f6d", "#ffd23a", "#18b7a6", "#5f8df0", "#ff9fc0" };
        static readonly Color Ink = Gfx.Hex("#5a2a4a"); Mesh sky, yard; Tube rope; float seen, perfectT, shock, blink = 2; Spring sway; float leadT;
        /// <summary>The rope as drawn: after a trip it lies on the ground, then the flamingos lift it up again.</summary>
        float Shown => stop > 0 ? .5f + .5f * Ease.S(1 - stop / .5f) : phase;
        /// <summary>In front of the row, side by side as the camera sees them: whoever is out stays in the picture.</summary>
        Vector3 Seat(int i) => Spot((i % 3 - 1.25f) * .84f + (i / 3 % 2) * .3f, (i / 3) * .8f + 1.05f);
        Vector3 Spot(float s, float n) { return new Vector3(-len + .75f + .47f * s - .88f * n, 0, -1.45f - .88f * s - .47f * n); }
        void Lively(float dt)
        {
            perfectT -= dt; shock = Mathf.Max(0, shock - dt); if ((blink -= dt) < -.12f) blink = Random.Range(1.2f, 3.2f); sway.Step(0, 2.5f, .3f, dt); partyT = Mathf.MoveTowards(partyT, party, dt * 2); if (seats.Count > 0) wide = Mathf.Lerp(wide, seats.Count == 1 ? .1f : 1.4f, rows < .02f ? 1 : Ease.K(2.5f, dt)); rows = Mathf.Lerp(rows, (seats.Count + 2) / 3, Ease.K(2.5f, dt));
            foreach (var p in line) { p.sqS.Step(0, 3.6f, .28f, dt); p.ear.Step(p.vy * .09f, 2.6f, .22f, dt); } foreach (var p in seats) { p.outT += dt; p.sqS.Step(0, 3.6f, .28f, dt); p.ear.Step(0, 2.6f, .22f, dt); }
            if (party > 0 && Random.value < dt * 16) Confetti(1);
        }
        void Confetti(int n) { for (int i = 0; i < n; i++) Fx.Add(new Fx.P { pos = new Vector3(Random.Range(-len, len), Random.Range(4f, 6.5f), Random.Range(-2f, 3f)), vel = new Vector3(Random.Range(-.8f, .8f), Random.Range(-2f, .5f), 0), grav = 2.6f, drag = 1.2f, life = Random.Range(1.2f, 2.4f), s0 = .11f, s1 = .09f, rot = Random.value * 6, spin = Random.Range(-7f, 7f), col = Gfx.Hex(bunting[i % 5 == 0 ? Random.Range(0, 5) : i % 5]), kind = 6, floor = .03f }); }
        /// <summary>How far to the side the camera has to look for the resting animals: one takes less room than two. It glides from one to the other.</summary>
        float wide = 1.4f; float keepLen; readonly float[] laneT = new float[3]; float restT;
        /// <summary>Three lines for messages: a new one takes the first that is free, so two never lie on each other.</summary>
        void Say(string s, string c, float size = 34) { int k = 0; while (k < 2 && Real < laneT[k]) k++; laneT[k] = Real + 1; Hud.PopHud(s, 206, Mathf.Max(Hud.Top + 114, Hud.H * .2f) + k * 48, size, Gfx.Hex(c), Ink, .95f, 12); }

        protected override void Draw()
        {
            Gfx.World(Gfx.Hex("#d5ecff").Mul(.58f), Gfx.Hex("#ffd2a8").Mul(.50f), Gfx.Hex("#fff4d8").Mul(.5f), Gfx.Hex("#5a4a9a").Mul(.24f), Gfx.Hex("#ffe6cc"), Gfx.Hex("#e4f6f8"), 40, 110); Gfx.Sun(new Vector3(.34f, -.88f, .34f), Gfx.Hex("#fff0d0"), 1.22f, .74f); Gfx.Lamp(Vector3.zero, 1, Color.black, 0); art.extra.SetFloat("_Now", Real); art.extra.SetFloat("_Len", len); var id = Quaternion.identity;
            View();
            Gfx.One(sky, Matrix4x4.identity, art.sky, false, false); Gfx.One(yard, Matrix4x4.identity, art.extra, false); Yard();
            // The rope: one arc and one angle, the same as in the rules.
            float sh = Shown, a = sh * 6.2832f; const int N = 110; rope.Begin(N + 1); float shiver = holdT > 0 ? Mathf.Sin(T * 40) * .03f : 0; for (int i = 0; i <= N; i++) { float x = (i / (float)N * 2 - 1) * len; var p = Rope(x, len, lift, sh); p.y += shiver * (1 - Mathf.Abs(x) / len); var f = (Rope(Mathf.Min(len, x + .04f), len, lift, sh) - Rope(Mathf.Max(-len, x - .04f), len, lift, sh)).normalized; rope.Ring(p, f, Vector3.Cross(f, Vector3.right).sqrMagnitude > .01f ? Vector3.Cross(f, Vector3.Cross(Vector3.up, f)).normalized : Vector3.up, .078f, .078f, 0, i / 5 % 2 == 0 ? Gfx.Hex("#ff4458") : Gfx.Hex("#fffaf0"), .6f, .06f); } rope.End(); Gfx.One(rope.mesh, Matrix4x4.identity, art.clay);
            if (stop <= 0 && !finale) for (int g = 1; g <= 3; g++) { float q = sh - g * .018f; for (int i = 4; i < 28; i++) { float x0 = (i / 16f - 1) * len, x1 = ((i + 1) / 16f - 1) * len; Fx.Line(Rope(x0, len, lift, q), Rope(x1, len, lift, q), .06f, Color.white.A(.20f / g), 0, .4f); } }
            Bird(-1, a); Bird(1, a); for (int i = 0; i < line.Count; i++) Draw(line[i], i); for (int i = 0; i < seats.Count; i++) Sitting(seats[i], i); Panel();
        }

        /// <summary>One animal: the bean, its ears a moment later, hands and shoes.</summary>
        void Body(Pal p, Vector3 at, Quaternion rot, Vector3 sc, string face, float hands, float feet)
        {
            var w = Color.white; Vector3 W(Vector3 q) => at + rot * Vector3.Scale(sc, q); Gfx.Mesh("pal" + p.kind, at, rot, sc, w); Gfx.Mesh(face, at, rot, sc, w, default, false); float e = Mathf.Clamp(p.ear.x, -1.1f, 1.1f);
            Gfx.Mesh("ears" + p.kind, W(new Vector3(0, p.kind == 4 ? .92f : .985f, 0)), rot * Quaternion.Euler(-e * 26, 0, 0), new Vector3(sc.x, sc.y * (1 - e * .22f), sc.z), w, default, false); var c = Gfx.Hex(coat[p.kind]); var s = Gfx.Hex(shoe[p.kind % 4]);
            for (int k = -1; k <= 1; k += 2) { Gfx.Mesh("hand", W(new Vector3(k * .33f, .56f, .04f)), rot * Quaternion.Euler(-8, 0, k * hands), Vector3.one, c, default, false); Gfx.Mesh("foot", W(new Vector3(k * .15f, 0, .02f)) - rot * Vector3.up * feet * .10f, rot * Quaternion.Euler(feet * 34, k * 12, 0), Vector3.one, s, default, false); }
        }
        void Draw(Pal p, int i)
        {
            float into = Mathf.Clamp01((T - p.born) / .75f), e = Ease.S(into); var at = new Vector3(p.x, p.y + .02f, 0); if (into < 1 && T > 1) { at = Vector3.Lerp(p.o, at, e); at.y += Mathf.Abs(Mathf.Sin(into * 9.42f)) * .55f; }
            // Knees bend a little when the rope starts to come down: everybody sees it coming.
            float near = airborne || stop > 0 ? 0 : Mathf.Clamp01(Mathf.InverseLerp(.16f, .40f, phase)) * (phase < .5f ? 1 : 0), idle = airborne ? 0 : Mathf.Sin(Real * 4 + p.seed) * .015f; float q = p.sqS.x + idle - near * .08f + (airborne ? Mathf.Clamp(p.vy * .022f, -.05f, .13f) : 0); if (puff > 0 && !airborne) q -= .06f + .03f * Mathf.Sin(Real * 22);
            var rot = Quaternion.Euler(airborne ? -4 : near * 7, 218 + Mathf.Sin(p.seed * 7) * 8, Mathf.Sin(Real * 2.4f + p.seed) * 2 * (1 + partyT * 2)); string face = finale || perfectT > 0 || blink < 0 && i % 2 == 0 || blink < -.05f ? "happy" : "eyes";
            Body(p, at, rot, new Vector3(1 - q * .55f, 1 + q, 1 - q * .55f), face, finale ? 150 + Mathf.Sin(Real * 12 + i) * 20 : airborne ? 118 : Mathf.Lerp(24, 60, near) + partyT * 25 * Mathf.Abs(Mathf.Sin(Real * 8)), airborne ? 1 : 0);
            if (puff > 0 && !airborne && !finale) { float u = Mathf.Repeat(Real * 1.8f + i * .3f, 1); Fx.Quad(at + new Vector3(-.4f, .8f + u * .35f, -.35f), .07f + .09f * u, Color.white.A(.55f * (1 - u)), 7, 0); }
        }
        /// <summary>Whoever tripped spins off in a coil of rope, rolls to the side and watches from there.</summary>
        void Sitting(Pal p, int i)
        {
            float t = p.outT, u = Mathf.Clamp01((t - .35f) / .8f), e = Ease.S(u); var from = new Vector3(p.x, .02f, 0); var to = Seat(i); if (t < 1.15f) p.o = to; else p.o = Vector3.Lerp(p.o, to, .12f); var at = Vector3.Lerp(from, p.o, e); at.y += Mathf.Sin(u * 3.14f) * .7f + (t < .35f ? Mathf.Sin(t / .35f * 3.14f) * .45f : 0); float spin = t < 1.15f ? t * 900 * (1 - u * .4f) : 0; bool up = t > 1.15f;
            float cheer = up && (perfectT > 0 || partyT > 0) ? 1 : 0; at.y += cheer * Mathf.Abs(Mathf.Sin(Real * 9 + i)) * .16f; var rot = up ? Quaternion.Euler(0, 222 + Mathf.Sin(Real * 1.4f + i) * 9, 0) : Quaternion.Euler(0, 218 + spin, Mathf.Sin(t * 14) * 16); Body(p, at - (up ? new Vector3(0, .07f, 0) : Vector3.zero), rot, new Vector3(1 + (up ? .05f : 0) - p.sqS.x * .5f, (up ? .92f : 1) + p.sqS.x, 1 + (up ? .05f : 0)), up ? blink < 0 ? "happy" : "eyes" : "cross", cheer > 0 ? 140 : up ? 14 : 80 + Mathf.Sin(t * 40) * 30, up ? -1 : .6f);
            if (t < 1.05f) for (int k = 0; k < 3; k++) Gfx.Mesh("coil", at + rot * new Vector3(0, .22f + k * .15f, 0), rot * Quaternion.Euler(6 * (k - 1), 0, 5 * (1 - k)), Vector3.one * (1 + .03f * k), Color.white, new Vector4(0, 0, Mathf.Clamp01((t - .85f) * 5), 0)); if (up && t < 2.6f) for (int k = 0; k < 3; k++) { float a = Real * 4.5f + k * 2.1f; Fx.Quad(at + new Vector3(Mathf.Cos(a) * .36f, 1.22f, Mathf.Sin(a) * .36f), .10f, Gfx.Hex("#ffe14a"), 3, .6f, Real * 3); }
        }
        void Bird(int k, float a)
        {
            // Its body goes with the rope: it leans, bobs and swings its wing round the handle.
            float bob = Mathf.Cos(a) * .035f, lean = Mathf.Sin(a) * 5 + sway.x * 12; float wind = holdT > 0 ? 7 : 0; var foot = new Vector3(k * (len + (k < 0 ? .42f : .62f)), 0, k < 0 ? .62f : .2f); var face = Quaternion.Euler(0, k < 0 ? 64 : 236, 0); var rot = Quaternion.Euler(lean, 0, k * wind) * face; var sc = new Vector3(1, 1 + bob + sway.x * .1f, 1); Gfx.Mesh("bird", foot, rot, sc, Color.white); var hand = new Vector3(k * len, Mathf.Sqrt(HAND * HAND + lift * lift), 0); var turn = new Vector3(0, Mathf.Cos(a), -Mathf.Sin(a)); hand += turn * .05f;
            var shoulder = foot + rot * new Vector3(k < 0 ? .22f : -.22f, 1.5f, .12f); var d = hand - shoulder; Gfx.Mesh("wing", shoulder, Quaternion.LookRotation(d), new Vector3(1, 1, d.magnitude), Color.white); Gfx.Mesh("grip", hand, Quaternion.LookRotation(new Vector3(-k, 0, 0) + turn * .5f), Vector3.one, Color.white);
        }
        void Yard()
        {
            var id = Quaternion.identity; var toZ = Quaternion.Euler(0, 180, 0); var toX = Quaternion.Euler(0, 270, 0); for (int i = 0; i < 5; i++) { Gfx.Mesh("window", new Vector3(-5.2f + i * 3.3f, 3.0f, WZ - .04f), toZ, Vector3.one * 1.35f, Gfx.Hex(i % 2 == 0 ? "#3fb7a4" : "#5f9fe0")); if (i % 2 == 1) Gfx.Mesh("window", new Vector3(-5.2f + i * 3.3f, 6.5f, WZ - .04f), toZ, Vector3.one * 1.25f, Gfx.Hex("#ff8f7a")); }
            for (int i = 0; i < 3; i++) Gfx.Mesh("window", new Vector3(WX - .04f, 3.0f, WZ - 2.4f - i * 3.1f), toX, Vector3.one * 1.35f, Gfx.Hex(i % 2 == 0 ? "#ff8f7a" : "#3fb7a4")); for (int i = 0; i < 15; i++) Gfx.Mesh("roof", new Vector3(-13 + i * 2, WH, WZ - .1f), Quaternion.Euler(-24, 180, 0), Vector3.one, Color.white, default, false); for (int i = 0; i < 9; i++) Gfx.Mesh("roof", new Vector3(WX - .1f, WH - 2.2f, WZ - 1 - i * 2), Quaternion.Euler(-24, 270, 0), Vector3.one, Color.white, default, false);
            string[] pots = { "#5fc873", "#8fd66a", "#4fb78a", "#ff9fc0", "#5fc873", "#ffd86a" }; for (int i = 0; i < 6; i++) Gfx.Mesh("pot", new Vector3(-6.6f + i * 3.3f, 0, WZ - .7f), Quaternion.Euler(0, i * 50, Mathf.Sin(Real * 1.2f + i) * 1.6f), Vector3.one * (1.15f + i % 3 * .16f), Gfx.Hex(pots[i])); for (int i = 0; i < 3; i++) Gfx.Mesh("pot", new Vector3(WX - .8f, 0, WZ - 1.2f - i * 3), Quaternion.Euler(0, i * 70, 0), Vector3.one * 1.3f, Gfx.Hex(pots[(i + 2) % 6]));
            Gfx.Mesh("cloud", new Vector3(20 + Mathf.Sin(Real * .05f) * 2, 24, 44), Quaternion.Euler(0, YAW, 0), Vector3.one * 4.4f, Color.white, default, false); Gfx.Mesh("cloud", new Vector3(46, 30, 26), Quaternion.Euler(0, YAW, 0), Vector3.one * 5, Color.white, default, false);
            // Two strings of flags over the yard, dancing when there is a party.
            for (int s = 0; s < 2; s++) { Vector3 a = s == 0 ? new Vector3(-4, 6.8f, WZ - .4f) : new Vector3(1, 7.6f, WZ - .4f), b = s == 0 ? new Vector3(WX - .5f, 6.2f, -3.5f) : new Vector3(WX - .5f, 6.8f, 1); Vector3 last = a; for (int i = 0; i <= 12; i++) { float u = i / 12f; var p = Vector3.Lerp(a, b, u) + Vector3.down * (4 * u * (1 - u) * 1.25f); if (i > 0) Fx.Line(last, p, .02f, Gfx.Hex("#fff6e6").A(.9f), 1, 0); last = p; if (i > 0 && i < 12) Gfx.Mesh("flag", p, Quaternion.Euler(Mathf.Sin(Real * 3 + i + s) * (14 + 26 * partyT), Mathf.Atan2(b.x - a.x, b.z - a.z) * Mathf.Rad2Deg + 90, 0), Vector3.one * .95f, Gfx.Hex(bunting[(i + s * 2) % 5])); } }
        }
        const float WZ = 5.4f, WX = 11.5f, WH = 9.2f;
        void Panel()
        {
            if (preview || Over) return; float y = Hud.Top + 24; Hud.Text(line.Count + (line.Count == 1 ? " JUMPER" : " JUMPERS"), 24, y, 17, Color.white, Ink, 0); float k = Mathf.Clamp01(1 - runT / END); Hud.Box(24 + 52, y + 21, 104, 11, 5.5f, Ink.A(.4f), Color.white.A(.9f)); if (k > .05f) Hud.Box(26 + 50 * k, y + 21, 100 * k, 7, 3.5f, Gfx.Hex("#ffd23a"), Color.clear);
            if (party > 0) Hud.Text("PARTY x2", 24, y + 42, 13, Gfx.Hex("#ffe14a"), Ink, 0, 0, .06f); if (turns < 4 && stop <= 0) { float left = (.5f - phase) * turnT, need = turnT * JUMP * .5f; bool now = !airborne && puff <= 0 && holdT <= 0 && phase < .5f && left < need + .17f && left > need - .13f; float cy = Hud.H * .86f; Hud.Text(now ? "TAP!" : "JUMP THE ROPE", 206, cy, now ? 44 : 24, now ? Gfx.Hex("#ffe14a") : Color.white, Ink); }
        }
        public static float YAW = 62, PITCH = 22; readonly Vector3[] fit = new Vector3[7]; float rows;
#if UNITY_EDITOR
        /// <summary>For the harness: can the eye tell where the rope is? How far the middle of the rope moves on the screen in the last quarter turn before the feet, and in the last 100 ms.</summary>
        public void Depth(System.Action<string> log)
        {
            foreach (float yaw in new[] { 0f, 38f, 62f, 72f }) foreach (int n in new[] { 2, 9 })
            {
                YAW = yaw; Begin(); while (line.Count < n) Join(); foreach (var p in line) p.x = p.wantX; len = WantLen; Draw(); Rig.Step(cam, 0); Vector2 P(float ph) { var v = cam.WorldToViewportPoint(Rope(0, len, 0, ph)); return new Vector2(v.x * 412, v.y * Hud.H); }
                var a = P(.25f); var b = P(.5f); var c = P(.5f - .1f / 1.4f); var d = P(.75f); log($"DEPTH view from {yaw:0} degrees, {n} animals: a quarter turn before the feet the rope is {(a - b).magnitude:0} px from where it passes, 100 ms before {(c - b).magnitude:0} px; coming and going lie {(a - d).magnitude:0} px apart");
            }
            YAW = 62;
        }
        /// <summary>For the harness: how early or late a tap may be, for the middle and for the ends, at the first and at the fastest turn.</summary>
        public void Windows(System.Action<string> log)
        {
            foreach (int n in new[] { 2, 4, 6, 9 }) foreach (float t in new[] { 1.4f, .75f }) { float l = Mathf.Max(2.5f, n * SPACE * .5f + 1.75f); float W(float x) { float k = Low(x, l, t > 1 ? 0 : LIFT) / PEAK; return k >= 1 ? 0 : JUMP * .5f * Mathf.Sqrt(1 - k) * t * 1000; } log($"WINDOW {n} animals, a turn of {t:0.00} s: middle {W(n % 2 == 0 ? .46f : 0):0} ms either side, ends {W((n - 1) * .5f * SPACE):0} ms"); }
        }
#endif

#if UNITY_EDITOR
        static void Send(Bridge.Ev e, float x, float y) => Bridge.queue.Enqueue(new Bridge.Event { type = e, x = x, y = y });
        /// <summary>For the harness: one tap too late (or one too many in the opening wait), then perfect taps: how many trips?</summary>
        public void Late(System.Action<string> log)
        {
            autoplay = false; string Try(float late, float early) { seedOverride = 5; Bridge.queue.Clear(); Restart(false); int seen = 0; string s = ""; bool first = early < 0, tapped = false; float after = -1; if (early >= 0) after = -2; for (float t = 0; t < 14 && seen < 5; t += 1 / 60f)
                { int was = turns, c = clean; float left = (.5f - phase) * turnT; bool turning = stop <= 0 && holdT <= 0; if (early >= 0 && t >= early && t - 1 / 60f < early) Send(Bridge.Ev.Down, 200, 300); if (first && late >= 0) { if (turns == 1 && after < 0) after = t; if (after >= 0 && t >= after + late) { first = false; Send(Bridge.Ev.Down, 200, 300); } } else if (turning && phase < .5f && left <= turnT * JUMP * .5f && !tapped) { tapped = true; Send(Bridge.Ev.Down, 200, 300); } Sim(1 / 60f); if (turns != was) { seen++; tapped = false; s += clean > c ? " ok" : " DOWN"; } } return s; }
            foreach (float d in new[] { .02f, .05f, .1f, .2f, .3f, .5f, .65f }) log($"LATE the first tap {d:0.00} s late, then perfect ones:" + Try(d, -1)); foreach (float e in new[] { .2f, .5f, .7f, .8f, .9f, 1.05f }) log($"EARLY a tap {e:0.00} s after the start, in the wait, then perfect ones:" + Try(-1, e));
        }
        /// <summary>For the harness: what happens after a lost run when the card stays open, whether messages overlap, and whether the demo goes on.</summary>
        public void After(System.Action<string> log)
        {
            autoplay = false; seedOverride = 5; Bridge.queue.Clear(); Restart(false); int overs = 0; Bridge.onOver = _ => overs++; bool party0 = false; for (float t = 0; t < 180; t += 1 / 60f) { Sim(1 / 60f); party0 |= finale; } log($"AFTER 180 s with nobody playing: over sent {overs} time(s), celebrated: {party0}, turns {turns}"); Bridge.onOver = null;
            seedOverride = 0; Restart(true); string s = ""; int was = -1, best = 0; for (float t = 0; t < 230; t += 1 / 60f) { Sim(1 / 60f); if (Score < was) s += $" {t:0} s ({was})"; was = Score; best = Mathf.Max(best, line.Count); } log($"DEMO the live preview starts again at{s}; it now scores {Score} with {line.Count} animals");
        }
        /// <summary>For the harness: where everybody sits on the screen (share of the width), for several shapes.</summary>
        public void Seats(System.Action<string> log)
        {
            /* The camera while the last resting animals come back one by one: how far it moves in one picture. */
            foreach (int n in new[] { 2, 5, 8 }) foreach (int rest in new[] { 1, 2, 3 }) { cam.aspect = 412f / 892; Restart(false); while (line.Count < n) Join(); while (line.Count > n) line.RemoveAt(0); Places(); foreach (var p in line) p.x = p.wantX; len = WantLen; seats.Clear(); float most = 0; string at = ""; void Go(int f, string what) { for (int i = 0; i < f; i++) { Lively(1 / 60f); foreach (var p in line) p.x = p.wantX; float was = len; len = keepLen; var a = Rig.pos; Draw(); float d = (Rig.pos - a).magnitude; if (d > most) { most = d; at = what; } } } keepLen = len; Draw(); for (int i = 0; i < rest; i++) seats.Add(new Pal { kind = i, outT = 5 }); Go(200, "sitting down"); while (seats.Count > 0) { seats.RemoveAt(0); Go(200, $"{seats.Count + 1} to {seats.Count} resting"); } log($"CAMERA {n} jump, {rest} rest and come back: at most {most:0.00} m in one picture ({at})"); }
            foreach (int left in new[] { 1, 3, 6, 8 }) { cam.aspect = 412f / 892; Restart(false); while (line.Count < left) Join(); while (line.Count > left) line.RemoveAt(0); Places(); foreach (var p in line) p.x = p.wantX; len = WantLen; seats.Clear(); for (int i = left; i < 9; i++) seats.Add(new Pal { kind = i, outT = 5, o = Seat(i - left) }); rows = (seats.Count + 2) / 3; Draw(); Rig.Step(cam, 0); string s = ""; string V(Vector3 p) { var v = cam.WorldToViewportPoint(p); return $"({v.x * 100:0},{v.y * 100:0};{v.z:0.0})"; } for (int i = 0; i < 9 - left; i++) s += " " + V(Seat(i)); log($"SEAT {left} jump, len {len:0.0}: near bird {V(new Vector3(-len - .42f, 0, .62f))}, far bird {V(new Vector3(len + .62f, 0, .2f))}, first {V(new Vector3(line[0].x, 0, 0))}, seats{s}"); }
            foreach (var (w, h) in new[] { (412f, 892f), (412f, 700f), (375f, 553f), (640f, 800f) }) { cam.aspect = w / h; float lo = 9, hi = -9, low = 9; for (int left = 0; left < 9; left++) { Restart(false); while (line.Count < Mathf.Max(1, left)) Join(); len = WantLen; seats.Clear(); for (int i = line.Count; i < 9; i++) seats.Add(new Pal { kind = i, outT = 5 }); rows = (seats.Count + 2) / 3; Draw(); Rig.Step(cam, 0); Gfx.Begin(); for (int i = 0; i < seats.Count; i++) for (int k = -1; k <= 1; k += 2) { var v = cam.WorldToViewportPoint(Seat(i) + Rig.rot * Vector3.right * .45f * k); lo = Mathf.Min(lo, v.x); hi = Mathf.Max(hi, v.x); low = Mathf.Min(low, v.y); } } log($"SEATS on {w} x {h}: all seats lie between {lo * 100:0} % and {hi * 100:0} % of the width, the lowest {low * 100:0} % above the bottom"); } cam.ResetAspect();
        }
#endif
    }
}
