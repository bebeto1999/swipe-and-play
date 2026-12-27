using System.Collections.Generic;
using System.Globalization;
using UnityEngine;

namespace Sap
{
    /// <summary>The tunes and the band. All of them are older than a hundred years; the arrangements and every sound are made here.</summary>
    public sealed partial class Bopalong
    {
        // name:length in beats (1 when left out); "-" is a rest, "~" holds the note before it; a bar line only helps the eye: check=Tunes counts what lies between two of them
        sealed class Tune { public string name, by; public float bpm; public int up, per = 2, bar = 4; public string melody, chords; public float beats; public List<(float at, float len, int midi)> notes; public List<(int root, bool minor)> harmony; }
        static readonly Tune[] TUNES =
        {
            new() { name = "TWINKLE, TWINKLE", by = "OLD FRENCH TUNE", bpm = 124, bar = 4, melody =
                "C5 C5 G5 G5 | A5 A5 G5:2 | F5 F5 E5 E5 | D5 D5 C5:2 | G5 G5 F5 F5 | E5 E5 D5:2 | G5 G5 F5 F5 | E5 E5 D5:2 | C5 C5 G5 G5 | A5 A5 G5:2 | F5 F5 E5 E5 | D5 D5 C5:2",
                chords = "C C F C F C G C C F C G C F C G C C F C F C G C" },
            new() { name = "MINUET IN G", by = "PETZOLD", bpm = 126, per = 3, bar = 3, melody =
                "D5 G4:.5 A4:.5 B4:.5 C5:.5 | D5 G4 G4 | E5 C5:.5 D5:.5 E5:.5 F#5:.5 | G5 G4 G4 | C5 D5:.5 C5:.5 B4:.5 A4:.5 | B4 C5:.5 B4:.5 A4:.5 G4:.5 | F#4 G4:.5 A4:.5 B4:.5 G4:.5 | A4:3 | " +
                "D5 G4:.5 A4:.5 B4:.5 C5:.5 | D5 G4 G4 | E5 C5:.5 D5:.5 E5:.5 F#5:.5 | G5 G4 G4 | C5 D5:.5 C5:.5 B4:.5 A4:.5 | B4 C5:.5 B4:.5 A4:.5 G4:.5 | A4 B4:.5 A4:.5 G4:.5 F#4:.5 | G4:3",
                chords = "G G C G Am G D D G G C G Am G D G" },
            new() { name = "MORNING MOOD", by = "GRIEG", bpm = 150, per = 3, bar = 6, melody =
                "G5 E5 D5 C5 D5 E5 | G5 E5 D5 C5 D5:.5 E5:.5 D5:.5 E5:.5 | G5 E5 G5 A5 E5 A5 | G5 E5 D5 C5:3 | G5 E5 D5 C5 D5 E5 | G5 E5 D5 C5 D5:.5 E5:.5 D5:.5 E5:.5 | G5 E5 G5 A5 E5 A5 | G5 E5 D5 C5:3",
                chords = "C C C C C Am C C C C C C C F C C" },
            new() { name = "THE ENTERTAINER", by = "JOPLIN", bpm = 88, bar = 2, melody =
                "-:1.5 D4:.25 D#4:.25 | E4:.25 C5:.5 E4:.25 C5:.5 E4:.25 C5:.25 | ~:1.25 C5:.25 D5:.25 D#5:.25 | E5:.25 C5:.25 D5:.25 E5:.5 B4:.25 D5:.5 | C5:1.5 D4:.25 D#4:.25 | " +
                "E4:.25 C5:.5 E4:.25 C5:.5 E4:.25 C5:.25 | ~:1.5 A4:.25 G4:.25 | F#4:.25 A4:.25 C5:.25 E5:.5 D5:.25 C5:.25 A4:.25 | D5:1.5 D4:.25 D#4:.25 | " +
                "E4:.25 C5:.5 E4:.25 C5:.5 E4:.25 C5:.25 | ~:1.25 C5:.25 D5:.25 D#5:.25 | E5:.25 C5:.25 D5:.25 E5:.5 B4:.25 D5:.5 | C5:1.5 C5:.25 D5:.25 | " +
                "E5:.25 C5:.25 D5:.25 E5:.5 C5:.25 D5:.25 C5:.25 | E5:.25 C5:.25 D5:.25 E5:.5 C5:.25 D5:.25 C5:.25 | E5:.25 C5:.25 D5:.25 E5:.5 B4:.25 D5:.5 | C5:2",
                chords = "C C C G C C Am D G C C G C C C G C" },
            new() { name = "FOR ELISE", by = "BEETHOVEN", bpm = 146, per = 3, bar = 3, melody =
                "-:2 E5:.5 D#5:.5 | E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 | A4 -:.5 C4:.5 E4:.5 A4:.5 | B4 -:.5 E4:.5 G#4:.5 B4:.5 | C5 -:.5 E4:.5 E5:.5 D#5:.5 | E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 | A4 -:.5 C4:.5 E4:.5 A4:.5 | B4 -:.5 E4:.5 C5:.5 B4:.5 | " +
                "A4 -:.5 B4:.5 C5:.5 D5:.5 | E5:1.5 G4:.5 F5:.5 E5:.5 | D5:1.5 F4:.5 E5:.5 D5:.5 | C5:1.5 E4:.5 D5:.5 C5:.5 | B4 -:.5 E4:.5 E5:.5 D#5:.5 | " +
                "E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 | A4 -:.5 C4:.5 E4:.5 A4:.5 | B4 -:.5 E4:.5 G#4:.5 B4:.5 | C5 -:.5 E4:.5 E5:.5 D#5:.5 | E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 | A4 -:.5 C4:.5 E4:.5 A4:.5 | B4 -:.5 E4:.5 C5:.5 B4:.5 | A4:3",
                chords = "Am Am Am E Am Am Am E Am C G Am E Am Am E Am Am Am E Am" },
            new() { name = "SYMPHONY 40", by = "MOZART", bpm = 150, bar = 2, melody =
                "- Eb5:.5 D5:.5 | D5 Eb5:.5 D5:.5 | D5 Eb5:.5 D5:.5 | D5 Bb5 | - Bb5:.5 A5:.5 | G5 G5:.5 F5:.5 | Eb5 Eb5:.5 D5:.5 | C5 C5 | - D5:.5 C5:.5 | C5 D5:.5 C5:.5 | C5 D5:.5 C5:.5 | C5 A5 | - A5:.5 G5:.5 | F#5 F#5:.5 Eb5:.5 | D5 D5:.5 C5:.5 | Bb4 Bb4",
                chords = "Gm Gm Gm Gm Gm Gm Cm Cm D D D D D D Gm Gm" },
            new() { name = "WILLIAM TELL", by = "ROSSINI", bpm = 132, bar = 2, melody =
                "-:1.5 G4:.25 G4:.25 | G4:.5 G4:.25 G4:.25 G4:.5 G4:.25 G4:.25 | C5:.5 D5:.5 E5:.5 G4:.25 G4:.25 | G4:.5 G4:.25 G4:.25 C5:.5 E5:.25 E5:.25 | D5:.5 B4:.5 G4:.5 G4:.25 G4:.25 | G4:.5 G4:.25 G4:.25 G4:.5 G4:.25 G4:.25 | C5:.5 D5:.5 E5:.5 C5:.25 E5:.25 | G5:1.25 F5:.25 E5:.25 D5:.25 | C5:.5 E5:.5 C5:.5 G4:.25 G4:.25 | " +
                "G4:.5 G4:.25 G4:.25 G4:.5 G4:.25 G4:.25 | C5:.5 D5:.5 E5:.5 G4:.25 G4:.25 | G4:.5 G4:.25 G4:.25 C5:.5 E5:.25 E5:.25 | D5:.5 B4:.5 G4:.5 G4:.25 G4:.25 | G4:.5 G4:.25 G4:.25 G4:.5 G4:.25 G4:.25 | C5:.5 D5:.5 E5:.5 C5:.25 E5:.25 | G5:1.25 F5:.25 E5:.25 D5:.25 | C5:.5 E5:.5 C5",
                chords = "C C C C G C C G C C C C G C C G C" },
        };

