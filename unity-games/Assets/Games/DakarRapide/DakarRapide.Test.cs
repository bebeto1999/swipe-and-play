#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that hold and slide through real touch events, and `check=Drives`: what the driving feels like, in figures.</summary>
    public sealed partial class DakarRapide
    {
        System.Random hand; bool on; Vector2 at, home; float seeT; Drive meant; readonly System.Collections.Generic.Queue<(float t, Drive d)> nerves = new();
        double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414;
        /// <summary>learned knows the way and the car; human sees .2 s late and slides unevenly; novice .34 s late, coarse, and lets go too early or too late; circle only drives round and round; idle never touches; stand holds nothing after the first client.</summary>
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "circle" or "idle" or "hold")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); on = false; nerves.Clear(); seeT = 0; home = new Vector2(206, Hud.H * .76f); wob = 0; meant = default; return true; } if (who == "idle" || R.over) { return true; }
            if (who is "circle" or "hold") { meant = new Drive { gas = t > .5f, steer = who == "circle" ? 1 : 0 }; Hold(1); return true; }
            var (late, rough, every) = who switch { "learned" => (.10f, .05f, .033f), "human" => (.20f, .17f, .07f), _ => (.32f, .34f, .13f) }; if (t < .7f) return true;
            if (t >= seeT) { seeT = t + every; Pilot(0, who == "novice" ? .2f : who == "human" ? .6f : 1); wob = Mathf.Lerp(wob, (float)G(), .3f); var d = pilot; d.steer = Mathf.Clamp(d.steer * (who == "novice" ? .85f : 1) + rough * wob, -1, 1); if (who == "novice" && Mathf.Abs(d.steer) < .8f && R.car.sp > 12.5f && hand.NextDouble() < .10) d.gas = false; nerves.Enqueue((t + late, d)); }
            while (nerves.Count > 0 && nerves.Peek().t <= t) meant = nerves.Dequeue().d; Hold(who == "novice" ? .22f : .45f); return true;
        }
        float wob;
        void Hold(float quick)
        {
            float want = Mathf.Sign(meant.steer) * Mathf.Pow(Mathf.Abs(meant.steer), 1 / FINE) * REACH; if (meant.gas && !on) { on = true; at = home; Thumb(Bridge.Ev.Down, at); } else if (!meant.gas && on) { on = false; Thumb(Bridge.Ev.Up, at); } if (!on) return; float x = anchor.x + want; if (!held) x = home.x + want; x = Mathf.Clamp(x, 40, 372); float was = at.x; at.x = Mathf.Lerp(at.x, x, quick); at.y = home.y + 6 * Mathf.Sin(R.T * 2); if (Mathf.Abs(at.x - was) > .3f) Thumb(Bridge.Ev.Move, at);
        }
        public static bool trace;
        public void Drives(System.Action<string> log)
        {
            autoplay = false; string F(float f) => f.ToString("0.00"); var q = new DakarRules(map, 1, false); var c = q.car; const float dt = 1 / 60f; float t = 0;
            c.Set(new Vector2(50, 12), 0); while (c.sp < DakarCar.TOP * .9f && t < 9) { c.Step(dt, true, 0, map); t += dt; } string s = $"90% of full speed after {F(t)} s, {F(c.p.y - 12)} m;"; var p = c.p; for (int i = 0; i < 60; i++) c.Step(dt, true, 0, map); p = c.p; t = 0; while (c.sp > .1f && t < 9) { c.Step(dt, false, 0, map); t += dt; } s += $" stops in {F(t)} s, {F((c.p - p).magnitude)} m;";
            foreach (float k in new[] { .5f, .75f, 1 }) { var open = new Vector2(98, 140); c.Set(new Vector2(50, 0), 0); for (int i = 0; i < 70; i++) c.Step(dt, true, 0, map); float h0 = c.h; t = 0; float first = 0, slip = 0; while (Mathf.Abs(Mathf.DeltaAngle(h0 * 57.3f, c.h * 57.3f)) < 85 && t < 4) { c.p = new Vector2(98, 118); c.Step(dt, true, k, map); t += dt; if (first == 0 && Mathf.Abs(Mathf.DeltaAngle(h0 * 57.3f, c.h * 57.3f)) > 3) first = t; slip = Mathf.Max(slip, Mathf.Abs(c.slip)); } s += $" thumb {k}: answers after {F(first)} s, 90° in {F(t)} s at {F(c.sp)} m/s, slip {slip * 57.3f:0}°, push level {c.level};"; }
            log("DRIVES " + s);
            if (trace) { seedOverride = 100; Restart(false); Plays("novice", 0, -1); var b = new System.Text.StringBuilder(); for (int i = 0; i < 60 * 24; i++) { Plays("novice", 0, i / 60f); Sim(1 / 60f); foreach (var e in R.events) if (e.kind is DakarRules.Ev.Board or DakarRules.Ev.Drop or DakarRules.Ev.Crash or DakarRules.Ev.Bump) b.Append($"**{e.kind}** "); if (i % 30 == 0 && i > 0) b.Append($"{i / 60f:0.0}: {R.car.p.x:0},{R.car.p.y:0} h{R.car.h * 57.3f:0} v{R.car.sp:0} s{steer:0.0}{(R.car.drift != 0 ? "D" : "")}{(finger.held ? "" : " brk")} a{aim}@{(aim < 0 ? default : R.StopOf(aim)):0} r{R.riders.Count} | "); } log("TRACE " + b); }
            foreach (var who in new[] { "learned", "human", "novice", "circle" }) { var l = new float[7]; var fr = new System.Collections.Generic.List<int>(); int RUNS = trace ? 1 : 16; for (int r = 0; r < RUNS; r++) { seedOverride = 100 + r; Restart(false); Plays(who, r, -1); float first = 60; for (int i = 0; i < 60 * 400 && !Over; i++) { Plays(who, r, i / 60f); Sim(1 / 60f); if (R.served > 0 && first == 60) first = R.T; } l[0] += R.T; l[1] += R.served; l[2] += R.crashes; l[3] += R.stars; l[4] += pushes; l[5] += R.visits; l[6] += first; fr.Add(R.francs); } fr.Sort(); for (int i = 0; i < 7; i++) l[i] /= RUNS; log($"DRIVES {who}: {l[0]:0} s, francs {fr[0]} / {fr[fr.Count / 4]} / {fr[fr.Count / 2]} / {fr[fr.Count * 3 / 4]} / {fr[^1]}, first arrival {l[6]:0.0} s, served {l[1]:0.0}, hits {l[2]:0.0}, stars {l[3]:0.0}, pushes {l[4]:0.0}, pumps {l[5]:0.0}"); } seedOverride = 0;
        }
    }
}
#endif
