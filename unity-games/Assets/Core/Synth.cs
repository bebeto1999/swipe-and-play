using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Every sound is made here, from sums and noise, on the phone: nothing is downloaded and nothing is borrowed.</summary>
    public sealed class Synth
    {
        public const int RATE = 32000;
        struct Job { public int id; public bool loop; public Func<IEnumerable<float[]>> make; }
        readonly List<Job> jobs = new List<Job>();
        static int noise = 22222;
        static float N() { noise = noise * 196314165 + 907633515; return noise / 2147483648f; }

        public void Sfx(int id, float secs, Func<float, float> f)
        {
            jobs.Add(new Job { id = id, make = () => One(secs, f) });
        }
        static IEnumerable<float[]> One(float secs, Func<float, float> f)
        {
            var d = new float[(int)(secs * RATE)]; for (int i = 0; i < d.Length; i++) { d[i] = Mathf.Clamp(f(i / (float)RATE), -1, 1); if (i % 500 == 499 && Late) yield return null; }
            int tail = Mathf.Min(400, d.Length); for (int i = 0; i < tail; i++) d[d.Length - 1 - i] *= i / (float)tail;
            yield return d;
        }
        /// <summary>A sound that goes on without an end (a fire, voices), made in parts so that no frame waits for it.</summary>
        public void Loop(int id, IEnumerable<float[]> parts) => jobs.Add(new Job { id = id, loop = true, make = () => parts });
        public void Music(int id, Song s) => jobs.Add(new Job { id = id, loop = true, make = s.Render });

        // ---- the player may already be playing while the sounds are made: work a few thousandths of a second, then let a frame pass
        static readonly System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew(); static double since; const double SPELL = 12;
        static void Rest() => since = clock.Elapsed.TotalMilliseconds;
        /// <summary>This frame has worked long enough: whoever makes a long sound yields null now.</summary>
        public static bool Late => clock.Elapsed.TotalMilliseconds - since > SPELL;
        public IEnumerator Render()
        {
            // the short effects first: each can be heard as soon as it is made; what goes on and on, and the music, after them
            Rest(); for (int turn = 0; turn < 2; turn++) foreach (var j in jobs)
            {
                if (j.loop != (turn == 1)) continue;
                float[] last = null;
                foreach (var part in j.make()) { if (part != null) last = part; else { yield return null; Rest(); } }
                Bridge.SndLoad(j.id, last, RATE, j.loop); if (!j.loop) Snd.Made(j.id);
                if (Late) { yield return null; Rest(); }
            }
            jobs.Clear(); Snd.ready = true; if (Snd.wantMusic) Snd.StartMusic();
        }

        // ---- building blocks for effects
        public static float Sin(float t, float hz) => Mathf.Sin(t * hz * 6.2831853f);
        public static float Env(float t, float a, float d) => t < a ? t / a : Mathf.Exp(-(t - a) / d);
        public static float Noise() => N();
        /// <summary>A tone whose pitch slides from f0 to f1 with rate k.</summary>
        public static float Slide(float t, float f0, float f1, float k) => Mathf.Sin(6.2831853f * (f1 * t + (f0 - f1) * (1 - Mathf.Exp(-k * t)) / k));
        public static float Hz(float midi) => 440 * Mathf.Pow(2, (midi - 69) / 12f);
        /// <summary>A small bell or marimba: two sines, the second one short.</summary>
        public static float Bell(float t, float hz, float ratio, float mod, float decay) => t < 0 ? 0 : Mathf.Sin(6.2831853f * hz * t + mod * Mathf.Exp(-t * 9 / decay) * Mathf.Sin(6.2831853f * hz * ratio * t)) * Mathf.Exp(-t / decay) * Mathf.Min(1, t * 400);
    }

    /// <summary>A looped song: instruments write notes into one buffer, tails wrap round so the loop has no seam.</summary>
    public sealed class Song
    {
        public float bpm = 110; public int bars = 8; public float gain = .5f;
        public delegate float Voice(float t, float hz, float len);
        struct Note { public Voice v; public float beat, len, midi, vol, tail; }
        readonly List<Note> notes = new List<Note>();
        public void Add(Voice v, float beat, float len, float midi, float vol, float tail = .4f) => notes.Add(new Note { v = v, beat = beat, len = len, midi = midi, vol = vol, tail = tail });

        public IEnumerable<float[]> Render()
        {
            float spb = 60 / bpm; int total = Mathf.RoundToInt(bars * 4 * spb * Synth.RATE); var d = new float[total];
            foreach (var n in notes)
            {
                int at = Mathf.RoundToInt(n.beat * spb * Synth.RATE); float len = n.len * spb; int c = (int)((len + n.tail) * Synth.RATE); float hz = Synth.Hz(n.midi);
                for (int i = 0; i < c; i++)
                {
                    float t = i / (float)Synth.RATE, a = t < len ? 1 : 1 - (t - len) / n.tail; d[(at + i) % total] += n.v(t, hz, len) * n.vol * a; if (i % 500 == 499 && Synth.Late) yield return null;
                }
            }
            // A short room, then a soft ceiling.
            int d1 = (int)(.113f * Synth.RATE), d2 = (int)(.187f * Synth.RATE); float lp = 0;
            for (int pass = 0; pass < 1; pass++) for (int i = 0; i < total; i++) { float w = d[i < d1 ? i - d1 + total : i - d1] * .13f + d[i < d2 ? i - d2 + total : i - d2] * .09f; lp += (w - lp) * .35f; d[i] += lp; if (i % 2000 == 1999 && Synth.Late) yield return null; }
            if (Synth.Late) yield return null;
            for (int i = 0; i < total; i++) { float x = d[i] * gain; d[i] = x / (1 + Mathf.Abs(x)) * 1.2f; if (i % 2000 == 1999 && Synth.Late) yield return null; }
            yield return d;
        }

        // ---- voices
        public static float Pluck(float t, float hz, float len) { float e = Mathf.Exp(-t * 5.5f), b = Mathf.Exp(-t * 16); return (Synth.Sin(t, hz) + .45f * b * Synth.Sin(t, hz * 2) + .25f * b * Synth.Sin(t, hz * 3.01f)) * e * Mathf.Min(1, t * 300); }
        public static float Marimba(float t, float hz, float len) => (Synth.Sin(t, hz) * Mathf.Exp(-t * 7) + .3f * Synth.Sin(t, hz * 3.93f) * Mathf.Exp(-t * 26)) * Mathf.Min(1, t * 500);
        public static float Glass(float t, float hz, float len) => Synth.Bell(t, hz, 3.5f, 1.6f, .55f);
        public static float Pad(float t, float hz, float len) { float a = Mathf.Min(1, t * 2.2f); return a * (Synth.Sin(t, hz * 1.003f) + Synth.Sin(t, hz * .997f) + .35f * Synth.Sin(t, hz * 2.002f) + .12f * Synth.Sin(t, hz * 3)) * .4f; }
        public static float Bass(float t, float hz, float len) { float s = Synth.Sin(t, hz); return (s + .35f * Synth.Sin(t, hz * 2) + .12f * Synth.Sin(t, hz * 3)) * Mathf.Exp(-t * 2.2f) * Mathf.Min(1, t * 160); }
        public static float Lead(float t, float hz, float len) { float vib = 1 + .004f * Mathf.Sin(t * 34) * Mathf.Min(1, t * 4); float p = t * hz * vib; p -= Mathf.Floor(p); float tri = 4 * Mathf.Abs(p - .5f) - 1; return (tri * .75f + (p < .5f ? .18f : -.18f)) * Mathf.Min(1, t * 90) * (0.55f + .45f * Mathf.Exp(-t * 5)); }
        public static float Kick(float t, float hz, float len) => Synth.Slide(t, 160, 46, 34) * Mathf.Exp(-t * 9);
        static float hp;
        public static float Hat(float t, float hz, float len) { float n = Synth.Noise(), o = n - hp; hp = n; return o * Mathf.Exp(-t * 60) * .5f; }
        public static float Shaker(float t, float hz, float len) { float n = Synth.Noise(), o = n - hp; hp = n; return o * Mathf.Min(1, t * 60) * Mathf.Exp(-t * 26) * .4f; }
        public static float Snare(float t, float hz, float len) => (Synth.Noise() * .6f * Mathf.Exp(-t * 20) + Synth.Slide(t, 260, 170, 30) * .6f * Mathf.Exp(-t * 22));
        public static float Clap(float t, float hz, float len) { float e = t < .024f ? Mathf.Exp(-(t % .008f) * 260) : Mathf.Exp(-(t - .024f) * 22); return Synth.Noise() * e * .55f; }
        public static float Snap(float t, float hz, float len) => (Synth.Noise() * .4f + Synth.Sin(t, 1900) * .5f) * Mathf.Exp(-t * 90);
        public static float Click(float t, float hz, float len) => Synth.Sin(t, 1250) * Mathf.Exp(-t * 110);
    }

    /// <summary>Playing sounds, with small pitch changes so repeats never sound the same.</summary>
    public static class Snd
    {
        public const int MUSIC = 0;
        /// <summary>Set by the harness only: a preview's sounds are written down for its clip. In the game a preview is silent.</summary>
        public static bool recorded;
        public static bool muted = true, ready, wantMusic; public static float musicVol = .5f;
        static readonly double[] last = new double[64]; static double now; public static double Time => now;
        public static void Step(float dt) => now += dt;
        static readonly bool[] made = new bool[64]; public static void Made(int id) => made[id] = true;
        // ---- a song on the audio clock: Song is the time heard right now, At plays a note at such a time, Bus turns a group of them down, Cut stops what is planned
        public static double Song => Bridge.SongNow();
        public static void At(int id, double when, float vol, float pitch, int bus = 0, float pan = 0) { if (ready && !muted) Bridge.SongAt(id, when, vol, pitch, bus, pan); }
        public static void Bus(int bus, float vol, float secs) { if (ready && !muted) Bridge.SongBus(bus, vol, secs); }
        public static void Cut() => Bridge.SongCut();
        /// <summary>The game's recorded song, a file beside the build ("song" in Shell/<Game>.json): 0 there is none for this run (also with the sound or the phone's data off: play the synth's), 1 on its way, 2 ready.</summary>
        public static int Track => muted ? 0 : Bridge.SongFile();
        /// <summary>Plays it so that its second `from` is heard when Song says `at`. The page joins it late, from inside, if the sound is not awake yet. Cut stops it: start it again after a pause.</summary>
        public static void PlayTrack(double at, float from, float vol, int bus = 0) { if (!muted) Bridge.SongTrack(at, from, vol, bus); }
        // ---- a list of recorded songs ("songs" in Shell/<Game>.json), one after another without a gap
        /// <summary>How song i stands: 0 none for now (no file, sound or data off), 1 on its way, 2 ready, 3 it did not come (asking again tries once more).</summary>
        public static int State(int i) => muted ? 0 : Bridge.SongState(i);
        /// <summary>Asks for song i. Only the last one asked for and those that still sound stay unpacked.</summary>
        public static void Want(int i) { if (!muted) Bridge.SongWant(i); }
        /// <summary>Song i joins what is planned: its second `from` is heard when Song says `at`. It plays to its end, or until EndSong. Cut stops all.</summary>
        public static void AddSong(int i, double at, float from, float vol) { if (!muted) Bridge.SongAdd(i, at, from, vol); }
        /// <summary>The song added last fades away from then on.</summary>
        public static void EndSong(double at, float fade) { if (!muted) Bridge.SongEnd(at, fade); }
        /// <summary>How far ahead of the heard time notes are handed over: a third of a second, and the way to the ear on top (slow headphones, cars, televisions).</summary>
        public static float Ahead => .35f + Bridge.SongLag();
        public static void Play(int id, float vol = 1, float pitch = 1, float gap = .03f, float pan = 0)
        {
            if (muted || !ready && !made[id]) return; if (now - last[id] < gap && now >= last[id]) return; last[id] = now; Bridge.SndPlay(id, vol, pitch, pan);
        }
        /// <summary>Up the scale with every step of a combo: a major pentatonic.</summary>
        public static float Step5(int n) { int[] s = { 0, 2, 4, 7, 9 }; n = Mathf.Clamp(n, 0, 17); return Mathf.Pow(2, (s[n % 5] + 12 * (n / 5)) / 12f); }
        public static void StartMusic() { wantMusic = true; if (ready && !muted) Bridge.SndLoop(MUSIC, musicVol, 1); }
        public static void StopMusic() { wantMusic = false; if (ready) Bridge.SndFade(MUSIC, 0, 1, .2f); }
        public static void Duck(float vol, float pitch, float secs) { if (ready && !muted) Bridge.SndFade(MUSIC, musicVol * vol, pitch, secs); }
        public static void Loop(int id, float vol, float pitch) { if (!ready || muted) return; if (id != MUSIC) loops[id] = pitch; Bridge.SndFade(id, vol, pitch, .08f); }
        static readonly System.Collections.Generic.Dictionary<int, float> loops = new();
        /// <summary>The picture stands still: wheels, wind and the like are silent until the game sets them again in its next step. The music plays on.</summary>
        public static void Hush() { if (ready && !muted) foreach (var l in loops) Bridge.SndFade(l.Key, 0, l.Value, .08f); }
        public static void StartLoop(int id) { if (ready && !muted) Bridge.SndLoop(id, 0, 1); }
    }
}
