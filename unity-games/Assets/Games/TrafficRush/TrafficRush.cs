using System.Linq;
using UnityEngine;

namespace Sap
{
    /// <summary>The thumb slides the car from side to side, the rest it does by itself. The rules are in TrafficRules, what it looks and sounds like in TrafficRush.Look.</summary>
    public sealed partial class TrafficRush : Game
    {
        TrafficRules R; int level, lane; bool taught, knows; /* knows: this player has steered, in this run or an earlier one */ float slid, fx; double botAt; Rng bot = new(3); const float M = 15f / 412;
        /// <summary>For the harness: a run begins so many seconds in, played by the demo.</summary>
        public static float from = 0;
        public override string Hand => "drag"; protected override bool AnyThumb => true; protected override float OverDelay => 2.3f; bool on; protected override void Halted() => on = false; protected override void TouchedBack() { on = finger.held; fx = finger.pos.x; }
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 8 : 1 + rng.I(1 << 20); R = new TrafficRules((uint)seed); on = false; taught = Bot || knows; slid = 0; lane = 2; botAt = .6; bot = new Rng(seed); float t = preview && from == 0 ? 17 : from; if (t > 0) { taught = true; while (R.t < t && !R.over) { Demo(); R.Step(1 / 60.0); } if (R.over) R = new TrafficRules((uint)seed); R.events.Clear(); } LookBegin();
        }
        double Ahead(int i) { double d = 999; foreach (var c in R.cars) if (!c.hit && c.lane == i && c.s > R.s - 6) d = System.Math.Min(d, c.s - R.s); return d; }
        /// <summary>Which place it wants: the freest lane near by, and close to the next car beside it.</summary>
        double Wish(ref int lane, double dare) { int b = lane; double far = Ahead(lane); for (int i = Mathf.Max(0, lane - 1); i <= Mathf.Min(3, lane + 1); i++) if (i != lane && Ahead(i) > 12 && Ahead(i) - 10 > far) { b = i; far = Ahead(i) - 10; } lane = b; int l = lane; var near = R.cars.Where(c => !c.hit && Mathf.Abs(c.lane - l) == 1 && c.s > R.s && c.s < R.s + 30).OrderBy(c => c.s).FirstOrDefault(); return TrafficRules.LANES[l] + (near != null && dare > 0 ? System.Math.Sign(near.x - TrafficRules.LANES[l]) * dare : 0); }
        void Demo() { if (R.t < botAt) return; botAt = R.t + .18; R.tx = Wish(ref lane, .8) + .12 * bot.G(); }
        protected override void Step(float dt)
        {
            if (Over) { R.Step(dt); Lively(dt); return; }
            if (Bot) { if (dt > 0) Demo(); } else foreach (var e in touches) switch (e.type) { case Bridge.Ev.Down: on = true; fx = e.x; R.tx = R.x; break; case Bridge.Ev.Move: if (!on) break; R.tx = System.Math.Clamp(R.tx + (e.x - fx) * M, -TrafficRules.EDGE, TrafficRules.EDGE); slid += Mathf.Abs(e.x - fx); fx = e.x; if (slid > 36) taught = knows = true; break; default: on = false; break; }
            if (!Bot && !taught && !on && Teach.Down) R.tx = 1.6 + (Teach.At.x - HandX) * M;
            if (dt > 0) R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.Score); level = R.turbos; if (!R.over) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
