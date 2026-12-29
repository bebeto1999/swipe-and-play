using UnityEngine;

namespace Sap
{
    /// <summary>A mound of sixty tiles is taken away two by two, by the light of a paper lamp. The rules are in MahjongRules, what it looks and sounds like in MahjongMatch.Look.</summary>
    public sealed partial class MahjongMatch : Game
    {
        MahjongRules R; int level; static bool paired; /* what this player has done since the page was opened */ float think, still; System.Random dice; (int a, int b) hint;
        public override string Hand => "tap"; protected override bool WaitsBack => false; protected override float OverDelay => R != null && R.cleared ? 3.4f : 2.2f;
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 11 : 1 + rng.I(1 << 30); R = new MahjongRules((uint)seed, preview ? 0 : -1); dice = new System.Random(seed); think = preview ? .4f : 1.5f; still = level = 0;
            if (preview) { for (int i = 0; i < 13; i++) { var (a, b) = R.order[i]; R.Tap(a); R.Tap(b); R.Step(.4); } R.events.Clear(); }
            Choose(); LookBegin();
        }
        /// <summary>The two that the hand shows: a pair whose tiles lie high and near each other.</summary>
        void Choose() { hint = (-1, -1); float top = -999; foreach (var (a, b) in R.Free()) { var d = At(a) - At(b); float v = 40 * (R.tiles[a].l + R.tiles[b].l) - .25f * d.magnitude - (Sky(a) || Sky(b) ? 60 : 0); if (v > top) { top = v; hint = (a, b); } } }
        bool Sky(int i) => At(i).x > 330;
        void Touch(int i) { if (i < 0 || R.over || setT < .9f) return; still = 0; int was = R.pairs; R.Tap(i); if (R.pairs > was) { if (!Bot) paired = true; if (!R.over) Choose(); } Heard(); }
        void Demo(float dt)
        {
            if (R.Waits || (think -= dt) > 0) return; think = preview ? .42f : .75f; if (R.picked < 0) { Choose(); if (clumsy > 0 && dice.NextDouble() < clumsy * .3) { var f = R.tiles.FindAll(x => R.IsFree(x.id)); hint = (f[dice.Next(f.Count)].id, f[dice.Next(f.Count)].id); if (hint.a == hint.b) Choose(); } if (hint.a >= 0) Touch(hint.a); think = preview ? .3f : .4f; }
            else Touch(R.IsFree(hint.b) && hint.b != R.picked ? hint.b : R.picked);
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(dt); } else foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) Touch(Under(new Vector2(e.x, Hud.H - e.y)));
            still += dt; if (setT > 1.2f && dt > 0) { int had = R.shuffles; R.Step(dt); Heard(); if (had != R.shuffles) Choose(); } Lively(dt); SetScore(R.score); level = R.pairs / 10; if (!R.over || flying.Count > 0 && !R.cleared) return; if (preview) { if (endT > 2.2f) Restart(true); } else { Ended(); EndRun(); }
        }
    }
}
