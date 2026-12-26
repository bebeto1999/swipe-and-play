#if UNITY_EDITOR
using System;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: `shot game=ZestyLoop check=Pausing` and `check=Late`.</summary>
    public sealed partial class ZestyLoop
    {
        void To(int f) { seedOverride = 5; Restart(false); Sim(1 / 60f); fruit = f; mult = 5; snaps = 1; NewFruit(); time = 5; }
        /// <summary>Paused while peeling, resumed, and touched again r seconds after that.</summary>
        public void Pausing(Action<string> log)
        {
            autoplay = false; foreach (int f in new[] { 0, 6, 9 }) { string s = ""; foreach (float r in new[] { .3f, .8f, 1.5f, 2.3f, 9f }) { To(f); bumps.Clear(); Send(Bridge.Ev.Down, 200, 300); for (int i = 0; i < 40; i++) Sim(1 / 60f); int was = snaps; Send(Bridge.Ev.Pause, 0, 0); Send(Bridge.Ev.Resume, 0, 0); bool d = false; for (float t = 0; t < 4; t += 1 / 60f) { if (t >= r && !d) { d = true; Send(Bridge.Ev.Down, 200, 300); } Sim(1 / 60f); if (snaps > was) break; } s += $" {r}: {(snaps > was ? "SNAP" : "kept")};"; } log($"PAUSING fruit {f + 1}, finger back after{s}"); }
        }
        /// <summary>The player forgets to lift, hears BONK! and lets go r seconds later, then presses again .8 s after that: how many slices does it cost?</summary>
        /// <summary>A pause while the blade is rightly up over a bump, then the touch that goes on, and the finger stays: is the bump hit?</summary>
        public void Bumps(Action<string> log)
        {
            int n = 0, hit = 0, plain = 0, off = 0; const float H = 1 / 60f; for (int run = 0; run < 400 && n < 60; run++) foreach (bool pause in new[] { true, false })
            {
                autoplay = true; seedOverride = 5 + run * 3; Restart(false); bool there = false; float from = 2 + run * .13f % 20; for (int i = 0; i < 2400 && !ended; i++) { Sim(H); if (T > from && attached && change <= 0 && !on && bumps.Exists(b => !b.passed && at > b.a + .05f * spin && at < b.b - .15f * spin)) { there = true; break; } } if (!there) break;
                autoplay = false; int s0 = snaps, f0 = fruit; if (pause) { n++; Send(Bridge.Ev.Pause, 0, 0); Send(Bridge.Ev.Resume, 0, 0); for (int i = 0; i < 40; i++) Sim(H); } Send(Bridge.Ev.Down, 206, 300); float end = -1; foreach (var b in bumps) if (!b.passed && at < b.b) { end = b.b + .1f * spin; break; } for (int i = 0; i < 90 && at < end && fruit == f0; i++) Sim(H); if (snaps > s0) { if (pause) hit++; else plain++; } else if (pause && !on) off++;
            }
            autoplay = false; log($"BUMPS {n} pauses over a bump: the touch that goes on hits it {hit} times (without a pause such a touch hits {plain} times), the blade is still off after it {off} times");
        }
        public void Late(Action<string> log)
        {
            autoplay = false; foreach (int f in new[] { 0, 5, 9 }) { string s = ""; foreach (float r in new[] { .2f, .3f, .4f, .5f, .7f }) { int lost = 0, n = 0; for (int k = 0; k < 20; k++) { seedOverride = 5 + k; To(f); if (f == 0) { bumps.Clear(); bumps.Add(new Bump { a = 1, b = 1.12f }); } int first = -1; for (int i = 0; i < bumps.Count; i++) if (first < 0 && i + 1 < bumps.Count && bumps[i + 1].a - bumps[i].b < .3f) first = i; if (first < 0) first = 0; for (int i = 0; i < first; i++) { var b = bumps[i]; b.passed = true; bumps[i] = b; } slices = 9; Send(Bridge.Ev.Down, 200, 300); bool gone = false, back = false; float hit = -1; int s0 = slices; for (float t = 0; t < 12 && (hit < 0 || T - hit < r + .8f); t += 1 / 60f) { Sim(1 / 60f); if (hit < 0 && snaps > 1) hit = T; if (hit >= 0 && !gone && T - hit >= r) { gone = true; Send(Bridge.Ev.Up, 200, 300); } } Send(Bridge.Ev.Up, 200, 300); Sim(1 / 60f); n++; lost += s0 - slices; _ = back; } s += $" {r}: {lost / (float)n:0.0};"; } log($"LATE fruit {f + 1}, slices lost when the finger goes up after{s}"); }
        }
    }
}
#endif
