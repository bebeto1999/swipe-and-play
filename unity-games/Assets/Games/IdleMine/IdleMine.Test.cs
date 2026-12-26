#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class IdleMine
    {
        Rng who1; float thumbX, goal, nextT; bool downYet;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("idle" or "still" or "sweep" or "random" or "good" or "human" or "novice" or "poor")) return false; if (t < 0) { who1 = new Rng(700 + run); thumbX = 206; goal = 0; nextT = 0; downYet = false; return true; } if (who == "idle") return true; if (!downYet) { if (t < .6f) return true; downYet = true; Thumb(Bridge.Ev.Down, 206, Hud.H * .82f); return true; } if (who == "still") return true;
            float px; if (who == "sweep") px = 206 + 150 * Mathf.Sin(t * (1.0f + .2f * (run % 8))); else if (who == "random") { if (t > nextT) { nextT = t + who1.R(.3f, 1.1f); goal = who1.R(50, 360); } px = Mathf.MoveTowards(thumbX, goal, 10); }
            else { (float late, float err, float speed, float look) m = who switch { "good" => (.08f, .08f, 900, 5.4f), "human" => (.17f, .45f, 620, 5.0f), "novice" => (.28f, 1.0f, 430, 4.2f), _ => (.42f, 1.6f, 320, 3.2f) }; if (t > nextT) { nextT = t + m.late; goal = Want(m.look, (who1.F() + who1.F() - 1) * m.err * 1.4f); } float d = (goal - aim) * 41.2f / 1.3f; if (Mathf.Abs(d) < 4) return true; px = thumbX + Mathf.Clamp(d, -m.speed / 60, m.speed / 60); }
            if (Mathf.Abs(px - thumbX) > .3f) { thumbX = px; Thumb(Bridge.Ev.Move, thumbX, Hud.H * .82f); } return true;
        }
        /// <summary>`check=Shaft`: is there always a way past the rocks, how much the crew brings, frame rates, the thumb, the pause.</summary>
        public void Shaft(System.Action<string> log)
        {
            autoplay = true; for (int c = 0; c < 6; c++) { seedOverride = 30 + c; from = 0; Restart(false); float t = 0; float low = 1; int hits = 0; float w = 0; while (!over && t < 200) { Sim(1 / 60f); t += 1 / 60f; low = Mathf.Min(low, oil); if (hurt > w) hits++; w = hurt; } log($"SHAFT demo player {c}: {how}, {t:0} s, {dig * 2:0} m, score {Score}, hits {hits}, lamp lowest {low:0.00}, own finds {nuggets - crewGot}, by the crew {crewGot}, treasures {treasures}, crew {crew.Count}"); }
            { float worst = 9; int shut = 0; for (int c = 0; c < 20; c++) { seedOverride = 90 + c; Restart(false); while (dig < DEEP - 20) { dig += 8; Make(); for (float y = dig; y < dig + 8; y += .25f) { float px = -EDGE, room = 0; var near = rocks.FindAll(r => Mathf.Abs(r.p.y - y) < r.r + .4f); near.Sort((a, b) => a.p.x.CompareTo(b.p.x)); foreach (var r in near) { room = Mathf.Max(room, r.p.x - r.r - px); px = Mathf.Max(px, r.p.x + r.r); } room = Mathf.Max(room, EDGE - px); worst = Mathf.Min(worst, room); if (room < 1.6f) shut++; } } } log($"SHAFT widest gap beside the rocks, worst place in 20 mines: {worst:0.0} units (the machine is {2 * Wide:0.0}), too narrow {shut} times"); }
            autoplay = false; foreach (float fps in new[] { 30f, 60f, 120f }) { from = 0; seedOverride = 5; Restart(false); Thumb(Bridge.Ev.Down, 200, 700); for (int i = 0; i < fps * 6; i++) { if (i == (int)fps) Thumb(Bridge.Ev.Move, 260, 700); if (i == (int)(fps * 3)) Thumb(Bridge.Ev.Move, 170, 700); Sim(1 / fps); } log($"SHAFT at {fps}: after 6 s at {x:0.00}, {dig:0.00} deep, score {Score}, lamp {oil:0.000}"); Thumb(Bridge.Ev.Up, 170, 700); Sim(1 / 60f); }
            { seedOverride = 5; Restart(false); Thumb(Bridge.Ev.Down, 200, 700); for (int i = 0; i < 90; i++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); float d0 = dig, a0 = aim; for (int i = 0; i < 90; i++) Sim(1 / 60f); bool waits = dig == d0; Thumb(Bridge.Ev.Down, 80, 500); for (int i = 0; i < 3; i++) Sim(1 / 60f); float a1 = aim; Thumb(Bridge.Ev.Move, 121.2f, 500); for (int i = 0; i < 2; i++) Sim(1 / 60f); log($"SHAFT pause: waits {waits}, no jump when the thumb comes back elsewhere {Mathf.Abs(a1 - a0) < .01f}, then follows {aim - a1:0.00} for 41 px"); Thumb(Bridge.Ev.Up, 121, 500); Sim(1 / 60f); } from = 0; seedOverride = 0;
        }
    }
}
#endif
