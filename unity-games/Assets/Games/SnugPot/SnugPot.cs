using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A lump of clay turns on a wheel and an animal waits to move in. Drag sideways to make the clay wider or narrower where the finger is,
    /// up and down to make it taller or lower, until it fits the glowing outline. The candle is the clock.
    /// </summary>
    public sealed partial class SnugPot : Game
    {
        enum Sfx { Touch = 1, Match, Ting, Glaze, Hop, Snore, Giggle, Drop, Out, Warn, Wobble }
        const int WHEEL = 20, WET = 21;
        const int N = 41; const float CANDLE = 35, MOST = 12, TOL = .07f, NEAR = .16f, PULL = 2.1f, LIFT = 2.4f, SHOW = 1.15f, H0 = 1.45f;

        // the clay, the shape it should get, and which parts already fit
        readonly float[] r = new float[N], want = new float[N], first = new float[N], bulge = new float[N]; readonly bool[] fits = new bool[N]; readonly float[] onLine = new float[N];
        float h, wantH, firstH; bool tall; float fit, shown;
        int level, kind, streak, made, snug; float time, potT, still, showT, wobble; bool ended, good, half; string why = ""; public string how => why;
        // the finger: where it touches the clay, and which way it is going
        bool touching; float touchU, side, hintT; Vector2 going; float wetness;

        protected override float OverDelay => 2.6f;

        // ------------------------------------------------------------------ the shapes, one for each animal
        struct Form { public float h; public float[] r; }
        static readonly Form[] FORMS =
        {
            new() { h = 1.60f, r = new[] { .70f, 1.05f, 1.36f, 1.52f, 1.60f } },              // cat: a wide bowl
            new() { h = 3.25f, r = new[] { .92f, 1.10f, .86f, .58f, .52f, .62f } },            // giraffe: a tall neck
            new() { h = 2.35f, r = new[] { .80f, 1.42f, 1.58f, 1.30f, .84f, .80f } },          // octopus: a big belly and a tight rim
            new() { h = 2.60f, r = new[] { .62f, .70f, 1.02f, 1.18f, 1.02f, 1.10f } },         // rabbit: a tulip
            new() { h = 3.05f, r = new[] { .88f, 1.28f, 1.02f, .60f, .86f, .92f, .60f } },     // duck: two bellies
            new() { h = 2.45f, r = new[] { 1.52f, 1.42f, 1.00f, .74f, .84f, 1.12f } },         // bear: a wide foot
        };
        static readonly Form SIMPLE_NECK = new() { h = 2.90f, r = new[] { .86f, .82f, .74f, .68f, .70f } }, SIMPLE_BELLY = new() { h = 2.10f, r = new[] { .92f, 1.34f, 1.46f, 1.30f, .92f } };
        static float Along(float[] p, float u)
        {
            float f = Mathf.Clamp01(u) * (p.Length - 1); int i = Mathf.Min((int)f, p.Length - 2); f -= i; float a = p[Mathf.Max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Mathf.Min(p.Length - 1, i + 2)];
            return b + .5f * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
        }

        void NewPot()
        {
            level++; int was = kind; Form f;
            if (level == 1) { kind = 0; f = FORMS[0]; }
            else if (level == 2) { kind = 1; f = SIMPLE_NECK; }
            else if (level == 3) { kind = 2; f = SIMPLE_BELLY; }
            else if (level == 4) { kind = 3; f = FORMS[3]; }
            else { do kind = level < 9 ? rng.Pick(new[] { 1, 2, 3, 0 }) : rng.I(6); while (kind == was); f = FORMS[kind]; }
            float wide = level < 5 ? 1 : rng.R(.92f, 1.06f), high = level < 5 ? 1 : rng.R(.90f, 1.08f);
            wantH = f.h * high; h = firstH = H0; tall = false; for (int i = 0; i < N; i++) { float u = i / (N - 1f); want[i] = Along(f.r, u) * wide; r[i] = first[i] = 1.10f - .10f * u * u + .04f * Mathf.Sin(u * 9 + level); fits[i] = Mathf.Abs(r[i] - want[i]) < TOL; bulge[i] = onLine[i] = 0; }
            worked = false; potT = still = showT = hintT = wobble = 0; good = half = false; Judge(0, true); shown = 0; matched = 0; Arrive();
        }
        int matched; bool worked;

        /// <summary>How much of the way from the lump to the outline is done; the lump itself is nothing.</summary>
        /// <summary>
        /// A part is done as soon as it is on the line. Only for a finger that sweeps widely to and fro without looking, three turns within WHILE seconds,
        /// it must stay there for so long, or until the finger is lifted: otherwise every sweep finishes whatever it crosses.
        /// </summary>
        const float DWELL = .5f, WHILE = 4, SWEEP = 30; readonly Queue<float> turns = new(); float turnX, turnTo;
        bool Sweeping { get { while (turns.Count > 0 && T - turns.Peek() > WHILE) turns.Dequeue(); return turns.Count >= 3; } }
        void Sweeps(Finger f)
        {
            float x = f.pos.x; if (f.down || turnTo == 0) { if (f.down) { turnX = x; turnTo = 0; } if (Mathf.Abs(x - turnX) > SWEEP) { turnTo = Mathf.Sign(x - turnX); turnX = x; } return; }
            if ((x - turnX) * turnTo > 0) turnX = x; else if ((turnX - x) * turnTo > SWEEP) { turnTo = -turnTo; turnX = x; turns.Enqueue(T); }
        }
        void Judge(float dt, bool held)
        {
            bool sweeping = Sweeping; float now = 0, all = 0; for (int i = 0; i < N; i++) { float e = Mathf.Abs(r[i] - want[i]); onLine[i] = e < TOL ? onLine[i] + dt : 0; if (e < TOL && (!held || !sweeping || onLine[i] >= DWELL)) fits[i] = true; now += Mathf.Max(0, e - TOL * .4f); all += Mathf.Max(0, Mathf.Abs(first[i] - want[i]) - TOL * .4f); }
            float eh = Mathf.Abs(h - wantH); if (eh < TOL) tall = true; now += Mathf.Max(0, eh - TOL * .4f) * N * .35f; all += Mathf.Max(0, Mathf.Abs(firstH - wantH) - TOL * .4f) * N * .35f; fit = Mathf.Clamp01(1 - now / Mathf.Max(.5f, all));
        }

        protected override void Begin()
        {
            level = streak = made = snug = 0; time = CANDLE; ended = false; why = ""; words = "DRAG OUT TO WIDEN"; touching = false; kind = 0; turns.Clear(); turnTo = turnX = 0; botT = 0; bot = default; foreach (var d in shelf) spare.Push(d.m); shelf.Clear(); endT = 0; warned = 0; spin = touchU = side = wetness = botU = glad = 0; spinV = 1; inside = rung = botDown = false; going = botTo = botWas = default; botJob = 0; botSide = 1; if (preview) level = 1; NewPot(); SetCamera(1);
        }

        protected override void Step(float dt)
        {
            if (ended) { endT += dt; if (preview && endT > 1.5f) { Restart(true); return; } Sounds(dt, 0); SetCamera(dt); return; }
            Finger f = finger; if (Bot) f = BotFinger(dt);
            Sounds(dt, showT > 0 ? 0 : wetness);
            if (showT > 0) { showT += dt; if (showT > SHOW) { Store(); NewPot(); } }
            else
            {
                potT += dt; Shape(f, dt); Judge(dt, f.held); int m = 0; foreach (var b in fits) if (b) m++; if (tall) m += 8; int st = m * 6 / (N + 8); if (st > matched) { matched = st; Snd.Play((int)Sfx.Match, .5f, Snd.Step5(st - 1)); }
                if (fit >= .92f) Finish(); else if (potT > MOST) Finish();
            }
            shown = Mathf.Lerp(shown, fit, Ease.K(9, dt));
            still = f.held && (f.delta.sqrMagnitude > .01f || touching && f.heldTime < .5f) || showT > 0 ? 0 : still + dt;
            if (!preview) { time -= dt * (still > 4 ? 2 : 1); if (showT > 0) time = Mathf.Max(time, .01f); if (showT <= 0 && time < 5 && Mathf.CeilToInt(time) != warned) { warned = Mathf.CeilToInt(time); Snd.Play((int)Sfx.Warn, .5f, 1 + .08f * (5 - time)); } if (time <= 0) Close(); }
            SetCamera(dt);
        }
        int warned; float endT;

        /// <summary>One finger on the clay: sideways makes it wider or narrower at the finger's height, up and down taller or lower.</summary>
        void Shape(Finger f, float dt)
        {
            wobble = Mathf.Max(0, wobble - dt); float moved = 0;
            if (!f.held) { touching = false; for (int i = 0; i < N; i++) bulge[i] *= Mathf.Exp(-9 * dt); wetness = Mathf.MoveTowards(wetness, 0, dt * 5); Settle(dt); return; }
            Sweeps(f); var p = OnClay(f.pos); if (f.down || !touching) { touching = true; side = p.x >= 0 ? 1 : -1; going = Vector2.zero; Snd.Play((int)Sfx.Touch, .4f, rng.R(.9f, 1.1f)); }
            touchU = Mathf.Clamp01(p.y / Mathf.Max(.5f, h));
            var d = f.delta * PX; float pxs = f.delta.magnitude / Mathf.Max(dt, .004f); going = Vector2.Lerp(going, d, d.sqrMagnitude < 1e-8f ? 0 : .45f); float share = going.sqrMagnitude < 1e-10f ? 0 : Ease.S(Mathf.InverseLerp(.5f, .82f, Mathf.Abs(going.y) / going.magnitude));
            // soft clay from the sixth pot on: a very quick pull only makes it wobble
            if (level >= 6 && pxs > 1500 && wobble <= 0 && !tallOnly) { wobble = .5f; Snd.Play((int)Sfx.Wobble, .5f); } float give = wobble > 0 ? .15f : 1;
            // clay is heavy: it follows the finger up to a certain speed
            float dx = Mathf.Clamp(d.x * side * 1.2f * give * (1 - share), -PULL * dt, PULL * dt), dy = Mathf.Clamp(d.y * 1.25f * give * share, -LIFT * dt, LIFT * dt);
            if (Mathf.Abs(dy) > 0 && !tall) { float to = Mathf.Clamp(h + dy, .7f, 3.9f); bool past = (h - wantH) * (to - wantH) < 0; if (past && pxs < 1100) to = wantH; moved += Mathf.Abs(to - h); h = to; }
            if (dx != 0)
            {
                float wide = Mathf.Lerp(.24f, .115f, Mathf.Clamp01((level - 1) / 5f)); // the first pots are shaped with a broad thumb
                for (int i = 0; i < N; i++)
                {
                    if (fits[i]) continue; float u = i / (N - 1f), k = (u - touchU) / wide; k = Mathf.Exp(-k * k * .5f); if (k < .01f) continue; float need = want[i] - r[i];
                    float to = Mathf.Clamp(r[i] + dx * k, .30f, 1.95f); if (need * (want[i] - to) < 0 && pxs < 1100) to = want[i]; moved += Mathf.Abs(to - r[i]) / N * 3; r[i] = to;
                }
                for (int pass = 0; pass < 1; pass++) for (int i = 1; i < N - 1; i++) if (!fits[i]) { float u = i / (N - 1f); if (Mathf.Abs(u - touchU) < wide * 2.5f) r[i] = Mathf.Lerp(r[i], (r[i - 1] + r[i + 1]) / 2, .22f); }
            }
            for (int i = 0; i < N; i++) { float k = (i / (N - 1f) - touchU) * h / .20f, ring = Mathf.Exp(-k * k * .5f) * -.035f + .03f * Mathf.Exp(-(Mathf.Abs(k) - 1.6f) * (Mathf.Abs(k) - 1.6f) * 1.5f); bulge[i] = Mathf.Lerp(bulge[i], ring, Ease.K(14, dt)); }
            wetness = Mathf.Lerp(wetness, Mathf.Clamp01(moved / Mathf.Max(dt, .004f) * .8f), Ease.K(12, dt)); if (moved > .004f) { hintT = 0; worked = true; } Settle(dt);
        }
        const bool tallOnly = false;
        /// <summary>Parts that fit slide onto the line and stay there.</summary>
        void Settle(float dt)
        {
            hintT += dt; if (!worked) return; float k = Ease.K(8, dt); for (int i = 0; i < N; i++) { if (!fits[i] && Mathf.Abs(r[i] - want[i]) < NEAR) r[i] = Mathf.MoveTowards(r[i], want[i], dt * .18f); if (fits[i]) r[i] = Mathf.Lerp(r[i], want[i], k); } if (tall) h = Mathf.Lerp(h, wantH, k); else if (Mathf.Abs(h - wantH) < NEAR * 1.4f) h = Mathf.MoveTowards(h, wantH, dt * .2f);
        }

        void Finish()
        {
            showT = .0001f; made++; good = fit >= .92f; half = !good && fit >= .75f; touching = false; int p = good ? 100 : Mathf.RoundToInt(fit * 100); float times = 1;
            if (good) { snug++; streak++; times = streak switch { 1 => 1, 2 => 1.5f, 3 => 2, _ => 2.5f }; for (int i = 0; i < N; i++) { fits[i] = true; } tall = true; } else streak = 0;
            int pay = Mathf.RoundToInt((p + (good ? 50 : 0)) * times); AddScore(pay); float more = Mathf.Max(0, 8 - .5f * (made - 1)) * (good ? 1 : half ? .5f : 0); if (!preview) time = Mathf.Min(CANDLE + 6, time + more); if (time > 5) warned = 99;
            Moved(pay, times);
        }
        /// <summary>The lines beside the clay are as high as the clay, so that the line next to the finger is the one that counts.</summary>
        float LineH => h;
        void Close() { if (ended) return; time = 0; ended = true; why = "candle"; trying = trying ?? why; touching = false; Snd.Play((int)Sfx.Out, .8f); Snd.Duck(.35f, .8f, .6f); EndRun(); Farewell(); }

        // ------------------------------------------------------------------ the camera stands still; the glass is measured where the clay turns
        static float PX = 5f / 412; const float HF = 31;
        /// <summary>Where a finger on the glass is on the plane through the middle of the pot.</summary>
        Vector2 OnClay(Vector2 px)
        {
            float asp = Mathf.Min(cam.aspect, .72f), tw = Mathf.Tan(HF * .5f * Mathf.Deg2Rad), th = tw / asp, x = (px.x / 206 - 1) * th * cam.aspect, y = px.y / Hud.H * 2 - 1; var d = Rig.rot * new Vector3(x, y * th, 1); float t = -Rig.pos.z / d.z; var p = Rig.pos + d * t; PX = 2 * th * cam.aspect * Mathf.Abs(Rig.pos.z) / 412; return new Vector2(p.x, p.y);
        }

        // ------------------------------------------------------------------ the demo player works where the clay is furthest from the outline
        Vector2 bot, botTo, botWas; float botT, botU; bool botDown; int botJob; float botSide = 1;
        /// <summary>Set by the harness: how long this player goes on after it is right (above zero) or stops before (below).</summary>
        public static float late;
        /// <summary>Set by the harness: this player sees the clay so many seconds late, as people do.</summary>
        public static float react; readonly Queue<float> seen = new();
        Finger BotFinger(float dt)
        {
            Finger f = default; if (showT > 0) { botDown = false; botT = clumsy <= 0 ? .25f : .5f; bot = Vector2.Lerp(bot, new Vector2(330, Hud.H * .3f), Ease.K(3, dt)); return f; }
            float speed = clumsy <= 0 ? 330 : clumsy < 1.5f ? 260 : 200;
            if (!botDown)
            {
                botT -= dt; if (botT > 0) return f; float worst = 0; int at = -1; for (int i = 1; i < N - 1; i++) { if (fits[i]) continue; float e = Mathf.Abs(r[i] - want[i]); if (e > worst) { worst = e; at = i; } } float eh = tall ? 0 : Mathf.Abs(h - wantH);
                if (at < 0 && tall) return f; botJob = eh > worst * .8f ? 1 : 0; if (botJob == 0) { int a = at, b = at, s = (int)Mathf.Sign(want[at] - r[at]); while (a > 0 && !fits[a - 1] && (want[a - 1] - r[a - 1]) * s > worst * .5f) a--; while (b < N - 1 && !fits[b + 1] && (want[b + 1] - r[b + 1]) * s > worst * .5f) b++; botU = (a + b) * .5f / (N - 1); } else botU = .8f;
                if (clumsy > 0) botU = Mathf.Clamp01(botU + rng.G() * .09f * clumsy); var c = ToGlass(new Vector2(botSide * (Along(r, botU) + .1f), botU * h)); if (botJob == 0 && Nearby(botU) > 0) c.x = Mathf.Max(212, Mathf.Min(c.x, 395 - Nearby(botU) / PX)); bot = c; botDown = true; f.down = true; botT = 0; seen.Clear();
            }
            // pull towards the line, slower when near it
            botT += dt; float need = botJob == 1 ? wantH - h : Nearby(botU); if (react > 0) { seen.Enqueue(need); while (seen.Count > react / dt + 1) seen.Dequeue(); need = botT < .03f ? need : seen.Peek(); } Vector2 dir = botJob == 1 ? new Vector2(0, Mathf.Sign(need)) : new Vector2(botSide * Mathf.Sign(need), 0); float near = Mathf.Clamp(Mathf.Abs(need) / .5f, .35f, 1); bool right = botJob == 1 ? tall : fits[Mathf.Clamp(Mathf.RoundToInt(botU * (N - 1)), 0, N - 1)]; if (clumsy > 0) { dir = (dir + new Vector2(rng.G(), rng.G()) * .25f * clumsy).normalized; near = Mathf.Max(near, .6f); }
            if (late < 0 && Mathf.Abs(need) < -late || right && botT > .1f + Mathf.Max(0, late) || botT > 1.6f || bot.x < 12 || bot.x > 400) { botDown = false; botT = clumsy <= 0 ? .22f : rng.R(.25f, .6f) * clumsy; return f; }
            if (Bot && slips > 0 && rng.Chance(slips * dt)) { botDown = false; botT = .4f; return f; }
            var d = dir * (speed * near * dt); bot += d; f.held = true; f.pos = bot; f.delta = d; f.heldTime = botT; return f;
        }
        float Nearby(float u) { int i = Mathf.Clamp(Mathf.RoundToInt(u * (N - 1)), 0, N - 1); return want[i] - r[i]; }
        Vector2 ToGlass(Vector2 p) { var v = cam.WorldToViewportPoint(new Vector3(p.x, p.y, 0)); return new Vector2(v.x * 412, v.y * Hud.H); }

#if UNITY_EDITOR
        Vector2 hp; bool hd; Rng hr; readonly float[] sw = new float[6];
        public override bool Plays(string who, int run, float t)
        {
            late = who == "late" ? .35f : who == "early" ? -.22f : 0; if (who != "repeat" && who != "rest" && who != "sway") return false;
            if (t < 0) { hd = false; hr = new Rng(run + 5); return true; }
            if (who == "rest") { trying = "rests the finger"; if (t < 1 / 60f) Send(Bridge.Ev.Down, 300, 380); return true; }
            if (who == "sway")
            {
                // any blind cycle of this kind: pulls up, then sways while sliding down
                if (t < 1 / 60f) { sw[0] = hr.R(.5f, 1.3f); sw[1] = hr.R(2, 7); sw[2] = hr.R(.3f, 2.5f); sw[3] = hr.R(35, 105); sw[4] = Hud.H * hr.R(.24f, .38f); sw[5] = hr.R(160, 260); Send(Bridge.Ev.Down, 300, sw[4]); }
                float q = Mathf.Repeat(t, sw[0] + sw[1]), n = q - sw[0]; trying = sw[2] < .6f ? "sways slower than .6 a second" : sw[2] < 1.2f ? "sways .6 to 1.2 a second" : "sways faster"; Send(Bridge.Ev.Move, 300 + (n < 0 ? 0 : sw[3] * Mathf.Sin(n * sw[2] * 6.2832f)), sw[4] + sw[5] * (n < 0 ? q / sw[0] : 1 - n / sw[1])); return true;
            }
            string[] name = { "pulls up, then sways wide and slow while sliding down", "the same, swaying a little faster", "pulls up, then shakes while sliding down", "the same, shaking slower", "drags out in the middle for ever", "drags in at the top", "drags up", "scrubs in and out, middle", "strokes up along the wall going out", "strokes down going in", "zigzag slow", "out low, in high" }; int k = run % 12; trying = name[k];
            if (k < 2) { float c = Mathf.Repeat(t, 6), wide = 60 + 7.5f * (run / 12 % 5), y0 = Hud.H * .32f; if (!hd) { hd = true; Send(Bridge.Ev.Down, 300, y0); } Send(Bridge.Ev.Move, 300 + (c < 1 ? 0 : wide * Mathf.Sin((c - 1) * (k == 0 ? .8f : 1) * 6.2832f)), y0 + (c < 1 ? c * 220 : 220 - (c - 1) * 44)); return true; }
            k -= 2; if (k < 2) { float c = Mathf.Repeat(t, 3), hz = k == 0 ? 4 : 2.5f, wide = 30 + 6 * (run / 10 % 5), y0 = Hud.H * .36f; if (!hd) { hd = true; Send(Bridge.Ev.Down, 300, y0); } Send(Bridge.Ev.Move, 300 + (c < 1 ? 0 : wide * Mathf.Sin((c - 1) * hz * 6.2832f)), y0 + (c < 1 ? c * 200 : 200 - (c - 1) * 100)); return true; } k -= 2; float per = .5f + .1f * (run / 10 % 5), u = Mathf.Repeat(t, per) / per; int beat = (int)(t / per); bool down = u < .82f; float cy = Hud.H * .42f; Vector2 a, b;
            switch (k) { case 0: a = new Vector2(270, cy); b = new Vector2(345, cy); break; case 1: a = new Vector2(330, cy + 80); b = new Vector2(250, cy + 80); break; case 2: a = new Vector2(300, cy); b = new Vector2(300, cy + 110); break; case 3: a = new Vector2(260, cy); b = new Vector2(beat % 2 == 0 ? 340 : 190, cy); break; case 4: a = new Vector2(270, cy - 90); b = new Vector2(330, cy + 100); break; case 5: a = new Vector2(330, cy + 100); b = new Vector2(270, cy - 90); break; case 6: a = new Vector2(260, cy - 90 + 45 * (beat % 5)); b = a + new Vector2(beat % 2 == 0 ? 70 : -60, 0); break; default: a = new Vector2(beat % 2 == 0 ? 270 : 330, cy + (beat % 2 == 0 ? -70 : 80)); b = a + new Vector2(beat % 2 == 0 ? 70 : -80, 0); break; }
            var p = Vector2.Lerp(a, b, Mathf.Clamp01(u / .8f)); if (down != hd) { hd = down; Send(down ? Bridge.Ev.Down : Bridge.Ev.Up, down ? a.x : hp.x, down ? a.y : hp.y); } if (down) Send(Bridge.Ev.Move, p.x, p.y); hp = p; return true;
        }
#endif
    }
}
