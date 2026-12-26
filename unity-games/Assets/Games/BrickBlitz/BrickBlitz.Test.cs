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
                (float late, float err, float speed) m = who switch { "good" => (.10f, .35f, 1000), "human" => (.18f, .75f, 720), "novice" => (.27f, 1.15f, 520), _ => (.36f, 1.7f, 400) }; if (t > nextT) { nextT = t + m.late; if (Coming(out float x, out float w)) { float far = Mathf.Clamp01(w * 1.6f); aim = x + (who1.F() + who1.F() + who1.F() - 1.5f) * m.err * (.35f + 1.3f * far); } } float want = (aim - barX) * PerUnit / 1.25f; if (Mathf.Abs(want) < 5) return true; px = thumbX + Mathf.Clamp(want, -m.speed / 60, m.speed / 60);
            }
            if (Mathf.Abs(px - thumbX) > .3f) { thumbX = px; Thumb(Bridge.Ev.Move, thumbX, Hud.H * .85f); } return true;
        }
        /// <summary>`check=Thumbs`: a change of thumbs without a gap, a palm that lay there first, and a pause before the first touch.</summary>
        public void Thumbs(System.Action<string> log)
        {
            autoplay = false; from = 0; void F(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } seedOverride = 5; Restart(false); F(60); float y = Hud.H * .8f; Thumb(Bridge.Ev.Down, 300, y); F(5); float a = barX; Thumb(Bridge.Ev.Move, 320, y); F(2); float b = barX; Thumb(Bridge.Ev.Down2, 100, y); F(5); float c = barX; Thumb(Bridge.Ev.Up, 320, y); F(5); float d = barX; Thumb(Bridge.Ev.Move2, 60, y); F(2); float e = barX; Thumb(Bridge.Ev.Down, 310, y); F(3); float f = barX; Thumb(Bridge.Ev.Up2, 60, y); F(3); Thumb(Bridge.Ev.Move, 330, y); F(2); float g = barX; Thumb(Bridge.Ev.Up, 330, y); F(2);
            log($"THUMBS first thumb 20 px: {b - a:0.00}; second lands {c - b:0.00}; first lifted {d - c:0.00}; second 40 px back: {e - d:0.00}; first lands again {f - e:0.00}, takes over, 20 px: {g - f:0.00}"); Restart(false); F(60); Thumb(Bridge.Ev.Down, 390, y); F(5); a = barX; Thumb(Bridge.Ev.Down2, 200, y); Thumb(Bridge.Ev.Move2, 240, y); F(3); log($"THUMBS a palm rests, the thumb slides 40 px: {barX - a:0.00}"); Thumb(Bridge.Ev.Up2, 240, y); Thumb(Bridge.Ev.Up, 390, y); F(2);
            Restart(false); F(60); bool was = begun; Send(Bridge.Ev.Pause, 0, 0); F(2); Send(Bridge.Ev.Resume, 0, 0); F(20); Thumb(Bridge.Ev.Down, 200, y); F(3); a = barX; Thumb(Bridge.Ev.Move, 230, y); F(3); log($"THUMBS paused before the first touch: begun {was} -> {begun}, 30 px: {barX - a:0.00}"); Thumb(Bridge.Ev.Up, 230, y); F(1); seedOverride = 0;
        }
        /// <summary>`check=Last`: the last ball is lost while the last glass is on its way down; and how long a ball needs from the lowest row to the bar in every window.</summary>
        public void Last(System.Action<string> log)
        {
            autoplay = false; string s = ""; for (int q = 1; q <= STAGES; q++) { from = q; seedOverride = 60; Restart(false); s += $" {q}: {room / Pace:0.00} s at first, {room / (stageT = 20, Speed).Speed:0.00} s late, rows {ph / PH * 100:0} %;"; } log($"LAST {Hud.H:0} high, from the lowest row to the bar{s}");
            int won = 0, lost = 0, held = 0, early = 0, hung = 0; for (int k = 0; k < 40; k++) { from = 1 + k % 5; seedOverride = 100 + k; Restart(false); Thumb(Bridge.Ev.Down, 200, 500); for (int i = 0; i < 60; i++) Sim(1 / 60f); int col = panes[k % panes.Count].col; bool stays = k % 4 == 3; Pane other = stays ? panes.Find(p => p.col != col) : null; panes.RemoveAll(p => p.col != col && p != other); panes.Sort((a, b) => a.y.CompareTo(b.y)); int st = stage; spare = 0; balls.Clear(); balls.Add(new Ball { p = new Vector2(4.5f, Floor - .9f), v = new Vector2(0, -9) }); var low = panes.Find(p => p != other); low.hits = 0; Break(low, new Vector2(low.x, low.y), false); barX = -3; float t = 0; while (!over && stage == st && t < 6) { Sim(1 / 60f); t += 1 / 60f; if (over && Loose()) early++; if (over && panes.Exists(p => !p.gone && !p.loose)) hung++; } if (stage > st) won++; else if (over) lost++; else held++; }
            log($"LAST ball lost while a column falls: {won} of 40 windows cleared by it, {lost} ended, {hung} of those because a pane still hung there, never decided {held}, ended with glass in the air {early}"); from = 0; seedOverride = 0;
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
