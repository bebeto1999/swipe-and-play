#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class BeatCube
    {
        Rng who1; int mine; float nextT, off; bool skips, falls;
        void Tick() { Thumb(Bridge.Ev.Down, 206, Hud.H * .8f); Thumb(Bridge.Ev.Up, 206, Hud.H * .8f); }
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("idle" or "pulse" or "half" or "random" or "beat" or "good" or "human" or "novice" or "poor")) return false; if (t < 0) { who1 = new Rng(500 + run); mine = 0; nextT = .3f; off = who1.R(0, B); Pick(who); return true; }
            if (who is "idle") return true; if (who is "pulse" or "half" or "random") { if (t > nextT + (who == "pulse" ? off : 0)) { Tick(); nextT += who == "pulse" ? B : who == "half" ? .13f : who1.R(.2f, 1); } return true; }
            // `beat`: jumps on every single beat, exactly in time
            if (who == "beat") { int k = Mathf.FloorToInt(song / B); if (k != mine && song > 0) { mine = k; Tick(); } return true; }
            if (who is not ("good" or "human" or "novice" or "poor")) return false; if (over) return true; while (mine < notes.Count && song > notes[mine].t + off) { if (!skips) Tick(); mine++; Pick(who); if (mine < notes.Count && song > notes[mine].t + .3f) continue; break; }
            // now and then one jumps where nobody should
            if (falls) foreach (var q in things) if (q.hang && !q.hit && Mathf.Abs(q.t - AIR / 2 - song) < .01f) { Tick(); falls = false; break; } return true;
        }
        void Pick(string who) { (float s, float miss, float jump) m = who switch { "good" => (.030f, .003f, .005f), "human" => (.052f, .02f, .03f), "novice" => (.085f, .06f, .10f), _ => (.12f, .12f, .2f) }; float a = who1.F() + who1.F() + who1.F() + who1.F() - 2; off = a * 1.73f * m.s + .01f; skips = who1.F() < m.miss; falls = who1.F() < m.jump; }
        /// <summary>`check=Track`: is every note's jump possible, and how early or late may it be; frame rates; the pause.</summary>
        public void Track(System.Action<string> log)
        {
            autoplay = false; string first = ""; foreach (float d in new[] { -.13f, -.11f, -.09f, -.06f, 0, .06f, .09f, .11f, .13f, .15f }) { var by = new int[6]; var bad = new int[6]; string why = ""; for (int k = 0; k < 6; k++) { seedOverride = 40 + k; from = 0; Restart(false); int i = 0, h0 = 0; float t = 0; while (!over && t < 130) { layers = 3; if (i < notes.Count && song + 1 / 240f >= notes[i].t + d) { by[(int)notes[i].kind]++; i++; Tick(); } Sim(1 / 120f); t += 1 / 120f; if (hits > h0) { h0 = hits; var n = notes[Mathf.Max(0, i - 1)]; bad[(int)n.kind]++; safe = Mathf.Min(safe, .5f); if (d == 0) first += $"\n  {lastWhy} part {part + 1} beat {song / B % BEATS:0.0}, note {n.kind} at {n.t / B % BEATS:0.0}, ground {y:0.0}"; } } why = how; } string s = ""; for (int k = 0; k < 6; k++) s += $" {(Kind)k} {bad[k]}/{by[k]}"; log($"TRACK taps {d * 1000:0} ms off: hits{s}; ends {why}"); } if (first != "") log("TRACK perfect taps that hit:" + first);
            foreach (float fps in new[] { 30f, 60f, 120f }) { seedOverride = 41; Restart(false); int i = 0; for (int k = 0; k < fps * 20; k++) { if (i < notes.Count && song + 1 / fps >= notes[i].t) { i++; Tick(); } Sim(1 / fps); } log($"TRACK at {fps}: after 20 s hits {hits}, score {Score}"); }
            { seedOverride = 41; Restart(false); int i = 0, gone = 0; bool jumpedBack = false; for (int k = 0; k < 60 * 16; k++) { if (k is 300 or 517 or 700) { float s = song; int l = layers; Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int j = 0; j < 90; j++) Sim(1 / 60f); if (Mathf.Abs(song - s) > .05f) jumpedBack = true; Tick(); Sim(1 / 60f); Sim(1 / 60f); log($"TRACK pause at {s:0.00}: goes on from {song:0.00}, waits {!jumpedBack}"); while (song < autoTo && gone++ < 600) Sim(1 / 60f); while (i < notes.Count && notes[i].t < song) i++; } if (i < notes.Count && song + 1 / 60f >= notes[i].t) { i++; Tick(); } Sim(1 / 60f); } log($"TRACK with three pauses: hits {hits}, score {Score}, streak {streak}"); }
            from = 0; seedOverride = 0;
        }
    }
}
#endif
