using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A small fish climbs a glowing reef like a balloon nobody tied. Its nose sways by itself: press to lock the way and puff up, let go to
    /// whoosh. Fat it is safe but stuck, thin it is fast but tender. Pink foam rises from below and never stops getting faster.
    /// </summary>
    public sealed partial class Whooshfish : Game
    {
        enum Sfx { Pearl = 1, Raspberry, Boing, Hiccup, Sting, Crack, Thread, Jelly, Out, Up, Tickle }
        const int PUFF = 20;
        const float THIN = .35f, FAT = 1.0f, FULL = .8f, REACH = 7f, WALL = 3.45f, SCREEN = 8, SWING = 45, HOLD = 2.3f;

        // the reef: screens of eight metres, each with a few round things and shelves
        enum Is { Urchin, Pearl, Jelly, Biscuit, Shelf }
        struct Thing { public Is kind; public Vector2 p, a, b; public float r, phase, sway, t; public bool gone, swayRound; }
        readonly List<Thing> things = new(); int built; readonly List<int> bag = new();

        // the fish
        Vector2 p, v; float puff, held, size, spin, lean, noseT, nose, stun, safe, tired; bool puffing, blown, hic, wants; float power, flown, flight; int chain, height, pearls, level; float bonus;
        float foam, foamV, wait, runT; bool ended, went, fast; string why = ""; public string how => why; float squash, squashV; Vector2 squashDir = Vector2.up;

        protected override bool DragMode => false;
        public override string Hand => "hold";
        protected override float OnlyBack => .3f;
        protected override float OverDelay => 1.7f;

        // ------------------------------------------------------------------ the reef, screen by screen
        void Add(Is k, float x, float y, float r = .3f, float sway = 0, bool round = false) => things.Add(new Thing { kind = k, p = new Vector2(x, y), a = new Vector2(x, y), r = r, phase = rng.F() * 6.28f, sway = sway, swayRound = round });
        /// <summary>A shelf from the wall, or between two walls, as a thick line.</summary>
        void Shelf(float x0, float x1, float y, float slope = 0) => things.Add(new Thing { kind = Is.Shelf, a = new Vector2(x0, y), b = new Vector2(x1, y + slope), r = .27f });
        void Pearls(float x0, float y0, float x1, float y1, int n, float bow = 0) { for (int i = 0; i < n; i++) { float u = n == 1 ? .5f : i / (n - 1f); Add(Is.Pearl, Mathf.Lerp(x0, x1, u) + bow * Mathf.Sin(u * Mathf.PI), Mathf.Lerp(y0, y1, u), .24f); } }
        float Hole(float y) => Mathf.Lerp(1.75f, 1.0f, Mathf.Clamp01((y - 12) / 220));

        void Screen()
        {
            float y = built * SCREEN; int n = built++; float hole = Hole(y), moves = y < 40 ? 0 : y < 80 ? .9f : 1.1f; bool round = y >= 80; int side = rng.Chance(.5f) ? 1 : -1;
            if (n == 0) { Pearls(0, 3.2f, 0, 7.4f, 5); return; }
            if (n == 1) { Shelf(-WALL - .4f, -1.35f, y + 2.6f); Shelf(1.35f, WALL + .4f, y + 2.6f); Pearls(0, y + 1.2f, 0, y + 6.4f, 5); return; }
            if (n == 2) { Add(Is.Urchin, 0, y + 3.0f, .55f); Pearls(-1.6f, y + 2, -1.6f, y + 5.6f, 4); Pearls(1.6f, y + 2, 1.6f, y + 5.6f, 4); return; }
            if (bag.Count == 0) { for (int i = 0; i < 8; i++) bag.Add(i); for (int i = bag.Count - 1; i > 0; i--) { int j = rng.I(i + 1); (bag[i], bag[j]) = (bag[j], bag[i]); } }
            int k = bag[bag.Count - 1]; bag.RemoveAt(bag.Count - 1); if (k == 4 && y < 30) k = 0; float gx;
            switch (k)
            {
                case 0: // one shelf with a hole off to one side, pearls through it
                    gx = side * 1.2f; Shelf(-WALL - .4f, gx - hole / 2 - .27f, y + 3.4f, side * .2f); Shelf(gx + hole / 2 + .27f, WALL + .4f, y + 3.4f, side * .2f); Pearls(gx - side * 1.0f, y + 1.4f, gx + side * .9f, y + 5.6f, 5); break;
                case 1: // two urchins and a pearl road between them
                    Add(Is.Urchin, -1.7f, y + 2.6f, .5f, moves, round); Add(Is.Urchin, 1.7f, y + 5.2f, .5f, moves, round); Pearls(1.5f, y + 1.4f, -1.5f, y + 6.6f, 6); break;
                case 2: // a stair of ledges to rest on
                    Shelf(side * (WALL + .4f), side * 1.1f, y + 2.0f); Shelf(-side * (WALL + .4f), -side * 1.1f, y + 5.2f); Pearls(-side * 1.9f, y + 1.6f, -side * 1.2f, y + 4.0f, 3); Pearls(side * 1.9f, y + 4.4f, side * 1.2f, y + 7.2f, 3); if (y > 60) Add(Is.Urchin, side * 2.5f, y + 2.8f, .42f); break;
                case 3: // the pearl room under a biscuit lid: a big puff breaks it, and a small hole by the wall is the way round
                    Shelf(-side * (WALL + .4f), -side * 1.15f, y + 3.0f); Shelf(side * 1.15f, side * (WALL - hole - .27f), y + 3.0f); Add(Is.Biscuit, 0, y + 3.0f, .55f); Add(Is.Biscuit, -.75f, y + 3.0f, .42f); Add(Is.Biscuit, .75f, y + 3.0f, .42f); for (int i = 0; i < 9; i++) Add(Is.Pearl, (i % 3 - 1) * .85f, y + 4.4f + i / 3 * .85f, .24f); Shelf(-WALL - .4f, -2.3f, y + 6.4f, .4f); Shelf(2.3f, WALL + .4f, y + 6.8f, -.4f); break;
                case 4: // jellyfish that throw the fish up
                    Add(Is.Jelly, side * 1.5f, y + 2.2f, .7f, .5f); Add(Is.Jelly, -side * 1.3f, y + 5.4f, .7f, .5f); Pearls(side * 1.5f, y + 3.4f, side * .6f, y + 6.6f, 4, -side * .4f); break;
                case 5: // a slalom of shelves and one urchin at the tip
                    gx = side * 1.4f; Shelf(-side * (WALL + .4f), -side * .1f, y + 2.4f, .25f); Add(Is.Urchin, side * (y < 40 ? 2.75f : 2.5f), y + 2.7f, .42f, y < 40 ? 0 : .5f); Pearls(side * 1.5f, y + 1.2f, side * 1.3f, y + 6.6f, 5); break;
                case 6: // two small holes, one with pearls
                    Shelf(-WALL - .4f, -1.5f - hole / 2 - .27f, y + 3.6f); Shelf(-1.5f + hole / 2 + .27f, 1.5f - hole / 2 - .27f, y + 3.6f); Shelf(1.5f + hole / 2 + .27f, WALL + .4f, y + 3.6f); Pearls(side * 1.5f, y + 1.8f, side * 1.5f, y + 6.2f, 5); if (y > 50) Add(Is.Urchin, -side * 1.5f, y + 5.4f, .48f, moves * .7f, round); break;
                default: // a loose garden: three urchins, pearls in a bow
                    Add(Is.Urchin, -2.2f, y + 1.8f, .45f, moves * .8f, round); Add(Is.Urchin, 2.1f, y + 4.0f, .45f, moves * .8f, round); Add(Is.Urchin, -.6f, y + 6.2f, .45f, moves * .8f, round); Pearls(0, y + 1.4f, .7f, y + 6.8f, 6, side * .9f); break;
            }
        }

        protected override void Begin()
        {
            things.Clear(); bag.Clear(); built = 0; for (int i = 0; i < 4; i++) Screen(); p = new Vector2(0, .8f); v = Vector2.zero; puff = held = spin = lean = stun = safe = tired = flown = flight = bonus = squash = squashV = 0; size = THIN; noseT = 0; nose = 0; puffing = blown = hic = wants = ended = went = fast = false; chain = height = pearls = level = 0; power = 0;
            foam = -3.6f; foamV = .55f; wait = 5; runT = 0; why = ""; botDown = false; squashDir = Vector2.up; botT = botPlan = botNose = botHold = plannedAt = 0; planned = false; endT = 0; if (preview) { went = true; for (int i = 0; i < 3; i++) Screen(); } camY = p.y + 2.2f; Dress(); SetCamera(1);
        }

        // ------------------------------------------------------------------ one step
        protected override void Step(float dt)
        {
            Animate(dt); if (ended) { endT += dt; p.y = Mathf.Lerp(p.y, foam + .3f, Ease.K(3, dt)); foam += foamV * .5f * dt; if (preview && endT > 1.2f) { Restart(true); return; } SetCamera(dt); return; }
            bool down, hold; if (Bot) BotPlay(dt, out down, out hold); else { down = finger.down; hold = finger.held; } if (Bot && slips > 0 && hold && rng.Chance(slips * dt)) { hold = false; botDown = false; planned = false; }
            if (down) went = true; if (!went) wait -= dt; if (went || wait <= 0) { runT += dt; foamV = .55f + .031f * runT; } if (went || wait <= 0) foam += foamV * dt * (preview ? .5f : 1); foam = Mathf.Max(foam, p.y - 14);
            // the nose sways, with a rest at the ends and, at first, near the way that goes furthest
            if (!puffing) { noseT += dt / 1.6f * (Mathf.Abs(nose) < 9 && runT < 14 ? .55f : 1); nose = SWING * Mathf.Sin(noseT * 6.28318f); }
            stun = Mathf.Max(0, stun - dt); safe = Mathf.Max(0, safe - dt); tired = Mathf.Max(0, tired - dt * .9f);
            // a press while the fish is still dizzy counts as soon as it is not
            if (down) wants = true; if (wants && stun <= 0 && !puffing) { wants = false; puffing = true; held = 0; blown = false; fast = false; flight = 0; }
            if (puffing)
            {
                if (hold) { held += dt; puff = Mathf.Clamp01(held / FULL); if (held > HOLD) { puffing = false; hic = true; puff = 0; stun = .35f; v = new Vector2(0, -.6f); Snd.Play((int)Sfx.Hiccup, .7f); Say("HIC!", 30); } }
                else Blow();
            }
            if (!hold) wants = false;
            Swim(dt); Meet(dt);
            while (built * SCREEN < p.y + 22) Screen(); for (int i = things.Count - 1; i >= 0; i--) if ((things[i].kind == Is.Shelf ? things[i].a.y : things[i].p.y) < Mathf.Max(foam - 4, p.y - 18)) things.RemoveAt(i);
            int h = Mathf.FloorToInt(p.y); if (h > height) { AddScore(h - height); int was = height; height = h; level = h / (int)SCREEN; if (h / 40 > was / 40) Zone(h / 40); }
            if (foam > p.y + .25f) { ended = true; why = "foam"; trying = trying ?? why; Snd.Play((int)Sfx.Out, .8f); Snd.Duck(.3f, .75f, .5f); EndRun(); Drown(); }
            SetCamera(dt);
        }
        float endT;

        void Blow()
        {
            puffing = false; float full = Mathf.Clamp01(held / FULL); power = Mathf.Max(.16f, full) * (full < .3f ? Mathf.Max(.25f, 1 - tired) : 1); if (full < .3f) tired = Mathf.Min(.85f, tired + .35f); else tired = 0; chain = 0; flown = 0; flight = .001f; blown = true; fast = power > .6f;
            // the speed dies away: the whole way is REACH metres at full power
            var d = Dir(nose); v = d * (REACH * power * DRAG); Snd.Play((int)Sfx.Raspberry, .35f + .45f * power, 1.35f - .45f * power); Puffs(d);
        }
        const float DRAG = 2.4f;
        static Vector2 Dir(float deg) => new(Mathf.Sin(deg * Mathf.Deg2Rad), Mathf.Cos(deg * Mathf.Deg2Rad));

        void Swim(float dt)
        {
            float want = puffing ? Mathf.Lerp(THIN, FAT, puff) : THIN; size = puffing ? want : Mathf.MoveTowards(size, want, dt * (FAT - THIN) / .16f);
            if (puffing) { v = Vector2.Lerp(v, new Vector2(0, .55f * puff), Ease.K(5, dt)); }
            else if (blown) { v *= Mathf.Exp(-DRAG * dt); flight += dt; if (v.magnitude < 1.1f) { blown = false; fast = false; } }
            else v = Vector2.Lerp(v, new Vector2(0, -.55f), Ease.K(1.6f, dt));
            p += v * dt; if (blown) { flown += v.magnitude * dt; spin += dt * 900 * Mathf.Clamp01(v.magnitude / 8); } else spin = Mathf.LerpAngle(spin, 0, Ease.K(7, dt));
            float edge = WALL - size; if (Mathf.Abs(p.x) > edge) { float s = Mathf.Sign(p.x); p.x = s * edge; if (v.x * s > 0) { if (Mathf.Abs(v.x) > 2) Bump(new Vector2(-s, 0), Mathf.Abs(v.x)); v.x *= -.72f; } }
        }
        void Bump(Vector2 n, float speed) { squashDir = n; squashV += Mathf.Min(9, speed * .8f); Snd.Play((int)Sfx.Boing, Mathf.Clamp01(speed / 12) * .7f + .1f, 1.25f - size * .45f, .08f); Dust(p - n * size, n); }

        /// <summary>Where a thing is now: urchins stand, slide or go round.</summary>
        Vector2 At(in Thing t, float time) { if (t.sway == 0) return t.a; float w = time * 1.5f + t.phase; return t.a + (t.swayRound ? new Vector2(Mathf.Cos(w), Mathf.Sin(w)) * t.sway * .7f : new Vector2(Mathf.Sin(w) * t.sway, 0)); }

        void Meet(float dt)
        {
            for (int i = 0; i < things.Count; i++)
            {
                var t = things[i]; if (t.gone) continue;
                if (t.kind == Is.Shelf)
                {
                    var ab = t.b - t.a; float u = Mathf.Clamp01(Vector2.Dot(p - t.a, ab) / ab.sqrMagnitude); var q = t.a + ab * u; var d = p - q; float l = d.magnitude, min = size + t.r;
                    if (fast && Mathf.Abs(d.x) < 1.2f && v.y > 0 && t.t == 0 && p.y > t.a.y && p.y < t.a.y + .6f) { t.t = 1; things[i] = t; if (l < min + .62f) Thread(); }
                    if (l >= min || l < 1e-4f) continue; var n = d / l; p = q + n * min; float vn = Vector2.Dot(v, n); if (vn < 0) { if (vn < -2) Bump(n, -vn); v -= n * vn * (vn < -2 ? 1.62f : 1); } continue;
                }
                t.p = At(t, T); things[i] = t; var e = p - t.p; float g = e.magnitude; if (g > size + t.r + (t.kind == Is.Pearl ? .22f : 0)) continue; var m = g < 1e-3f ? Vector2.up : e / g;
                switch (t.kind)
                {
                    case Is.Pearl: t.gone = true; things[i] = t; chain++; pearls++; AddScore(chain); Snd.Play((int)Sfx.Pearl, .5f, Snd.Step5(chain - 1), .02f); Glint(t.p, chain); break;
                    case Is.Jelly: if (t.t > 0 && T - t.t < .5f) break; if (v.y > 3 && m.y < 0) break; t.t = T; things[i] = t; v = new Vector2(m.x * 3 + (t.a.x > 0 ? -1.2f : 1.2f), 13.5f); blown = true; fast = true; flight = .001f; if (puffing) { puffing = false; } puff = 0; Snd.Play((int)Sfx.Jelly, .7f); Say("BOING!", 28); Boinged(); break;
                    case Is.Biscuit:
                        if (blown && power > .7f && v.magnitude > 1.5f || puffing && puff >= .9f) { Break(i); v *= .93f; } else { p = t.p + m * (size + t.r); float vn = Vector2.Dot(v, m); if (vn < 0) { if (vn < -2) Bump(m, -vn); v -= m * vn * 1.6f; } } break;
                    case Is.Urchin:
                        if (size > .72f || puffing && puff > .5f) { p = t.p + m * (size + t.r); float vn = Vector2.Dot(v, m); if (vn < 0) v -= m * vn * 1.3f; if (T - t.t > .7f) { t.t = T; things[i] = t; Snd.Play((int)Sfx.Tickle, .5f); squashV += 3; squashDir = m; } }
                        else if (safe <= 0) { safe = 1.3f; stun = .5f; wants |= puffing; puffing = blown = fast = false; puff = 0; v = new Vector2(m.x * 2.5f, -4.6f); t.t = T; things[i] = t; Snd.Play((int)Sfx.Sting, .8f); Say("OUCH!", 34); Rig.Shake(.35f); Freeze(.06f); }
                        break;
                }
            }
        }
        partial void Boinged();
        void Thread() { if (T - threadT < .3f) return; threadT = T; AddScore(10); squashDir = Vector2.right; squashV += 7; Snd.Play((int)Sfx.Thread, .6f); Say("ZIP! +10", 30); }
        float threadT = -9;
        void Break(int i)
        {
            var at = things[i].p; for (int k = 0; k < things.Count; k++) { var t = things[k]; if (t.kind != Is.Biscuit || t.gone || (t.p - at).magnitude > 1.6f) continue; t.gone = true; things[k] = t; Crumbs(t.p); } Snd.Play((int)Sfx.Crack, .8f); Rig.Shake(.25f); Freeze(.04f); Say("CRUNCH! +15", 30); AddScore(15);
        }

        // ------------------------------------------------------------------ the camera climbs with the best of the two: the fish, and what is above it
        float camY; void SetCamera(float dt) { float to = Mathf.Max(p.y + 2.6f, camY - (ended ? 0 : 1.5f) * dt); if (p.y + 1.2f < camY - 1.4f) to = p.y + 2.6f; camY = dt >= 1 ? to : Mathf.Lerp(camY, to, Ease.K(v.y > 4 ? 5 : 3.2f, dt)); Rig.hfov = 30; float z = 13.6f; Rig.Look(new Vector3(0, camY - .6f, -z), new Vector3(0, camY, 0), Vector3.up); }

        // ------------------------------------------------------------------ the demo player looks along a few ways and takes the best
        bool botDown, planned; float botT, botPlan, botNose, botHold, plannedAt;
        /// <summary>Set by the harness: this player presses and lets go so many seconds late (or early).</summary>
        public static float late;
        void BotPlay(float dt, out bool down, out bool hold)
        {
            down = hold = false; botT -= dt; if (botDown) { hold = held < botHold + late * .5f || held < .02f; if (!hold) { botDown = false; planned = false; botT = clumsy <= 0 ? .04f : rng.R(.1f, .4f) * clumsy; } return; }
            if (stun > 0 || botT > 0 || blown && v.magnitude > 2.6f) return; if (!planned || T - plannedAt > .5f) Plan();
            float n = SWING * Mathf.Sin((noseT + late * 0) * 6.28318f), next = SWING * Mathf.Sin((noseT + dt / 1.6f) * 6.28318f); bool hit = (n - botNose) * (next - botNose) <= 0 || Mathf.Abs(n - botNose) < 2.5f; if (late > 0) { if (hit && lateT < 0) lateT = late * .5f; if (lateT >= 0) { lateT -= dt; hit = lateT <= 0; if (hit) lateT = -1; } } if (hit) { down = hold = true; botDown = true; }
        }
        float lateT = -1;
        void Plan()
        {
            planned = true; plannedAt = T; float best = -1e9f; float[] pw = { 1, .7f, .45f }; for (int a = -4; a <= 4; a++) foreach (float w in pw) { float s = Try(a * 11f, w); if (s > best) { best = s; botNose = a * 11f; botHold = w * FULL + .01f; } } if (clumsy > 0) { botNose = Mathf.Clamp(botNose + rng.G() * 11 * clumsy, -44, 44); botHold = Mathf.Max(.05f, botHold + rng.G() * .16f * clumsy); }
        }
        /// <summary>How far to the side the nearest way up is, past the first shelf above.</summary>
        float Off(Vector2 q)
        {
            float y = 1e9f; foreach (var t in things) if (t.kind == Is.Shelf && t.a.y > q.y && t.a.y < y) y = t.a.y; if (y > q.y + 8) return 0; float best = 9; for (float x = -2.9f; x <= 2.95f; x += .29f) { bool open = true; foreach (var t in things) { if (t.kind != Is.Shelf || Mathf.Abs(t.a.y - y) > .3f) continue; float lo = Mathf.Min(t.a.x, t.b.x) - .55f, hi = Mathf.Max(t.a.x, t.b.x) + .55f; if (x > lo && x < hi) { open = false; break; } } if (open) best = Mathf.Min(best, Mathf.Abs(x - q.x)); } return best > 8 ? 0 : best;
        }
        /// <summary>Flies one whoosh ahead in the mind: how high it gets, what it picks up, whether it stings.</summary>
        float Try(float deg, float w)
        {
            Vector2 q = p, u = Dir(deg) * (REACH * w * DRAG), start = q; q.y += .3f * w; float s = 0, r = Mathf.Lerp(THIN, FAT, w), t = T + w * FULL; const float H = 1 / 30f; int got = 0; for (int i = 0; i < 33; i++)
            {
                u *= Mathf.Exp(-DRAG * H); q += u * H; t += H; r = Mathf.MoveTowards(r, THIN, H * 4); float edge = WALL - r; if (Mathf.Abs(q.x) > edge) { q.x = Mathf.Sign(q.x) * edge; u.x *= -.72f; }
                foreach (var th in things)
                {
                    if (th.gone) continue; if (th.kind == Is.Shelf) { if (Mathf.Abs(th.a.y - q.y) > 1.6f) continue; var ab = th.b - th.a; float k = Mathf.Clamp01(Vector2.Dot(q - th.a, ab) / ab.sqrMagnitude); var c = th.a + ab * k; var d = q - c; float l = d.magnitude; if (l < r + th.r && l > 1e-4f) { var n = d / l; q = c + n * (r + th.r); float vn = Vector2.Dot(u, n); if (vn < 0) u -= n * vn * 1.62f; } continue; }
                    if (Mathf.Abs(th.a.y - q.y) > 2) continue; var e = q - At(th, t); float g = e.magnitude; if (g > r + th.r + .15f) continue; if (th.kind == Is.Pearl) got++; else if (th.kind == Is.Urchin && r < .8f) return -50 + q.y - start.y; else if (th.kind == Is.Jelly) s += 4; else if (th.kind == Is.Biscuit) { if (w < .7f) u *= -.5f; else s += 1.5f; }
                }
            }
            return s - .55f * Off(q) + (q.y - start.y) * 1.6f + Mathf.Min(8, got) * .10f - (1 - w) * .3f;
        }
#if UNITY_EDITOR
        bool hd;
        public override bool Plays(string who, int run, float t)
        {
            late = who == "late" ? .22f : who == "early" ? -.3f : 0; lateT = -1; if (who != "repeat" && who != "rest") return false; if (t < 0) { hd = false; return true; }
            if (who == "rest") { trying = "holds for ever"; if (t < 1 / 60f) Send(Bridge.Ev.Down, 200, 300); return true; }
            float[] on = { .6f, .6f, .65f, .7f, .15f, .4f, .8f, .8f, 1.2f, .3f, .82f, .6f }, off = { .4f, .3f, .4f, .6f, .15f, .2f, .3f, .8f, .4f, .5f, 1.58f, 1.0f }; int k = run % 12; trying = $"holds {on[k]} s, lets go {off[k]} s"; bool want = Mathf.Repeat(t + (run / 12) * .13f, on[k] + off[k]) < on[k]; if (want != hd) { hd = want; Send(want ? Bridge.Ev.Down : Bridge.Ev.Up, 200, 300); } return true;
        }
#endif
    }
}
