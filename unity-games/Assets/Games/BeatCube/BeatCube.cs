using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A cube runs through printed places, one song after another without an end. One tap is one jump, and every jump belongs to something one hears: a kick, a snare, a sung word. What hangs down stands where
    /// nothing asks for a jump: stay low there. Everything is a matter of the song's own time (Snd.Song, what one hears): the place of the cube is that time and nothing else. Three layers of ink, a hit costs one, a new place gives one back.
    /// </summary>
    public sealed partial class BeatCube : Game
    {
        public const float V = 8, AIR = .50f, TALL = 2.2f; const float G = 8 * TALL / (AIR * AIR), UP = 4 * TALL / AIR, HALF = .32f / V, H = 1 / 240f, EARLY = .14f, SPOT = .05f, LETTER = 2.45f / V;
        enum Kind { Point, Gap, Twin, Step }
        sealed class Note { public float t, err; public Kind kind; public bool played, passed, hit; }
        /// <summary>Ground from a to b (in seconds of the run) at height h; ch: it is a letter of a sung word.</summary>
        struct Seg { public float a, b, h; public char ch; }
        sealed class Thing { public float t, h, half; public bool hang, hit; public int n; }
        /// <summary>One song in the run, and its place. k: where in the endless list, i: which song, a: the beat it begins with; again: only its last bars once more.</summary>
        sealed class Leg { public Sung u; public float from, to, fade; public int n, k, i, a; public bool again, sounding; public float Beat(float t) => (t - from) / u.spb + a; public float At(float beat) => from + (beat - a) * u.spb; }
        readonly List<Note> notes = new(); readonly List<Seg> segs = new(); readonly List<Thing> things = new(); readonly List<Leg> legs = new();
        float song, before, y, vy, turn, turnTo, safe, wish, autoTo, landedAt, lone, laidTo; double origin; int leg, layers, streak, best, spot, nextNote, hits, phase; bool air, over, half; string how = ""; float lastH;
        /// <summary>For pictures and checks: the place a run begins in (1 to 7) and the beat.</summary>
        public static float from, beat;
        public override string Hand => "tap"; protected override bool DragMode => false; protected override float OverDelay => 1.7f;
        Leg Now => legs[leg]; float B => Now.u.spb;

        // ---- the songs: one after another without a gap, and after the last one round again. The page fetches the next one from the middle of the present one on; if it is not there in time the last
        // 16 bars come once more; without any sound (switched off, data saver) the way goes on in silence, and a song that comes later is joined from inside.
        // GOLD begins with two silent seconds: it is joined a bar later, where it rises (GHOST has no end that could cover them)
        static readonly int[] ENTER = { 0, 0, 0, 4, 0, 0, 0 };
        double waitTo; const float WAIT = 4; static readonly float[] LOUD = { 1.17f, 1.07f, 1.19f, 1.12f, 1.09f, .99f, 1.21f }; int asked, skip, lot; float askedAt;
        bool Waits => waitTo > 0; static int SongOf(int k) => k % SONGS.Length;
        void Ask(int i) { if (i == asked && song - askedAt < 4 && song >= askedAt) return; asked = i; askedAt = song; Snd.Want(i); }
        void Songs()
        {
            Leg v = legs[0], z = legs[^1]; foreach (var w in legs) if (w.from <= song) v = w; if (!v.sounding && !z.sounding && Snd.State(v.i) == 2) Sound(v); if (v != z && !z.sounding && Snd.State(z.i) == 2) Sound(z);
            if (v != z || Snd.State(v.i) == 0 || !v.again && song < (v.from + v.to) / 2) { if (Snd.State(v.i) != 2) Ask(v.i); return; }
            int next = SongOf(v.k + 1 + skip); if (Snd.State(next) == 3 && asked == next && song - askedAt > 3.9f) { skip = (skip + 1) % 3; next = SongOf(v.k + 1 + skip); } if (Snd.State(next) != 2) Ask(next);
        }
        void Sound(Leg v)
        {
            if (v.sounding || Waits || Snd.State(v.i) != 2) return; v.sounding = true; float at = v.u.first + v.a * v.u.spb, pre = v.a > 0 ? .02f : v.u.first; Snd.AddSong(v.i, origin + v.from - pre, at - pre, LOUD[v.i]); if (v.fade > 0) Snd.EndSong(origin + v.to, v.fade);
        }
        void SetSong(float to) { origin = Snd.Song - to; song = before = to; foreach (var v in legs) { v.sounding = false; if (v.to + v.fade > to) Sound(v); } }
        protected override void Halted() { Snd.Cut(); }
        protected override void GoesOn()
        {
            // the song goes back two beats and the cube runs them by itself
            if (Over || over || Waits) return; float stop = Mathf.Max(song, autoTo); SetSong(stop - 2 * B); autoTo = stop; safe = stop - song + .3f; y = Ground(song, true); vy = 0; air = false; wish = fell = landedAt = -9; nextNote = 0; while (nextNote < notes.Count && notes[nextNote].t < song) nextNote++;
        }
        protected override void Begin()
        {
            Snd.Cut(); notes.Clear(); segs.Clear(); things.Clear(); legs.Clear(); y = vy = turn = turnTo = safe = lone = lastH = 0; wish = autoTo = landedAt = -9; fell = -9; lastWhy = ""; layers = 3; leg = streak = best = spot = nextNote = hits = gone = 0; air = over = half = false; how = ""; lot = preview ? 0 : rng.I(100000); asked = -1; skip = 0; askedAt = -99; phase = -1;
            int k = Mathf.Max(0, (int)from - 1), a = preview ? 124 : (int)beat; Ask(SongOf(k)); waitTo = Snd.State(SongOf(k)) == 1 ? Snd.Song + WAIT : 0; AddLeg(k, a); float t0 = -(preview ? 1.5f : 5) * B; laidTo = t0 - 3; Flat(0, 0); Lay(Now); LookBegin(); SetSong(t0);
        }
        void AddLeg(int k = 0, int a = 0)
        {
            Leg old = legs.Count > 0 ? legs[^1] : null, v = new Leg { k = k, a = a }; if (old != null)
            {
                int next = old.k + 1 + skip, state = Snd.State(SongOf(next)); v.again = old.sounding && (state == 1 || state == 3); v.k = v.again ? old.k : next; v.n = v.again ? old.n : old.n + 1; v.from = old.to; if (!v.again) skip = 0;
                old.fade = v.again ? .03f : 4 * old.u.spb; if (old.sounding) Snd.EndSong(origin + old.to, old.fade);
            }
            v.i = SongOf(v.k); v.u = SONGS[v.i]; if (v.again) v.a = v.u.end - 64; else if (old != null) v.a = ENTER[v.i]; v.to = v.from + (v.u.end - v.a) * v.u.spb; legs.Add(v); Sound(v);
        }

        // ------------------------------------------------------------------ the way: laid song by song, on what one hears
        void Flat(float to, float h, char ch = ' ') { if (to <= laidTo + .001f) return; if (segs.Count > 0 && ch == ' ' && segs[^1].ch == ' ' && Mathf.Abs(segs[^1].h - h) < .01f && Mathf.Abs(segs[^1].b - laidTo) < .001f) { var s = segs[^1]; s.b = to; segs[^1] = s; } else segs.Add(new Seg { a = laidTo, b = to, h = h, ch = ch }); laidTo = to; }
        void Hole(float to) => laidTo = to;
        /// <summary>How hard it is at that time: 0 to 1.7 in the first place, 3.4 at the end of the second, 7 when the second round begins, and on from there.</summary>
        float Hard(Leg v, float t) { float p = v.k + v.Beat(t) / v.u.end; return p < 2 ? p * 1.7f : 3.4f + (p - 2) * .72f; }
        static string Of(Sung u, float b) => u.parts[u.Part(b)].kind;
        struct Word { public int q; public string w; public float len; }
        /// <summary>The sung words one runs over: at the start of a part first, the song's own name before others, never two within four bars.</summary>
        List<Word> Spoken(Leg v)
        {
            var u = v.u; var all = new List<(float worth, Word w)>(); foreach (var (q, len, w) in u.words)
            {
                if (w.Length < 3 || w.Length > 7 || q < v.a * 4 + 4 || q > (u.end - 9) * 4 || q % 2 == 1 && len < 5) continue; bool ok = true; foreach (char c in w) if (!TYPE.ContainsKey(c)) ok = false; if (!ok) continue; float near = 99; foreach (var p in u.parts) if (p.at > 0) near = Mathf.Min(near, Mathf.Abs(q / 4f - p.at - 1));
                all.Add((Mathf.Max(0, 5 - near) + (w == u.name ? 3 : 0) + Mathf.Min(len, 12) * .15f + w.Length * .1f + (w is "THE" or "AND" or "YOU" or "YOUR" or "ARE" or "WITH" or "THAT" or "FROM" or "FOR" or "WAS" or "HAD" ? -4 : 0), new Word { q = q, w = w, len = w.Length * LETTER }));
            }
            all.Sort((a, b) => b.worth.CompareTo(a.worth)); var got = new List<Word>(); foreach (var (worth, w) in all) { if (worth < .8f) break; bool free = true; foreach (var g in got) if (Mathf.Abs(g.q - w.q) < 64) free = false; if (free) got.Add(w); } got.Sort((a, b) => a.q.CompareTo(b.q)); return got;
        }
        /// <summary>The quarters that ask for a jump: what is loudest there, at the distance the part and the level ask for, never where nothing is heard, and never so close that the cube is still in the air.</summary>
        List<int> Choose(Leg v, List<Word> words, Rng mix)
        {
            var u = v.u; int a = v.a * 4, n = u.end * 4 - a, least = u.bpm <= 120 ? 4 : u.bpm <= 141 ? 6 : 8; float qs = u.spb / 4; var worth = new float[n]; var best = new float[n]; var back = new int[n]; int begin = v.k == 0 || v.a > 0 && v.n == 0 ? 0 : 8;
            for (int i = 0; i < n; i++)
            {
                int q = a + i; worth[i] = -99; best[i] = -999; back[i] = -1; float t = v.from + i * qs, hd = Hard(v, t); if (i < begin || i > n - 28 || i % 2 == 1 || !u.Heard(q) || hd < .7f && q % 4 != 0) continue; bool free = true; foreach (var w in words) { float s = (w.q - q) * qs; if (s < AIR + .06f && s > -w.len - .02f) free = false; } if (!free) continue;
                worth[i] = .5f + u.Low(q) * (q % 4 == 0 ? 1 : .7f) + u.High(q) * .5f + (u.Voice(q) >= 0 ? .5f : 0) + (u.Fresh(q) > 2.6f ? .2f : 0) - (q % 4 == 0 ? 0 : .35f) + mix.R(-.15f, .15f);
            }
            float Want(int i) { float b = (a + i) / 4f; int p = u.Part(b); float hd = Hard(v, v.from + i * qs), quick = Mathf.Max(least, Mathf.Lerp(8, least, (hd - .6f) / 2.6f)); switch (u.parts[p].kind) { case "intro": case "break": return hd < 3.4f ? 16 : hd < 5.2f ? 12 : 8; case "verse": return Mathf.Max(8, least); case "build": { float e = p + 1 < u.parts.Length ? u.parts[p + 1].at : u.end; return Mathf.Lerp(12, quick, (b - u.parts[p].at) / (e - u.parts[p].at)); } default: return quick; } }
            int top = -1; for (int i = 0; i < n; i++)
            {
                if (worth[i] < -50) continue; best[i] = worth[i] - (i - begin) * .02f; float want = Want(i); for (int j = Mathf.Max(0, i - 48); j <= i - least; j++) { if (worth[j] < -50) continue; float w = best[j] + worth[i] - .30f * Mathf.Abs(i - j - want); if (w > best[i]) { best[i] = w; back[i] = j; } }
                if (top < 0 || best[i] >= best[top]) top = i;
            }
            var way = new List<int>(); for (int i = top; i >= 0; i = back[i]) way.Add(a + i); way.Reverse(); return way;
        }
        void Lay(Leg v)
        {
            var u = v.u; float qs = u.spb / 4, t0 = v.At(0), ground = 0; var mix = new Rng(500 + v.k * 37 + (v.again ? 7 : 0) + lot); var words = Spoken(v); var way = Choose(v, words, mix); int word = 0; float At(int q) => t0 + q * qs;
            void Say_(float until) { while (word < words.Count && At(words[word].q) < until) { var w = words[word++]; Flat(At(w.q), ground); for (int k = 0; k < w.w.Length; k++) { Flat(laidTo + LETTER - .30f / V, ground, w.w[k]); Hole(laidTo + .30f / V); } Flat(laidTo + .1f, ground); } }
            for (int j = 0; j < way.Count; j++)
            {
                float t = At(way[j]), until = j + 1 < way.Count ? At(way[j + 1]) - t : 3, hd = Hard(v, t); Say_(t); int dice = mix.I(10); bool wordNext = word < words.Count && At(words[word].q) < t + until; bool roomy = until > .9f && !wordNext;
                Kind kind = hd < .8f ? Kind.Point : hd < 1.8f ? dice < 5 ? Kind.Gap : Kind.Point : hd < 3 ? dice < 4 ? Kind.Gap : dice < 6 && !wordNext ? Kind.Step : Kind.Point : dice < (hd > 7 ? 5 : 3) ? Kind.Twin : dice < (hd > 7 ? 6 : 5) && !wordNext ? Kind.Step : dice < 8 ? Kind.Gap : Kind.Point; if (kind == Kind.Step && ground > 1.5f) kind = Kind.Point; bool three = kind == Kind.Twin && hd > 7 && mix.Chance(Mathf.Min(.9f, .50f + .07f * (hd - 7))); float mid = t + AIR / 2; notes.Add(new Note { t = t, kind = kind });
                if (kind == Kind.Gap) { float g = hd < 2 ? .22f : Mathf.Min(.32f, .25f + .012f * hd); Flat(mid - g / 2, ground); Hole(mid + g / 2); Flat(mid + g / 2 + .05f, ground); }
                else if (kind == Kind.Step) { Flat(t + AIR * .45f, ground); ground += 1.1f; Flat(t + AIR * .45f + .05f, ground); }
                else { Flat(mid, ground); things.Add(new Thing { t = mid, h = ground, half = three ? .90f : kind == Kind.Twin ? .58f : .25f, n = three ? 3 : kind == Kind.Twin ? 2 : 1 }); }
                // back down where there is time for it, and what hangs down where nobody should jump
                if (roomy) { if (ground > 0) { Flat(t + .62f, ground); ground = 0; } else if (hd > 1 && until < 2.3f && j + 1 < way.Count && mix.Chance(Mathf.Min(.75f, .35f + .1f * hd))) { float at = t + (until + AIR) / 2; Flat(at, ground); things.Add(new Thing { t = at, h = ground, half = .30f, hang = true }); } }
                else if (wordNext && ground > 0) { Flat(t + .56f, ground); ground = 0; }
            }
            Say_(v.to); if (ground > 0) Flat(laidTo + .3f, ground); Flat(v.to, 0); notes.Sort((p, q) => p.t.CompareTo(q.t)); things.Sort((p, q) => p.t.CompareTo(q.t));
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
            if (Waits) { if (Snd.State(Now.i) == 1 && Snd.Song < waitTo) return; waitTo = 0; SetSong(song); return; }
            if (!Bot && !over) Taps(); Lively(dt); if (over) { lone += dt; if (preview && lone > 2.4f) Restart(true); return; } if (dt <= 0) return;
            before = song; song = (float)(Snd.Song - origin); if (song < before) song = before; Songs(); if (song > legs[^1].to - 6) { AddLeg(); Lay(legs[^1]); } float t = before; int guard = 0; while (t < song && guard++ < 200) { float h = Mathf.Min(H, song - t); t += h; Small(t, h); if (over) return; }
            int ph = Now.u.Part(Now.Beat(song)); if (ph != phase) { phase = ph; Part(Now.u.parts[ph].kind); }
            // in the first round half a place gives a layer back too
            if (!half && !Now.again && Now.n < 7 && Now.Beat(song) > Now.u.end / 2) { half = true; if (layers < 3) { layers++; bump = 1.5f; Say("INK BACK"); Snd.Play((int)Snds.Part, .6f); } }
            segs.RemoveAll(q => q.b < song - 3); things.RemoveAll(q => q.t < song - 3); while (notes.Count > 0 && nextNote > 0 && notes[0].t < song - 4) { notes.RemoveAt(0); nextNote--; gone++; } if (nextNote == 0 && !Bot) while (nextNote < notes.Count && notes[nextNote].t < song - 1) nextNote++;
        }
        /// <summary>How many notes have been taken off the front of the list.</summary>
        int gone;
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
            foreach (var n in notes) { if (n.passed) continue; if (n.t + AIR * .9f > t) break; n.passed = true; if (n.t < autoTo - .01f) continue; if (n.played && !n.hit) { streak++; best = Mathf.Max(best, streak); bool fine = Mathf.Abs(n.err) < SPOT; if (fine) spot++; int pay = (fine ? 30 : 15) + 5 * Mathf.Min(streak / 4, 8); AddScore(pay); Passed(n, fine, pay); } else streak = 0; }
            if (leg + 1 < legs.Count && t >= Now.to) { bool new_ = !legs[leg + 1].again; leg++; phase = -1; if (new_) { AddScore(500 * Mathf.Min(Now.n, 10)); half = false; if (Now.n < 7 || Now.n < 14 && Now.n % 2 == 0) layers = Mathf.Min(3, layers + 1); NewPlace(); } }
        }
        float fell = -9; string lastWhy = "";
        void Jump(float t)
        {
            air = true; vy = UP; turnTo += 90; Note hit = null; float near = .2f; foreach (var n in notes) { if (n.t > t + .3f) break; if (n.played || Mathf.Abs(n.t - t) >= near) continue; near = Mathf.Abs(n.t - t); hit = n; } if (hit != null) { hit.played = true; hit.err = t - hit.t; } Jumped(hit, t);
        }
        void Hurt(string why, float t)
        {
            lastWhy = why; safe = 1.1f; streak = 0; hits++; foreach (var n in notes) if (!n.passed && n.t <= t && t - n.t < .6f) n.hit = true; bool free = Now.k == 0 && Now.Beat(t) < 48 && hits <= 2 && !preview; if (!free) layers--; Hit(free); if (layers <= 0) End(why);
        }
        void End(string why) { how = why; over = true; lone = 0; Lost(); EndRun(); }
    }
}
