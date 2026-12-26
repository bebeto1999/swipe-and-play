using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A toy train carries a tower of animals round a birthday table. Hold to go faster, let go to brake: too fast into a bend and the tower
    /// leans out until the top animal floats away. Every station pays for everyone aboard and hands up one more. The candle is the clock.
    /// </summary>
    public sealed partial class ToppleTrain : Game
    {
        enum Sfx { Join = 1, Lost, Chord, Toot, Creak, Click, Warn, Out, Brake, Spark }
        const int RUN = 20;
        const float DS = .5f, VMIN = 3, VMAX = 14, UP = 9.2f, DOWN = 13.75f, SIDE = 1.75f, CANDLE = 20; const int MOST = 9;
        static readonly float[] HIGH = { .62f, .60f, .62f, .95f, .66f, .56f }, HEAVY = { 1, 1, 1, 1.8f, 1.1f, .8f };

        struct Animal { public int kind; public float born, wob; }
        struct Floater { public int kind; public Vector3 p, v; public float t, spin; }
        struct Bend { public float a, b, r; public bool hump, paid, close; }
        struct Station { public float s; public bool done; public int side; }

        // the track: positions every half metre, always some 160 m ahead
        readonly List<Vector3> P = new(); readonly List<float> yawAt = new(), curve = new(), rise = new(); readonly List<Bend> bends = new(); readonly List<Station> stops = new(); float yaw; Vector3 end; int pieces, planned; float bendDir;
        readonly List<Animal> tower = new(); readonly List<Floater> floaters = new(); float s, v, lean, leanV, teeter, time, heldT, wait; int level, chain, tallest, lost, last; bool ended, warned; float limitS, limitV; float grace; string why = ""; public string how => why;

        protected override bool DragMode => false;
        public override string Hand => "hold";
        protected override float OverDelay => 1.6f;

        // ------------------------------------------------------------------ laying the track
        void Add(float dyaw, float dy) { yaw += dyaw; end += new Vector3(Mathf.Sin(yaw), 0, Mathf.Cos(yaw)) * DS; float y = dy; P.Add(new Vector3(end.x, y, end.z)); yawAt.Add(yaw); curve.Add(dyaw / DS); rise.Add(0); }
        void Straight(float len) { for (float d = 0; d < len; d += DS) Add(0, 0); }
        /// <summary>A bend eases in and out, so the tower leans over instead of being hit.</summary>
        void Turn(float r, float angle, float dir)
        {
            int n = Mathf.Max(6, Mathf.RoundToInt(angle * r * 1.22f / DS)); float a = (P.Count - 1) * DS, sum = 0; var k = new float[n]; for (int i = 0; i < n; i++) { float u = (i + .5f) / n; k[i] = Ease.S(u / .22f) * Ease.S((1 - u) / .22f); sum += k[i]; }
            for (int i = 0; i < n; i++) Add(dir * k[i] * DS / r * Mathf.Min(1, angle * r / DS / sum * 1.0f), 0); bends.Add(new Bend { a = a, b = (P.Count - 1) * DS, r = r }); bendDir = dir;
        }
        void Hump(float h) { float a = (P.Count - 1) * DS; const int n = 16; for (int i = 0; i < n; i++) { float u = (i + 1f) / n; Add(0, h * .5f * (1 - Mathf.Cos(u * Mathf.PI * 2))); } bends.Add(new Bend { a = a, b = (P.Count - 1) * DS, hump = true, r = 1 }); }
        /// <summary>The table is long and the track winds along it: a bend mostly turns back past straight on, so the track never meets itself.</summary>
        float Side() => Mathf.Abs(yaw) < .5f && rng.Chance(.35f) ? bendDir : yaw > 0 ? -1 : 1;
        void Swing(float r, float more) { float d = Side(); Turn(r, d * yaw > 0 ? Mathf.Min(more, 1.15f - Mathf.Abs(yaw)) + .25f : Mathf.Abs(yaw) + more, d); }
        /// <summary>How tight the bends are by now: from 14 m to 5 m.</summary>
        float Tight(int k) => Mathf.Lerp(14, 5.4f, 1 - Mathf.Exp(-k * .20f));
        void Leg()
        {
            int k = planned++; float from = P.Count * DS, goal = from + (k == 0 ? 40 : 66 + rng.R(-2, 3)); if (k == 0) { Straight(16); Turn(15, 1.1f, 1); Straight(6); }
            else
            {
                Straight(7); int made = 0; while (P.Count * DS < goal - 12)
                {
                    float r = Tight(k) * rng.R(.92f, 1.25f), left = goal - 8 - P.Count * DS; float q = rng.F(); pieces++; made++;
                    if (k >= 4 && q < .22f && made > 1) Hump(.55f); else if (k >= 2 && q < .5f && left > r * 2.4f) { Swing(r, rng.R(.5f, .8f)); Straight(1.5f); Swing(r * rng.R(1, 1.2f), rng.R(.5f, .8f)); } else Swing(r, rng.R(.5f, 1.1f));
                    Straight(rng.R(3, 8) * Mathf.Lerp(1.3f, .8f, k / 10f));
                }
                Straight(5);
            }
            stops.Add(new Station { s = (P.Count - 1) * DS, side = rng.Chance(.5f) ? 1 : -1 });
        }
        Vector3 At(float d) { float f = Mathf.Clamp(d / DS, 0, P.Count - 1.001f); int i = (int)f; return Vector3.Lerp(P[i], P[i + 1], f - i); }
        float Yaw(float d) { float f = Mathf.Clamp(d / DS, 0, P.Count - 1.001f); int i = (int)f; return Mathf.Lerp(yawAt[i], yawAt[i + 1], f - i); }
        float Curve(float d) => d < 0 ? 0 : curve[Mathf.Clamp((int)(d / DS), 0, curve.Count - 1)];
        Quaternion Turned(float d) { var f = At(d + .4f) - At(d - .4f); return Quaternion.LookRotation(f.sqrMagnitude < 1e-6f ? Vector3.forward : f); }

        // ------------------------------------------------------------------ how much the tower stands
        float Tall { get { float h = 0; foreach (var a in tower) h += HIGH[a.kind]; return h; } }
        /// <summary>The push that tips it: the taller, the less.</summary>
        float Tip => 9.6f / (1 + .10f * Mathf.Max(0, tower.Count - 2));
        /// <summary>The highest speed this place allows for the tower as it is.</summary>
        float Safe(float d) { float c = Mathf.Abs(Curve(d)); return c < .004f ? 99 : Mathf.Sqrt(Tip / c); }
        /// <summary>How the rail at d will be when reached at this speed and braked in time: above 1 it is too fast even with the brake on now.</summary>
        public float Risk(float d) { float lim = Safe(d); foreach (var b in bends) if (b.hump && d > b.a + 1 && d < b.b - 1) lim = Mathf.Min(lim, HumpV); return lim > 50 ? 0 : v / lim; }
        float HumpV => 8.4f - .25f * tower.Count;

        protected override void Begin()
        {
            P.Clear(); yawAt.Clear(); curve.Clear(); rise.Clear(); bends.Clear(); stops.Clear(); tower.Clear(); floaters.Clear(); yaw = 0; end = Vector3.zero; pieces = planned = 0; bendDir = 1; for (int i = 0; i < 3; i++) Leg();
            s = 6; v = VMIN; lean = leanV = teeter = heldT = over = 0; wait = grace = 0; level = chain = lost = last = 0; time = CANDLE; ended = warned = wasHeld = braking = saving = false; endT = slipT = hop = gladT = puff = 0; camYaw = camUp = 0; why = ""; botWait = 0; botHold = true; tower.Add(new Animal { kind = 3, born = -9 }); tower.Add(new Animal { kind = 0, born = -9 }); if (preview) { for (int i = 0; i < 5; i++) tower.Add(new Animal { kind = new[] { 2, 4, 1, 0, 5 }[i], born = -9 }); level = 5; } tallest = tower.Count; Dress(); SetCamera(1);
        }

        protected override void Step(float dt)
        {
            if (ended) { if (preview && (endT += dt) > 1.6f) { Restart(true); return; } v = Mathf.MoveTowards(v, 0, dt * 6); Rumble(.16f * Mathf.InverseLerp(0, VMAX, v)); Floating(dt); Ride(dt); SetCamera(Ease.K(3, dt)); return; }
            bool hold = Bot ? BotHold(dt) : finger.held; if (Bot && slips > 0) { if (slipT <= 0 && rng.Chance(slips * dt)) { slipT = .4f; grace = .3f; } if ((slipT -= dt) > 0) hold = false; } if (!Bot && !hold && !finger.up && wasHeld) grace = .3f; wasHeld = !Bot && hold; grace -= dt; heldT = hold ? heldT + dt : 0;
            // a touch the app took away: the speed stays for a moment instead of braking
            if (hold) v = Mathf.MoveTowards(v, VMAX, UP * dt * (v > 11 ? .7f : 1)); else if (grace <= 0) { if (v > VMIN + 2 && !braking) { braking = true; Snd.Play((int)Sfx.Brake, .35f); } v = Mathf.MoveTowards(v, VMIN, DOWN * dt); } if (hold) braking = false; saving = !hold && grace <= 0;
            if (hop > 0) hop -= dt * 2; Sounds(dt); if (!preview) time -= dt; Ride(dt); if (time < 6 && !warned) { warned = true; } if (time < 5 && !preview && Mathf.Ceil(time) != Mathf.Ceil(time + dt)) Snd.Play((int)Sfx.Warn, .5f, 1 + .1f * (5 - time));
            if (time <= 0 && !Arriving) Finish("candle"); SetCamera(Ease.K(5, dt));
        }
        /// <summary>By how much this bend was taken too fast: its push at the worst, 1 is what the tower just stands. A little too fast is saved by the brake, full speed is not.</summary>
        float over; public static float softly = .3f, okay = 1.3f, lostAt = 2.2f;
        bool wasHeld, braking, saving; float endT, slipT;
        /// <summary>The nose is all but in the station: it still counts.</summary>
        bool Arriving { get { foreach (var t in stops) if (!t.done && t.s - s < 2) return true; return false; } }

        void Ride(float dt)
        {
            s += v * dt; while (stops.Count < 1 || P.Count * DS < s + 130) Leg(); if (!ended) Bumps(); int n = tower.Count; if (n == 0) return;
            // the tower is an upside-down pendulum on a spring: the push outward bends it, a tall one swings slowly and long
            float push = -v * v * Curve(s), tip = Tip, w = 5.6f / Mathf.Sqrt(1 + .22f * n), heavy = 0; foreach (var a in tower) heavy += HEAVY[a.kind]; w /= Mathf.Sqrt(Mathf.Max(1, heavy / n)); float target = push / tip; int m = Mathf.Max(1, Mathf.CeilToInt(dt / .012f)); for (int i = 0; i < m; i++) { float h = dt / m; leanV += (w * w * (target - lean) - 1.25f * w * leanV) * h; lean += leanV * h; }
            lean = Mathf.Clamp(lean, -1.9f, 1.9f); float a1 = Mathf.Abs(lean); if (a1 > .7f) Snd.Play((int)Sfx.Creak, .25f + .3f * (a1 - .7f), .8f + a1 * .4f, .32f);
            // who lets go in time saves the animal: the clock stops once the train is slow enough here, and runs slowly while it brakes
            over = a1 > .9f ? Mathf.Max(over, Mathf.Abs(target)) : Mathf.Max(Mathf.Abs(target), Mathf.MoveTowards(over, 0, dt * 5)); if (ended) return; if (a1 > 1) { teeter += dt * (!saving ? 1 : Mathf.Lerp(softly, 1, (over - okay) / (lostAt - okay))); if (teeter > .45f && (level > 1 || level > 0 && tower.Count > 1 || preview)) { Lose(); teeter = .08f; } } else teeter = Mathf.Max(0, teeter - dt * 2);
        }
        void Lose()
        {
            var a = tower[tower.Count - 1]; Vector3 top = Top(tower.Count - 1, out var q); tower.RemoveAt(tower.Count - 1); lost++; chain = 0; floaters.Add(new Floater { kind = a.kind, p = top, v = Turned(s) * Vector3.forward * v * .6f + q * Vector3.right * Mathf.Sign(lean) * 2.2f + Vector3.up * 2.4f, t = 0, spin = rng.R(-90, 90) }); leanV -= Mathf.Sign(lean) * 2.6f; lean *= .62f; Snd.Play((int)Sfx.Lost, .8f, 1 + .05f * a.kind); Rig.Shake(.25f);
            Say(rng.Pick(new[] { "WHEEE!", "OOPS!", "BYE BYE!" }), top + Vector3.up * .8f, 32, Gfx.Hex("#ff5f86"), Color.white); if (tower.Count == 0) Finish("empty");
        }
        void Finish(string how) { if (ended) return; ended = true; why = how; trying = trying ?? how; Snd.Play((int)Sfx.Out, .8f); Snd.Duck(.2f, .7f, .5f); Hud.Clear(); EndRun(); }

        void Bumps()
        {
            for (int i = 0; i < bends.Count; i++)
            {
                var b = bends[i]; if (b.paid || s < b.a) continue; if (b.hump) { if (s > (b.a + b.b) / 2) { b.paid = true; if (v > HumpV) { leanV += (rng.Chance(.5f) ? 1 : -1) * (2.0f + 3.4f * (v - HumpV)); over = v * v / (HumpV * HumpV); hop = 1; } else if (v > HumpV * .72f) Close(i); bends[i] = b; } continue; }
                if (Mathf.Abs(lean) > .62f) b.close = true; if (s >= b.b) { b.paid = true; if (b.close && last == lost) Close(i); last = lost; } bends[i] = b;
            }
            for (int i = 0; i < stops.Count; i++)
            {
                var t = stops[i]; if (t.done || s < t.s) continue; t.done = true; stops[i] = t; level++; float more = level == 1 ? 8 : Mathf.Max(2, 8 - .5f * (level - 1)); if (!preview) time = Mathf.Min(CANDLE + 4, time + more); int pay = 10 * tower.Count; AddScore(pay); warned = false;
                for (int k = 0; k < tower.Count; k++) Snd.Play((int)Sfx.Chord, .34f, Mathf.Pow(2, new[] { 0, 4, 7, 12, 16, 19, 24, 28, 31 }[k] / 12f) * .5f, 0); Hud.PopHud("+" + pay, 206, Hud.H * .27f, 40, Gfx.Hex("#ffe14a"), Ink); if (tower.Count < MOST) { tower.Add(new Animal { kind = rng.I(6), born = T }); Snd.Play((int)Sfx.Join, .7f, 1 + .06f * tower.Count); } tallest = Mathf.Max(tallest, tower.Count); Party(t);
            }
        }
        float hop;
        /// <summary>Words stay where they appeared on the glass: the train is too fast for them to stand in the world.</summary>
        void Say(string s, Vector3 at, float size, Color c, Color e) { var p = cam.WorldToViewportPoint(at); Hud.PopHud(s, Mathf.Clamp(p.x * 412, 80, 332), Mathf.Clamp((1 - p.y) * Hud.H, Hud.Top + 110, Hud.H - 60), size, c, e, .9f, 40); }
        void Close(int i) { chain = Mathf.Min(4, chain + 1); int p = 5 * chain; AddScore(p); Snd.Play((int)Sfx.Toot, .5f, 1 + .12f * chain); Hud.PopHud((chain > 1 ? "CLOSE x" + chain : "CLOSE!") + " +" + p, 206, Hud.H * .34f, 28, Color.white, Gfx.Hex("#c2354f"), .9f); }

        /// <summary>Where animal k stands and how it is turned: the higher, the further the lean carries it.</summary>
        Vector3 Top(int k, out Quaternion q)
        {
            var b = Turned(s - .2f); var p = At(s - .2f) + b * Vector3.up * SEAT; q = b; float each = lean * 34f / Mathf.Max(3, tower.Count + 1); each = Mathf.Clamp(each, -13, 13); for (int i = 0; i <= k; i++) { q *= Quaternion.Euler(0, 0, -each * (.6f + .8f * i / Mathf.Max(1f, tower.Count)) + wave(i)); if (i < k) p += q * Vector3.up * HIGH[tower[i].kind]; } return p;
        }
        float wave(int i) => Mathf.Sin(T * 5 + i * .8f) * 1.1f;
        const float SEAT = .95f;

        // ------------------------------------------------------------------ the camera looks over the tower at the next bend
        float camYaw, camUp;
        void SetCamera(float k)
        {
            float t = Yaw(s + 5 + v * .35f), d = Mathf.DeltaAngle(camYaw * Mathf.Rad2Deg, t * Mathf.Rad2Deg) * Mathf.Deg2Rad; camYaw += d * (k >= 1 ? 1 : k * .55f); camUp = Mathf.Lerp(camUp, Tall, k >= 1 ? 1 : k * .3f); float back = 6.2f + camUp * .62f, up = 3.8f + camUp * .72f; if (preview) { back -= 1; up -= 1.6f; }
            var f = new Vector3(Mathf.Sin(camYaw), 0, Mathf.Cos(camYaw)); var at = At(s); at.y = 0;  Rig.hfov = 46; Rig.Look(at - f * back + Vector3.up * up, at + f * (5.5f + v * .16f) + Vector3.up * (camUp * .30f), Vector3.up);
        }

        // ------------------------------------------------------------------ the demo player brakes for what is ahead
        float botWait; bool botHold;
        /// <summary>Set by the harness: seconds by which this player sees everything too late (below zero: too early).</summary>
        public static float late;
        bool BotHold(float dt)
        {
            botWait -= dt; if (botWait > 0) return botHold; botWait = clumsy <= 0 ? .03f : .10f * clumsy; float use = clumsy <= 0 ? .93f : rng.R(.80f, 1.18f + .06f * clumsy); bool fine = true; float from = s - v * late;
            for (float q = 0; q < 14; q += .5f) { float lim = Safe(from + q); foreach (var b in bends) if (b.hump && from + q > b.a + 1 && from + q < b.b) lim = Mathf.Min(lim, HumpV); lim *= use; if (lim > VMAX) continue; float can = Mathf.Sqrt(Mathf.Max(0, lim * lim + 2 * DOWN * .8f * q)); if (v + UP * .06f > can) { fine = false; break; } } if (Mathf.Abs(lean) > .97f && clumsy < 1.5f) fine = false; return botHold = fine;
        }
#if UNITY_EDITOR
        public override bool Plays(string who, int run, float t)
        {
            late = who == "late" ? .28f : who == "early" ? -.45f : 0; if (who != "repeat" && who != "rest" && who != "reacts") return false; if (t < 0) { finger = default; down = false; return true; }
            if (who == "reacts")
            {
                // never looks at the rail: holds until the tower tips, lets go a moment later and holds again when it stands
                float slow = new[] { .1f, .2f, .3f, .4f }[run % 4]; trying = $"looks only at the tower, lets go {slow} s after it tips"; tipped = Mathf.Abs(lean) > 1 ? tipped + 1 / 60f : Mathf.Abs(lean) < .7f || t < .05f ? 0 : tipped; bool go = tipped <= slow; if (go != down) { down = go; Send(go ? Bridge.Ev.Down : Bridge.Ev.Up, 206, 200); } return true;
            }
            if (who == "rest") { trying = "holds from the start for ever"; if (t < 1 / 60f) Send(Bridge.Ev.Down, 206, 200); return true; }
            float[] on = { .15f, .25f, .35f, .5f, .2f, .3f, .6f, .1f }, off = { .15f, .25f, .35f, .5f, .4f, .6f, .3f, .3f }; int k = run % 8; trying = $"holds {on[k]} s, lets go {off[k]} s"; bool want = Mathf.Repeat(t, on[k] + off[k]) < on[k]; if (want != down) { down = want; Send(want ? Bridge.Ev.Down : Bridge.Ev.Up, 206, 200); } return true;
        }
        bool down; float tipped;
        /// <summary>Too fast into a bend, then the brake a moment after the tower begins to tip: is the animal saved?</summary>
        public void Tipping(System.Action<string> log)
        {
            const float H = 1 / 60f; foreach (float over in new[] { 1.10f, 1.20f, 1.35f, 1.60f }) { string o = ""; foreach (float react in new[] { 0, .1f, .2f, .3f, 99f }) { int lose = 0, all = 0, base0 = 0; foreach (float r in new[] { 5.4f, 8, 14 }) foreach (int n in new[] { 3, 5, 9 }) foreach (float ang in new[] { .7f, 1.0f, 1.3f }) { bool Go(float wait) { Restart(false); P.Clear(); yawAt.Clear(); curve.Clear(); rise.Clear(); bends.Clear(); stops.Clear(); tower.Clear(); yaw = 0; end = Vector3.zero; Straight(12); Turn(r, ang, 1); Straight(400); stops.Add(new Station { s = 1e6f }); for (int i = 0; i < n; i++) tower.Add(new Animal { kind = 0, born = -9 }); level = 5; s = 4; float top = 0; foreach (var c in curve) top = Mathf.Max(top, c); v = over * Mathf.Sqrt(Tip / top); float since = -1; for (int i = 0; i < 360; i++) { if (since < 0 && Mathf.Abs(lean) > 1) since = 0; saving = since >= wait; if (since >= 0) since += H; if (saving) v = Mathf.MoveTowards(v, VMIN, DOWN * H); Ride(H); if (tower.Count < n) return true; } return false; } if (!Go(99)) continue; all++; if (Go(react)) lose++; } o += $" {(react > 9 ? "never" : react.ToString("0.0") + " s")}: {all - lose} of {all} saved;"; } log($"TIPPING {over * 100 - 100:0} % too fast, lets go after{o}"); }
        }
#endif
    }
}
