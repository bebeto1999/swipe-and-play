using System;
using UnityEngine;

namespace Sap
{
    /// <summary>A quiz show for two: four questions against each of eight rivals. The rules are in DuelRules, the questions in DuelBank, what it looks and sounds like in QuizDuel.Look.</summary>
    public sealed partial class QuizDuel : Game
    {
        DuelRules R; static DuelRules.Bank bank; int level; static bool chose, answered; /* what this player has done since the page was opened */ float think; System.Random dice; bool halted;
        /// <summary>For the harness: a run begins with this rival.</summary>
        public static float from = 0;
        public override string Hand => "tap"; protected override float OverDelay => .6f;
        protected override void Halted() => halted = true; protected override void GoesOn() { if (halted && R != null) { R.Again(); Heard(); } halted = false; }
        protected override void Begin() { bool same = seedOverride != 0 || preview; if (bank == null || same) bank = new DuelRules.Bank(DuelBank.TEXT); int seed = seedOverride != 0 ? seedOverride : preview ? 11 : 1 + rng.I(1 << 30); R = new DuelRules(bank, (uint)seed); dice = new System.Random(seed); halted = false; think = 1; if (from > 1) R.Jump((int)from, 1, 0, 0, seed % 6); LookBegin(); if (preview) { R.Jump(3, 3, 17, 33, 3); res[0] = 1; res[1] = 2; share = goal = Share; shownYou = 17; shownFoe = 33; shown = 17; R.events.Clear(); } }
        void Demo(float dt)
        {
            if (R.phase == DuelRules.Phase.Pick && R.Yours) { if ((think -= dt) <= 0) { Hit(100 + dice.Next(3)); think = .9f; } } else if (R.phase == DuelRules.Phase.Read) think = preview ? 1.1f : 1 + 1.6f * (float)dice.NextDouble(); else if (R.phase == DuelRules.Phase.Ask && (think -= dt) <= 0) { int k = R.rightAt; if (!preview && dice.NextDouble() < .2 + clumsy * .2) k = (k + 1 + dice.Next(3)) % 4; Hit(k); think = 1; }
        }
        /// <summary>0 to 3 an answer, 100 to 102 a category, 200 the question.</summary>
        void Hit(int k) { if (k >= 200) { R.Hurry(); return; } if (k >= 100) { if (R.Choose(k - 100)) { press[k - 100] = 1; if (!Bot) chose = true; } return; } if (R.Answer(k)) { press[k] = 1; if (!Bot) answered = true; } }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(dt); }
            else { int hit = -1; bool two = false; foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) { int k = Under(new Vector2(e.x, Hud.H - e.y)); if (k < 0) continue; if (hit >= 0 && hit != k) two = true; hit = k; } if (hit >= 0 && !two) Hit(hit); /* two cards at the same moment: neither counts */ }
            if (dt > 0) R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.rival; if (!R.over) return; if (preview) Restart(true); else EndRun();
        }
    }
}
