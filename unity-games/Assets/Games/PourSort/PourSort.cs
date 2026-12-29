using UnityEngine;

namespace Sap
{
    /// <summary>Drinks in jars are poured until every jar holds one drink. The rules are in PourRules, what it looks and sounds like in PourSort.Look.</summary>
    public sealed partial class PourSort : Game
    {
        PourRules R; int level, sel = -1; static bool poured, spared; /* what this player has done since the page was opened */ float think, still; System.Random dice; (int a, int b) hint;
        public override string Hand => "tap"; protected override bool WaitsBack => false; protected override float OverDelay => 2.2f;
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 4 : 1 + rng.I(1 << 30); R = new PourRules((uint)seed); dice = new System.Random(seed); sel = -1; think = preview ? .5f : 1; still = 0;
            if (preview) { while (R.shelf < 1) { var h = R.Hint(); R.Pour(h.a, h.b); } while (R.jars.Count > 0 && PourRules.Solve(R.jars) is { Count: > 6 } w) R.Pour(w[0].a, w[0].b); }
            hint = R.Hint(); LookBegin();
        }
        /// <summary>A jar is touched: the first is lifted, the second gets what is on top of it. Two more pours may be tapped while one is on its way.</summary>
        void Jar(int j)
        {
            if (j < 0 || Busy || R.over) return; still = 0;
            if (sel == j) { sel = -1; Snd.Play((int)Sfx.Down, .4f); return; }
            if (sel >= 0 && R.Can(sel, j)) { R.Pour(sel, j); sel = -1; if (!Bot) poured = true; Heard(); return; }
            if (R.closed[j] || R.jars[j].Count == 0) { shake[j] = 1; Snd.Play((int)Sfx.No, .4f); return; } if (sel >= 0) shake[j] = .6f; sel = j; Snd.Play((int)Sfx.Up, .45f, .94f + .04f * R.jars[j].Count);
        }
        void Back() { if (!R.CanUndo || acts.Count > 0 || cur.kind != 0) return; sel = -1; still = 0; R.Undo(); Heard(); }
        void More() { if (!R.CanSpare || Busy) return; sel = -1; still = 0; if (R.Spare()) { if (!Bot) spared = true; Heard(); } }
        void Demo(float dt)
        {
            if (Busy || (think -= dt) > 0) return; think = preview ? .30f : .45f; if (R.stuck) { if (R.CanSpare) More(); else Back(); return; }
            if (sel < 0) { hint = R.Hint(); if (clumsy > 0 && dice.NextDouble() < clumsy * .3) for (int i = 0; i < 30; i++) { int a = dice.Next(R.jars.Count), b = dice.Next(R.jars.Count); if (R.Can(a, b)) { hint = (a, b); break; } } if (hint.a >= 0) Jar(hint.a); } else Jar(R.Can(sel, hint.b) ? hint.b : sel);
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(dt); }
            else foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) { var p = new Vector2(e.x, Hud.H - e.y); if (UndoKey.Contains(p)) Back(); else if (SpareKey.Contains(p)) More(); else Jar(Under(p)); }
            if (still <= 8 && still + dt > 8 && R.shelf == 0) hint = R.Hint(); /* what was a good pour when the shelf began may be a senseless one now */ still += dt; if (dt > 0) R.Prepare(60); Lively(dt); SetScore(R.score); level = R.shelf; if (!R.over || cur.kind != 0 || acts.Count > 0) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
