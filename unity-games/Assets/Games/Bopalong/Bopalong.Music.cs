using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>The sounds of the ball and the road. The music is recorded (Bopalong.Songs.cs, Shell/songs/bopalong): there is no tune and no band of the synth's any more.</summary>
    public sealed partial class Bopalong
    {
        const int VOICES = 6; // the colours of the two ways at a fork
        const int HAT = 6, BOP = 7, STAR = 8, FALL = 30, CLOUD = 31, TURN = 32, SPRING = 33, WOBBLE = 35;
        struct Note { public float t, vol; public int id; }
        readonly List<Note> notes = new(); int nextNote;
        void Play(float t, int id, float vol) => notes.Add(new Note { t = t, id = id, vol = vol });

        protected override void DefineSounds(Synth s)
        {
            s.Sfx(HAT, .08f, t => Song.Hat(t, 0, 0));
            s.Sfx(BOP, .16f, t => (Synth.Slide(t, 330, 150, 30) + .25f * Synth.Noise() * Mathf.Exp(-t * 70)) * Mathf.Exp(-t * 26) * .8f); s.Sfx(STAR, .6f, t => (Synth.Bell(t, 1568, 3, .8f, .3f) + Synth.Bell(t - .05f, 2349, 3, .8f, .3f)) * .4f);
            s.Sfx(FALL, 1.1f, t => (Synth.Slide(t, 620, 130, 2.6f) + .3f * Synth.Slide(t, 1240, 262, 2.6f)) * (1 + .35f * Mathf.Sin(t * 40)) * Mathf.Exp(-t * 2.4f) * .5f); s.Sfx(CLOUD, .8f, t => (Synth.Slide(t, 220, 700, 5) * Mathf.Exp(-t * 5) + .3f * Synth.Noise() * Mathf.Exp(-t * 14)) * .6f);
            s.Sfx(TURN, .8f, t => (Synth.Bell(t, 784, 2, .8f, .3f) + Synth.Bell(t - .08f, 1175, 2, .8f, .4f)) * .4f); s.Sfx(SPRING, .6f, t => Mathf.Sin(6.2831853f * (260 * t + 260 * t * t) + 2.2f * Mathf.Sin(t * 95)) * Mathf.Exp(-t * 6) * .5f);
            s.Sfx(WOBBLE, .3f, t => Synth.Sin(t, 190 + 40 * Mathf.Sin(t * 60)) * Mathf.Exp(-t * 11) * .5f);
        }
    }
}
