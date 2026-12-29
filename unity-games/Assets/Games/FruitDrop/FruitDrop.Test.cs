#if UNITY_EDITOR
using System.Linq;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: thumbs that slide and let go with real touch events; and `check=Touches`: does every touch do what it should?</summary>
    public sealed partial class FruitDrop
    {
        System.Random hand; double hAt; float hx, hTo, hT; bool hDown; double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414; float ThumbY => FY - 1.6f * S; float Px(double x) => MX + (float)x * S;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("blind" or "learned" or "human" or "novice" or "hasty" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); hAt = 1; hDown = false; hx = 206; return true; } if (R.over || who == "idle") return true; if (who == "blind") { if (t >= hAt) { hAt = t + .43; Tap(new Vector2(30, ThumbY)); } return true; } if (hDown) { hT += 1 / 60f; float k = Mathf.Clamp01(hT / .22f); Thumb(Bridge.Ev.Move, Mathf.Lerp(hx, hTo, Ease.S(k)), ThumbY); if (k >= 1) { Thumb(Bridge.Ev.Up, hTo, ThumbY); hx = hTo; hDown = false; } return true; } if (R.held == 0 || t < hAt) return true;
            var (think, noise, twin) = who switch { "learned" => (.7, .1, 1.0), "human" => (1.0, .3, .85), _ => (1.4, .6, .6) }; hAt = t + think * (1 + .3 * G()); double x = -3.2 + 6.4 * hand.NextDouble(), rad = FruitRules.Rad(R.held); if (who != "hasty") { var tw = R.pile.list.Where(b => b.lvl == R.held && R.Top(b.x, rad) < b.y + b.r + .05).OrderByDescending(b => b.gold * 100 + b.y).FirstOrDefault(); if (tw != null && hand.NextDouble() < twin) x = tw.x; else { double low = 99; for (int i = 0; i <= 12; i++) { double c = -3 + i * .5, top = R.Top(c, rad) + .3 * hand.NextDouble(); if (top < low) { low = top; x = c; } } } x += noise * G(); }
            hTo = Mathf.Clamp(Px(x), 8, 404); hT = 0; hDown = true; Thumb(Bridge.Ev.Down, hx, ThumbY); return true;
        }
        public void Touches(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } float y = Hud.H * .8f; Restart(false); Go(60 * 9); Ok("waits for the first touch", R.drops == 0); Thumb(Bridge.Ev.Down, 120, y); Go(2); Thumb(Bridge.Ev.Move, 290, y); Go(2); Ok("the fruit follows", Mathf.Abs(Px(R.aim) - 290) < 1 && R.drops == 0); Thumb(Bridge.Ev.Up, 290, y); Go(1); Ok("letting go drops it", R.drops == 1 && Mathf.Abs(Px(R.pile.list[0].x) - 290) < 3); Tap(new Vector2(100, y)); Go(40); Ok("a tap too early waits its turn", R.drops == 1 || R.drops == 2); Go(40); int d = R.drops; Tap(new Vector2(100, y)); Go(2); Ok("a tap drops there", R.drops == d + 1 && Mathf.Abs(Px(R.pile.list[^1].x) - 100) < 12);
            Go(60); d = R.drops; Thumb(Bridge.Ev.Down, 100, y); Thumb(Bridge.Ev.Down2, 300, y); Thumb(Bridge.Ev.Up, 100, y); Go(3); Ok("a second thumb takes over", R.drops == d); Thumb(Bridge.Ev.Move2, 320, y); Thumb(Bridge.Ev.Up2, 320, y); Go(2); Ok("and drops", R.drops == d + 1); Go(60); d = R.drops; double t = R.t; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", R.t - t < .05); Tap(new Vector2(200, y)); Go(20); Ok("the touch that goes on drops nothing", R.drops == d); Go(20); Tap(new Vector2(200, y)); Go(2); Ok("the next does", R.drops == d + 1); Go(60 * 8); Ok("a forgotten fruit falls by itself", R.drops > d + 1); Restart(false); Go(30); Tap(new Vector2(200, y)); Go(60); d = R.drops; Thumb(Bridge.Ev.Down, 200, y); Go(60 * 8); Ok("a resting thumb keeps its fruit", R.drops == d && R.held > 0); Thumb(Bridge.Ev.Up, 200, y); Go(2); Ok("until it is let go", R.drops == d + 1); { var q = new FruitRules(5); void Fall(double x) { q.held = 1; q.heldGold = false; q.aim = x; q.Drop(); } void Run(int n) { for (int i = 0; i < n; i++) q.Step(1 / 60.0); } Fall(0); Run(20); q.held = 0; Run(4); Fall(0); Run(40); Ok("straight onto its twin pays three times", q.score == 9); } Restart(false); Go(120); Ok("the hand does not come back", taught); log($"TOUCHES {Hud.H:0} high:{s}");
        }
    }
}
#endif
