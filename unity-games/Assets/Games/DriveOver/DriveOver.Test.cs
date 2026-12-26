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
        /// <summary>`check=Sheets`: 300 layouts of every sheet: how long the pencil lasts, and how long a truck that stands before a machine sees green in each beat, reckoned from the tags themselves.</summary>
        public void Sheets(System.Action<string> log)
        {
            autoplay = false; float[] at = { .5f, 1.2f, 2, 2.9f, 4.2f }; float medWas = 999, lowWas = 999, highWas = 999; int bad = 0; for (int n = 1; n <= SHEETS; n++)
            {
                var tank = new System.Collections.Generic.List<float>(); var green = new System.Collections.Generic.List<float>[at.Length]; for (int i = 0; i < at.Length; i++) green[i] = new(); int capped = 0, broken = 0;
                for (int k = 0; k < 300; k++)
                {
                    from = n; seedOverride = 1000 + k; Restart(false); tank.Add(Tank); if (Drive(ends[0], .25f) >= 59) capped++; taught = true; v = 0;
                    foreach (var t in tools) { if (t.track != n - 1 || t.kind == Kind.Dashes) continue; for (int i = 0; i < at.Length; i++) { s = t.a - HALF - at[i]; float g = 0; const float H = 1 / 60f; for (float c = 0; c < t.beat; c += H) { clock = c - t.shift + t.beat; if (Go(t)) g += H; } green[i].Add(g); if (i < 4 && g < .45f) broken++; } }
                }
                tank.Sort(); float med = tank[150], low = tank[0], high = tank[^1]; bool falls = med < medWas && low < lowWas && high < highWas; medWas = med; lowWas = low; highWas = high; if (!falls || broken > 0 || capped > 0) bad++; string g_ = ""; for (int i = 0; i < at.Length; i++) { green[i].Sort(); g_ += $" {at[i]}: {green[i][0]:0.00}/{green[i][green[i].Count / 2]:0.00}"; }
                log($"SHEETS {n}: pencil {low:0.0} / {med:0.0} / {high:0.0} s {(falls ? "falls" : "DOES NOT FALL")}, driver stuck {capped}; green, least/middle, standing at{g_}; under .45 s: {broken}");
            }
            log($"SHEETS {(bad == 0 ? "all right" : bad + " SHEETS NOT RIGHT")}"); from = 0; seedOverride = 0;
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
            // the same on the dashes: the words ask for a new touch, and that touch drives
            int fine = 0, tried = 0; string words = ""; for (int k = 0; k < 20; k++) { from = 4; seedOverride = 40 + k; Restart(false); thumbOn = false; taught = true; var da = tools.Find(q => q.kind == Kind.Dashes); if (da == null) continue; tried++; foreach (var q in tools) if (q.b < da.a) q.passed = true; s = da.a + 1; clock = 1; Sim(1 / 60f); int had = lives; for (int i = 0; i < 400 && lives == had; i++) Sim(1 / 60f); Hold(true); for (int i = 0; i < 120; i++) Sim(1 / 60f); string a = Tip(); float x0 = s; Hold(false); Sim(1 / 60f); string b = Tip(); Hold(true); for (int i = 0; i < 30; i++) Sim(1 / 60f); bool ok = lives == had - 1 && a == "LIFT, THEN HOLD AGAIN" && b == "HOLD TO DRIVE" && s > x0 + .5f; if (ok) fine++; else words += $" [{k}: {a} / {b} / {s - x0:0.0}]"; Hold(false); Sim(1 / 60f); } log($"ROOM crash on the dashes: {fine} of {tried} right{words}");
            // a long wait before the first touch, then no stop: the row counts at once
            int rows = 0, none = 0; for (int k = 0; k < 20; k++) { from = 1; seedOverride = 60 + k; Restart(false); thumbOn = false; for (int i = 0; i < 180; i++) Sim(1 / 60f); Hold(true); taught = true; int two = 0; for (int i = 0; i < 480 && passed < 3 && lives == LIVES; i++) { foreach (var q in tools) q.shift = -clock; Sim(1 / 60f); two = Mathf.Max(two, chain); } if (two == 3) rows++; else none++; Hold(false); Sim(1 / 60f); } log($"ROOM 3 s of waiting, then three machines without a stop: row of three {rows} times, not {none} times");
            // the last sheet done: the truck rolls out and is quiet
            from = 10; seedOverride = 3; Restart(false); thumbOn = false; Hold(true); s = ends[0] - 1; foreach (var q in tools) q.passed = true; v = FAST; for (int i = 0; i < 150; i++) Sim(1 / 60f); float w0 = wheel; for (int i = 0; i < 30; i++) Sim(1 / 60f); log($"ROOM after the last sheet: {how}, speed {v:0.00}, motor {motor:0.00}, wheels turn {(wheel != w0 ? "ON" : "no more")}"); Hold(false);
            // the eraser waits for a new touch on one side
            int jumps = 0, erasers = 0; for (int k = 0; k < 12; k++) { from = 7; seedOverride = 200 + k; Restart(false); var e = tools.Find(q => q.kind == Kind.Eraser); if (e == null) continue; erasers++; waits = e; var p0 = EraserAt(e); for (int i = 0; i < 600; i++) { Sim(1 / 60f); if ((EraserAt(e) - p0).magnitude > .01f) { jumps++; break; } } } log($"ROOM a waiting eraser moved in {jumps} of {erasers} cases");
            from = 0; seedOverride = 0; on1 = on2 = false;
        }
    }
}
#endif