        // The sung song (Shell/songs/bopalong.mp3, our own words): exactly 130 beats a minute, beat 0 at this second of the file. Its drums hit as strongly between
        // the beats as on them, so a hop may take one, one and a half or two beats. The notes are only the way of the road (up is right): a path of our own,
        // calm for eight bars, in two sections as hard as the old tunes that would play at that time. No band and no melody of ours sounds with it.
        const float BEAT0 = .529f, SONG_END = 44.1f, LOUD = 1.5f; static readonly int[] SONG_FROM = { 0, 52 };
        static readonly Tune[] SUNG =
        {
            new() { name = "FRIDAY CAME", by = "OUR OWN SONG", bpm = 130, chords = "C", melody =
                "C5:2 C5:2 | D5:2 E5 E5 | F5:2 E5:2 | D5:2 D5 C5 | C5 D5 E5:2 | E5 F5 G5:2 | G5 G5 F5 E5 | E5:2 D5:2 | D5:1.5 E5:1.5 E5 | F5 G5 G5:2 | F5:1.5 E5:1.5 E5 | D5 D5 E5 F5 | E5 D5:3" },
            new() { name = "", by = "", bpm = 130, chords = "C", melody =
                "E5 G5 A5 G5 | C6:1.5 A5:1.5 G5 | E5 F5 G5:2 | D5 F5 A5 F5 | E5:1.5 G5:1.5 E5 | C5 D5 E5 G5 | A5:2 G5 E5 | F5:1.5 A5:1.5 C6 | B5 G5 E5 D5 | C5 E5 G5:2 | A5 G5:1.5 E5:1.5" },
        };

