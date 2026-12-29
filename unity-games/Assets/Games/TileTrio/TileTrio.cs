using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>Three piles of biscuits, a tray for seven: three alike break. The rules are in TrioRules, what it looks and sounds like in TileTrio.Look.</summary>
    public sealed partial class TileTrio : Game
    {
        TrioRules R; int level; static bool broke, backed; /* what this player has done since the page was opened */ System.Random dice; float think, quiet; /* the last touch that did something: what (a helper, or 9 a biscuit), when, where */ int did = -1; float didT; Vector2 didAt;
        public override string Hand => "tap"; protected override bool WaitsBack => false; protected override float OverDelay => R.won ? 2.4f : 1.9f;
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 1 : 1 + rng.I(1 << 30); think = preview ? .5f : 1.2f; quiet = 0; did = -1; didT = 0; didAt = Vector2.zero; if (preview) Ready(); else R = new TrioRules((uint)seed); dice = new System.Random(seed); LookBegin();
        }
        /// <summary>The preview begins with three pairs in the tray, each with its third biscuit free.</summary>
        void Ready()
        {
            for (uint s = 1; s < 4000; s++)
            {
                R = new TrioRules(s); foreach (int i in R.order.ToArray()) R.Tap(i); R.Step(9); R.Step(9); if (R.pile != 1) continue; var kinds = new Dictionary<int, List<int>>(); foreach (var q in R.tiles) if (R.IsFree(q.id)) { if (!kinds.TryGetValue(q.k, out var l)) kinds[q.k] = l = new List<int>(); l.Add(q.id); } var three = new List<List<int>>(); foreach (var l in kinds.Values) if (l.Count >= 3) three.Add(l); if (three.Count < 3) continue;
                for (int i = 0; i < 3; i++) { R.Tap(three[i][0]); R.Tap(three[i][1]); } return;
            }
        }
        void Touch(Vector2 p)
        {
            if (R.over || laid > .15f) return; quiet = 0; int h = Helper(p); if (h >= 0) { if (did == h && sceneT - didT < .35f) return; /* a double tap is one */ did = h; didT = sceneT; push[h] = 1; if (R.Can(h) && h == 2 && !Bot) backed = true; R.Help(h); Heard(); return; } int i = Under(p); if (i < 0 || did == 9 && sceneT - didT < .26f && (p - didAt).magnitude < 22) return; /* nor does it take the biscuit below */ if (R.tiles[i].at == TrioRules.At.Pile && show[i].flip > -1 && show[i].flip <= .5f) return; /* its picture is still turning */ int n = R.tray.Count + R.trios; R.Tap(i); if (n != R.tray.Count + R.trios) { did = 9; didT = sceneT; didAt = p; } Heard();
        }
        /// <summary>A free biscuit that brings a trio nearer: the pairs in the tray first; -1 if none can be finished.</summary>
        int Good(out int have)
        {
            int best = -1, bv = -1; for (int k = 0; k < TrioRules.PICTURES; k++) { int t = 0, f = 0, one = -1; foreach (int q in R.tray) if (R.tiles[q].k == k) t++; foreach (var q in R.tiles) if (q.k == k && q.at is TrioRules.At.Pile or TrioRules.At.Row && q.k == k && R.IsFree(q.id)) { f++; if (one < 0) one = q.id; } if (f == 0 || t + f < 3) continue; int v = t * 10 + (f > 3 ? 1 : 0); if (v > bv) { bv = v; best = one; } } have = bv / 10; return best;
        }
        void Demo(float dt)
        {
            if (R.over || R.wait > 0 || Busy || (think -= dt) > 0) return; int i = Good(out int n); if (i < 0 || n == 0 && R.tray.Count > 4) { if (R.tray.Count >= 5) for (int h = 2; h >= 0; h--) if (R.Can(h)) { R.Help(h); Heard(); think = 1; return; } if (i < 0) foreach (int q in R.order) if (R.tiles[q].at == TrioRules.At.Pile && R.IsFree(q)) { i = q; break; } }
            if (i < 0) foreach (var q in R.tiles) if (R.IsFree(q.id)) { i = q.id; break; } if (i < 0) return; R.Tap(i); Heard(); think = preview ? n == 2 ? .62f : .5f : .9f + .8f * (float)dice.NextDouble();
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(dt); } else foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) Touch(new Vector2(e.x, Hud.H - e.y));
            quiet += dt; if (dt > 0) R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.pile; if (!R.over) return; if (preview) { if (endT > 1.6f) Restart(true); } else { Ended(); EndRun(); }
        }
    }
}
