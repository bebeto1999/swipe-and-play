#if UNITY_EDITOR
using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class TankBrawl
    {
        Rng who1; float nextT; bool holds, shootNow; Vector2 want1;
        public override bool Plays(string who, int run, float t)
        {
            // how long between two looks, how many bounces it can see ahead, how often it overlooks a shell, how far off it aims
            (float every, int hops, float blind, float off) m = who switch { "good" => (.13f, 2, 0, 2), "human" => (.30f, 1, .25f, 6), "novice" => (.50f, 0, .6f, 11), "poor" => (.85f, 0, .9f, 20), "idle" or "tap" or "spin" or "swipe" or "random" => (.25f, 0, 1, 0), _ => (0, 0, 0, 0) }; if (m.every == 0) return false;
            if (t < 0) { who1 = new Rng(300 + run); nextT = .5f; holds = shootNow = false; want1 = Vector2.up; return true; } if (Over || who == "idle" || t < nextT) return true; nextT = t + m.every * who1.R(.7f, 1.4f); var o = new Vector2(206, 160);
            if (who == "tap") { Send(Bridge.Ev.Down, 206, 200); Send(Bridge.Ev.Up, 206, 200); return true; } if (who == "swipe") { Send(Bridge.Ev.Down, 206, 160); Send(Bridge.Ev.Move, 206, 210); Send(Bridge.Ev.Up, 206, 210); return true; }
            if (who == "spin") want1 = Turn(Vector2.up, t * 70); else if (who == "random") want1 = who1.Disc().normalized; else if (!shootNow) { bool fire = Think(m.hops, m.blind, out want1); if (fire) { shootNow = true; want1 = Turn(want1, who1.G() * m.off); } }
            if (!holds) { Send(Bridge.Ev.Down, o.x, o.y); holds = true; } o += want1 * 44; Send(Bridge.Ev.Move, o.x, o.y); if (shootNow || who == "spin" && who1.Chance(.4f) || who == "random" && who1.Chance(.5f)) { shootNow = false; holds = false; Send(Bridge.Ev.Up, o.x, o.y); } return true;
        }
        /// <summary>`check=Line`: does the shell end where the dotted line does, can every place on a table be reached, and what does one get for touches of every kind?</summary>
        public void Line(System.Action<string> log)
        {
            autoplay = false; foreach (float fps in new[] { 30f, 60f, 120f }) { float worst = 0, sum = 0; int n = 0, hopsWrong = 0; for (int k = 0; k < 300; k++) { seedOverride = 1 + k % 40; Restart(false); level = 1 + k % 8; Lay(); foes.Clear(); for (int i = 0; i < map.Length; i++) fall[i] = 9; me = new Vector2(0, -4); dir = Turn(Vector2.up, k * 137.5f); Aim(); var end = line[^1]; int hops = line.Count - 2; shells.Clear(); Shoot(); var s = shells[0]; var last = s.p; phase = Phase.Out; for (int i = 0; i < 2000 && shells.Count > 0; i++) { Fly(1 / fps); last = s.p; } float d = (last - end).magnitude; worst = Mathf.Max(worst, d); sum += d; n++; if (Mathf.Min(HOPS, s.hops) != hops) hopsWrong++; } log($"LINE {fps} frames a second, {n} shells: ends {sum / n:0.0000} from the end of the line on average, {worst:0.0000} at worst; other number of bounces {hopsWrong}"); }
            int shut = 0, near = 0, none = 0, tanks = 0; for (int k = 0; k < 400; k++) { seedOverride = 1 + k; Restart(false); level = 1 + k % 14; me = new Vector2(rng.R(-3.6f, 3.6f), rng.R(-5, 5)); Lay(); int at = At(me); for (int i = 0; i < map.Length; i++) if (map[i] == 0 && way[i] > 90) shut++; foreach (var f in foes) { tanks++; if ((f.p - me).magnitude < 3) near++; } if (foes.Count == 0) none++; } log($"LINE 400 tables, {tanks} tanks: {shut} free squares that cannot be reached, {near} tanks laid closer than 3, {none} tables without a tank");
            string[] name = { "drag, hold, let go", "down, move and up in one frame", "tap in one frame", "second thumb takes over, first lifts", "lift and new touch in one frame", "touch taken away by the phone" }; for (int w = 0; w < name.Length; w++)
            {
                int shots = 0, wrong = 0; float slow = 9; for (int k = 0; k < 24; k++)
                {
                    seedOverride = 9; Restart(false); foes.Clear(); foes.Add(new Tank { p = new Vector2(3.4f, 5), to = new Vector2(3.4f, 5), k = K.Banker, t = -99 }); var d = Turn(Vector2.up, k * 15); var o = new Vector2(200, 200); var e = o + d * 40; int had = 0; void Look() { if (load > LOAD - .001f) { had++; if (Vector2.Dot(aim, d) < .985f) wrong++; } }
                    Send(Bridge.Ev.Down, o.x, o.y); if (w != 2) Send(Bridge.Ev.Move, e.x, e.y); if (w is 1 or 2) Send(Bridge.Ev.Up, w == 2 ? o.x : e.x, w == 2 ? o.y : e.y); if (w == 2) d = Vector2.up; for (int i = 0; i < 50; i++) { if (i == 14) { if (w == 0) Send(Bridge.Ev.Up, e.x, e.y); if (w == 3) { Send(Bridge.Ev.Down2, 300, 200); Send(Bridge.Ev.Move2, 300 + d.x * 40, 200 + d.y * 40); } if (w == 4) { Send(Bridge.Ev.Up, e.x, e.y); Send(Bridge.Ev.Down, o.x, o.y); Send(Bridge.Ev.Move, e.x, e.y); } if (w == 5) Send(Bridge.Ev.Cancel, e.x, e.y); } if (i == 18 && w == 3) Send(Bridge.Ev.Up, e.x, e.y); int b = shells.Count; Sim(1 / 60f); if (shells.Count > b) { shots++; if (Vector2.Dot(aim, d) < .985f) wrong++; } if (w is 3 or 4 && i is > 12 and < 24) slow = Mathf.Min(slow, vel.magnitude); }
                }
                log($"LINE {name[w]}: {shots} shots in 24 tries, {wrong} the wrong way{(slow < 9 ? $", slowest while changing {slow:0.00} m/s" : "")}");
            }
            foreach (int thumbs in new[] { 0, 1, 2 }) { seedOverride = 9; void Hold() { Restart(false); foes.Clear(); foes.Add(new Tank { p = new Vector2(3.4f, 5), to = new Vector2(3.4f, 5), k = K.Banker, t = -99 }); if (thumbs > 0) { Send(Bridge.Ev.Down, 100, 200); Send(Bridge.Ev.Move, 150, 200); } if (thumbs > 1) { Send(Bridge.Ev.Down2, 300, 200); Send(Bridge.Ev.Move2, 350, 200); } for (int i = 0; i < 24; i++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); } Hold(); for (int i = 0; i < 20; i++) Sim(1 / 60f); var p0 = me; Send(Bridge.Ev.Down, 240, 300); for (int i = 0; i < 30; i++) Sim(1 / 60f); var p1 = me; Send(Bridge.Ev.Move, 240, 350); for (int i = 0; i < 30; i++) Sim(1 / 60f); bool ready = load <= 0; fired = false; float up = me.y - p1.y; Send(Bridge.Ev.Up, 240, 350); Sim(1 / 60f); bool shot = fired; Hold(); for (int i = 0; i < 160; i++) Sim(1 / 60f); var p2 = me; for (int i = 0; i < 30; i++) Sim(1 / 60f); log($"LINE pause with {thumbs} on the glass: the still touch that goes on drives {(p1 - p0).magnitude:0.00}, dragged up {up:0.00}, let go: {(shot ? "fires" : "does not fire")} (loaded: {ready}); nobody touches: drives {(me - p2).magnitude:0.00}"); }
            int twice = 0, hits = 0; for (int k = 0; k < 40; k++) { seedOverride = 50 + k; Restart(false); float last = -9; int h = hearts; for (int i = 0; i < 6000 && !Over; i++) { Sim(1 / 60f); if (hearts < h) { hits++; if (T - last < SAFE - .05f) twice++; last = T; } h = hearts; } } log($"LINE standing still, 40 runs: {hits} hits, {twice} within the safe time after another"); seedOverride = 0;
        }
    }
}
#endif