        static int Midi(string s) { int i = 1, n = "C D EF G A B".IndexOf(s[0]); if (s[i] == '#') { n++; i++; } else if (s[i] == 'b') { n--; i++; } return n + 12 * (s[i] - '0' + 1); }
        static void Read(Tune u)
        {
            if (u.notes != null) return; u.notes = new(); u.harmony = new(); float at = 0;
            foreach (var w in u.melody.Split(' ')) { if (w == "|" || w == "") continue; int c = w.IndexOf(':'); float len = c < 0 ? 1 : float.Parse(w.Substring(c + 1), CultureInfo.InvariantCulture); if (w[0] == '~') { var z = u.notes[^1]; u.notes[^1] = (z.at, z.len + len, z.midi); } else if (w[0] != '-') u.notes.Add((at, len, Midi(w) + u.up)); at += len; }
            u.beats = at; foreach (var w in u.chords.Split(' ')) { bool minor = w.EndsWith("m"); string r = minor ? w.Substring(0, w.Length - 1) : w; u.harmony.Add(((Midi(r + "4") + u.up + 120) % 12, minor)); }
        }

        // ---- the instruments of the melody: the road you take at a fork decides which one plays on
        const int MARIMBA = 0, BOX = 1, TRUMPET = 2, WHISTLE = 3, HARP = 4, ACCORDION = 5, VOICES = 6;
        static readonly string[] VOICE_NAME = { "MARIMBA", "MUSIC BOX", "TRUMPET", "WHISTLE", "HARP", "ACCORDION" };
        static readonly float[] VOICE_VOL = { .62f, .50f, .34f, .42f, .62f, .34f };
        const int BASS = 1, PLUCK = 2, PAD = 3, KICK = 4, SNARE = 5, HAT = 6, BOP = 7, STAR = 8, FINE = 9, SHORT = 10, LONG = 20, FALL = 30, CLOUD = 31, TURN = 32, SPRING = 33, NEWSKY = 34, WOBBLE = 35, PAD1 = 36, PAD2 = 37;
        const int MELODY = 1;
        struct Note { public float t, vol, pitch, pan, len; public int id, bus, layer; }
        readonly List<Note> notes = new(); int nextNote;
        static float Up(int semis) => Mathf.Pow(2, semis / 12f);
        void Play(float t, int id, float vol, float pitch, int layer = 0, int bus = 0, float pan = 0) => notes.Add(new Note { t = t, id = id, vol = vol, pitch = pitch, layer = layer, bus = bus, pan = pan });

