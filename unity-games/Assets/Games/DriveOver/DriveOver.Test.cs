#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class DriveOver
    {
        Rng who1; float nextT, sinceT; bool thumbOn, wish; string said; float saidT;
        void Hold(bool yes) { if (yes == thumbOn) return; thumbOn = yes; Thumb(yes ? Bridge.Ev.Down : Bridge.Ev.Up, 206, Hud.H * .8f); }
        public override bool Plays(string who, int run, float t)
        {
            if (t < 0) { who1 = new Rng(500 + run); nextT = .4f; thumbOn = wish = false; sinceT = 0; }
            if (who is "idle" or "hold" or "pulse" or "random") { if (t < 0 || who == "idle") return true; if (who == "hold") Hold(true); else if (t > nextT) { Hold(!thumbOn); nextT = t + (who == "pulse" ? thumbOn ? .3f + .12f * (run % 8) : .2f + .1f * (run % 5) : who1.R(.15f, 1.2f)); } return true; }
            if (waits != null && thumbOn) { Hold(false); return true; }
            // does what the words on the screen say, a third of a second later, and goes on with it when they say nothing
            if (who == "tips") { if (t < 0) { said = ""; saidT = 0; return true; } string now_ = Tip(); if (now_ != said) { said = now_; saidT = t; } if (t - saidT > .32f && said != "") Hold(said is "HOLD TO DRIVE" or "GO ON GREEN!" or "DON'T STOP HERE!"); else if (said == "" && level > 0) Hold(Want(.2f, .2f)); return true; }
            // how late the thumb is, how many seconds it wants to spare, how often it goes without looking
            (float late, float spare, float rash) m = who switch { "good" => (.09f, .12f, .01f), "human" => (.18f, .22f, .04f), "novice" => (.29f, .30f, .09f), "poor" => (.42f, .20f, .20f), _ => (0, 0, 0) }; if (m.late == 0) return false; if (t < 0) return true;
            bool now = Want(m.late * .8f, m.spare); if (!now && who1.F() < m.rash / 60) { nextT = t + .8f; } if (t < nextT && t > .5f) now = true; if (now != wish) { wish = now; sinceT = t; } if (t - sinceT >= m.late * (.7f + .6f * who1.F())) Hold(wish); return true;
        }
        /// <summary>`check=Room`: is there always time to cross from a standstill, frame rates, touches and the pause.</summary>
        public void Room(System.Action<string> log)
        {
            autoplay = false; for (int n = 1; n <= 16; n += n < 6 ? 1 : 5) { float least = 99, wait = 0, tank = 0, FAST = Speed(n - 1); int count = 0; var seen = new System.Collections.Generic.HashSet<Kind>(); for (int k = 0; k < 20; k++) { from = n; seedOverride = 1 + k; Restart(false); tank += Tank / 20; foreach (var t in tools) { if (t.track != n - 1) continue; seen.Add(t.kind); float len = t.b - t.a + 2 * HALF, x = 0, vv = 0, q = 0; while (x < len) { vv = Mathf.Min(FAST, vv + GAS * .005f); x += vv * .005f; q += .005f; } least = Mathf.Min(least, t.open - q); if (t.kind != Kind.Dashes) { wait += t.beat - t.open; count++; } } } log($"ROOM track {n}: {seen.Count} kinds, from a standstill at least {least:0.00} s are left over, closed for {wait / count:0.00} s, pencil {tank:0.0} s in the middle"); }
            foreach (float fps in new[] { 30f, 60f, 120f }) { from = 1; seedOverride = 4; Restart(false); on1 = on2 = false; for (int i = 0; i < 1 * fps; i++) { on1 = true; Sim(1 / fps); } on1 = false; float far = s; for (int i = 0; i < fps; i++) Sim(1 / fps); log($"ROOM at {fps}: 1 s of holding goes {far:0.00}, stops after {s - far:0.00} more"); }
            string[] name = { "down and up in one frame", "held", "second thumb while the first rests, first lifted", "taken away by the phone" }; for (int i = 0; i < name.Length; i++) { from = 1; seedOverride = 4; Restart(false); on1 = on2 = false; for (int k = 0; k < 20; k++) Sim(1 / 60f); Thumb(Bridge.Ev.Down, 200, 500); if (i == 0) Thumb(Bridge.Ev.Up, 200, 500); if (i == 2) { Sim(1 / 60f); Thumb(Bridge.Ev.Down2, 100, 500); Thumb(Bridge.Ev.Up, 200, 500); } if (i == 3) { Sim(1 / 60f); Thumb(Bridge.Ev.Cancel, 200, 500); } Sim(1 / 60f); bool did = on; for (int k = 0; k < 30; k++) Sim(1 / 60f); log($"ROOM {name[i]}: goes {did}, half a second later {on}"); }
            foreach (int fingers in new[] { 0, 1, 2 }) { from = 1; seedOverride = 4; Restart(false); on1 = on2 = false; for (int k = 0; k < 20; k++) Sim(1 / 60f); if (fingers > 0) Thumb(Bridge.Ev.Down, 200, 500); if (fingers > 1) Thumb(Bridge.Ev.Down2, 300, 500); for (int k = 0; k < 20; k++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int k = 0; k < 20; k++) Sim(1 / 60f); float x = s, f = spring, c = clock; for (int k = 0; k < 60; k++) Sim(1 / 60f); bool still = s == x && spring == f && clock == c; Thumb(Bridge.Ev.Down, 200, 500); for (int k = 0; k < 30; k++) Sim(1 / 60f); bool go = on; Thumb(Bridge.Ev.Up, 200, 500); Sim(1 / 60f); Sim(1 / 60f); log($"ROOM paused with {fingers} fingers down: waits {still}, the touch that goes on drives {go}, lifted {(on ? "STILL ON" : "off")}"); }
            // one sheet played by the words alone: no bottle may be lost, whatever the machines
            int lost = 0, clean = 0; for (int k = 0; k < 40; k++) { from = 1; seedOverride = 100 + k; Restart(false); Plays("tips", k, -1); float q = 0; string trail = ""; int had = LIVES; while (level == 0 && phase != Phase.Out && q < 60) { string s0 = said; float lead = saidT; Plays("tips", k, q); if (said != s0) trail += $"|{q:0.0} {said} v{v:0.0}"; Sim(1 / 60f); q += 1 / 60f; if (lives < had) { had = lives; log($"ROOM   {k} {how} at {q:0.0} thumb {thumbOn}: {(trail.Length > 90 ? trail[^90..] : trail)}"); } } lost += LIVES - lives; if (lives == LIVES && level > 0) clean++; else log($"ROOM by the words, seed {100 + k}: {how} at machine {passed + 1}, level {level}, t {q:0.0}, tip {said}"); Hold(false); Sim(1 / 60f); } log($"ROOM by the words alone: {clean} of 40 first sheets without a crash, {lost} bottles lost");
            // held through a crash: nothing moves until a new touch, then the machine opens whole
            from = 2; seedOverride = 7; Restart(false); thumbOn = false; for (int k = 0; k < 10; k++) Sim(1 / 60f); Hold(true); int g = 0; while (lives == LIVES && g++ < 3000) Sim(1 / 60f); for (int k = 0; k < 240; k++) Sim(1 / 60f); float at0 = s; int l0 = lives; Hold(false); Sim(1 / 60f); Hold(true); Sim(1 / 60f); log($"ROOM held through a crash: {LIVES - l0} bottle lost, stands {v < .3f}, waited for a new touch {waits == null && s - at0 < .1f}, then open for {(near != null ? Still(near, clock) : 0):0.00} s"); Hold(false); Sim(1 / 60f);
            from = 0; seedOverride = 0; on1 = on2 = false;
        }
    }
}
#endif
