using System.Collections.Generic;
using System.Globalization;
using UnityEngine;

namespace Sap
{
    /// <summary>A recorded song as a list: when one hears what. The lists are written by tools/song-charts.mjs (see there); q is a quarter of a beat, counted from beat 0.</summary>
    public sealed class Sung
    {
        public readonly string name; public readonly float bpm, first, spb; public readonly int end; readonly string low, high, fresh;
        public readonly (int q, int len, int high)[] sung; public readonly (int q, int len, string w)[] words; public readonly (int at, string kind, float energy)[] parts; readonly int[] voice;
        public Sung(string name, float bpm, float first, int end, string parts, string low, string high, string fresh, string sung, string words)
        {
            this.name = name; this.bpm = bpm; this.first = first; this.end = end; spb = 60 / bpm; this.low = low; this.high = high; this.fresh = fresh; static int N(string s) => int.Parse(s, CultureInfo.InvariantCulture);
            var p = new List<(int, string, float)>(); foreach (var w in parts.Split(' ')) { var c = w.Split(':'); p.Add((N(c[0]), c[1], float.Parse(c[2], CultureInfo.InvariantCulture))); } this.parts = p.ToArray();
            var s = new List<(int, int, int)>(); if (sung != "") foreach (var w in sung.Split(' ')) { var c = w.Split(':'); s.Add((N(c[0]), N(c[1]), N(c[2]))); } this.sung = s.ToArray();
            var l = new List<(int, int, string)>(); if (words != "") foreach (var w in words.Split(' ')) { var c = w.Split(':'); l.Add((N(c[0]), N(c[1]), c[2])); } this.words = l.ToArray();
            voice = new int[end * 4]; for (int i = 0; i < voice.Length; i++) voice[i] = -1; for (int i = 0; i < this.sung.Length; i++) { int q = this.sung[i].q; if (q >= 0 && q < voice.Length && (voice[q] < 0 || this.sung[voice[q]].len < this.sung[i].len)) voice[q] = i; }
        }
        static float At(string s, int q) => q < 0 || q >= s.Length || s[q] == '.' ? 0 : (s[q] - '0') / 9f;
        /// <summary>The kick, and the snare and hats, at that quarter: 0 to 1.</summary>
        public float Low(int q) => At(low, q); public float High(int q) => At(high, q);
        /// <summary>How much new sound of any kind begins there, against the middle of the song (1).</summary>
        public float Fresh(int q) => At(fresh, q) * 6;
        /// <summary>The sung note that begins there, or -1.</summary>
        public int Voice(int q) => q < 0 || q >= voice.Length ? -1 : voice[q];
        /// <summary>Is something clearly heard at that quarter?</summary>
        public bool Heard(int q) => Low(q) >= .3f || High(q) >= .4f || Fresh(q) >= 1.9f || Voice(q) >= 0 && Fresh(q) >= 1.3f;
        public int Part(float beat) { int i = parts.Length - 1; while (i > 0 && parts[i].at > beat) i--; return i; }
        /// <summary>How long ago, in seconds, the last kick (or snare) was at that beat, and how strong it was.</summary>
        public (float ago, float how) Last(float beat, bool kick) { int q = Mathf.FloorToInt(beat * 4); for (int i = q; i > q - 7 && i >= 0; i--) { float v = kick ? Low(i) : Low(i) < .4f ? High(i) : 0; if (v >= (kick ? .45f : .7f)) return ((beat - i * .25f) * spb, v); } return (9, 0); }
    }
}
