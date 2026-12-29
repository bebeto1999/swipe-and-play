using UnityEngine;

namespace Sap
{
    /// <summary>A swipe slides every tile, two alike become one of twice the number. The rules are in DoubleRules, what it looks and sounds like in DoubleUp.Look.</summary>
    public sealed partial class DoubleUp : Game
    {
        DoubleRules R; int level; static bool taught, down, undone; /* the three moves this player has made since the page was opened */ int flat; float think; System.Random dice;
        public override string Hand => "swipe"; protected override bool WaitsBack => false; protected override float OverDelay => 2.4f;
        // ------------------------------------------------------------------ every finger by itself: one slide for each touch, so that a thumb at rest is nothing
        struct F { public bool on, used, key; public Vector2 from; } F f1, f2; protected override void Halted() { f1 = f2 = default; }
        void Touch(ref F f, Bridge.Ev e, Vector2 p)
        {
            if (e == Bridge.Ev.Down) { f = new F { on = true, from = p, key = Key.Contains(p) }; return; } if (!f.on) return; var d = p - f.from; bool up = e != Bridge.Ev.Move; if (e == Bridge.Ev.Cancel) { f = default; return; }
            float a = Mathf.Max(Mathf.Abs(d.x), Mathf.Abs(d.y)), b = Mathf.Min(Mathf.Abs(d.x), Mathf.Abs(d.y)); if (!f.used && (a > 20 && a > b * 1.3f || a > 40 || up && a > 12)) { f.used = true; Go(Mathf.Abs(d.x) > Mathf.Abs(d.y) ? d.x < 0 ? 0 : 1 : d.y < 0 ? 2 : 3); } if (!up) return; if (f.key && !f.used) Back(); f = default;
        }
        /// <summary>Two swipes may come in one frame: what the first one did is read before the second one begins.</summary>
        void Ready() { if (R.events.Count > 0) Heard(); Settle(); }
        void Go(int dir) { Ready(); if (R.over) return; bool ok = R.Move(dir); if (!ok) return; if (Bot) return; taught = true; if (dir >= 2) { flat = 0; down = true; } else flat++; }
        void Back() { if (!R.CanUndo) return; Ready(); if (R.Undo() && !Bot) undone = true; }
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 5 : 1 + rng.I(1 << 30); R = new DoubleRules((uint)seed); dice = new System.Random(seed); if (preview) R.Put(128, 64, 32, 16, 2, 2, 4, 8, 0, 0, 0, 2, 0, 0, 0, 0); f1 = f2 = default; flat = 0; think = preview ? .7f : 1; LookBegin();
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0 && (think -= dt) <= 0) { think = preview ? .46f : .55f; if (R.stuck) { Back(); think = 1; } else { int d = R.Hint(clumsy > 0 ? () => (dice.NextDouble() - .5) * 5 : null); if (d >= 0) Go(d); } } }
            else foreach (var e in touches) { var p = new Vector2(e.x, Hud.H - e.y); if (e.type >= Bridge.Ev.Down2) Touch(ref f2, e.type - 10, p); else Touch(ref f1, e.type, p); }
            if (dt > 0) R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.moves; if (!R.over) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
