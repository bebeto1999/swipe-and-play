#if UNITY_EDITOR
using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: thumbs that sweep and tap with real touch events; and `check=Touches`: does every touch do what it should?</summary>
    public sealed partial class SunnyFarm
    {
        System.Random hand; double hAt; readonly List<Vector2> hWay = new(); int hGo; Vector2 hp; bool hDown; readonly List<int> hPlan = new(); double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "hasty" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); hAt = 1; hDown = false; hWay.Clear(); return true; } if (R.over || who == "idle") return true; if (hDown) { if (hGo >= hWay.Count) { Thumb(Bridge.Ev.Up, hp.x, hp.y); hDown = false; return true; } hp = Vector2.MoveTowards(hp, hWay[hGo], 13); Thumb(Bridge.Ev.Move, hp.x, hp.y); if ((hp - hWay[hGo]).magnitude < 1) hGo++; return true; } if (t < hAt) return true;
            var (think, slip) = who switch { "learned" => (.35, .02), "human" => (.8, .06), _ => (1.5, .2) }; hAt = t + think * (1 + .3 * G()); hWay.Clear(); hGo = 1; Vector2 N(Vector2 p) => p + new Vector2((float)G() * 7, (float)G() * 7); if (who == "hasty" || hand.NextDouble() < slip) { for (int i = 0; i < 3; i++) hWay.Add(new Vector2(10 + 392 * (float)hand.NextDouble(), 80 + (Hud.H - 90) * (float)hand.NextDouble())); }
            else switch (Best(out int k, hPlan)) { case Do.Fill: hWay.Add(N(CardAt(k))); break; case Do.Oven: hWay.Add(N(Spot(2))); break; case Do.Animal: hWay.Add(N(Spot(k))); break; case Do.Pick: hWay.Add(N(BagAt(k))); break; case Do.Sweep: foreach (int i in hPlan) hWay.Add(N(Pt(Plot(i)))); break; default: return true; }
            hp = hWay[0]; hDown = true; Thumb(Bridge.Ev.Down, hp.x, hp.y); return true;
        }
        public void Touches(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } Vector2 P(int i) => Pt(Plot(i)); void Row(int r) { var a = P(r * 4); var b = P(r * 4 + 3); Thumb(Bridge.Ev.Down, a.x, a.y); for (int i = 1; i <= 3; i++) { var p = Vector2.Lerp(a, b, i / 3f); Thumb(Bridge.Ev.Move, p.x, p.y); Go(1); } Thumb(Bridge.Ev.Up, b.x, b.y); Go(2); }
            Restart(false); Go(60 * 9); Ok("waits for the first touch", R.t == 0 && !R.over); for (int i = 0; i < 12; i++) if (i < R.Open && Cell(P(i)) != i) s += $" plot {i} WRONG;"; Row(0); Ok("one quick sweep brings in four", R.have[0] == 8 && R.score == 2 + 4 + 6 + 8); Row(0); Ok("the next sows four", R.crop[0] == 0 && R.crop[3] == 0); Go(20); int f = R.filled; Tap(CardAt(0)); Go(2); Ok("a tap fills the order", R.filled == f + 1); Tap(Spot(0)); Go(2); Ok("a tap feeds the hens", R.Animal(0) == 2);
            Tap(CardAt(1)); Go(2); Ok("an order that lacks something stays", R.filled == f + 1); for (int i = 0; i < 60 * 5 + 30; i++) Go(1); int h = R.have[0]; var q = P(1); Thumb(Bridge.Ev.Down, q.x, q.y); for (int i = 0; i < 9; i++) { Thumb(Bridge.Ev.Move, q.x + (i % 2) * 60 - 30, q.y); Go(1); } Ok("a trembling thumb brings in once and sows nothing", R.crop[1] < 0 && R.have[0] >= h + 2); var z = P(5); Thumb(Bridge.Ev.Down2, z.x, z.y); Thumb(Bridge.Ev.Up, q.x, q.y); Go(2); Thumb(Bridge.Ev.Move2, P(6).x, P(6).y); Go(1); Ok("the other thumb works by itself", R.crop[6] == 0 && R.crop[5] == 0); Thumb(Bridge.Ev.Up2, P(6).x, P(6).y); Go(2);
            double t = R.t; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", R.t - t < .05); var u = P(1); Tap(u); Go(5); Ok("the touch that goes on does no harm", R.crop[1] < 0 || R.crop[1] == R.seed); while (R.level < 2 && !R.over) { foreach (int i in new[] { 0, 1 }) { Row(i); Go(30); } for (int j = 0; j < 3; j++) if (R.CanFill(j)) Tap(CardAt(j)); Go(30); } Tap(BagAt(1)); Go(2); Ok("a tap takes other seeds", R.over || R.seed == 1); if (!R.over) { var b0 = BagAt(0); Thumb(Bridge.Ev.Down, b0.x, b0.y); Go(1); Ok("so does a drag from the bag", R.seed == 0); Thumb(Bridge.Ev.Up, b0.x, b0.y); Go(1); } Go(60 * 110); Ok("the day ends", R.over); log($"TOUCHES {Hud.H:0} high:{s}");
        }
    }
}
#endif
