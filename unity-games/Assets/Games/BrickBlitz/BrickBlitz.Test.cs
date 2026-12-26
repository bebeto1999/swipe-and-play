#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class BrickBlitz
    {
        Rng who1; float thumbX, aim, seenAt, nextT, plan; bool downYet;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("idle" or "still" or "sweep" or "random" or "good" or "human" or "novice" or "poor")) return false; if (t < 0) { who1 = new Rng(800 + run); thumbX = 206; aim = 0; seenAt = nextT = 0; downYet = false; plan = 0; return true; } if (who == "idle") return true;
            if (!downYet) { if (t < .9f) return true; downYet = true; Thumb(Bridge.Ev.Down, 206, Hud.H * .85f); return true; } if (who == "still") return true;
            float px; if (who == "sweep") px = 206 + 170 * Mathf.Sin(t * (1.2f + .25f * (run % 8))); else if (who == "random") { if (t > nextT) { nextT = t + who1.R(.2f, .9f); plan = who1.R(40, 370); } px = Mathf.MoveTowards(thumbX, plan, 900 / 60f); }
            else
            {
                // sees where the ball goes with a delay and an error, and moves the thumb there at its own speed
                (float late, float err, float speed) m = who switch { "good" => (.10f, .35f, 1000), "human" => (.18f, .75f, 720), "novice" => (.27f, 1.15f, 520), _ => (.36f, 1.7f, 400) }; if (t > nextT) { nextT = t + m.late; if (Coming(out float x, out float w)) { float far = Mathf.Clamp01(w * 1.6f); aim = x + (who1.F() + who1.F() + who1.F() - 1.5f) * m.err * (.35f + 1.3f * far); } } float want = (aim - barX) * 41.2f / 1.25f; if (Mathf.Abs(want) < 5) return true; px = thumbX + Mathf.Clamp(want, -m.speed / 60, m.speed / 60);
            }
            if (Mathf.Abs(px - thumbX) > .3f) { thumbX = px; Thumb(Bridge.Ev.Move, thumbX, Hud.H * .85f); } return true;
        }
        /// <summary>`check=Glass`: how long a window takes and what the last panes do, frame rates, the bar under the thumb, the pause.</summary>
        public void Glass(System.Action<string> log)
        {
            autoplay = true; for (int q = 1; q <= STAGES; q++) { float sum = 0, most = 0; int lost = 0, falls = 0; for (int k = 0; k < 12; k++) { from = q; seedOverride = 60 + k; Restart(false); float t = 0; int s = stage, b0 = broken, pts = Score; int sp = spare; while (!over && stage == s && t < 90) { Sim(1 / 60f); t += 1 / 60f; } sum += t; most = Mathf.Max(most, t); lost += Mathf.Max(0, sp - spare); falls = Mathf.Max(falls, best); } log($"GLASS window {q}: {sum / 12:0.0} s on average, longest {most:0.0} s, balls lost {lost} in 12, longest row {falls}"); }
            autoplay = false; foreach (float fps in new[] { 30f, 60f, 120f }) { from = 1; seedOverride = 5; Restart(false); Thumb(Bridge.Ev.Down, 200, 700); for (int i = 0; i < fps * 4; i++) { if (i == (int)fps) Thumb(Bridge.Ev.Move, 150, 700); Sim(1 / fps); } log($"GLASS at {fps}: after 4 s bar at {barX:0.00}, score {Score}, balls {balls.Count}, spare {spare}, ball at {balls[0].p.x:0.0},{balls[0].p.y:0.0}"); Thumb(Bridge.Ev.Up, 150, 700); Sim(1 / 60f); }
            { from = 1; seedOverride = 5; Restart(false); for (int i = 0; i < 60; i++) Sim(1 / 60f); Thumb(Bridge.Ev.Down, 200, 700); for (int i = 0; i < 40; i++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); var a = balls[0].p; float x0 = barX; for (int i = 0; i < 90; i++) Sim(1 / 60f); bool still = a == balls[0].p; Thumb(Bridge.Ev.Down, 60, 500); for (int i = 0; i < 3; i++) Sim(1 / 60f); float x1 = barX; Thumb(Bridge.Ev.Move, 101.2f, 500); for (int i = 0; i < 2; i++) Sim(1 / 60f); log($"GLASS pause: waits {still}, the bar stays when the thumb comes back elsewhere {Mathf.Abs(x1 - x0) < .01f}, then follows: {barX - x1:0.00} for 41 px"); Thumb(Bridge.Ev.Up, 100, 500); Sim(1 / 60f); }
            from = 0; seedOverride = 0;
        }
    }
}
#endif
