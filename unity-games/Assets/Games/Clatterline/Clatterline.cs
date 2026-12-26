using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Dominoes stand up behind a glowing pen while a wave of falling ones chases it. Further up the glass is safer, close to the wave pays
    /// three times as much. Bells, cup towers and other toys go off when the wave reaches them; books and mugs stop the pen.
    /// </summary>
    public sealed partial class Clatterline : Game
    {
        enum Sfx { Click = 1, Bell, Cups, Jack, Ball, Gold, Bump, Phew, Last, Shuffle, Final }
        const float GAP = .5f, HALF = 3.5f, FAST = 28, END = 100; const int MOST = 25;
        struct Domino { public Vector3 p; public float yaw, born, fell; public int hue; }
        sealed class Toy { public int kind; public float x, z, t = -1; public bool gold; public int at = -1; public bool missed; }
        sealed class Block { public float x, z, hx, hz, hit = -9; public int kind, look; }

        readonly List<Domino> line = new(); readonly List<Toy> toys = new(); readonly List<Block> blocks = new(); int gone; // dominoes no longer kept, so numbers stay the same
        float wave, rate, heading, aimX, aimZ, laidT, wait, genZ, genT, camZ, camX, clock, stopped, halt; Vector3 pen; bool drawing, forgiven, going, finale, ended, blocked; int level, hits, climb, mult, shownMult; float multT; string why = ""; public string how => why; float bumpT;

        protected override float OverDelay => 1.7f;

        int Count => gone + line.Count;
        /// <summary>Standing dominoes between the wave and the pen.</summary>
        public float Ahead => Count - 1 - wave;
        Domino Dom(int i) => line[Mathf.Clamp(i - gone, 0, line.Count - 1)];
        Vector3 WaveAt { get { int i = Mathf.FloorToInt(wave); return Vector3.Lerp(Dom(i).p, Dom(i + 1).p, wave - i); } }
        /// <summary>Dominoes a second: 6 at first, half more every ten seconds, one more every ten after a minute.</summary>
        static float Rate(float t) => 6 + .05f * Mathf.Min(t, 60) + .10f * Mathf.Max(0, t - 60);

        protected override void Begin()
        {
            had = false; lostT = -9; line.Clear(); toys.Clear(); blocks.Clear(); gone = 0; bumps = 0; hitting = null; wave = 0; rate = 6; heading = 0; aimX = 0; aimZ = 0; laidT = wait = clock = stopped = halt = 0; pen = new Vector3(0, 0, -4); drawing = forgiven = going = finale = ended = blocked = false; level = hits = climb = 0; mult = shownMult = 2; multT = bumpT = -9; endT = finaleT = slideZ = slipT = 0; slideD = 0; spiral = default; why = ""; seen = 0; botX = 0; botT = 0; dragged = 0; hue = rng.F();
            for (int i = 0; i < 10; i++) Lay(0, -99); genZ = pen.z + 4.5f; genT = 0; camZ = line[0].p.z; camX = 0; if (preview) { clock = 34; genT = 34; going = true; } else if (from > 0) { clock = genT = from; going = true; } Rows(); SetCamera(1);
        }
        /// <summary>Set by the harness: seconds into the run at which to begin, to look at the end without playing up to it.</summary>
        public static float from;
        float hue; int seen; float dragged;

        // ------------------------------------------------------------------ the table ahead
        void Rows()
        {
            while (genZ < pen.z + 26 && !finale)
            {
                float t = genT, v = Rate(t) * GAP; bool easy = t < 10; float side = rng.Chance(.5f) ? 1 : -1; float dz = v * rng.R(1.35f, 1.8f) * (t > 75 ? .88f : 1);
                if (easy) Aim(rng.R(-.4f, .4f) + (toys.Count == 0 ? 0 : side * rng.R(.6f, 1.6f)), genZ, false);
                else if (t < 20) Aim(side * rng.R(1.2f, 2.7f), genZ, false);
                else
                {
                    float q = rng.F(); if (t > 60 && q < .34f) // a golden one tucked against a block, with the easy way round on the other side
                    { float x = side * rng.R(.2f, 1.0f); Put(x, genZ, 1.35f, .5f, 0); Aim(x + side * 2.05f, genZ, true); Aim(x - side * 2.4f, genZ + .3f, false); }
                    else if (t > 40 && q < .62f) // a lane between two blocks
                    { float x = rng.R(-1.5f, 1.5f), w = Mathf.Lerp(1.15f, .85f, (t - 40) / 50); float a = -HALF - .3f, b = x - w, c = x + w, d = HALF + .3f; Put((a + b) / 2, genZ, (b - a) / 2, .5f, 0); Put((c + d) / 2, genZ, (d - c) / 2, .5f, 0); Aim(x, genZ + rng.R(0, .5f), t > 60 && rng.Chance(.4f)); }
                    else if (q < .82f) { float x = side * rng.R(0, 1.2f); Put(x, genZ, rng.R(1.0f, 1.7f), .5f, 0); Aim(x - side * (2.3f + rng.R(0, .4f)), genZ + rng.R(-.2f, 1), false); }
                    else { for (int i = -1; i <= 1; i++) Put(i * 2.6f + side * .4f, genZ + (i == 0 ? .7f : 0), .58f, .58f, 1); Aim(side * .4f + (rng.Chance(.5f) ? 1.3f : -1.3f), genZ + 2.1f, t > 60 && rng.Chance(.3f)); }
                }
                genZ += Mathf.Max(4.2f, dz); genT += Mathf.Max(4.2f, dz) / v;
            }
        }
        void Aim(float x, float z, bool gold) => toys.Add(new Toy { kind = rng.I(4), x = Mathf.Clamp(x, -HALF + .4f, HALF - .4f), z = z, gold = gold });
        void Put(float x, float z, float hx, float hz, int kind) { if (hx > .25f) blocks.Add(new Block { x = x, z = z, hx = hx, hz = hz, kind = kind, look = rng.I(6) }); }
        bool Free(Vector3 p) { if (Mathf.Abs(p.x) > HALF + .02f) return false; foreach (var b in blocks) if (Mathf.Abs(p.x - b.x) < b.hx + .24f && Mathf.Abs(p.z - b.z) < b.hz + .24f) { hitting = b; return false; } hitting = null; return true; }
        Block hitting; int bumps;

        // ------------------------------------------------------------------ the pen
        void Lay(float yaw, float born)
        {
            pen += new Vector3(Mathf.Sin(yaw), 0, Mathf.Cos(yaw)) * GAP; line.Add(new Domino { p = pen, yaw = yaw, born = born, fell = -1, hue = Count }); int i = Count - 1;
            foreach (var t in toys) if (t.at < 0 && !t.missed) { float dx = t.x - pen.x, dz = t.z - pen.z; if (dx * dx + dz * dz < .85f * .85f) { t.at = i; Snd.Play((int)Sfx.Shuffle, .4f, 1.5f); Fx.Ring(new Vector3(t.x, .1f, t.z), t.gold ? Gold : Color.white, .3f, 1.2f, .35f); } else if (dz < -.95f) t.missed = true; }
        }
        /// <summary>One more domino towards the finger, if there is room: the line only runs forwards and turns in a small circle, so no domino stands on another.</summary>
        bool Extend()
        {
            if (Ahead >= MOST) return false; float dx = aimX - pen.x, dz = aimZ - pen.z; if (dz < GAP * .5f && Mathf.Abs(dx) < GAP || dz < -GAP) return false; float want = Mathf.Clamp(Mathf.Atan2(dx, Mathf.Max(.05f, dz)) * Mathf.Rad2Deg, -74, 74), h = Mathf.MoveTowards(heading, want, 30); blocked = false;
            Vector3 Next(float a) => pen + Quaternion.Euler(0, a, 0) * Vector3.forward * GAP;
            if (!Free(Next(h))) { Bump(); bool ok = false; float d = Mathf.Sign(dx); if (Mathf.Abs(dx) > .3f) for (float a = 40; a <= 91 && !ok; a += 10) if (Free(Next(d * a))) { h = d * a; ok = true; } if (ok) { if (slideD != 0 && d != slideD && pen.z < slideZ + GAP) TurnBack(d); slideD = d; slideZ = pen.z; } if (!ok) { h = want; if (!Free(Next(h))) { blocked = true; return false; } } }
            heading = h; Lay(h * Mathf.Deg2Rad, T); return true;
        }

        /// <summary>To run back along the same block costs as much as running into it: one wrong turn is forgiven, shaking to and fro is not.</summary>
        void TurnBack(float d) { pen.x += d * GAP * .5f; Faster(); }
        float slideD, slideZ;
        /// <summary>Every block that is run into makes the wave faster for the rest of the run: swaying about without looking does not last.</summary>
        void Bump()
        {
            var b = hitting; if (b == null || b.hit > 0) return; b.hit = Mathf.Max(.01f, T); Faster();
        }
        void Faster()
        {
            bool told = T - bumpT < .7f; bumps++; if (told) return; bumpT = T; Snd.Play((int)Sfx.Bump, .8f, 1, .1f); Rig.Shake(.25f); Hud.PopHud("BUMP! WAVE FASTER", 206, Under(.26f), 24, Gfx.Hex("#ff5f70"), Color.white, 1.1f);
        }

        protected override void Step(float dt)
        {
            if (ended) { After(dt); SetCamera(Ease.K(4, dt)); return; }
            // the wave waits for the first touch, but not for ever
            if (!going) { wait += dt; if (finger.held && dragged > 3 || Bot && wait > .3f || wait > 7) { going = true; } }
            if (going) clock += dt; if (clock >= END && !finale) Spiral(); level = (int)(clock / 10); rate = Rate(clock) + .7f * bumps; if (!finale) { Thumb(dt); Rows(); } laidT += dt;
            bool was = blocked; if (drawing && !finale) { int n = 0; while (laidT > 1 / FAST && n < 4) { laidT -= 1 / FAST; if (!Extend()) { /* try again on the very next frame, also on a slow phone */ laidT = 1 / FAST; break; } n++; if (n == 1) Snd.Play((int)Sfx.Shuffle, .22f, 1 + .2f * rng.F(), .07f); } } else laidT = Mathf.Min(laidT, 1 / FAST);
            if (going) Run(dt); if (!ended) { float g = Ahead; mult = finale ? 3 : g < 8 ? 3 : g <= 16 ? 2 : 1; if (mult != shownMult) { shownMult = mult; multT = T; } } Tidy(); SetCamera(Ease.K(6, dt));
        }
        void Thumb(float dt)
        {
            float wz = WaveAt.z; if (Bot) { BotStep(dt); return; } if (finger.down) { off = new Vector2(pen.x, pen.z - wz + .1f); } if (finger.held) { float k = PerPixel(); off += finger.delta * k * new Vector2(1.2f, 1.45f); dragged += finger.delta.magnitude; off.x = Mathf.Clamp(off.x, -HALF, HALF); off.y = Mathf.Clamp(off.y, .6f, MOST * GAP); aimX = off.x; aimZ = wz + off.y; drawing = true; had = true; } else { drawing = false; if (had && !finger.up && T > lostT + 5) { lostT = T; halt = .8f; } had = false; }
        }
        /// <summary>A touch the phone took away, not the player: the wave holds its breath for a moment.</summary>
        bool had; float lostT = -9; Vector2 off;

        void Run(float dt)
        {
            if (halt > 0) { halt -= dt; return; } int from = Mathf.FloorToInt(wave); wave += (finale ? Mathf.Lerp(rate, 20, Mathf.Clamp01((T - finaleT) / 3)) : rate) * dt; int to = Mathf.FloorToInt(wave);
            for (int i = from + 1; i <= to && i < Count; i++) Fall(i); if (wave < Count - 1) return; wave = Count - 1;
            if (finale) { Finish("finale"); return; }
            if (clock < 10 && !forgiven && !preview) { forgiven = true; halt = 2.0f; wave = Count - 1.6f; Snd.Play((int)Sfx.Phew, .8f); Hud.PopHud("ONE MORE CHANCE!", 206, Under(.30f), 28, Color.white, Ink, 1.6f); return; } Finish("caught");
        }
        void Fall(int i)
        {
            int k = i - gone; if (k < 0 || k >= line.Count) return; var d = line[k]; if (d.fell >= 0) return; d.fell = T; line[k] = d; AddScore(mult); climb++; Snd.Play((int)Sfx.Click, .5f, Mathf.Pow(2, SCALE[climb % 15] / 12f), .02f); foreach (var t in toys) if (t.at == i && t.t < 0) Off(t);
        }
        static readonly int[] SCALE = { 0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24 };
        void Off(Toy t)
        {
            t.t = T; hits++; climb = 0; int p = (t.gold ? 75 : 25) * mult; AddScore(p); var at = new Vector3(t.x, .8f, t.z); Snd.Play(t.gold ? (int)Sfx.Gold : (int)Sfx.Bell + t.kind, .8f, 1); Hud.PopWorld("+" + p, at + Vector3.up * .8f, t.gold ? .75f : .55f, t.gold || mult == 3 ? Gold : Color.white, Ink); Rig.Shake(.18f);
            for (int i = 0; i < (t.gold ? 34 : 18); i++) Fx.Add(new Fx.P { pos = at, vel = new Vector3(Random.Range(-3f, 3f), Random.Range(2f, 6f), Random.Range(-3f, 3f)), grav = 8, drag = 1, life = Random.Range(.7f, 1.4f), s0 = .13f, s1 = .10f, rot = Random.value * 6, spin = Random.Range(-8f, 8f), col = t.gold ? Color.Lerp(Gold, Color.white, Random.value * .5f) : Rainbow(Random.value), kind = 6, floor = .04f }); Fx.Glow(at, t.gold ? Gold : Color.white, 1.2f, .35f);
        }
        void Finish(string how)
        {
            if (ended) return; ended = true; why = how; trying = trying ?? how; endT = 0; Snd.Duck(how == "finale" ? 1 : .05f, 1, .15f); EndRun(); if (how == "finale") { Snd.Play((int)Sfx.Final, 1); AddFinal(); Rig.Shake(.5f); }
        }
        void AddFinal() { for (int i = 0; i < 90; i++) Fx.Add(new Fx.P { pos = spiral + Vector3.up, vel = new Vector3(Random.Range(-6f, 6f), Random.Range(5f, 12f), Random.Range(-6f, 6f)), grav = 8, drag = .8f, life = Random.Range(1.2f, 2.4f), s0 = .2f, s1 = .16f, rot = Random.value * 6, spin = Random.Range(-8f, 8f), col = Rainbow(Random.value), kind = 6, floor = .04f }); }
        float endT;
        void After(float dt) { endT += dt; if (why != "finale" && endT > .65f && endT - dt <= .65f) Snd.Play((int)Sfx.Last, .9f); if (preview && endT > 2) Restart(true); }

        /// <summary>After a hundred seconds the pen draws one last thing by itself: a great spiral.</summary>
        void Spiral()
        {
            finale = true; finaleT = T; drawing = false; blocks.RemoveAll(b => b.z > pen.z - .4f); toys.RemoveAll(t => t.z > pen.z - .4f && t.at < 0); float r = 4.3f; spiral = new Vector3(0, 0, pen.z + 7.5f); var goal = spiral + new Vector3(-r, 0, 0); // up the left side first
            for (int i = 0; i < 40 && (goal - pen).magnitude > GAP; i++) { float w = Mathf.Atan2(goal.x - pen.x, goal.z - pen.z) * Mathf.Rad2Deg; heading = Mathf.MoveTowards(heading, w, 20); Lay(heading * Mathf.Deg2Rad, T + i * .02f); }
            float a = Mathf.PI; int n = 0; while (r > .7f) { a -= GAP / r; r -= GAP * .92f / (2 * Mathf.PI * r) * GAP * 1.9f; var p = spiral + new Vector3(Mathf.Cos(a) * r, 0, Mathf.Sin(a) * r); var d = p - pen; pen = p; line.Add(new Domino { p = p, yaw = Mathf.Atan2(d.x, d.z), born = T + .5f + n++ * .012f, fell = -1, hue = Count }); } Hud.PopHud("GRAND FINALE!", 206, Under(.30f), 38, Gold, Ink, 2);
        }
        Vector3 spiral; float finaleT;
        /// <summary>A height for a message that stays clear of the multiplier on short screens.</summary>
        static float Under(float share) => Mathf.Max(Hud.H * share, Hud.Top + 26 + 42 + 62);
        void Tidy()
        {
            int cut = 0; while (cut < line.Count - 40 && (line[cut].p.z < camZ - 9 || cut + gone < wave - 90) && cut + gone < wave - 8) cut++; if (cut > 12) { line.RemoveRange(0, cut); gone += cut; } while (toys.Count > 0 && toys[0].z < camZ - 10) toys.RemoveAt(0); while (blocks.Count > 0 && blocks[0].z < camZ - 10) blocks.RemoveAt(0);
        }

        // ------------------------------------------------------------------ the camera keeps the wave at one height of the screen
        const float HF = 33;
        void SetCamera(float k)
        {
            float wz = WaveAt.z; camZ = Mathf.Lerp(camZ, finale ? Mathf.Lerp(wz, spiral.z - 6, Ease.S((T - finaleT) / 2)) : wz, k); camX = Mathf.Lerp(camX, finale ? 0 : pen.x * .16f, k * .4f); float far = finale ? Ease.S((T - finaleT) / 2) * 3.5f : 0; Rig.hfov = HF; var look = new Vector3(camX, 0, camZ + Mathf.Lerp(3.7f, 5.6f, Mathf.InverseLerp(500, 892, Hud.H))); var back = Quaternion.Euler(57 + far * 2, 0, 0) * Vector3.forward; Rig.Look(look - back * (15.2f + far * 1.6f), look, Vector3.up);
        }
        float PerPixel() => 2 * 15.2f * Mathf.Tan(HF * .5f * Mathf.Deg2Rad) / 412f;

        // ------------------------------------------------------------------ the demo player
        float botX, botT;
        /// <summary>Set by the harness: seconds by which this player acts too late (below zero: too early).</summary>
        public static float late;
        /// <summary>Set by the harness: a player who keeps the finger pulled back as far as it goes.</summary>
        public static bool near;
        void BotStep(float dt)
        {
            drawing = true; float wz = WaveAt.z, v = rate * GAP; botT -= dt; if (botT <= 0)
            {
                botT = clumsy <= 0 ? .06f : .24f * clumsy; float from = pen.z - v * late, best = 1e9f, to = botX; foreach (var t in toys) if (t.at < 0 && !t.missed && t.z > pen.z - .3f && t.z < from + 6 + v * .8f) { float c = t.z - (t.gold ? 1.6f : 0); if (c < best) { best = c; to = t.x; } }
                foreach (var b in blocks) if (b.z + b.hz > pen.z && b.z < from + 2.4f + v * .55f && Mathf.Abs(to - b.x) < b.hx + .34f) { float l = b.x - b.hx - .5f, r = b.x + b.hx + .5f; to = l < -HALF ? r : r > HALF ? l : Mathf.Abs(l - pen.x) < Mathf.Abs(r - pen.x) ? l : r; } 
                // not through a block that is right ahead: first past it, then across
                foreach (var b in blocks) if (b.z + b.hz + .3f > pen.z && b.z - b.hz < from + 1.6f + v * .18f) { float l = b.x - b.hx - .42f, r = b.x + b.hx + .42f; if (pen.x >= b.x && r <= HALF) to = Mathf.Max(to, r); else if (pen.x < b.x && l >= -HALF) to = Mathf.Min(to, l); } botX = to + rng.G() * clumsy * .32f;
            }
            float gap = clumsy <= 0 ? 5.2f + rate * .16f : 10; if (clumsy <= 0) foreach (var b in blocks) if (b.z > pen.z && b.z < pen.z + 4 && Mathf.Abs(pen.x - b.x) < b.hx + .3f) gap = 6.5f + rate * .25f; aimX = Mathf.MoveTowards(aimX, botX, dt * (clumsy > 1.5f ? 5 : clumsy > 0 ? 8 : 14)); aimZ = wz + (near ? .6f : gap * GAP + (aimZ < pen.z ? .1f : 0));
            if (clumsy > 0 && slips > 0) { if (slipT <= 0 && rng.Chance(slips * dt)) slipT = .45f; if ((slipT -= dt) > 0) drawing = false; }
        }
        float slipT;
#if UNITY_EDITOR
        public override bool Plays(string who, int run, float t)
        {
            late = who == "late" ? .35f : who == "early" ? -.6f : 0; near = who == "near"; if (who != "repeat" && who != "rest") return false; if (t < 0) { finger = default; return true; } if (t < 1 / 60f) { Send(Bridge.Ev.Down, 206, 200); return true; }
            if (who == "rest") { trying = "rests, moves a little, rests for ever"; Send(Bridge.Ev.Move, 206 + (t < 1 ? 6 * t : 6), 200); return true; }
            string[] name = { "far ahead and still", "close and still", "sways slowly", "sways quickly", "sways wide and far ahead", "along the left edge", "along the right edge", "middle, sways a little", "shakes, 30 px at 3 Hz", "shakes, 30 px at 2.5 Hz", "shakes, 35 px at 3.5 Hz" }; int k = run % 11; trying = name[k]; float up = k is 0 or 4 ? 240 : k == 1 ? 6 : 90, x = k == 2 ? 90 * Mathf.Sin(t * 1.4f) : k == 3 ? 90 * Mathf.Sin(t * 4) : k == 4 ? 130 * Mathf.Sin(t * 1.8f) : k == 5 ? -190 : k == 6 ? 190 : k == 7 ? 30 * Mathf.Sin(t * 2) : k == 8 ? 30 * Mathf.Sin(t * 18.85f) : k == 9 ? 30 * Mathf.Sin(t * 15.7f) : k == 10 ? 35 * Mathf.Sin(t * 22) : 0; if (k > 7) up = 0;
            Send(Bridge.Ev.Move, 206 + x * Mathf.Min(1, t), 200 + up * Mathf.Min(1, t)); return true;
        }
#endif
    }
}
