#if UNITY_EDITOR
using System.Collections.Generic;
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
            else { (float late, float err, float speed, float look) m = who switch { "good" => (.08f, .08f, 900, 5.4f), "human" => (.17f, .45f, 620, 5.0f), "novice" => (.28f, 1.0f, 430, 4.2f), _ => (.42f, 1.6f, 320, 3.2f) }; if (t > nextT) { nextT = t + m.late; goal = Want(m.look, (who1.F() + who1.F() - 1) * m.err * 1.4f); } float d = (goal - aim) * PerUnit / 1.3f; if (Mathf.Abs(d) < 4) return true; px = thumbX + Mathf.Clamp(d, -m.speed / 60, m.speed / 60); }
            if (Mathf.Abs(px - thumbX) > .3f) { thumbX = px; Thumb(Bridge.Ev.Move, thumbX, Hud.H * .82f); } return true;
        }
        /// <summary>`check=Thumbs`: a change of thumbs without a gap, a palm that lay there first, and a pause before the first touch.</summary>
        public void Thumbs(System.Action<string> log)
        {
            autoplay = false; from = 0; void F(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } seedOverride = 5; Restart(false); F(60); float y = Hud.H * .8f; Thumb(Bridge.Ev.Down, 300, y); F(5); float a = aim; Thumb(Bridge.Ev.Move, 320, y); F(2); float b = aim; Thumb(Bridge.Ev.Down2, 100, y); F(5); float c = aim; Thumb(Bridge.Ev.Up, 320, y); F(5); float d = aim; Thumb(Bridge.Ev.Move2, 60, y); F(2); float e = aim; Thumb(Bridge.Ev.Down, 310, y); F(3); float f = aim; Thumb(Bridge.Ev.Up2, 60, y); F(3); Thumb(Bridge.Ev.Move, 330, y); F(2); float g = aim; Thumb(Bridge.Ev.Up, 330, y); F(2);
            log($"THUMBS first thumb 20 px: {b - a:0.00}; second lands {c - b:0.00}; first lifted {d - c:0.00}; second 40 px back: {e - d:0.00}; first lands again {f - e:0.00}, takes over, 20 px: {g - f:0.00}"); Restart(false); F(60); Thumb(Bridge.Ev.Down, 390, y); F(5); a = aim; Thumb(Bridge.Ev.Down2, 200, y); Thumb(Bridge.Ev.Move2, 240, y); F(3); log($"THUMBS a palm rests, the thumb slides 40 px: {aim - a:0.00}"); Thumb(Bridge.Ev.Up2, 240, y); Thumb(Bridge.Ev.Up, 390, y); F(2);
            Restart(false); F(60); bool was = begun; Send(Bridge.Ev.Pause, 0, 0); F(2); Send(Bridge.Ev.Resume, 0, 0); F(20); Thumb(Bridge.Ev.Down, 200, y); F(3); a = aim; Thumb(Bridge.Ev.Move, 230, y); F(3); log($"THUMBS paused before the first touch: begun {was} -> {begun}, 30 px: {aim - a:0.00}"); Thumb(Bridge.Ev.Up, 230, y); F(1); seedOverride = 0;
        }
        /// <summary>`check=Fair`: what the rule against a machine nobody steers does: rocks that appear within the picture, finds that vanish; whether slow slides count as steering; whether every vein can be had whole.</summary>
        public void Fair(System.Action<string> log)
        {
            autoplay = false; int laid = 0, inside = 0, gone = 0, hits = 0; float nearest = 99, t = 0; for (int k = 0; k < 12; k++) { from = 0; seedOverride = 200 + k; Restart(false); Thumb(Bridge.Ev.Down, 200, 500); aim = -3 + .5f * k; var known = new HashSet<Rock>(rocks); while (dig < DEEP - 20 && !over) { oil = 1; var had = finds.FindAll(f => !f.gone && f.p.y > dig + 1.5f); float w = hurt; Sim(1 / 60f); t += 1 / 60f; if (hurt > w) hits++; foreach (var f in had) if (f.gone) gone++; foreach (var r in rocks) if (known.Add(r)) { if (r.r == .75f) { laid++; nearest = Mathf.Min(nearest, r.p.y - dig); } if (See(r.p.y + r.r + 1.5f) && r.p.y - r.r * 1.15f < dig + High / 2 + Y0) inside++; } } Thumb(Bridge.Ev.Up, 200, 500); Sim(1 / 60f); }
            log($"FAIR {Hud.H:0} high, a thumb that lies still for {t:0} s: {laid} rocks laid, the nearest {nearest:0.0} below the machine (the picture ends at {High / 2 + Y0:0.0}), {inside} rocks appeared within the picture, {gone} finds vanished out of reach, {hits} hits");
            foreach (float speed in new[] { 12f, 25, 40, 80 }) foreach (float fps in new[] { 60f, 120 }) { seedOverride = 5; from = 0; Restart(false); float px = 120; Thumb(Bridge.Ev.Down, px, 500); for (int i = 0; i < fps * 4; i++) Sim(1 / fps); still = 0; float worst = 0; oil = 1; for (int i = 0; i < fps * 5; i++) { px += (i % (int)(fps * 2) < fps ? speed : -speed) / fps; Thumb(Bridge.Ev.Move, px, 500); Sim(1 / fps); if (i > fps * .6f) worst = Mathf.Max(worst, still); } log($"FAIR a slide of {speed} px a second at {fps} fps: longest time taken for still {worst:0.00} s"); Thumb(Bridge.Ev.Up, px, 500); Sim(1 / fps); }
            int veins = 0, shut = 0, first = 0; for (int k = 0; k < 40; k++) { seedOverride = 300 + k; Restart(false); while (dig < DEEP - 20) { dig += 4; Make(); foreach (var f in finds) if (f.vein != null && f.p.y > dig && f.p.y <= dig + 4) { veins++; foreach (var r in rocks) if ((r.p - f.p).magnitude < r.r + .5f * .78f) { shut++; break; } } } first++; } log($"FAIR {veins} vein finds in {first} mines, {shut} of them lie where only a machine that hits a rock can be"); from = 0; seedOverride = 0;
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
