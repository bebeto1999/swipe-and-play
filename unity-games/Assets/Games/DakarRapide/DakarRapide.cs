using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Hold to drive, slide to steer, let go to brake. The town is in DakarMap, the driving in DakarCar, clients and fuel in DakarRules, what it looks and sounds like in DakarRapide.Look.</summary>
    public sealed partial class DakarRapide : Game
    {
        static DakarMap map; DakarRules R; readonly List<Vector2> way = new(); int aim = -1; float aimT, endT; Vector2 anchor; bool held; float steer; int level; public const float REACH = 66, FINE = 1.5f;
        public override string Hand => "hold"; protected override bool AnyThumb => true; protected override float OverDelay => 1.6f;
        protected override void Build() { map ??= new DakarMap(); Make(); }
        protected override void Begin() { R = new DakarRules(map, seedOverride != 0 ? seedOverride : preview ? 100 : 1 + rng.I(1 << 20)); if (seedOverride > 777 && seedOverride < 790) { int[,] at = { { 2, 3 }, { 3, 4 }, { 17, 18 }, { 10, 15 }, { 1, 2 }, { 12, 17 } }; int k = (seedOverride - 778) % 6; for (int i = 0; i < map.edges.Count; i++) if (map.edges[i].a == at[k, 0] && map.edges[i].b == at[k, 1]) { var p = map.On(i, 9, out var d); R.car.Set(p + new Vector2(d.y, -d.x) * 2, Mathf.Atan2(d.x, d.y)); } } pushes = bumps = 0; halt = -1; round = stood = 0; aim = -1; aimT = endT = steer = 0; level = 0; held = false; way.Clear(); pilot = default; LookBegin(); }
        /// <summary>The thumb's first place is the middle; whoever slides past the full reach takes the middle along, so that turning back works at once.</summary>
        void Thumbs(out bool gas)
        {
            gas = finger.held; if (!gas) { held = false; steer = 0; return; } if (!held || finger.down) { held = true; anchor = finger.pos; } float dx = finger.pos.x - anchor.x; if (Mathf.Abs(dx) > REACH) { anchor.x = finger.pos.x - Mathf.Sign(dx) * REACH; dx = Mathf.Sign(dx) * REACH; } float s = dx / REACH; steer = Mathf.Sign(s) * Mathf.Pow(Mathf.Abs(s), FINE);
        }
        /// <summary>A long frame of a slow phone is computed in short steps: the springs and the turning would fly apart otherwise.</summary>
        protected override void Step(float dt) { int n = Mathf.Clamp(Mathf.CeilToInt(dt * 45), 1, 12); for (int i = 0; i < n; i++) { bool was = Over; Short(dt / n); if (preview && R.T < dt || Over != was) break; } }
        void Short(float dt)
        {
            if (Over) { endT += dt; Lively(dt); return; } bool gas; if (Bot) { Pilot(dt, 1); gas = pilot.gas; steer = pilot.steer; } else Thumbs(out gas); if (dt <= 0) return;
            R.car.wish = Wish(); R.Step(dt, gas, steer); if ((aimT -= dt) <= 0) { aimT = .15f; aim = R.Aim(aim, way); } if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.francs); level = R.served; if (R.over) { if (preview) Restart(true); else { trying = $"served {R.served / 4 * 4}+"; Said(); Ended(); EndRun(); } }
        }

        /// <summary>For the harness: how the runs went, on the average.</summary>
        public static System.Text.StringBuilder said; void Said() => said?.Append($"{R.T:0}s earned {R.earned} spent {R.spent} pumps {R.visits} served {R.served} hits {R.crashes} (cars {bumps}) stars {R.stars:0} pushes {pushes}; "); int pushes, bumps;
        /// <summary>Which way the road arrows point a little ahead of the car.</summary>
        float Wish() { if (aim < 0 || way.Count < 3) return 9; int near = 0; float nd = 1e9f; for (int i = 0; i < way.Count && i < 14; i++) { float q = (way[i] - R.car.p).sqrMagnitude; if (q < nd) { nd = q; near = i; } } int k = Mathf.Min(near + 3, way.Count - 2); var d = way[k + 1] - way[k - 1]; return nd > 200 ? 9 : Mathf.Atan2(d.x, d.y); }
        // ------------------------------------------------------------------ somebody who can drive: the preview's driver, and the hands of the harness
        struct Drive { public bool gas; public float steer; } Drive pilot; int halt; float round, stood;
        /// <summary>Follows the way to the aim: looks ahead by its speed, slides wide into sharp corners, lets go in time to stop.</summary>
        void Pilot(float dt, float skill)
        {
            var c = R.car; if (aim < 0 || way.Count < 2) { pilot = new Drive { gas = R.fuel > 0 }; return; } var stop = R.StopOf(aim); float left = 0, look = 4 + c.sp * .42f; int near = 0; float nd = 1e9f; for (int i = 0; i < way.Count; i++) { float q = (way[i] - c.p).sqrMagnitude; if (q < nd) { nd = q; near = i; } if (i > 12) break; }
            var to = way[^1]; float run = 0; for (int i = near + 1; i < way.Count; i++) { run += (way[i] - way[i - 1]).magnitude; if (run >= look) { to = way[i]; break; } } for (int i = near + 1; i < way.Count; i++) left += (way[i] - way[i - 1]).magnitude; float dist = Mathf.Min(left + 2, (stop - c.p).magnitude + (left > 30 ? 99 : 0));
            foreach (var o in R.others) { var u = o.p - c.p; float ah = Vector2.Dot(u, c.F), si = Vector2.Dot(u, c.R); if (ah > 0 && ah < 15 && Mathf.Abs(si) < 3) { to += c.R * ((si > 0 ? -1 : 1) * (3.4f - Mathf.Abs(si)) * Mathf.InverseLerp(16, 7, ah)); break; } }
            var d = to - c.p; float ask = Mathf.Repeat(Mathf.Atan2(d.x, d.y) - (c.a + c.slip * (c.drift != 0 ? .85f : .5f) + c.w * Mathf.Lerp(.05f, .20f, skill)) + Mathf.PI, 2 * Mathf.PI) - Mathf.PI; float s = Mathf.Clamp(ask * (.9f + 1.1f * skill), -1, 1);
            float brake = c.sp * c.sp / (2 * DakarCar.BRAKE) + 2.5f; bool gas = dist > brake; if (Mathf.Abs(ask) > 1.6f) { if (round == 0) round = Mathf.Sign(ask); s = round; gas = true; } else round = 0; if (halt != aim && dist < brake + .5f) halt = aim; stood = c.sp < .3f ? stood + Mathf.Max(dt, .02f) : 0; if (halt == aim) { if (dist > 16 || stood > 1.2f) halt = -1; else gas = false; } pilot = new Drive { gas = gas, steer = s };
        }
    }
}
