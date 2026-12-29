#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that carry bottles with real touch events; and `check=Drags`: does every touch do what it should?</summary>
    public sealed partial class ShelfSort
    {
        System.Random hand; float next, held_; int stage; Vector2 pa, pb; double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414; Vector2 Body(int i, int j) => Feet(i, j) - new Vector2(0, BH * .45f);
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "hasty" or "idle")) return false; const float dt = 1 / 60f; if (t < 0) { hand = new System.Random(run * 31 + 7); next = 1.2f; stage = 0; return true; } if (who == "idle" || R.over) return true;
            if (stage == 1) { held_ += dt; float k = Mathf.Clamp01(held_ / .3f); Thumb(Bridge.Ev.Move, Vector2.Lerp(pa, pb, Ease.S(k))); if (held_ > .36f) { Thumb(Bridge.Ev.Up, pb); stage = 0; } return true; } if (t < next || R.Changing) return true;
            var (think, noise, err) = who switch { "learned" => (.6f, 6.0, 5f), "human" => (1.25f, 40.0, 9f), "novice" => (2.2f, 90.0, 14f), _ => (.4f, 0.0, 10f) }; next = t + .36f + think * Mathf.Max(.3f, 1 + .3f * (float)G()); var e = new Vector2((float)G(), (float)G()) * err; if (who == "hasty") { int i = hand.Next(R.S.Count), j = hand.Next(3); pa = Body(i, j) + e; pb = Body(hand.Next(R.S.Count), hand.Next(3)); } else { if (R.Hint(noise, hand.NextDouble, who == "learned") is not { } m) return true; pa = Body(m.fi, m.fj) + e * .6f; pb = Body(m.ti, m.tj) + e + new Vector2(0, 8); }
            stage = 1; held_ = 0; Thumb(Bridge.Ev.Down, pa); return true;
        }
        public void Drags(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } void Drag(Vector2 a, Vector2 b) { Thumb(Bridge.Ev.Down, a); Go(2); for (int i = 1; i <= 6; i++) { Thumb(Bridge.Ev.Move, Vector2.Lerp(a, b, i / 6f)); Go(1); } Thumb(Bridge.Ev.Up, b); Go(2); }
            foreach (int wall in new[] { 1, 2, 3 })
            {
                at = wall; Restart(false); Go(30); int bad = 0, taps = 0, n = 0; bool inside = true; for (int i = 0; i < R.S.Count; i++) for (int j = 0; j < 3; j++) { var f = Feet(i, j); inside &= f.y - BH > Hud.Top + 44 && f.y < Hud.H - 20 && f.x + 28 <= 361; } Ok($"wall {wall}: every place on the glass", inside);
                for (int k = 0; k < 24; k++) { if (R.over || R.Changing) { Restart(false); Go(30); } if (R.Hint() is not { } m) continue; n++; int moves = R.moves; if (k % 2 == 0) Drag(Body(m.fi, m.fj) + new Vector2(k % 5 - 2, k % 7 - 3) * 3, Body(m.ti, m.tj) + new Vector2(k % 3 - 1, k % 5 - 2) * 7); else { Tap(Body(m.fi, m.fj)); Go(3); Tap(Body(m.ti, m.tj)); Go(3); } if (R.moves != moves + 1) { if (k % 2 == 0) bad++; else taps++; } Go(20); } Ok($"{n} moves, {bad} drags and {taps} taps lost", bad + taps == 0);
            }
            at = 1; Restart(false); Go(60 * 5); Ok("the sun waits for the first touch", R.left == ShelfRules.START); { var m = R.Hint().Value; Drag(Body(m.fi, m.fj), new Vector2(200, Hud.Top + 10)); Ok("dropped nowhere goes back", R.moves == 0 && R.S[m.fi][0][m.fj] != null); Thumb(Bridge.Ev.Down, Body(m.fi, m.fj)); Go(2); Thumb(Bridge.Ev.Down2, new Vector2(60, Hud.H - 60)); Go(2); Thumb(Bridge.Ev.Move, Body(m.ti, m.tj)); Go(2); Thumb(Bridge.Ev.Up2, new Vector2(60, Hud.H - 60)); Go(1); Thumb(Bridge.Ev.Up, Body(m.ti, m.tj)); Go(2); Ok("a second finger changes nothing", R.moves == 1); Go(40); }
            double l = R.left; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", l - R.left < .05); Tap(new Vector2(200, Hud.Top + 10)); Go(30); Ok("a touch goes on", R.left < l - .2); Go(60 * 60); Ok("the evening ends", R.over); at = 0; log($"DRAGS {Hud.H:0} high:{s}");
        }
    }
}
#endif
