using System;
using System.Collections.Generic;
using System.Globalization;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// The music: old tunes whose makers died long ago, written down here note by note and played by our own small instruments. A verse knows its
    /// melody and its chords; bass, drums and the rest are worked out from them. The tiles are taken from the melody, so every tile is a note one hears.
    /// </summary>
    public sealed partial class Quartetto
    {
        // name:length in beats (1 when left out); "-" is a rest; a bar line is only for the eye
        sealed class Tune { public string name, by; public float bpm; public int up, bar = 4; public string melody, chords; public float beats; public List<(float at, float len, int midi)> notes; public List<(int root, bool minor)> harmony; }
        static readonly Tune[] TUNES =
        {
            new() { name = "ODE TO JOY", by = "BEETHOVEN", bpm = 106, melody = "E5 E5 F5 G5 | G5 F5 E5 D5 | C5 C5 D5 E5 | E5:1.5 D5:.5 D5:2 | E5 E5 F5 G5 | G5 F5 E5 D5 | C5 C5 D5 E5 | D5:1.5 C5:.5 C5:2", chords = "C C C G C C C G C C C G Am F G C" },
            new() { name = "SWAN LAKE", by = "TCHAIKOVSKY", bpm = 96, melody = "E5:2 A4:.5 B4:.5 C5:.5 D5:.5 | E5:1.5 C5:.5 E5:1.5 C5:.5 | E5:1.5 A4:.5 C5:.5 A4:.5 F4:.5 C5:.5 | A4:2.5 D5:.5 C5:.5 B4:.5 | E5:2 A4:.5 B4:.5 C5:.5 D5:.5 | E5:1.5 C5:.5 E5:1.5 C5:.5 | E5:1.5 A4:.5 C5:.5 A4:.5 F4:.5 C5:.5 | A4:4", chords = "Am Am Am Am Am F Am E Am Am Am Am Am F Am Am" },
            new() { name = "A LITTLE NIGHT MUSIC", by = "MOZART", bpm = 122, melody = "G5:1.5 D5:.5 G5:1.5 D5:.5 | G5:.5 D5:.5 G5:.5 B5:.5 D6 - | C6:1.5 A5:.5 C6:1.5 A5:.5 | C6:.5 A5:.5 F#5:.5 A5:.5 D5 - | G5 G5:1.5 B5:.5 A5:.5 G5:.5 | G5:.5 F#5:.5 F#5:1.5 A5:.5 C6:.5 F#5:.5 | A5:.5 G5:.5 G5:1.5 B5:.5 A5:.5 G5:.5 | F#5 A5:.5 F#5:.5 G5:2", chords = "G G G G D D D D G G D D G G D G", up = -5 },
            new() { name = "CANON", by = "PACHELBEL", bpm = 104, melody = "F#5:2 E5:2 | D5:2 C#5:2 | B4:2 A4:2 | B4:2 C#5:2 | D5 F#5 A5 G5 | F#5 D5 F#5 E5 | D5 B4 D5 A5 | G5 B5 A5 G5 | F#5:.5 D5:.5 E5 C#5:.5 A4:.5 D5 | D5:2 C#5:2 | D5:4", chords = "D A Bm F#m G D G A D A Bm F#m G D G A D A G A D D", up = -2 },
            new() { name = "CAN-CAN", by = "OFFENBACH", bpm = 132, bar = 2, melody = "C5:2 | D5:.5 F5:.5 E5:.5 D5:.5 | G5 G5 | G5:.5 A5:.5 E5:.5 F5:.5 | D5 D5 | D5:.5 F5:.5 E5:.5 D5:.5 | C5:.5 C6:.5 B5:.5 A5:.5 | G5:.5 F5:.5 E5:.5 D5:.5 | C5:2 | D5:.5 F5:.5 E5:.5 D5:.5 | G5 G5 | G5:.5 A5:.5 E5:.5 F5:.5 | D5 D5 | D5:.5 F5:.5 E5:.5 D5:.5 | C5:.5 G5:.5 D5:.5 E5:.5 | C5:2", chords = "C G C C G G C G C G C C G G G C" },
            new() { name = "THE MOUNTAIN KING", by = "GRIEG", bpm = 132, melody = "A4:.5 B4:.5 C5:.5 D5:.5 E5:.5 C5:.5 E5 | D#5:.5 B4:.5 D#5 D5:.5 Bb4:.5 D5 | A4:.5 B4:.5 C5:.5 D5:.5 E5:.5 C5:.5 E5:.5 A5:.5 | G5:.5 E5:.5 C5:.5 E5:.5 G5:2 | E5:.5 F#5:.5 G#5:.5 A5:.5 B5:.5 G#5:.5 B5 | C6:.5 G#5:.5 C6 B5:.5 G#5:.5 B5 | E5:.5 F#5:.5 G#5:.5 A5:.5 B5:.5 G#5:.5 B5 | C6:.5 G#5:.5 C6 B5:2", chords = "Am Am B Bb Am Am C C E E E E E E E E" },
            new() { name = "TURKISH MARCH", by = "MOZART", bpm = 122, bar = 2, melody = "B4:.25 A4:.25 G#4:.25 A4:.25 C5 | D5:.25 C5:.25 B4:.25 C5:.25 E5 | F5:.25 E5:.25 D#5:.25 E5:.25 B5:.25 A5:.25 G#5:.25 A5:.25 | B5:.25 A5:.25 G#5:.25 A5:.25 C6 | A5:.5 C6:.5 B5:.5 A5:.5 | G5:.5 A5:.5 B5:.5 A5:.5 | G5:.5 A5:.5 B5:.5 A5:.5 | G5:.5 F#5:.5 E5 | B4:.25 A4:.25 G#4:.25 A4:.25 C5 | D5:.25 C5:.25 B4:.25 C5:.25 E5 | F5:.25 E5:.25 D#5:.25 E5:.25 B5:.25 A5:.25 G#5:.25 A5:.25 | B5:.25 A5:.25 G#5:.25 A5:.25 C6 | A5:.5 B5:.5 C6:.5 B5:.5 | A5:.5 G#5:.5 A5:.5 E5:.5 | F5:.5 D5:.5 C5 | B4:.75 A4:.25 A4", chords = "Am Am Am Am Am Em Em Em Am Am Am Am Am Am Dm Am" },
        };

        // The sung song (Shell/songs/quartetto.mp3, our own words): exactly 100 beats a minute, beat 0 at this second of the file. Every tile is
        // beat / how many milliseconds later it is really heard (the players of the recording are free) / how high, 0 to 3 / how long in seconds, when it is long.
        // Four sections, each as hard as the old tune that would play at that time.
        const float BEAT0 = .1f, SONG_END = 78, LOUD = 1.7f; static readonly Tune SUNG = new() { name = "COMING HOME", by = "OUR OWN SONG", bpm = 100 }; static readonly int[] SONG_FROM = { 1, 33, 65, 93 };
        static readonly string[] SONG =
        {
            "1/0/3 4.5/11/0 6/-25/2 7/11/2 8.5/0/1 12/-24/2 13.75/0/2/0.75 15.5/21/1 17/0/0 18.5/7/0 20.5/-5/2 21.25/0/2 22.5/0/1 23.75/0/2 28.25/24/2/1.03 30/0/2 31/0/1 32.75/0/0",
            "33.75/-38/1 34.75/60/2 36.25/-47/2 37/0/1 38/0/2 39.5/-8/0 42/-10/3 43.75/-7/0 45/-20/1 46/-20/0/0.89 47.5/-34/1 49/-34/3 50/-35/3 52/-33/2 53/-33/2 54/-33/2 55.25/-32/0 56.75/-20/1/0.75 58/-13/3 59/-13/1 60/-9/0",
            "65.75/23/1 67/-64/1 68.75/-23/2/0.90 70.5/-23/0 71.25/-9/2 72/-6/1 72.75/-2/0 73.75/2/1/0.75 75/5/2 76/4/1 77/3/1 78/1/2 79/-55/3 80/4/3 80.75/-12/2 81.5/3/3 82.5/0/2 84/3/0 86/0/2 87/4/3 88/-17/2 89/-4/3 90/-5/1 91/-6/0 92/-8/0",
            "93/-9/1 93.75/0/2 94.5/-6/3 95.75/-7/1 97/-10/0 97.75/-26/1 98.5/-5/1/0.75 100/-49/3 100.75/0/3 101.5/1/2/0.90 104/1/2 104.75/2/1/0.75 106/-2/1 107/2/0 107.75/2/1/0.75 109/4/2 110/8/1/0.74 111.25/1/2 112/0/0 113/-1/3 114/2/3 116/4/2 117/-2/1 118/4/2 119.25/-2/1 120/4/3 120.75/5/2/1.05 122.5/1/1 124/-1/2 124.75/0/1/0.90",
        };

        static int Midi(string s) { int i = 1, n = "C D EF G A B".IndexOf(s[0]); if (s[i] == '#') { n++; i++; } else if (s[i] == 'b') { n--; i++; } return n + 12 * (s[i] - '0' + 1); }
        static void Read(Tune u)
        {
            if (u.notes != null) return; u.notes = new(); u.harmony = new(); float at = 0;
            foreach (var w in u.melody.Split(' ')) { if (w == "|" || w == "") continue; int c = w.IndexOf(':'); float len = c < 0 ? 1 : float.Parse(w.Substring(c + 1), CultureInfo.InvariantCulture); if (w[0] != '-') u.notes.Add((at, len, Midi(w) + u.up)); at += len; }
            u.beats = at; foreach (var w in u.chords.Split(' ')) { bool minor = w.EndsWith("m"); string r = minor ? w.Substring(0, w.Length - 1) : w; u.harmony.Add(((Midi(r + "4") + u.up + 120) % 12, minor)); }
        }

        const int BASS = 1, PLUCK = 2, PAD = 3, VOICE = 4, KICK = 8, SNARE = 9, HAT = 10, PIANO = 11, LONG = 13, THUD = 20, WRONG = 21, GOLD = 22, HEART = 23, CHEER = 24, END = 25, TICK = 26;
        const int MELODY = 1;
        struct Note { public float t, vol, pitch, pan; public int id, bus, layer; }
        readonly List<Note> notes = new(); int nextNote;
        static float Up(int semis) => Mathf.Pow(2, semis / 12f);
        void Play(float t, int id, float vol, float pitch, int layer = 0, int bus = 0, float pan = 0) => notes.Add(new Note { t = t, id = id, vol = vol, pitch = pitch, layer = layer, bus = bus, pan = pan });

        /// <summary>Everything but the melody: the bass and a drum always play; plucked strings, a snare, a pad and a high answer join as the crowd warms up.</summary>
        void Backing(Tune u, float t0, float spb)
        {
            for (int i = 0; i * 2 < u.beats; i++)
            {
                var (root, minor) = u.harmony[Mathf.Min(i, u.harmony.Count - 1)]; float t = t0 + i * 2 * spb; int low = 36 + (root + 4) % 12 - 4, third = minor ? 3 : 4, mid = 60 + (root + 5) % 12 - 5;
                Play(t, BASS, .50f, Up(low - 40)); Play(t + spb, BASS, .34f, Up(low + (i % 2 == 0 ? 7 : 12) - 40)); Play(t, KICK, .55f, 1); Play(t + spb, KICK, .30f, 1, 1); Play(t + spb, SNARE, .30f, 1, 2);
                for (int k = 0; k < 4; k++) { int s = k switch { 0 => 0, 1 => 7, 2 => 12, _ => 12 + third - 12 }; Play(t + k * spb / 2, PLUCK, .17f, Up(mid + s - 60), 1, 0, -.3f); Play(t + k * spb / 2, HAT, k % 2 == 1 ? .22f : .12f, 1, 1, 0, .25f); }
                Play(t, PAD, .13f, Up(mid - 60), 2, 0, -.2f); Play(t, PAD, .11f, Up(mid + third - 60), 2, 0, .2f); Play(t, PAD, .10f, Up(mid + 7 - 60), 2);
                Play(t + spb * .5f, PLUCK, .11f, Up(mid + 12 + third - 60), 3, 0, .4f); Play(t + spb * 1.5f, PLUCK, .11f, Up(mid + 19 - 60), 3, 0, .4f);
            }
        }

        // one sung tone: a few harmonics, each as loud as the mouth's shape lets it
        static float Sung(float t, float hz, float f1, float f2, float decay)
        {
            float v = 0, ph = t * hz + .0035f * Mathf.Sin(t * 33) * Mathf.Min(1, t * 3) * hz / 33; for (int h = 1; h <= 7; h++) { float f = hz * h, a = 1 / (1 + Sq((f - f1) / 180)) + .55f / (1 + Sq((f - f2) / 260)) + .10f / h; v += a * Mathf.Sin(6.2831853f * h * ph); }
            return v * Mathf.Min(1, t * 55) * Mathf.Exp(-t / decay) * .55f;
        }
        static float Sq(float x) => x * x;
        protected override void DefineSounds(Synth s)
        {
            float C5 = Synth.Hz(72);
            s.Sfx(BASS, .9f, t => Song.Bass(t, Synth.Hz(40), 1) * .8f); s.Sfx(PLUCK, .6f, t => Song.Pluck(t, Synth.Hz(60), 1) * .8f); s.Sfx(PAD, 1.7f, t => Song.Pad(t, Synth.Hz(60), 1) * Mathf.Clamp01((1.7f - t) * 2) * .8f);
            float[] f1 = { 430, 700, 560, 380 }, f2 = { 900, 1150, 1750, 2300 }; for (int i = 0; i < 4; i++) { int k = i; s.Sfx(VOICE + k, .55f, t => Sung(t, C5, f1[k], f2[k], .22f) * .8f); s.Sfx(LONG + k, 1.8f, t => Sung(t, C5, f1[k], f2[k], 1.3f) * .62f * Mathf.Clamp01((1.8f - t) * 3)); }
            s.Sfx(KICK, .3f, t => Song.Kick(t, 0, 0) * .9f); s.Sfx(SNARE, .22f, t => Song.Snare(t, 0, 0) * .7f); s.Sfx(HAT, .08f, t => Song.Hat(t, 0, 0));
            s.Sfx(PIANO, 1.1f, t => (Synth.Sin(t, C5) * Mathf.Exp(-t * 3.4f) + .42f * Synth.Sin(t, C5 * 2.001f) * Mathf.Exp(-t * 5) + .16f * Synth.Sin(t, C5 * 3.003f) * Mathf.Exp(-t * 8) + .06f * Synth.Sin(t, C5 * 5.02f) * Mathf.Exp(-t * 14)) * Mathf.Min(1, t * 500) * .62f);
            s.Sfx(THUD, .35f, t => (Synth.Slide(t, 210, 70, 18) + .25f * Synth.Noise()) * Mathf.Exp(-t * 13) * .8f); s.Sfx(WRONG, .3f, t => (Synth.Sin(t, 185) + Synth.Sin(t, 196) + .3f * Synth.Sin(t, 555)) * Mathf.Exp(-t * 12) * .4f);
            s.Sfx(GOLD, .8f, t => (Synth.Bell(t, 1568, 3.5f, 1.2f, .3f) + Synth.Bell(t - .07f, 2093, 3.5f, 1.2f, .4f)) * .4f); s.Sfx(HEART, .9f, t => (Synth.Bell(t, 784, 2, .8f, .3f) + Synth.Bell(t - .09f, 988, 2, .8f, .3f) + Synth.Bell(t - .18f, 1175, 2, .8f, .4f)) * .35f);
            s.Sfx(CHEER, 1.5f, t => { float e = Mathf.Min(1, t * 7) * Mathf.Exp(-t * 2.2f), clap = Mathf.Pow(Mathf.Abs(Mathf.Sin(t * 47 + 3 * Mathf.Sin(t * 13))), 8); return Synth.Noise() * e * (.10f + .34f * clap); });
            s.Sfx(END, 1.5f, t => (Synth.Slide(t, 330, 160, 2.2f) + .4f * Synth.Slide(t, 660, 318, 2.2f)) * (1 + .3f * Mathf.Sin(t * 30)) * Mathf.Exp(-t * 2.1f) * .45f); s.Sfx(TICK, .07f, t => Song.Click(t, 0, 0) * .7f);
        }
    }
}
