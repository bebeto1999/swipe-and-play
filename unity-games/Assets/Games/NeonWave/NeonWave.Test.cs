#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class NeonWave
    {
        Rng who1; float nextT, sinceT; bool thumbOn, wish; int forks; bool goes;
        void Hold(bool yes) { if (yes == thumbOn) return; thumbOn = yes; Thumb(yes ? Bridge.Ev.Down : Bridge.Ev.Up, 206, Hud.H * .8f); }
        public override bool Plays(string who, int run, float t)
        {
            if (t < 0) { if (thumbOn) { Hold(false); Sim(1 / 60f); Restart(false); } who1 = new Rng(700 + run); nextT = .4f; thumbOn = wish = goes = false; sinceT = 0; forks = 0; }
            if (who is "idle" or "hold" or "pulse" or "random") { if (t < 0 || who == "idle") return true; if (who == "hold") Hold(true); else if (t > nextT) { Hold(!thumbOn); nextT = t + (who == "pulse" ? .12f + .05f * (run % 10) : who1.R(.1f, .7f)); } return true; }
            // how late the thumb is, how far it lets the spark drift, how often it takes the narrow way
            (float late, float band, float slim) m = who switch { "good" => (.09f, .8f, .9f), "human" => (.16f, .8f, .5f), "novice" => (.24f, .7f, .3f), "poor" => (.33f, .6f, .3f), _ => (0, 0, 0) }; if (m.late == 0) return false; if (t < 0) return true; if (!begun) { if (t > 1) Hold(true); return true; }
            var f = At(z + Fast * .9f); if (f.slim != 0 && At(z + Fast * .9f - DZ * 2).slim == 0 && t > nextT) { goes = who1.F() < m.slim; nextT = t + 1; } bool now = Want(m.late * .85f, m.band, goes); if (now != wish) { wish = now; sinceT = t; } if (t - sinceT >= m.late * (.6f + .8f * who1.F())) Hold(wish); return true;
        }
        /// <summary>`check=Trail`: does the line behind the spark show the zigzag at every frame rate; what a late first touch finds.</summary>
        public void Trail(System.Action<string> log)
        {
            autoplay = false; foreach (int q in new[] { 1, 6 }) foreach (float fps in new[] { 30f, 60f, 120f }) { from = q; seedOverride = 4; Restart(false); on1 = on2 = false; var path = new System.Collections.Generic.List<Vector3>(); bool d = false; for (int i = 0; i < fps * 4 && !over; i++) { safe = 1; light = 1; if (i % (int)(fps * .4f) == 0) { d = !d; Thumb(d ? Bridge.Ev.Down : Bridge.Ev.Up, 200, 500); } Sim(1 / fps); path.Add(new Vector3(x, 0, z)); } float worst = 0; foreach (var p in path) { if (p.z < z - 16) continue; float best_ = 99; for (int i = 1; i < trail.Count; i++) { Vector3 a = trail[i - 1].p, b = trail[i].p; float u = Mathf.Clamp01(Vector3.Dot(p - a, b - a) / Mathf.Max(1e-6f, (b - a).sqrMagnitude)); best_ = Mathf.Min(best_, (a + (b - a) * u - p).magnitude); } worst = Mathf.Max(worst, best_); } log($"TRAIL zone {q} at {fps}: {trail.Count} points, the line is at most {worst:0.00} from where the spark flew, oldest {z - trail[0].p.z:0} behind"); Thumb(Bridge.Ev.Up, 200, 500); Sim(1 / 60f); }
            float far_ = 0, near_ = 99, free_ = 99; for (int k = 0; k < 40; k++) { from = 1; seedOverride = 300 + k; Restart(false); on1 = on2 = false; for (int i = 0; i < 60 * 8.8f; i++) Sim(1 / 60f); far_ = Mathf.Max(far_, z); near_ = Mathf.Min(near_, rays[0].z - z); Thumb(Bridge.Ev.Down, 200, 500); Sim(1 / 60f); free_ = Mathf.Min(free_, start + 46 - z); Thumb(Bridge.Ev.Up, 200, 500); Sim(1 / 60f); } log($"TRAIL first touch after 8.8 s: the spark is at {far_:0.0} at most, the first light at least {near_:0.0} ahead, {free_:0} units of free touches from there");
            from = 0; seedOverride = 0; on1 = on2 = held = false;
        }
        /// <summary>`check=Ways`: can every zone be flown without a touch, frame rates, touches, the pause.</summary>
        public void Ways(System.Action<string> log)
        {
            for (int q = 1; q <= ZONES; q++) { int clean = 0, hits = 0; float slimT = 0; string where = ""; for (int k = 0; k < 24; k++) { from = q; seedOverride = 1 + k; autoplay = true; Restart(false); float l0 = light; int z0 = zone; float t = 0; bool any = false; while (!over && zone == z0 && t < 40) { Sim(1 / 60f); t += 1 / 60f; if (narrow > 0) slimT += 1 / 60f; if (light < l0 - .1f) { hits++; any = true; where += how; } l0 = light; } if (!any) clean++; } log($"WAYS zone {q}: {clean} of 24 flown without a touch, {hits} touches, {slimT / 24:0.0} s in narrow ways, speed {Ahead(q - 1):0.0}, width {Wide(q - 1):0.0}"); }
            // is there a zigzag at all? Every place it could be is followed, a tenth of a unit apart, with a margin to the light
            for (int q = 1; q <= ZONES; q++) { int shut = 0; float least = 99; for (int k = 0; k < 60; k++) { from = q; seedOverride = 200 + k; Restart(false); float fast = Ahead(q - 1), dt = .05f, end = gates[0]; var a = new bool[400]; for (int i = 150; i < 250; i++) a[i] = true; int d = Mathf.RoundToInt(SLANT * fast * dt / .1f); float min = 99; for (float at = 0, t = 0; at < end; at += fast * dt, t += dt) { var b = new bool[400]; for (int i = d; i < 400 - d; i++) if (a[i]) b[i - d] = b[i + d] = true; z = at; Lay(); var row = At(at); Ray r = null; foreach (var e in rays) if (Mathf.Abs(e.z - at) <= fast * dt * .55f) r = e; int n = 0; for (int i = 0; i < 400; i++) if (b[i]) { float px = (i - 200) * .1f; float c = r != null && Mathf.Abs(r.z - at) < .6f ? Room(row, r, px, t, false) : Room(row, null, px, t, false); if (row.slim != 0 && c < .1f) c = Room(row, r, px, t, true); if (c < .12f) b[i] = false; else n++; } min = Mathf.Min(min, n * .1f); a = b; } if (min < .05f) shut++; least = Mathf.Min(least, min); } log($"WAYS zone {q}: of 60 zones {shut} have no way through, the tightest place leaves {least:0.0} units of choice"); }
            autoplay = false; foreach (float fps in new[] { 30f, 60f, 120f }) { from = 1; seedOverride = 4; Restart(false); on1 = on2 = false; int f = 0; Thumb(Bridge.Ev.Down, 200, 500); for (int i = 0; i < fps * 6; i++) { if (i % (int)(fps * .4f) == 0) Thumb((f++ & 1) == 0 ? Bridge.Ev.Up : Bridge.Ev.Down, 200, 500); Sim(1 / fps); } log($"WAYS at {fps}: after 6 s at {x:0.00}, {z:0.00}, light {light:0.00}, score {Score}"); Thumb(Bridge.Ev.Up, 200, 500); Sim(1 / 60f); }
            string[] name = { "held", "second thumb while the first rests, first lifted", "taken away by the phone" }; for (int i = 0; i < name.Length; i++) { from = 1; Restart(false); on1 = on2 = false; for (int k = 0; k < 20; k++) Sim(1 / 60f); Thumb(Bridge.Ev.Down, 200, 500); if (i == 1) { Sim(1 / 60f); Thumb(Bridge.Ev.Down2, 100, 500); Thumb(Bridge.Ev.Up, 200, 500); } if (i == 2) { Sim(1 / 60f); Thumb(Bridge.Ev.Cancel, 200, 500); } Sim(1 / 60f); Sim(1 / 60f); log($"WAYS {name[i]}: goes right {held}"); Thumb(Bridge.Ev.Up, 200, 500); Thumb(Bridge.Ev.Up2, 200, 500); Sim(1 / 60f); }
            foreach (int fingers in new[] { 0, 1, 2 }) { from = 1; Restart(false); on1 = on2 = false; for (int k = 0; k < 20; k++) Sim(1 / 60f); if (fingers > 0) Thumb(Bridge.Ev.Down, 200, 500); if (fingers > 1) Thumb(Bridge.Ev.Down2, 300, 500); for (int k = 0; k < 20; k++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int k = 0; k < 20; k++) Sim(1 / 60f); float a = z, b = clock; for (int k = 0; k < 60; k++) Sim(1 / 60f); bool still = z == a && clock == b; Thumb(Bridge.Ev.Down, 200, 500); for (int k = 0; k < 10; k++) Sim(1 / 60f); bool go = held && z > a; Thumb(Bridge.Ev.Up, 200, 500); Sim(1 / 60f); Sim(1 / 60f); log($"WAYS paused with {fingers} fingers down: waits {still}, the touch that goes on flies {go}, lifted {(held ? "STILL ON" : "off")}"); }
            from = 0; seedOverride = 0; on1 = on2 = held = false;
        }
    }
}
#endif
