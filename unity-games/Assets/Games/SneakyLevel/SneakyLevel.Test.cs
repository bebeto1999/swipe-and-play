#if UNITY_EDITOR
using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class SneakyLevel
    {
        Rng who1; float nextT; bool wasGround;
        void Tap() { Send(Bridge.Ev.Down, 200, 300); Send(Bridge.Ev.Up, 200, 300); }
        public override bool Plays(string who, int run, float t)
        {
            if (who is "mash" or "random" or "beat" or "idle") { if (t < 0) { who1 = new Rng(300 + run); nextT = .5f; return true; } if (who == "idle" || t < nextT) return true; nextT = t + (who == "mash" ? .2f : who == "beat" ? .62f : who1.R(.15f, 1.1f)); Tap(); return true; }
            (float sigma, float fall) m = who switch { "good" => (.028f, .03f), "human" => (.045f, .25f), "novice" => (.070f, .45f), "poor" => (.11f, .65f), _ => (0, 0) }; if (m.sigma == 0) return false; if (t < 0) { nextT = 0; return true; }
            if (phase == Phase.Play && t > nextT && Due(false, m.sigma, m.fall)) { nextT = t + .25f; Tap(); } return true;
        }
        /// <summary>`check=Rooms`: can every room be done with perfect taps, how wide is the window of each trick, and what do touches of every kind do?</summary>
        public void Rooms(System.Action<string> log)
        {
            autoplay = false; int bad = 0, seen = 0; string what = ""; for (int k = 0; k < 400; k++) { from = 1 + k % 30; seedOverride = 1 + k; Restart(false); float t = 0; int start = level; while (level == start && !Over && t < 40 && fooled == 0) { if (phase == Phase.Play && Due(false, 0, 0)) Tap(); Sim(1 / 60f); t += 1 / 60f; } seen++; if (fooled > 0 || t >= 40) { bad++; foreach (var q in traps) if (q.hurt) what += $" {q.k}@{start + 1}"; if (t >= 40) what += $" stuck@{start + 1}"; } } log($"ROOMS {seen} rooms with perfect taps: {bad} went wrong{what}");
            foreach (K kind in System.Enum.GetValues(typeof(K))) foreach (float fps in new[] { 30f, 60f, 120f })
            {
                // taps at every distance: which ones get past?
                float lo = 9, hi = -9; int good = 0; for (float at = -.2f; at < 3.2f; at += .05f) { from = 1; seedOverride = 5; Restart(false); traps.Clear(); tickets.Clear(); Put(kind, 1, kind == K.Spring ? 2.3f : 5); tickets.Clear(); floor = 1; dir = -1; x = X(1, .5f); y = Y(1); ground = true; phase = Phase.Play; jumps = 1; bool tapped = false; for (int i = 0; i < fps * 4 && !traps[0].passed && fooled == 0; i++) { float a = (traps[0].x - x) * dir; if (!tapped && a < at) { tapped = true; Tap(); } Sim(1 / fps); } if (fooled == 0 && traps[0].passed) { good++; lo = Mathf.Min(lo, at); hi = Mathf.Max(hi, at); } } log($"ROOMS {kind} at {fps}: {good} of 68 tap distances get past, from {lo:0.00} to {hi:0.00}");
            }
            string[] name = { "down and up in one frame", "down only", "second thumb while the first rests", "a little early, still in the air", "down before the curtain is up", "taken away by the phone", "a drag" }; for (int w = 0; w < name.Length; w++) { int n = 0; for (int k = 0; k < 20; k++) { from = 1; seedOverride = 9 + k; Restart(false); for (int i = 0; i < (w == 4 ? 4 + k : 40 + k); i++) Sim(1 / 60f); if (w == 2) { Send(Bridge.Ev.Down, 100, 300); for (int i = 0; i < 60; i++) Sim(1 / 60f); } if (w == 3) { Tap(); for (int i = 0; i < 32; i++) Sim(1 / 60f); } int j = jumps; if (w is 0 or 3 or 4) Tap(); if (w == 1) Send(Bridge.Ev.Down, 200, 300); if (w == 2) { Send(Bridge.Ev.Down2, 300, 300); Send(Bridge.Ev.Up2, 300, 300); } if (w == 5) { Send(Bridge.Ev.Down, 200, 300); Send(Bridge.Ev.Cancel, 200, 300); } if (w == 6) { Send(Bridge.Ev.Down, 200, 300); Send(Bridge.Ev.Move, 300, 300); Send(Bridge.Ev.Up, 300, 300); } for (int i = 0; i < 12; i++) Sim(1 / 60f); n += jumps - j; } log($"ROOMS {name[w]}: {n} jumps in 20 tries"); }
            foreach (int fingers in new[] { 0, 1, 2 }) { int n = 0, after = 0; for (int k = 0; k < 20; k++) { from = 1; seedOverride = 9; Restart(false); for (int i = 0; i < 44 + k; i++) Sim(1 / 60f); if (fingers > 0) Send(Bridge.Ev.Down, 100, 300); if (fingers > 1) Send(Bridge.Ev.Down2, 300, 300); for (int i = 0; i < 50; i++) Sim(1 / 60f); int j = jumps; Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int i = 0; i < 20; i++) Sim(1 / 60f); Tap(); for (int i = 0; i < 12; i++) Sim(1 / 60f); n += jumps - j; j = jumps; for (int i = 0; i < 40 && !ground; i++) Sim(1 / 60f); if (phase == Phase.Play) { Tap(); Sim(1 / 60f); Sim(1 / 60f); after += jumps - j; } else after++; } log($"ROOMS paused with {fingers} fingers down: the touch that goes on jumps {n} times in 20 tries, the next one {after}"); }
            from = 0; seedOverride = 0;
        }
    }
}
#endif
