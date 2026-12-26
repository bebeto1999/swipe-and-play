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
        /// <summary>`check=Flee`: a sprout that cannot fall walks one way and takes no flower, with a gift owed from the start: how long is a night, and how much of it is slow?</summary>
        public void Flee(System.Action<string> log)
        {
            autoplay = false; foreach (var (name, d) in new[] { ("straight down", Vector2.down), ("straight up", Vector2.up), ("left", Vector2.left), ("standing", Vector2.zero) }) foreach (int gifts in new[] { 0, 1, 3 }) { seedOverride = 4; Restart(false); Send(Bridge.Ev.Down, 200, 300); if (d != Vector2.zero) Send(Bridge.Ev.Move, 200 + d.x * 50, 300 + d.y * 50); owed = gifts; float t = 0, slowly = 0; int pairs = 0, other = 0, a = -1, b = -1; bool open_ = false; while (phase == Phase.Night && t < 600) { hearts = 3; wet = 0; safe = 1; Sim(1 / 60f); t += 1 / 60f; if (slow > 0) slowly += 1 / 60f; if (flowers.Count > 0 && !open_) { pairs++; if (a >= 0 && ((int)flowers[0].g != a || (int)flowers[1].g != b)) other++; a = (int)flowers[0].g; b = (int)flowers[1].g; } open_ = flowers.Count > 0; } log($"FLEE {name}, {gifts} gifts owed: the night lasts {t:0.0} s (45 without a gift), {slowly:0.0} s of it slow; {pairs} times a pair opened, {other} times another one"); } seedOverride = 0;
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
            // a pause with thumbs on the glass; then the touch that goes on, dragged down
            foreach (int thumbs in new[] { 0, 1, 2 }) { seedOverride = 4; Restart(false); if (thumbs > 0) { Send(Bridge.Ev.Down, 100, 200); Send(Bridge.Ev.Move, 150, 200); } if (thumbs > 1) { Send(Bridge.Ev.Down2, 300, 200); Send(Bridge.Ev.Move2, 350, 200); } for (int i = 0; i < 30; i++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int i = 0; i < 20; i++) Sim(1 / 60f); var p0 = me; Send(Bridge.Ev.Down, 240, 300); for (int i = 0; i < 30; i++) Sim(1 / 60f); var p1 = me; Send(Bridge.Ev.Move, 240, 250); for (int i = 0; i < 40; i++) Sim(1 / 60f); log($"THUMBS pause with {thumbs} on the glass: the still touch that goes on walks {(p1 - p0).magnitude:0.00} m, dragged down it walks {me.x - p1.x:0.00}, {me.y - p1.y:0.00}"); Restart(false); if (thumbs > 0) { Send(Bridge.Ev.Down, 100, 200); Send(Bridge.Ev.Move, 150, 200); } if (thumbs > 1) { Send(Bridge.Ev.Down2, 300, 200); Send(Bridge.Ev.Move2, 350, 200); } for (int i = 0; i < 30; i++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int i = 0; i < 160; i++) Sim(1 / 60f); p0 = me; for (int i = 0; i < 30; i++) Sim(1 / 60f); log($"THUMBS pause with {thumbs} on the glass and nobody touches: walks {(me - p0).magnitude:0.00} m"); }
            // a hit: how much of the safe time is left when the push is over, and does a second one follow at once?
            int twice = 0, hits = 0; for (int k = 0; k < 40; k++) { seedOverride = 50 + k; Restart(false); float last = -9; int h = hearts; for (int i = 0; i < 3600 && !Over; i++) { Sim(1 / 60f); if (hearts < h) { hits++; if (T - last < SAFE - .05f) twice++; last = T; } h = hearts; } } log($"THUMBS standing still, 40 runs: {hits} hits, {twice} within the safe time after another"); seedOverride = 0;
        }
    }
}
#endif
