using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Tap to let the sliding stone down. The rules are in StackRules, what it looks and sounds like in StackTower.Look.</summary>
    public sealed partial class StackTower : Game
    {
        StackRules R; int level; float aim; bool aimed;
        /// <summary>For the harness: a run begins with this many stones laid.</summary>
        public static float at = 0;
        public override string Hand => "tap"; protected override float OnlyBack => .25f; protected override float OverDelay => 2.2f;
        protected override void Begin()
        {
            R = new StackRules(); aimed = false; aim = 0; level = 0; LookBegin(); int n = preview && at == 0 ? 17 : (int)at; var g = new Rng(preview ? 8 : 4); for (int i = 0; i < n && !R.over; i++) { Lay(g.Chance(.62f) ? 0 : g.G() * .13f); } R.events.Clear(); if (n > 0) Settle();
        }
        /// <summary>For a head start: one stone let down this far from the middle.</summary>
        void Lay(float off) { R.off = off; R.Step(0); R.off = off; R.Drop(); Heard(true); }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; }
            if (Bot) { if (!aimed) { aimed = true; aim = rng.Chance(.72f) ? 0 : rng.G() * .09f; } { float to = (float)(aim - R.off) * R.dir; if (to <= R.Speed * dt * .5f && to > -.3f) { R.off = aim; R.Drop(); aimed = false; } } }
            else foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) { double back = Mathf.Min(e.age, .05f) * R.Speed * R.dir; R.off -= back; if (R.Early(e.age)) { R.off += back; continue; } R.Drop(); if (R.over) break; }
            R.Step(dt); if (R.events.Count > 0) Heard(false); Lively(dt); SetScore(R.score); level = R.Count; if (R.over) { if (preview) Restart(true); else { Ended(); EndRun(); } }
        }
    }
}
