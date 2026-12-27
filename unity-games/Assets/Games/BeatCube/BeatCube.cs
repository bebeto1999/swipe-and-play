using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A cube runs across a printed poster, one tap is one jump, and every jump belongs to a note of the tune: the tap plays it. What hangs down stands on beats without a note: stay low there.
    /// Everything is a matter of the song's own time (Snd.Song, what one hears): the place of the cube is that time and nothing else. Six parts of eight bars; three layers of ink, a hit costs one, a part gives one back.
    /// </summary>
    public sealed partial class BeatCube : Game
    {
        public const float BPM = 112, B = 60 / BPM, V = 8, AIR = .50f, TALL = 2.2f; const float G = 8 * TALL / (AIR * AIR), UP = 4 * TALL / AIR, HALF = .32f / V, H = 1 / 240f, EARLY = .14f, LEAD = 5 * B, SPOT = .05f; const int PARTS = 6, BEATS = 32;
        enum Kind { Point, Gap, Twin, Step, Letter, Off }
        sealed class Note { public float t, err; public Kind kind; public int midi; public bool played, passed, hit; }
        /// <summary>Ground from a to b (in seconds of the song) at height h; ch: it is a letter.</summary>
        struct Seg { public float a, b, h; public char ch; }
        sealed class Thing { public float t, h, half; public bool hang, hit; public int n; }
        readonly List<Note> notes = new(); readonly List<Seg> segs = new(); readonly List<Thing> things = new();
        float song, before, y, vy, turn, turnTo, safe, wish, autoTo, landedAt, lone, laidTo; double origin; int part, level, laid, layers, streak, best, spot, nextNote, hits; bool air, over, all, botUp; string how = ""; float lastH;
        public static float from;
        public override string Hand => "tap"; protected override bool DragMode => false; protected override float OverDelay => 1.7f;
        static float At(float beat) => beat * B;

        // The sung song: beat 0 is heard at this second of the file, and its tempo is BPM exactly, so everything else of a run is the same with it and without it.
        const float FIRST = 2.607f, WAIT = 4; float loud = SUNG; bool sung; double waitTo;
        /// <summary>The run waits for the song, but not for long: then the band plays instead.</summary>
        bool Waits => waitTo > 0;
        void SetSong(float to) { origin = Snd.Song - to; song = before = to; Rewind(to); if (sung) Snd.PlayTrack(origin + to, to + FIRST, loud); }
        protected override void Halted() { Snd.Cut(); }
        protected override void GoesOn()
        {
            // the tune goes back two beats and the cube runs them by itself
            if (Over || over || Waits) return; float stop = Mathf.Max(song, autoTo); SetSong(stop - 2 * B); autoTo = stop; safe = stop - song + .3f; y = Ground(song, true); vy = 0; air = false; wish = fell = landedAt = -9; nextNote = 0; while (nextNote < notes.Count && notes[nextNote].t < song) nextNote++;
        }
        protected override void Begin()
        {
            Snd.Cut(); notes.Clear(); segs.Clear(); things.Clear(); part = level = laid = preview ? 1 : Mathf.Clamp((int)from - 1, 0, PARTS - 1); y = vy = turn = turnTo = safe = lone = lastH = 0; wish = autoTo = landedAt = -9; fell = -9; lastWhy = ""; layers = 3; streak = best = spot = nextNote = hits = 0; air = over = all = false; how = ""; float t0 = At(part * BEATS) - (preview ? 1.5f * B : LEAD); laidTo = t0 - 3; song = t0; Flat(At(part * BEATS), 0); Lay(); LookBegin(); int file = Snd.Track; sung = file == 2; waitTo = file == 1 ? Snd.Song + WAIT : 0; SetSong(t0);
        }

        // ------------------------------------------------------------------ the poster: laid part by part, on the tune
        void Flat(float to, float h, char ch = ' ') { if (to <= laidTo + .001f) return; if (segs.Count > 0 && ch == ' ' && segs[^1].ch == ' ' && Mathf.Abs(segs[^1].h - h) < .01f && Mathf.Abs(segs[^1].b - laidTo) < .001f) { var s = segs[^1]; s.b = to; segs[^1] = s; } else segs.Add(new Seg { a = laidTo, b = to, h = h, ch = ch }); laidTo = to; }
        void Hole(float to) => laidTo = to;
        // where the notes of two bars are, in half beats; never closer than one beat
        static readonly int[][][] RHYTHM =
        {
            new[] { new[] { 0, 4, 8, 12 }, new[] { 0, 4, 8, 10, 12 } },
            new[] { new[] { 0, 4, 8, 10, 12 }, new[] { 0, 2, 4, 8, 12 } },
            new[] { new[] { 0, 2, 4, 6, 8, 12 }, new[] { 0, 2, 4, 6, 8, 12 } },
            new[] { new[] { 0, 3, 6, 8, 12 }, new[] { 0, 3, 6, 8, 11, 14 } },
            new[] { new[] { 0, 3, 6, 10, 12 }, new[] { 0, 2, 4, 8, 11, 14 } },
            new[] { new[] { 0, 2, 4, 6, 8, 12 }, new[] { 0, 3, 6, 9, 12, 14 } },
        };
        static readonly string[] WORDS = { "BEAT", "DISC", "BASS", "ECHO", "TAPE", "STEP", "HITS" }; static readonly int[] SCALE = { 62, 65, 67, 69, 72, 74, 77, 79, 81 };
        void Lay()
        {
            while (laid < PARTS && laidTo < song + 6)
            {
                int q = laid++; float t0 = At(q * BEATS), end = t0 + At(BEATS); var tunes = new int[2][]; for (int m = 0; m < 2; m++) { var r = RHYTHM[q][m]; tunes[m] = new int[r.Length]; int d = rng.I(4) + 1; for (int i = 0; i < r.Length; i++) { tunes[m][i] = d; d = Mathf.Clamp(d + rng.I(5) - 2, 0, SCALE.Length - 1); if (d == tunes[m][i] && rng.F() < .6f) d = d > 4 ? d - 1 : d + 1; } }
                var slots = new List<(int half, int deg, int bars)>(); for (int m = 0; m < 4; m++) { int k = m == 2 ? 1 : 0; for (int i = 0; i < RHYTHM[q][k].Length; i++) { int half = m * 16 + RHYTHM[q][k][i]; if (half < 60) slots.Add((half, tunes[k][i] + (m == 3 && i == RHYTHM[q][k].Length - 1 ? 1 : 0), m)); } }
                float ground = 0; string word = q is 2 or 5 ? "?" : "";
                for (int i = 0; i < slots.Count; i++)
                {
                    var (half, deg, m) = slots[i]; float t = t0 + half * B / 2; int next = i + 1 < slots.Count ? slots[i + 1].half - half : 9, prev = i > 0 ? half - slots[i - 1].half : 9; var n = new Note { t = t, midi = SCALE[Mathf.Clamp(deg, 0, 8)] };
                    // a word: four letters are four steps, a beat apart
                    if (word != "" && half % 16 == 0 && next == 2 && i + 4 < slots.Count && slots[i + 4].half == half + 8 && (q == 2 || m != 2))
                    {
                        word = WORDS[rng.I(WORDS.Length)]; Flat(t + .16f, ground); for (int k = 0; k < 5; k++) { var s = slots[i + k]; notes.Add(new Note { t = t0 + s.half * B / 2, midi = SCALE[Mathf.Clamp(s.deg, 0, 8)], kind = k == 4 ? Kind.Off : Kind.Letter }); if (k == 4) break; float a = t0 + s.half * B / 2 + AIR - .10f; Hole(a); Flat(a + 2.4f / V, ground + (k % 2 == 1 ? .6f : 0), word[k]); }
                        Hole(t0 + (half + 8) * B / 2 + AIR - .10f); Flat(laidTo + .1f, ground); i += 4; continue;
                    }
                    int dice = rng.I(10); Kind kind = q switch { 0 => m == 0 ? Kind.Point : dice < 5 ? Kind.Gap : Kind.Point, 1 => dice < 4 ? Kind.Gap : Kind.Point, 2 => dice < 5 ? Kind.Gap : Kind.Point, 3 => m == 0 && i < 2 || dice < 5 ? Kind.Step : dice < 7 ? Kind.Gap : Kind.Point, 4 => dice < 3 ? Kind.Twin : dice < 5 ? Kind.Step : dice < 8 ? Kind.Gap : Kind.Point, _ => dice < 4 ? Kind.Twin : dice < 6 ? Kind.Step : dice < 9 ? Kind.Gap : Kind.Point }; if (kind == Kind.Step && ground > 1.5f) kind = Kind.Point;
                    n.kind = kind; notes.Add(n); float mid = t + AIR / 2;
                    if (kind == Kind.Gap) { float g = q < 3 ? .22f : .28f; Flat(mid - g / 2, ground); Hole(mid + g / 2); Flat(mid + g / 2 + .05f, ground); }
                    else if (kind == Kind.Step) { Flat(t + AIR * .45f, ground); ground += 1.1f; Flat(t + AIR * .45f + .05f, ground); }
                    else { Flat(mid, ground); things.Add(new Thing { t = mid, h = ground, half = kind == Kind.Twin ? .58f : .25f, n = kind == Kind.Twin ? 2 : 1 }); }
                    // back down where there is time for it, and what hangs down where nobody should jump
                    if (next >= 4) { bool drop = ground > 0; if (drop) { Flat(t + .62f, ground); ground = 0; } if (q > 0 && !drop && next == 4 && (q > 1 ? rng.F() < .75f : m > 0)) { float at = t + 2 * B / 2 + AIR / 2; Flat(at, ground); things.Add(new Thing { t = at, h = ground, half = .30f, hang = true }); } }
                }
                Flat(end, 0);
            }
            if (laid >= PARTS && laidTo < song + 6) Flat(song + 9, 0);
        }

        // ------------------------------------------------------------------ the cube
        /// <summary>The ground under the cube then; soft: where there is none, the last there was.</summary>
        float Ground(float t, bool soft)
        {
            float h = -99, lastOne = 0; foreach (var s in segs) { if (s.a > t + HALF) break; lastOne = s.h; if (s.b > t - HALF) h = Mathf.Max(h, s.h); } return h > -50 ? h : soft ? lastOne : -99;
        }
        /// <summary>A tap counts at the moment the finger came down, not at the start of a slow frame; it is kept also while the picture stands still after a hit. While the cube still runs by itself after a pause, only a tap for the first note that is the player's own counts.</summary>
        void Taps() { foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) { float at = (float)(Snd.Song - origin) - Mathf.Min(e.age, .25f); if (at <= autoTo && !Mine(at)) continue; wish = at; } }
        bool Mine(float at) { foreach (var n in notes) if (n.t >= autoTo - .01f && n.t - at < EARLY) return n.t > at - EARLY; return false; }
        protected override void Step(float dt)
        {
            if (Waits) { int file = Snd.Track; if (file == 1 && Snd.Song < waitTo) return; waitTo = 0; sung = file == 2; SetSong(song); return; }
            if (!Bot && !over) Taps(); Lively(dt); if (over) { lone += dt; if (preview && lone > 2.4f) Restart(true); return; } if (dt <= 0) return;
            before = song; song = (float)(Snd.Song - origin); if (song < before) song = before; Lay(); Play(); float t = before; int guard = 0; while (t < song && guard++ < 200) { float h = Mathf.Min(H, song - t); t += h; Small(t, h); if (over) return; }
            while (segs.Count > 0 && segs[0].b < song - 3) segs.RemoveAt(0); things.RemoveAll(q => q.t < song - 3);
        }
        void Small(float t, float h)
        {
            bool alone = Bot || t < autoTo; if (alone && nextNote < notes.Count && notes[nextNote].t <= t) { if (t - notes[nextNote].t < .1f) wish = t; nextNote++; }
            safe -= h; float g = Ground(t, safe > 0), was = lastH; bool now_ = t >= wish - .0005f; if (now_ && wish > t - EARLY && (!air || t - landedAt < 0)) { Jump(t); wish = -9; }
            if (!air) { if (g < y - .02f) { air = true; vy = 0; fell = t; } else if (g > y + .3f) { if (safe <= 0) Hurt("STEP", t); y = g; } else y = g; }
            if (air)
            {
                vy -= G * h; y += vy * h; if (g > -50 && y <= g) { if (g - y > .45f && vy < 0 || g - y > .45f) { if (safe <= 0) Hurt("STEP", t); } y = g; vy = 0; air = false; landedAt = t; Landed(); }
                else if (y < -2.6f) { Hurt("GAP", t); y = -1.4f; vy = 19; safe = Mathf.Max(safe, 1.1f); }
                // just off an edge a tap still counts
                else if (now_ && wish > t - .05f && vy <= 0 && t - fell < .05f) { Jump(t); wish = -9; }
            }
            if (over) return; foreach (var q in things) { if (q.hit || Mathf.Abs(q.t - t) > (q.half + .32f) / V) continue; float up = y - q.h; if (q.hang ? up > .42f : up < .60f && up > -1) { q.hit = true; if (safe <= 0) Hurt(q.hang ? "COLUMN" : "POINT", t); if (over) return; } }
            for (int i = 0; i < notes.Count; i++) { var n = notes[i]; if (n.passed) continue; if (n.t + AIR * .9f > t) break; n.passed = true; if (n.t < autoTo - .01f) continue; if (n.played && !n.hit) { streak++; best = Mathf.Max(best, streak); bool fine = Mathf.Abs(n.err) < SPOT; if (fine) spot++; int pay = (fine ? 25 : 10) + 5 * Mathf.Min(streak / 4, 8); AddScore(pay); Passed(n, fine, pay); } else streak = 0; }
            int now = Mathf.Clamp(Mathf.FloorToInt(t / At(BEATS)), 0, PARTS); if (now > part) { part = now; level = Mathf.Min(part, PARTS); int pay = 150 * part; AddScore(pay); if (part >= PARTS) { all = true; AddScore(layers * 300); End("ENCORE!"); return; } if (part < 5) layers = Mathf.Min(3, layers + 1); NewPart(pay); }
        }
        float fell = -9; string lastWhy = "";
        void Jump(float t)
        {
            air = true; vy = UP; turnTo += 90; Note hit = null; float near = .2f; foreach (var n in notes) { if (n.played || Mathf.Abs(n.t - t) >= near) continue; near = Mathf.Abs(n.t - t); hit = n; } if (hit != null) { hit.played = true; hit.err = t - hit.t; } Jumped(hit, t);
        }
        void Hurt(string why, float t)
        {
            lastWhy = why;
            safe = 1.1f; streak = 0; hits++; foreach (var n in notes) if (!n.passed && n.t <= t && t - n.t < .6f) n.hit = true; bool free = part == 0 && hits <= 2 && from < 1.5f && !preview; if (!free) layers--; Hit(free); if (layers <= 0) End(why);
        }
        void End(string why) { how = why; over = true; lone = 0; Lost(); EndRun(); }
    }
}
