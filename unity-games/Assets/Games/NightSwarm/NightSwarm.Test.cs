#if UNITY_EDITOR
using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class NightSwarm
    {
        Rng who1; float nextT; bool holds; Vector2 want;
        public override bool Plays(string who, int run, float t)
        {
            // how long between two looks, how unsure, how far it looks ahead
            (float every, float noise, float far) m = who switch { "good" => (.10f, 0, 1), "human" => (.28f, .10f, .85f), "novice" => (.50f, .35f, .6f), "poor" => (.85f, .8f, .4f), "circle" or "line" or "idle" or "random" or "zigzag" => (.1f, 0, 0), _ => (0, 0, 0) }; if (m.every == 0) return false;
            if (t < 0) { who1 = new Rng(700 + run); nextT = .3f; holds = false; want = default; return true; } if (Over || who == "idle") return true; if (t < nextT) return true; nextT = t + m.every * who1.R(.7f, 1.4f);
            if (who == "circle") want = Turn(Vector2.up, t * (60 + 12 * (run % 6)) * (run % 2 == 0 ? 1 : -1)); else if (who == "line") want = Turn(Vector2.up, run * 45); else if (who == "random") { if (who1.Chance(.25f)) want = who1.Disc().normalized; } else if (who == "zigzag") want = Mathf.Repeat(t, 1.4f) < .7f ? Vector2.left : Vector2.right; else want = Think(m.noise, m.far);
            var at = new Vector2(206, 200); if (!holds) { Send(Bridge.Ev.Down, at.x, at.y); holds = true; } at += want * 46; Send(Bridge.Ev.Move, at.x, at.y); return true;
        }
        /// <summary>`check=Fingers`: does the sprout walk however the touch arrives, and does it go on when the hands change?</summary>
        public void Fingers(System.Action<string> log)
        {
            autoplay = false; string[] name = { "held to the right for 1 s", "down and moved in one frame, then held", "a tap in one frame", "second thumb takes over, first lifts", "first lifts and second comes in the same frame", "first lifts, comes again, 0.1 s between", "touch taken away by the phone", "still thumb" }; for (int w = 0; w < name.Length; w++)
            {
                seedOverride = 4; Restart(false); Send(Bridge.Ev.Down, 100, 200); if (w != 2 && w != 7) Send(Bridge.Ev.Move, 150, 200); if (w == 2) { Send(Bridge.Ev.Move, 150, 200); Send(Bridge.Ev.Up, 150, 200); } float slowest = 9, end; for (int i = 0; i < 60; i++)
                {
                    if (i == 30) switch (w) { case 3: Send(Bridge.Ev.Down2, 300, 200); Send(Bridge.Ev.Move2, 350, 200); break; case 4: Send(Bridge.Ev.Up, 150, 200); Send(Bridge.Ev.Down, 300, 200); Send(Bridge.Ev.Move, 350, 200); break; case 5: Send(Bridge.Ev.Up, 150, 200); break; case 6: Send(Bridge.Ev.Cancel, 150, 200); break; }
                    if (i == 33 && w == 3) Send(Bridge.Ev.Up, 150, 200); if (i == 36 && w == 5) { Send(Bridge.Ev.Down, 300, 200); Send(Bridge.Ev.Move, 350, 200); } Sim(1 / 60f); if (i > 20) slowest = Mathf.Min(slowest, vel.magnitude);
                }
                end = vel.magnitude; log($"THUMBS {name[w]}: walked {me.x:0.00} m, slowest {slowest:0.00} m/s, at the end {end:0.00} m/s");
            }
            // a hit: how much of the safe time is left when the push is over, and does a second one follow at once?
            int twice = 0, hits = 0; for (int k = 0; k < 40; k++) { seedOverride = 50 + k; Restart(false); float last = -9; int h = hearts; for (int i = 0; i < 3600 && !Over; i++) { Sim(1 / 60f); if (hearts < h) { hits++; if (T - last < SAFE - .05f) twice++; last = T; } h = hearts; } } log($"THUMBS standing still, 40 runs: {hits} hits, {twice} within the safe time after another"); seedOverride = 0;
        }
    }
}
#endif
