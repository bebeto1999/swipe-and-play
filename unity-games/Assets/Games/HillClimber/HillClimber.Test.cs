#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class HillClimber
    {
        Rng who1; float nextT, sinceT; bool thumbOn, wish, goFlip;
        void Hold(bool yes) { if (yes == thumbOn) return; thumbOn = yes; Thumb(yes ? Bridge.Ev.Down : Bridge.Ev.Up, 206, Hud.H * .8f); }
        public override bool Plays(string who, int run, float t)
        {
            if (t < 0) { who1 = new Rng(700 + run); nextT = .4f; thumbOn = wish = goFlip = false; sinceT = 0; }
            if (who is "idle" or "hold" or "pulse" or "random") { if (t < 0 || who == "idle") return true; if (who == "hold") Hold(true); else if (t > nextT) { Hold(!thumbOn); nextT = t + (who == "pulse" ? thumbOn ? .3f + .1f * (run % 8) : .15f + .05f * (run % 5) : who1.R(.15f, 1.2f)); } return true; }
            // how late the thumb is, how much time to spare for a flip (9: never tries), how often a flip is tried without looking
            (float late, float spare, float rash) m = who switch { "good" => (.08f, .08f, .02f), "human" => (.17f, .22f, .10f), "novice" => (.30f, 9, .12f), "poor" => (.45f, 9, .30f), _ => (0, 0, 0) }; if (m.late == 0) return false; if (t < 0) return true;
            bool now = Want(m.spare); if (Air && airT < .1f && !goFlip) goFlip = who1.F() < m.rash; if (!Air) goFlip = false; if (goFlip && turned < 5) now = true; if (now != wish) { wish = now; sinceT = t; } if (t - sinceT >= m.late * (.7f + .6f * who1.F())) Hold(wish); return true;
        }
        /// <summary>`check=Hills`: can every land be crossed, how long and how high are the jumps, is it the same at every frame rate, and what do touches of every kind do?</summary>
        public void Hills(System.Action<string> log)
        {
            autoplay = false; for (int n = 1; n <= 11; n++) { int stuck = 0; float time = 0, air = 0, jumps = 0, steep = 0; string where = ""; for (int k = 0; k < 12; k++) { from = n; seedOverride = 1 + k; Restart(false); int start = level; float t = 0, was = 0; while (level == start && t < 60) { fuel = 1; bool up = Air; on1 = Want(9); Sim(1 / 60f); t += 1 / 60f; if (up && !Air && was > .3f) { jumps++; air += was; } was = airT; } for (float x = 0; x < flags[0]; x += .5f) steep = Mathf.Max(steep, Slope(x)); time += t; if (t >= 60) { stuck++; where += $" {p.x:0}"; } } log($"HILLS land {n}: {stuck} of 12 not crossed{where}, {time / 12:0.0} s, a tank is {25 - 2.1f * (n - 1):0.0} s, steepest {steep:0.00}, {jumps / 12:0.0} jumps of {air / Mathf.Max(1, jumps):0.00} s"); }
            // from rest at every tenth of every way up, holding must reach the top
            int tries = 0, bad = 0; float longest = 0; string bads = ""; for (int n = 1; n <= 11; n++) for (int k = 0; k < 3; k++) { from = n; seedOverride = 20 + k; Restart(false); var way = knots.ToArray(); float end = flags[0]; for (int i = 3; i < way.Length && way[i].x < end; i++) { if (way[i].y - way[i - 1].y < .3f) continue; for (int q = 0; q < 10; q++) { float x0 = Mathf.Lerp(way[i - 1].x, way[i].x, q / 10f), t = 0; Restart(false); p = new Vector2(x0, 0); w = 0; v = Vector2.zero; Upright(); phase = Phase.Drive; on1 = false; for (int z = 0; z < 60; z++) { fuel = 1; Sim(1 / 60f); } on1 = true; tries++; while (p.x < way[i].x && t < 6) { fuel = 1; Sim(1 / 60f); t += 1 / 60f; } longest = Mathf.Max(longest, t); if (t >= 6) { bad++; if (bad < 9) bads += $" land {n} x {x0:0.0} of {way[i - 1].x:0.0}-{way[i].x:0.0} up {way[i].y - way[i - 1].y:0.0};"; } } } } log($"HILLS from rest at every tenth of every way up: {bad} of {tries} stay stuck, the slowest takes {longest:0.0} s{bads}");
            foreach (float fps in new[] { 30f, 60f, 120f }) { from = 1; seedOverride = 4; Restart(false); on1 = true; for (int i = 0; i < 4 * fps; i++) Sim(1 / fps); float far = p.x; on1 = false; for (int i = 0; i < 2 * fps; i++) Sim(1 / fps); log($"HILLS at {fps}: 4 s of holding go {far:0.00}, then let go {p.x - far:0.00} more"); }
            string[] name = { "down and up in one frame", "held", "second thumb while the first rests, first lifted", "taken away by the phone", "still on the ground of a hill, let go" }; for (int i = 0; i < name.Length; i++) { from = 1; seedOverride = 4; Restart(false); on1 = on2 = false; for (int k = 0; k < 40; k++) Sim(1 / 60f); Thumb(Bridge.Ev.Down, 200, 500); if (i == 0) Thumb(Bridge.Ev.Up, 200, 500); if (i == 2) { Sim(1 / 60f); Thumb(Bridge.Ev.Down2, 100, 500); Thumb(Bridge.Ev.Up, 200, 500); } if (i == 3) { Sim(1 / 60f); Thumb(Bridge.Ev.Cancel, 200, 500); } if (i == 4) { while (p.x < 13) Sim(1 / 60f); Thumb(Bridge.Ev.Up, 200, 500); for (int k = 0; k < 60; k++) Sim(1 / 60f); } float x = p.x; Sim(1 / 60f); bool did = on; for (int k = 0; k < 59; k++) Sim(1 / 60f); log($"HILLS {name[i]}: gas {(did ? "on" : "off")} in the next frame, {(on ? "on" : "off")} a second later, moved {p.x - x:0.00}"); }
            foreach (int n in new[] { 1, 2, 4 }) { from = n; seedOverride = 4; float most = 0; for (int go = 0; go < 14; go++) { Restart(false); on2 = false; for (int k = 0; k < 90 + go * 25; k++) { on1 = Want(9); Sim(1 / 60f); fuel = 1; } on1 = false; for (int k = 0; k < 240; k++) { Sim(1 / 60f); fuel = 1; } float x = p.x; for (int k = 0; k < 60; k++) Sim(1 / 60f); most = Mathf.Max(most, Mathf.Abs(p.x - x)); } log($"HILLS land {n}: 4 s after letting go at 14 places the jeep creeps at most {most:0.000} m a second"); }
            foreach (int fingers in new[] { 0, 1, 2 }) { from = 1; seedOverride = 4; Restart(false); for (int k = 0; k < 20; k++) Sim(1 / 60f); if (fingers > 0) Thumb(Bridge.Ev.Down, 200, 500); if (fingers > 1) Thumb(Bridge.Ev.Down2, 300, 500); for (int k = 0; k < 60; k++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int k = 0; k < 20; k++) Sim(1 / 60f); float x = p.x, f = fuel; for (int k = 0; k < 60; k++) Sim(1 / 60f); bool still = p.x == x && fuel == f; Thumb(Bridge.Ev.Down, 200, 500); for (int k = 0; k < 30; k++) Sim(1 / 60f); bool go = on; Thumb(Bridge.Ev.Up, 200, 500); Sim(1 / 60f); Sim(1 / 60f); log($"HILLS paused with {fingers} fingers down: waits {still}, the touch that goes on holds the gas {go}, lifted {(on ? "STILL ON" : "off")}"); }
            from = 0; seedOverride = 0;
        }
    }
}
#endif
