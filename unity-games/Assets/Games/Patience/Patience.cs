using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Patience on the folding table of an old train. The rules are in PatienceRules, what it looks and sounds like in Patience.Look.</summary>
    public sealed partial class Patience : Game
    {
        PatienceRules R; int level; static bool moved, drew, rang; /* what this player has done since the page was opened */ float think, still; System.Random dice; (int from, int i, int to) hint;
        public override string Hand => "drag"; protected override bool WaitsBack => false; protected override float OverDelay => R != null && R.won ? 4.4f : 1.8f;
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 3 : 1 + rng.I(1 << 30); dice = new System.Random(seed); var all = PatienceDeals.All; R = new PatienceRules(all[dice.Next(all.Length)], dice.Next(8)); think = preview ? .5f : 1.8f; still = level = 0; grab = -1; finger_ = -1; pulled = false; pressed = 0; holdT = 0;
            if (preview) for (int i = 0; i < 16 && !R.homing; i++) Best(); R.events.Clear(); hint = R.Best(); LookBegin();
        }
        /// <summary>On a pause the page forgets the finger: let go of everything.</summary>
        protected override void Halted() { grab = -1; pressed = 0; finger_ = -1; pulled = false; holdT = 0; }
        void Best() { var m = R.Best(); if (m.from >= 0) R.Move(m.from, m.i, m.to); else if (R.PackHelps()) R.Draw(); else if (R.CanDraw) R.Draw(); else R.Bell(); }
        // ------------------------------------------------------------------ thumbs: the one that holds a card is the only one that counts; one that touched nothing does not hold anything up
        int grab = -1, grabI, grabN, pressed, finger_ = -1; Vector2 grabAt, grabOff, now; bool pulled; float holdT;
        void Down(int f, Vector2 p)
        {
            if (R.over || R.homing || dealT < 1.1f) return; if (UndoKey.Contains(p)) { if (grab < 0 && R.CanUndo) { R.Undo(); Done(); } return; } if (grab >= 0 || pressed != 0) return;
            if (Near(PackAt, p)) { pressed = 1; finger_ = f; holdT = 0; return; } var (pile, i) = Under(p); if (pile < 0) return; int n = R.Run(pile, i); if (n == 0) { if (i >= 0 && i < R.p[pile].Count && pile >= 4) { shake[R.p[pile][i]] = 1; Snd.Play((int)Sfx.No, .3f); } return; }
            grab = pile; grabI = i; grabN = n; finger_ = f; grabAt = now = p; grabOff = pos[R.p[pile][i]] - p; pulled = false; still = 0; Snd.Play((int)Sfx.Lift, .35f);
        }
        void Up(int f, bool lost)
        {
            if (f != finger_) return; finger_ = -1; if (pressed != 0) { pressed = 0; if (lost || !Near(PackAt, now) && holdT < 9) { return; } if (R.CanDraw) { R.Draw(); if (!Bot) drew = true; Done(); } return; }
            if (grab < 0) return; int from = grab, i = grabI; grab = -1; int to = -1; if (!lost) to = pulled ? Drop(from, i) : R.Target(from, i); if (to >= 0 && R.Move(from, i, to)) { if (!Bot) moved = true; Done(); } else { if (!pulled && !lost) shake[R.p[from][i]] = 1; Snd.Play((int)(pulled ? Sfx.Down : Sfx.No), .35f); }
        }
        /// <summary>The nearest pile that takes these cards, at most 1.3 cards away.</summary>
        int Drop(int from, int i)
        {
            var c = grabOff + now; int best = -1; float near = CW * 1.3f; for (int k = 0; k < 11; k++) { if (k == from || !R.Fits(R.p[from][i], grabN, k)) continue; float d; if (k < 4) d = (Place(k, 0) - c).magnitude; else { var a = Place(k, 0); var b = Place(k, Mathf.Max(0, R.p[k].Count)); d = new Vector2(c.x - a.x, Mathf.Max(0, Mathf.Max(a.y - c.y, c.y - b.y))).magnitude; } if (d < near) { near = d; best = k; } } return best;
        }
        void Done() { still = 0; hint = R.Best(); Heard(); }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; }
            if (Bot) { if (dt > 0 && dealT > 1.1f && !R.homing && !R.over && (think -= dt) <= 0) { think = preview ? .42f : .8f; Best(); Done(); } }
            else foreach (var e in touches) { var p = new Vector2(e.x, Hud.H - e.y); switch (e.type) { case Bridge.Ev.Down: now = p; Down(0, p); break; case Bridge.Ev.Down2: if (finger_ < 0) now = p; Down(1, p); break; case Bridge.Ev.Move: Move(0, p); break; case Bridge.Ev.Move2: Move(1, p); break; case Bridge.Ev.Up: Move(0, p); Up(0, false); break; case Bridge.Ev.Up2: Move(1, p); Up(1, false); break; case Bridge.Ev.Cancel: Up(0, true); break; case Bridge.Ev.Cancel2: Up(1, true); break; } }
            if (pressed != 0) { holdT += dt; if (R.CanBell && holdT > .6f) { rang = true; pressed = 0; finger_ = -1; R.Bell(); Heard(); } } if (R.homing && grab >= 0) { grab = -1; finger_ = -1; }
            still += dt; if (dealT > 1.1f && dt > 0) { R.Step(dt); if (R.events.Count > 0) Heard(); } Lively(dt); SetScore(R.score); level = 21 - R.Covered; if (!R.over) return; if (preview) { if (endT > 3.6f || !R.won) Restart(true); } else { Ended(); EndRun(); }
        }
        void Move(int f, Vector2 p) { if (f != finger_) return; now = p; if (grab >= 0 && (p - grabAt).magnitude > 9) pulled = true; }
    }
}
