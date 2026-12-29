using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Drag to turn the plant, so that the drop falls through the gaps between the leaves. The rules are in HelixRules, what it looks and sounds like in HelixFall.Look.</summary>
    public sealed partial class HelixFall : Game
    {
        HelixRules R; int level; float botWait, botAim, tick; int botSeen;
        const double DT = 1 / 120.0; public const float SENS = .55f;
        /// <summary>For the harness: a run begins with this plant.</summary>
        public static float at = 0;
        public override string Hand => "drag"; protected override bool AnyThumb => true; protected override float OverDelay => 1.9f;
        protected override void Begin()
        {
            R = new HelixRules(seedOverride != 0 ? seedOverride : preview ? 103 : 1 + rng.I(1 << 20)); botWait = tick = botAim = 0; botSeen = -1; level = 0; int n = preview && at == 0 ? 1 : (int)at; if (n > 0) R.Skip(n); if (preview) R.began = true; LookBegin();
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; }
            if (Bot) { R.began |= T > .5f; int now = R.next * 1000 + R.bounces % 1000; if (now != botSeen) { if (now / 1000 != botSeen / 1000) botWait = rng.R(.02f, .14f); botSeen = now; botAim = Mathf.Clamp(rng.G() * 4, -7, 7); } botWait -= dt; if (R.began && botWait <= 0) R.ang += Mathf.Clamp((float)R.Turn(330, true, botAim), -330 * dt, 330 * dt); }
            else { if (finger.down || finger.held) R.began = true; R.ang -= finger.delta.x * SENS; }
            tick += dt; int k = 0; while (tick >= DT && k++ < 12 && !R.over) { tick -= (float)DT; R.Step(DT); } if (k >= 12) tick = 0;
            if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.level; if (R.over) { if (preview) Restart(true); else { Ended(); EndRun(); } }
        }
    }
}
