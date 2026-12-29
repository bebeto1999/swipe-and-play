using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Tap to hop on, swipe to step aside or back. The rules are in HopRules (the first version's) and HopRun (what is new), what it looks and sounds like in HopRoad.Look.</summary>
    public sealed partial class HopRoad : Game
    {
        HopRules R; int level; float botT, endT; char facing;
        /// <summary>For the harness: a run begins this many rows on; the cat is safe from everything.</summary>
        public static float at = 0; public static bool safe = false;
        public override string Hand => "tap"; protected override float OnlyBack => .25f; protected override float OverDelay => 1.9f;
        protected override void Build() { Make(); }
        protected override void Halted() { th[0] = th[1] = default; }
        protected override void Begin()
        {
            R = new HopRules(seedOverride != 0 ? seedOverride : preview ? 100 : 1 + rng.I(1 << 20)); th[0] = th[1] = default; facing = 'f'; botT = preview ? .1f : .6f; endT = 0; level = 0; for (int i = 0; i < (preview && at == 0 ? 12 : at); i++) R.Skip(); LookBegin();
        }
        // ------------------------------------------------------------------ two thumbs, each on its own: a tap hops as it lifts, a swipe as soon as it is one
        struct Th { public bool on, used; public float x, y, t; } readonly Th[] th = new Th[2];
        void Go(char d) { if (d != 'f' || true) facing = d; if (R.Hop(d)) Hopped(); else if (!R.hopping && !R.flying && !R.over) Bumped(d); }
        void Touched(float dt)
        {
            for (int i = 0; i < 2; i++) th[i].t += dt; foreach (var e in touches)
            {
                int i = e.type >= Bridge.Ev.Down2 ? 1 : 0; ref var q = ref th[i]; switch (i == 1 ? e.type - 10 : e.type)
                {
                    case Bridge.Ev.Down: q = new Th { on = true, x = e.x, y = e.y }; break;
                    case Bridge.Ev.Move: if (q.on && !q.used) { float dx = e.x - q.x, dy = e.y - q.y; if (Mathf.Max(Mathf.Abs(dx), Mathf.Abs(dy)) >= 24) { q.used = true; Go(Mathf.Abs(dx) > Mathf.Abs(dy) ? dx < 0 ? 'l' : 'r' : dy < 0 ? 'b' : 'f'); } } break;
                    case Bridge.Ev.Up: if (q.on && !q.used) { float dx = e.x - q.x, dy = e.y - q.y; Go(Mathf.Max(Mathf.Abs(dx), Mathf.Abs(dy)) < 24 ? 'f' : Mathf.Abs(dx) > Mathf.Abs(dy) ? dx < 0 ? 'l' : 'r' : dy < 0 ? 'b' : 'f'); } q.on = false; break;
                    case Bridge.Ev.Cancel: q.on = false; break;
                }
            }
        }
        protected override void Step(float dt)
        {
            if (Over) { endT += dt; Lively(dt); return; } if (Bot) { if ((botT -= dt) <= 0 && !R.hopping && !R.flying) { char d = R.Plan(10); if (d != 'w') { Go(d); botT = .17f; } else botT = .07f; } } else Touched(dt);
            if (safe) R.lives = 3; R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.Score); level = R.best; if (R.over) { if (preview) Restart(true); else { Ended(); EndRun(); } }
        }
    }
}
