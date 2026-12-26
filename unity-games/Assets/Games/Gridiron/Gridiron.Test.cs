#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class Gridiron
    {
        Rng who1; float nextT, thumb = 200; int planned; float plannedT;
        /// <summary>A thumb on a place of the picture (y from above, as drawn). A real touch counts y from below: it is turned here, and only here.</summary>
        void TapAt(Vector2 seen) { Send(Bridge.Ev.Down, seen.x, Hud.H - seen.y); Send(Bridge.Ev.Up, seen.x, Hud.H - seen.y); }
        public override bool Plays(string who, int run, float t)
        {
            if (who is "idle" or "tap" or "random" or "wiggle") { if (t < 0) { who1 = new Rng(500 + run); nextT = .5f; return true; } if (who == "idle" || t < nextT) return true; if (who == "tap") { nextT = t + .3f; TapAt(new Vector2(206, Hud.H * .45f)); } else if (who == "random") { nextT = t + .3f; TapAt(new Vector2(who1.R(20, 390), who1.R(Hud.H * .2f, Hud.H * .8f))); } else { nextT = t + .05f; float x = 206 + 120 * Mathf.Sin(t * 5); if (((int)(t / .05f)) % 10 == 0) { Send(Bridge.Ev.Up, x, Hud.H * .45f); Send(Bridge.Ev.Down, x, Hud.H * .45f); } else Send(Bridge.Ev.Move, x, Hud.H * .45f); } return true; }
            (float slack, float react, float wrong, float blind) m = who switch { "good" => (.12f, .20f, .03f, .02f), "human" => (.05f, .28f, .12f, .10f), "novice" => (0, .36f, .25f, .25f), "poor" => (0, .45f, .4f, .45f), _ => (-1, 0, 0, 0) }; if (m.slack < 0) return false; if (t < 0) { nextT = 0; planned = -1; who1 = new Rng(900 + run); thumb = 200; return true; }
            if (phase == Phase.Set) { planned = -1; plannedT = 0; thumb = 200; }
            if (phase == Phase.Pocket && playT > .9f) { if (planned < 0) { planned = who1.F() < m.blind ? who1.I(3) : Choice(m.slack); plannedT = t + m.react; } else if (t > plannedT) { TapAt(Badge(planned)); planned = -1; } }
            if (phase == Phase.Run) { float a = Dodge(1 / 60f, m.react, m.wrong), px = Mathf.Clamp((a - aim) / GAIN, -28, 28); if (Mathf.Abs(px) > .5f) { if (!on1) Send(Bridge.Ev.Down, thumb, 500); thumb += px; Send(Bridge.Ev.Move, thumb, 500); } } else if (on1) Send(Bridge.Ev.Up, thumb, 500); return true;
        }
        void ToRun(int seed, int drive = 1) { from = drive; seedOverride = seed; Restart(false); for (int i = 0; i < 600 && phase != Phase.Run && !Over; i++) { if (phase == Phase.Pocket && playT > 1 && Choice(.1f) is var c && c >= 0) TapAt(Badge(c)); Sim(1 / 60f); } }
        /// <summary>`check=Plays`: is there always somebody free, does the badge keep its word, can every dive be dodged, and what do touches of every kind do?</summary>
        public void PlaysCheck(System.Action<string> log)
        {
            autoplay = false; foreach (int d in new[] { 1, 4, 8, 14, 20 }) { float none = 0, sum = 0, early = 0; int n = 0; float depth = 0; for (int k = 0; k < 60; k++) { from = d; seedOverride = 1 + k; Restart(false); float s = 0, f = 9; for (float t = .4f; t < SACK - .1f; t += .05f) for (int i = 0; i < 3; i++) if (Free(i, t, out _)) { s += .05f; if (t < f) f = t; depth += On(path[i], t).y - line; n++; } if (s == 0) none++; sum += s; early += f; } log($"PLAYS drive {d}: {none} of 60 plays with nobody free; free catcher-seconds {sum / 60:0.0}, first at {early / 60:0.00} s, mean depth {depth / Mathf.Max(1, n):0.0}"); }
            int kept = 0, broke = 0; for (int k = 0; k < 120; k++) { from = 1 + k % 9; seedOverride = 40 + k; Restart(false); float at = 1 + (k % 13) * .2f; while (phase != Phase.Pocket || playT < at) Sim(1 / 60f); int i = k % 3; bool said = Ok(i); TapAt(Badge(i)); Sim(1 / 60f); int went = target; for (int q = 0; q < 200 && phase == Phase.Flight; q++) Sim(1 / 60f); if (went != i) continue; if (said == (phase is Phase.Run or Phase.Touch)) kept++; else broke++; } log($"PLAYS the badge kept its word {kept} times, broke it {broke} times");
            foreach (float react in new[] { 0f, .1f, .2f, .25f, .3f, .35f, .4f }) { string s = ""; foreach (int d in new[] { 1, 6, 12 }) { int hit = 0, dodged = 0; for (int k = 0; k < 60; k++) { ToRun(1 + k, d); int was = 0; while (phase == Phase.Run) { float a = Dodge(1 / 60f, react, 0), px = Mathf.Clamp((a - aim) / GAIN, -28, 28); Steer(px); Sim(1 / 60f); was++; } foreach (var q in defs) if (q.beaten) dodged++; if (phase == Phase.Down) hit++; } s += $" drive {d}: {dodged} dodged, {hit} of 60 runs stopped;"; } log($"PLAYS reaction {react:0.00} s:{s}"); }
            foreach (float fps in new[] { 30f, 60f, 120f }) { float far = 0; for (int k = 0; k < 40; k++) { ToRun(7 + k); while (phase == Phase.Run) { Steer(Mathf.Clamp((Dodge(1 / fps, .15f, 0) - aim) / GAIN, -1700 / fps, 1700 / fps)); Sim(1 / fps); } far += me.y; } log($"PLAYS at {fps} frames a second a run ends at yard {far / 40:0.0} on average"); }
            // touches
            string[] name = { "still thumb", "thumb moves 60 px", "second thumb moves 60 px while the first rests", "changing thumbs, 30 px each", "lift and down again elsewhere", "cancelled" }; for (int w = 0; w < name.Length; w++) { ToRun(11); float a = aim; if (w != 4) Send(Bridge.Ev.Down, 200, 500); if (w == 1) for (int i = 1; i <= 6; i++) Send(Bridge.Ev.Move, 200 + i * 10, 500); if (w == 2) { Send(Bridge.Ev.Down2, 100, 500); Send(Bridge.Ev.Move2, 160, 500); } if (w == 3) { Send(Bridge.Ev.Move, 230, 500); Send(Bridge.Ev.Down2, 100, 500); Send(Bridge.Ev.Up, 230, 500); Send(Bridge.Ev.Move2, 130, 500); } if (w == 4) { Send(Bridge.Ev.Down, 100, 500); Send(Bridge.Ev.Up, 100, 500); Send(Bridge.Ev.Down, 300, 500); } if (w == 5) Send(Bridge.Ev.Cancel, 200, 500); Sim(1 / 60f); log($"PLAYS {name[w]}: the aim moves {(aim - a) / GAIN:0} px"); }
            foreach (int fingers in new[] { 0, 1, 2 }) { int threw = 0, next = 0, jump = 0; for (int k = 0; k < 20; k++) { from = 1; seedOverride = 3 + k; Restart(false); while (phase != Phase.Pocket || playT < 1.2f) Sim(1 / 60f); if (fingers > 0) Send(Bridge.Ev.Down, 20, 860); if (fingers > 1) Send(Bridge.Ev.Down2, 380, 860); Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int i = 0; i < 20; i++) Sim(1 / 60f); int was = throws; TapAt(Badge(k % 3)); for (int i = 0; i < 6; i++) Sim(1 / 60f); if (throws != was) threw++; TapAt(Badge(k % 3)); Sim(1 / 60f); Sim(1 / 60f); if (throws != was) next++; ToRun(3 + k); if (fingers > 0) Send(Bridge.Ev.Down, 100, 500); if (fingers > 1) Send(Bridge.Ev.Down2, 300, 500); Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int i = 0; i < 10; i++) Sim(1 / 60f); float a = aim; Send(Bridge.Ev.Down, 350, 500); Sim(1 / 60f); Sim(1 / 60f); if (Mathf.Abs(aim - a) > .01f) jump++; } log($"PLAYS paused with {fingers} fingers down: the touch that goes on throws {threw} times in 20 tries, the next one {next}; it moves the runner {jump} times"); }
            from = 0; seedOverride = 0;
        }
    }
}
#endif