        /// <summary>Bass and a soft drum always play; plucked strings, a snare, a pad and a high answer join in as the streak grows.</summary>
        void Backing(Tune u, float t0, float spb)
        {
            for (int i = 0; i * u.per < u.beats; i++)
            {
                var (root, minor) = u.harmony[Mathf.Min(i, u.harmony.Count - 1)]; float t = t0 + i * u.per * spb, chord = u.per * spb; int low = 36 + (root + 4) % 12 - 4, third = minor ? 3 : 4, mid = 60 + (root + 5) % 12 - 5;
                Play(t, BASS, .50f, Up(low - 40)); Play(t, KICK, .50f, 1);
                for (int b = 1; b < u.per; b++) { if (b == u.per - 1) Play(t + b * spb, BASS, .30f, Up(low + (i % 2 == 0 ? 7 : 12) - 40)); foreach (int s in new[] { 0, third, 7 }) Play(t + b * spb, PLUCK, .15f, Up(mid + s - 60), 0, 0, -.25f); Play(t + b * spb, SNARE, .26f, 1, 2); }
                for (int k = 0; k < u.per * 2; k++) { Play(t + k * spb / 2, HAT, k % 2 == 1 ? .22f : .12f, 1, 1, 0, .25f); if (k % 2 == 1) Play(t + k * spb / 2, PLUCK, .12f, Up(mid + 12 + (k == 1 ? 0 : k == 3 ? third : 7) - 60), 1, 0, .35f); }
                void Pad(int midi, float vol, float pan) { float p = Up(midi - 60); Play(t, 1.7f / p <= chord + .15f ? PAD : 1.1f / p <= chord + .15f ? PAD2 : PAD1, vol, p, 2, 0, pan); } Pad(mid, .13f, -.2f); Pad(mid + third, .11f, .2f); Pad(mid + 7, .10f, 0); // never longer than its chord
                Play(t + spb * .5f, PLUCK, .11f, Up(mid + 12 + third - 60), 3, 0, .4f); Play(t + spb * 1.5f, PLUCK, .11f, Up(mid + 19 - 60), 3, 0, -.4f);
            }
        }

