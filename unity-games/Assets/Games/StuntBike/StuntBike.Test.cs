#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class StuntBike
    {
        Rng who1; float nextT, sinceT, wishX, wrong; bool thumbOn, wishOn; int doneN; bool tries;
        void Finger_(bool on, float at) { if (on != thumbOn) { thumbOn = on; Thumb(on ? Bridge.Ev.Down : Bridge.Ev.Up, at, Hud.H * .8f); } else if (on) Thumb(Bridge.Ev.Move, at, Hud.H * .8f); }
        public override bool Plays(string who, int run, float t)
        {
            if (t < 0) { who1 = new Rng(900 + run); nextT = .4f; thumbOn = wishOn = false; sinceT = 0; doneN = -1; wishX = 206; }
            if (who is "idle" or "hold" or "pulse" or "random" or "spin") { if (t < 0 || who == "idle") return true; if (who == "hold") Finger_(true, 206); else if (who == "spin") Finger_(true, 206 - Mathf.PingPong(t * 160, 140)); else if (t > nextT) { Finger_(!thumbOn, who == "random" ? who1.R(60, 350) : 206); nextT = t + (who == "pulse" ? thumbOn ? .35f + .12f * (run % 8) : .2f + .06f * (run % 5) : who1.R(.15f, 1.2f)); } return true; }
            // how late the thumb is, how wrong the eye reads the speed (part of the middle speed), seconds to spare for a flip, how often a flip is tried
            (float late, float eye, float spare, float flip) m = who switch { "good" => (.09f, .022f, .12f, 1), "human" => (.18f, .045f, .28f, .75f), "novice" => (.28f, .075f, .5f, .35f), "poor" => (.42f, .13f, .4f, .5f), _ => (0, 0, 0, 0) }; if (m.late == 0) return false; if (t < 0) return true;
            int key = n * 10 + lives; if (key != doneN) { doneN = key; wrong = (who1.F() + who1.F() + who1.F() - 1.5f) * 1.6f * m.eye * j.mid; tries = who1.F() < m.flip; }
            bool on = phase == Phase.Run ? Coast() < j.mid + wrong - (thumbOn ? m.late * .7f * j.mid * GAS : 0) : phase == Phase.Air; float at = 206; if (phase == Phase.Air) { float d = tries && phaseT > .12f ? Turn(Wanted, m.spare, m.late * .8f) : 0; at = home + d * 75; }
            if (on != wishOn || Mathf.Abs(at - wishX) > 5) { wishOn = on; wishX = at; sinceT = t; } if (t - sinceT >= m.late * (.7f + .6f * who1.F())) Finger_(wishOn, wishX); return true;
        }
        /// <summary>`check=Show`: how wide the green band is at each jump, does every speed in it land and none outside, frame rates, touches and the pause.</summary>
        public void Show(System.Action<string> log)
        {
            autoplay = false; from = 0; seedOverride = 3; for (int i = 0; i < 24; i += i < 6 ? 1 : 3) { var q = Make(i); int bad = 0; for (float t = 8; t < 40; t += .1f) { float at = Lands(q, t); bool lands = at > q.gap + .12f && at <= q.gap + q.wide * .97f; if (t > q.v0 && t < q.v1 && !lands || (t < q.v0 * .985f || t > q.v1 * 1.02f) && lands) bad++; } float air = 2 * q.mid * .6f / G; log($"SHOW jump {i + 1}: hole {q.gap:0.0}, slope {q.wide:0.0}, band {q.v0:0.0} to {q.v1:0.0} ({(q.v1 - q.v0) / q.mid * 100:0} %, {(q.v1 - q.v0) / (q.mid * GAS):0.00} s of gas), {air:0.0} s in the air, wrong {bad}"); }
            foreach (float fps in new[] { 30f, 60f, 120f }) { Restart(false); int f = 0; while (phase == Phase.Run && f < 20 * fps) { held = f < 1.9f * fps; Sim(1 / fps); f++; } float vv = v; held = false; while (phase == Phase.Air) { Sim(1 / fps); f++; } log($"SHOW at {fps}: 1.9 s of gas leave the ramp at {vv:0.00} and come down at {x:0.00} after {f / fps:0.00} s, {phase}, score {Score}"); }
            // the air: no thumb, one turn each way and stop, a turn left too late
            foreach (var (name, d, secs) in new[] { ("no thumb", 0f, 0f), ("left for .75 s", -75f, .75f), ("right for .75 s", 75f, .75f), ("left for .4 s", -75f, .4f), ("left all the way", -75f, 9f), ("half left", -30f, 9f) }) { from = 6; Restart(false); int f = 0; Thumb(Bridge.Ev.Down, 206, 600); while (phase == Phase.Run && f++ < 2000) { bool g = Coast() < j.mid; if (g != held) Thumb(g ? Bridge.Ev.Down : Bridge.Ev.Up, 206, 600); Sim(1 / 60f); } if (!held) Thumb(Bridge.Ev.Down, 206, 600); Sim(1 / 60f); float t0 = phaseT; Thumb(Bridge.Ev.Move, 206 + d, 600); while (phase == Phase.Air && phaseT < secs) Sim(1 / 60f); Thumb(Bridge.Ev.Move, 206, 600); while (phase == Phase.Air) Sim(1 / 60f); log($"SHOW thumb {name}: {phase} {how}, turned {turned * Mathf.Rad2Deg:0} degrees, score {Score}"); Thumb(Bridge.Ev.Up, 206, 600); Sim(1 / 60f); }
            foreach (int fingers in new[] { 0, 1 }) { from = 1; Restart(false); for (int k = 0; k < 20; k++) Sim(1 / 60f); if (fingers > 0) Thumb(Bridge.Ev.Down, 200, 500); for (int k = 0; k < 60; k++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int k = 0; k < 20; k++) Sim(1 / 60f); float at = x, sp = v; for (int k = 0; k < 60; k++) Sim(1 / 60f); bool still = x == at && v == sp; Thumb(Bridge.Ev.Down, 200, 500); for (int k = 0; k < 30; k++) Sim(1 / 60f); bool go = held && v > sp; Thumb(Bridge.Ev.Up, 200, 500); Sim(1 / 60f); Sim(1 / 60f); log($"SHOW paused with {fingers} fingers down: waits {still}, the touch that goes on gives gas {go}, lifted {(held ? "STILL ON" : "off")}"); }
            from = 0; seedOverride = 0;
        }
    }
}
#endif
