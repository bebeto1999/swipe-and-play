using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A fruit turns on a fork while the peeler travels down it by itself. Hold and the skin comes off as one long curly ribbon; lift the blade
    /// over leaves, knots and a sleeping caterpillar, but not for long: the thread that holds the ribbon gets thinner and snaps.
    /// </summary>
    public sealed partial class ZestyLoop : Game
    {
        enum Sfx { Lift = 1, Good, Gold, Snap, Bump, Clean, Land, Out, Warn, Cheer }
        const int PEEL = 20;
        const float TURNS = 4, BLADE = .125f, KIND = .09f; const int FRUITS = 10, SLICES = 3;

        // what is on the skin, measured in turns along the spiral
        struct Bump { public float a, b; public int kind; public bool passed, hit, gold, paid; }
        readonly List<Bump> bumps = new(); readonly byte[] peeled = new byte[CELLS * 4]; const int CELLS = 256; Texture2D row; bool rowDirty;
        int fruit, level, slices, snaps, mult, longest; float at, spin, lifted, length, whole, cm; bool on, attached, clean, ended; float change, idle, bounce, time; string why = ""; public string how => why;

        /// <summary>A hold of many seconds: in swipe mode the feed would take a thumb that drifts a little.</summary>
        protected override bool DragMode => true;
        public override string Hand => "hold";
        /// <summary>The touch after a pause may come over a bump, where the blade was rightly up: it stays up until the bump is past.</summary>
        protected override void TouchedBack() => gentle = true;
        bool gentle;
        protected override float OverDelay => 2.0f;
        float Thread => Mathf.Lerp(.72f, .46f, fruit / 9f);

        // ------------------------------------------------------------------ the fruits
        struct Kind { public string name, skin, skin2, flesh; public float h; public float[] r; public int look; }
        static readonly Kind[] KINDS =
        {
            new() { name = "ORANGE", skin = "#ff8a12", skin2 = "#ffb03a", flesh = "#ffd27a", h = 2.3f, r = new[] { 1.16f, 1.16f, 1.16f }, look = 0 },
            new() { name = "LIME", skin = "#58b51c", skin2 = "#a6e03a", flesh = "#e6f7a4", h = 2.3f, r = new[] { 1.02f, 1.07f, 1.02f }, look = 0 },
            new() { name = "APPLE", skin = "#d8203a", skin2 = "#ff8a4a", flesh = "#fff2c8", h = 2.15f, r = new[] { 1.22f, 1.26f, 1.02f }, look = 1 },
            new() { name = "PLUM", skin = "#6a2aa8", skin2 = "#b05ae0", flesh = "#ffc45a", h = 2.4f, r = new[] { 1.06f, 1.12f, 1.04f }, look = 2 },
            new() { name = "PEAR", skin = "#a8c832", skin2 = "#e8e05a", flesh = "#fffbe0", h = 2.7f, r = new[] { .64f, .60f, .72f, 1.10f, 1.26f, 1.20f }, look = 0 },
            new() { name = "GRAPEFRUIT", skin = "#ff6a5a", skin2 = "#ffb45a", flesh = "#ff9a90", h = 2.4f, r = new[] { 1.24f, 1.27f, 1.24f }, look = 0 },
            new() { name = "MANGO", skin = "#ff5a3c", skin2 = "#ffc02a", flesh = "#ffb52a", h = 2.6f, r = new[] { 1.14f, 1.18f, .98f }, look = 3 },
            new() { name = "AUBERGINE", skin = "#3a1a66", skin2 = "#7a3aa8", flesh = "#f4f0c8", h = 2.8f, r = new[] { .78f, .68f, .84f, 1.08f, 1.18f, 1.12f }, look = 2 },
            new() { name = "DRAGON FRUIT", skin = "#ff2a8a", skin2 = "#a0e03a", flesh = "#fff4fa", h = 2.6f, r = new[] { 1.08f, 1.16f, 1.08f }, look = 4 },
            new() { name = "PUMPKIN", skin = "#f07a14", skin2 = "#ffb84a", flesh = "#ffcf5a", h = 2.1f, r = new[] { 1.40f, 1.42f, 1.38f }, look = 5 },
        };
        Kind Now => KINDS[Mathf.Min(fruit, FRUITS - 1)];
        /// <summary>The fruit's outline: a round shape, wider or narrower as the numbers say.</summary>
        static float Along(float[] p, float u) { u = Mathf.Clamp01(u); float f = Mathf.Clamp01(u) * (p.Length - 1); int i = Mathf.Min((int)f, p.Length - 2); f -= i; float a = p[Mathf.Max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Mathf.Min(p.Length - 1, i + 2)], w = Mathf.Abs(2 * u - 1), round = Mathf.Sqrt(Mathf.Max(0, 1 - Mathf.Pow(Mathf.Min(1, w), 2.3f))); return Mathf.Max(.02f, round * (b + .5f * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))))); }
        /// <summary>How far down the fruit the spiral is after s turns (0 the top, 1 the bottom).</summary>
        static float Down(float s) => .10f + .80f * s / TURNS;

        void NewFruit()
        {
            level = fruit; at = 0; clean = true; for (int i = 0; i < peeled.Length; i++) peeled[i] = 0; bumps.Clear(); spin = Mathf.Lerp(.45f, .60f, fruit / 7f); Lay(); foreach (var b in bumps) if (b.gold) Paint(b.b, b.b + .32f, 1); rowDirty = true; Dressed();
        }
        /// <summary>Lays the bumps: always room to press between two, always time to see the next.</summary>
        void Lay()
        {
            void Put(float s, float len, bool gold = false) { if (s + len > TURNS - .25f) return; bumps.Add(new Bump { a = s, b = s + len, kind = len > .13f ? 0 : rng.I(3), gold = gold }); }
            float w = spin; if (fruit == 0) { if (preview) { Put(1.1f, .13f, true); Put(2.6f, .13f); } return; }
            if (fruit == 1) { Put(1.0f, .15f); Put(2.5f, .15f, true); return; }
            int many = fruit switch { 2 => 4, 3 => 4, 4 => 5, 5 => 5, 6 => 6, 7 => 6, _ => 7 }; float room = (TURNS - .95f) / many; for (int i = 0; i < many; i++)
            {
                float s = .55f + room * (i + rng.R(.02f, .30f)), len = rng.R(.20f, .25f) * w; bool twin = fruit >= 5 && i % 2 == 1 && room > .56f; if (twin) { len = .17f * w; Put(s, len); Put(s + len + .36f * w, len, rng.Chance(.5f)); } else Put(s, len, rng.Chance(.45f));
            }
        }
        void Paint(float a, float b, int channel) { int i0 = Mathf.Clamp(Mathf.FloorToInt(a / TURNS * CELLS), 0, CELLS), i1 = Mathf.Clamp(Mathf.CeilToInt(b / TURNS * CELLS), 0, CELLS); for (int i = i0; i < i1; i++) peeled[i * 4 + channel] = 255; rowDirty = true; }

        protected override void Begin()
        {
            fruit = 0; slices = SLICES; snaps = 0; mult = 1; longest = 0; at = lifted = length = whole = cm = change = idle = bounce = time = endT = 0; on = attached = ended = gentle = false; why = ""; botOn = false; botT = 0; Dress(); NewFruit(); SetCamera(1);
        }

        protected override void Step(float dt)
        {
            time += dt; Ribbon(dt); if (ended) { if (endT < .3f && endT + dt >= .3f) Hud.Clear(); endT += dt; if (preview && endT > 1.4f) { Restart(true); return; } SetCamera(dt); return; }
            bool hold = Bot ? BotHold(dt) : finger.held; if (Bot && slips > 0) { if (slipT <= 0 && rng.Chance(slips * .6f * dt)) slipT = .12f; if ((slipT -= dt) > 0) hold = false; } bounce = hold ? Mathf.Max(0, bounce - dt) : 0;
            if (change > 0) { change -= dt; on = hold; if (change <= CHANGE * .5f && fruit != level) { NewFruit(); Snd.Play((int)Sfx.Land, .6f); } if (change <= 0) lifted = 0; Pulling(0, dt); SetCamera(dt); return; }
            if (gentle) { gentle = hold && Bumpy; if (gentle) hold = false; } bool was = on; on = hold && bounce <= 0; float move = spin * dt, from = at; if (!attached && !on && at < .02f && time < 1.5f) move = 0; at += move; if (attached) idle = 0; else idle += dt;
            // the blade over a bump: with a little kindness at both ends
            for (int i = 0; i < bumps.Count; i++)
            {
                var b = bumps[i]; if (b.passed) { if (b.gold && !b.paid && !b.hit && at < b.b + .15f * spin + .02f && on && attached) { b.paid = true; bumps[i] = b; int pay = 15 * mult; AddScore(pay); Golden(pay); } continue; }
                float k = Mathf.Min(KIND * spin, (b.b - b.a) * .35f); if (at > b.b) { b.passed = true; bumps[i] = b; if (!b.hit) Cleared(b); continue; } if (on && at > b.a + k && at < b.b - k) { b.hit = b.passed = true; bumps[i] = b; Knock(b); on = false; bounce = BOUNCE; break; }
            }
            if (on) { if (!attached) { attached = true; length = 0; Began(); } Paint(from, at, 0); float r = Along(Now.r, Down(at)), add = move * 6.283f * r * 1f; length += add; whole += add; int before = (int)cm; cm += add * 3.9f; if ((int)cm > before) AddScore(((int)cm - before) * mult); longest = Mathf.Max(longest, Mathf.RoundToInt(length * 3.9f)); lifted = 0; Pulling(add, dt); }
            else { if (was && attached) Snd.Play((int)Sfx.Lift, .4f); if (attached) { if (lifted < Thread * .5f && lifted + dt >= Thread * .5f) Snd.Play((int)Sfx.Warn, .4f); lifted += dt; if (lifted > Thread) Snap("thread"); } else if (idle > 2.4f) { idle = 0; Snap("waiting"); } Pulling(0, dt); }
            if (!ended && at >= TURNS - .02f) Done(); SetCamera(dt);
        }
        bool Bumpy { get { foreach (var b in bumps) if (!b.passed && at > b.a - .25f * spin && at <= b.b) return true; return false; } }
        /// <summary>After a bump the blade stays off so long, or until the finger has been lifted: one mistake costs one slice.</summary>
        const float CHANGE = .72f, BOUNCE = .80f; float slipT, endT;

        void Knock(Bump b) { Rig.Shake(.28f); Snd.Play((int)Sfx.Bump, .7f); Snap("bump"); }
        void Snap(string what)
        {
            clean = false; mult = 1; snaps++; bool had = attached; attached = false; lifted = 0; idle = 0; if (snaps > 1) slices--; Snapped(what, had); if (slices <= 0) Finish(what);
        }
        void Finish(string what) { if (ended) return; ended = true; why = what; trying = trying ?? what; Snd.Play((int)Sfx.Out, .8f); Snd.Duck(.35f, .85f, .5f); EndRun(); }
        void Done()
        {
            if (clean) { mult = Mathf.Min(5, mult + 1); AddScore(20 * mult); } Cleaned(clean); fruit++; if (fruit >= FRUITS || preview && fruit >= 4) { fruit = level; Finish("all"); return; } change = CHANGE;
        }

        // ------------------------------------------------------------------ the demo player
        bool botOn; float botT;
        /// <summary>Set by the harness: this player lifts and presses so many seconds late (or early).</summary>
        public static float late;
        bool BotHold(float dt)
        {
            botT -= dt; if (botT > 0) return botOn; float err = clumsy <= 0 ? .02f : rng.R(-.05f, .11f) * clumsy, a = at - late * spin; bool want = true; foreach (var b in bumps) { if (a > b.b + (.02f + Mathf.Max(0, err)) * spin) continue; if (a > b.a - (.07f - err) * spin) want = false; break; } if (want != botOn) { botOn = want; botT = clumsy <= 0 ? 0 : .06f * clumsy; } return botOn;
        }
#if UNITY_EDITOR
        bool hd;
        public override bool Plays(string who, int run, float t)
        {
            late = who == "late" ? .16f : who == "early" ? -.16f : 0; if (who != "repeat" && who != "rest") return false; if (t < 0) { hd = false; return true; }
            if (who == "rest") { trying = "holds for ever"; if (t < 1 / 60f) Send(Bridge.Ev.Down, 200, 300); return true; }
            float[] on = { .3f, .5f, .8f, 1.2f, .2f, .15f, .6f, 1.6f }, off = { .3f, .3f, .3f, .3f, .3f, .45f, .5f, .4f }; int k = run % 8; trying = $"holds {on[k]} s, lets go {off[k]} s"; bool want = Mathf.Repeat(t + run / 8 * .11f, on[k] + off[k]) < on[k]; if (want != hd) { hd = want; Send(want ? Bridge.Ev.Down : Bridge.Ev.Up, 200, 300); } return true;
        }
#endif
    }
}