        static float Horn(float t, float hz) { float v = 0, open = Mathf.Min(1, t * 22); for (int h = 1; h <= 8; h++) v += Synth.Sin(t, hz * h * (1 + .003f * Mathf.Sin(t * 34) * Mathf.Min(1, t * 3))) / Mathf.Pow(h, 1.5f - .7f * open); return v * Mathf.Min(1, t * 45) * .42f; }
        static float Whistle(float t, float hz) { float vib = .006f * Mathf.Sin(t * 36) * Mathf.Min(1, t * 4) * hz / 36; return (Mathf.Sin(6.2831853f * (hz * t + vib)) + .10f * Synth.Sin(t, hz * 2) + .05f * Synth.Noise()) * Mathf.Min(1, t * 40) * .75f; }
        static float Squeeze(float t, float hz) { float v = 0; foreach (float d in new[] { .996f, 1.004f }) for (int h = 1; h <= 6; h++) v += Synth.Sin(t, hz * d * h) * (h == 1 ? 1 : h == 2 ? .7f : h == 3 ? .45f : .22f); return v * Mathf.Min(1, t * 30) * .26f; }
        protected override void DefineSounds(Synth s)
        {
            float C5 = Synth.Hz(72);
            s.Sfx(BASS, .9f, t => Song.Bass(t, Synth.Hz(40), 1) * .8f); s.Sfx(PLUCK, .5f, t => Song.Pluck(t, Synth.Hz(60), 1) * .8f); s.Sfx(PAD, 1.7f, t => Song.Pad(t, Synth.Hz(60), 1) * Mathf.Clamp01((1.7f - t) * 2) * .8f); s.Sfx(PAD2, 1.1f, t => Song.Pad(t, Synth.Hz(60), 1) * Mathf.Clamp01((1.1f - t) * 3) * .8f); s.Sfx(PAD1, .6f, t => Song.Pad(t + .46f, Synth.Hz(60), 1) * Mathf.Min(1, t * 7) * Mathf.Clamp01((.6f - t) * 5) * .8f);
            s.Sfx(KICK, .3f, t => Song.Kick(t, 0, 0) * .9f); s.Sfx(SNARE, .22f, t => Song.Snare(t, 0, 0) * .7f); s.Sfx(HAT, .08f, t => Song.Hat(t, 0, 0));
            s.Sfx(SHORT + MARIMBA, .7f, t => Song.Marimba(t, C5, 1) * .8f); s.Sfx(SHORT + BOX, 1.4f, t => (Synth.Bell(t, C5 * 2, 4.02f, .9f, .6f) + .35f * Synth.Bell(t, C5 * 4, 3, .5f, .25f)) * .55f); s.Sfx(SHORT + HARP, 1.5f, t => (Synth.Sin(t, C5) + .5f * Synth.Sin(t, C5 * 2) * Mathf.Exp(-t * 5) + .3f * Synth.Sin(t, C5 * 3) * Mathf.Exp(-t * 9)) * Mathf.Exp(-t * 3) * Mathf.Min(1, t * 400) * .6f);
            for (int i = 0; i < 2; i++) { float len = i == 0 ? .42f : 1.7f, fall = i == 0 ? 5f : .9f; int at = i == 0 ? SHORT : LONG; System.Func<float, float> e = t => Mathf.Exp(-t * fall) * Mathf.Clamp01((len - t) * 9); s.Sfx(at + TRUMPET, len, t => Horn(t, C5) * e(t)); s.Sfx(at + WHISTLE, len, t => Whistle(t, C5) * e(t)); s.Sfx(at + ACCORDION, len, t => Squeeze(t, C5) * e(t)); }
            s.Sfx(BOP, .16f, t => (Synth.Slide(t, 330, 150, 30) + .25f * Synth.Noise() * Mathf.Exp(-t * 70)) * Mathf.Exp(-t * 26) * .8f); s.Sfx(STAR, .6f, t => (Synth.Bell(t, 1568, 3, .8f, .3f) + Synth.Bell(t - .05f, 2349, 3, .8f, .3f)) * .4f); s.Sfx(FINE, .5f, t => Synth.Bell(t, C5 * 2, 3.5f, 1, .25f) * .5f);
            s.Sfx(FALL, 1.1f, t => (Synth.Slide(t, 620, 130, 2.6f) + .3f * Synth.Slide(t, 1240, 262, 2.6f)) * (1 + .35f * Mathf.Sin(t * 40)) * Mathf.Exp(-t * 2.4f) * .5f); s.Sfx(CLOUD, .8f, t => (Synth.Slide(t, 220, 700, 5) * Mathf.Exp(-t * 5) + .3f * Synth.Noise() * Mathf.Exp(-t * 14)) * .6f);
            s.Sfx(TURN, .8f, t => (Synth.Bell(t, 784, 2, .8f, .3f) + Synth.Bell(t - .08f, 1175, 2, .8f, .4f)) * .4f); s.Sfx(SPRING, .6f, t => Mathf.Sin(6.2831853f * (260 * t + 260 * t * t) + 2.2f * Mathf.Sin(t * 95)) * Mathf.Exp(-t * 6) * .5f);
            s.Sfx(NEWSKY, 1.4f, t => { float v = 0; for (int i = 0; i < 5; i++) v += Synth.Bell(t - i * .07f, 784 * Mathf.Pow(2, new[] { 0, 4, 7, 12, 16 }[i] / 12f), 3, .7f, .4f); return v * .2f + Synth.Noise() * .05f * Mathf.Sin(Mathf.Min(1, t) * 3.14f); }); s.Sfx(WOBBLE, .3f, t => Synth.Sin(t, 190 + 40 * Mathf.Sin(t * 60)) * Mathf.Exp(-t * 11) * .5f);
        }
    }
}
