using UnityEngine;

namespace Sap
{
    /// <summary>Drag a bottle to a free place: three alike on a shelf are packed. The rules are in ShelfRules, what it looks and sounds like in ShelfSort.Look.</summary>
    public sealed partial class ShelfSort : Game
    {
        ShelfRules R; int level; System.Random dice;
        /// <summary>For the harness: a run begins with this wall.</summary>
        public static float at = 0;
        public override string Hand => "drag"; protected override bool AnyThumb => true; protected override float OverDelay => 2.4f;
        // ------------------------------------------------------------------ the thumb: what it carries, or what was chosen with a tap
        int hi = -1, hj; Vector2 from, now; bool moved; int pi = -1, pj; float think, bt; (int fi, int fj, int ti, int tj)? plan;
        ShelfRules.Item Held => hi >= 0 && hi < R.S.Count ? R.S[hi][0][hj] : null; ShelfRules.Item held;
        protected override void Halted() { Drop(false); }
        /// <summary>The finger that ends a pause already takes the bottle under it.</summary>
        protected override void TouchedBack() { if (!finger.held || Bot) return; Pick(new Vector2(finger.start.x, Hud.H - finger.start.y)); now = new Vector2(finger.pos.x, Hud.H - finger.pos.y); }
        void Pick(Vector2 p) { Drop(false); if (R.Changing || R.over) return; var (i, j) = Under(p); if (i < 0) { pi = -1; return; } if (R.S[i][0][j] != null) { hi = i; hj = j; held = Held; from = now = p; moved = false; Snd.Play((int)Sfx.Lift, .4f, .9f + .2f * luck.F()); } else if (pi >= 0) { if (!R.Move(pi, pj, i, j)) No(); pi = -1; } }
        void Drop(bool put) { if (hi < 0) return; var (ti, tj) = Aim(); int fi = hi, fj = hj; hi = -1; held = null; if (!put || R.over) return; if (!moved) { if (pi == fi && pj == fj) pi = -1; else { pi = fi; pj = fj; } return; } pi = -1; if (ti >= 0 && !(ti == fi && tj == fj)) R.Move(fi, fj, ti, tj); else if (ti < 0) { No(); } }
        /// <summary>The place under a point of the picture, whoever stands there; -1 for none.</summary>
        (int, int) Under(Vector2 p) { int bi = -1, bj = 0; float bd = 1; for (int i = 0; i < R.S.Count; i++) for (int j = 0; j < 3; j++) { var f = Feet(i, j); float d = Mathf.Max(Mathf.Abs(p.x - f.x) / 31, Mathf.Abs(p.y - (f.y - RH * .5f + 10)) / (RH * .56f)); if (d < bd) { bd = d; bi = i; bj = j; } } return (bi, bj); }
        Vector2 Lifted => Feet(hi, hj) + now - from + new Vector2(0, moved ? -24 : -9);
        /// <summary>The free place next to where the bottle hangs (its own counts as free), or -1.</summary>
        (int, int) Aim() { int bi = -1, bj = 0; float bd = .95f; var p = Lifted; for (int i = 0; i < R.S.Count; i++) for (int j = 0; j < 3; j++) { bool own = i == hi && j == hj; if (!own && (R.S[i][0][j] != null || R.Busy(i))) continue; var f = Feet(i, j); var d = new Vector2((p.x - f.x) / SLOT, (p.y + 12 - f.y) / RH).magnitude; if (d < bd) { bd = d; bi = i; bj = j; } } return (bi, bj); }
        void Thumbs()
        {
            foreach (var e in touches) { var p = new Vector2(e.x, Hud.H - e.y); switch (e.type)
                {
                    case Bridge.Ev.Down: Pick(p); break;
                    case Bridge.Ev.Move: if (hi >= 0) { now = p; if ((now - from).magnitude > 9) moved = true; } break;
                    case Bridge.Ev.Up: if (hi >= 0) { now = p; if ((now - from).magnitude > 9) moved = true; Drop(true); } break; default: Drop(false); break;
                } }
        }
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 21 : 1 + rng.I(1 << 20); R = new ShelfRules(seed, preview && at == 0 ? 3 : Mathf.Max(1, (int)at)); dice = new System.Random(seed); hi = pi = -1; held = null; moved = false; think = preview ? .5f : 1.2f; bt = 0; plan = null; level = R.wall; LookBegin();
        }
        void Demo(float dt)
        {
            if (R.Changing) { plan = null; return; } if (plan is not { } m) { if ((think -= dt) > 0) return; plan = R.Hint(preview ? 0 : 12, dice.NextDouble, !preview); bt = 0; if (plan == null) think = .3f; else Snd.Play((int)Sfx.Lift, .4f); return; }
            bt += dt / .42f; if (bt < 1) return; plan = null; think = preview ? .24f : .5f; R.Move(m.fi, m.fj, m.ti, m.tj);
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(dt); } else Thumbs(); if (hi >= 0 && (Held == null || Held != held)) { hi = -1; held = null; } if (pi >= 0 && (pi >= R.S.Count || R.S[pi][0][pj] == null)) pi = -1; if (dt > 0) R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.wall; if (!R.over) return; if (preview) Restart(true); else { hi = pi = -1; Ended(); EndRun(); }
        }
    }
}
