#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: thumbs that slide with real touch events; and `check=Touches`: does every touch do what it should?</summary>
    public sealed partial class TrafficRush
    {
        System.Random hand; double hAt, hWant; int hLane; float hp; bool hDown; double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("daring" or "learned" or "human" or "novice" or "hasty" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); hAt = 1; hWant = 1.6; hLane = 2; hDown = false; hp = 206; return true; } if (R.over || who == "idle") { return true; } float y = Hud.H * .82f; if (t < 1) return true; if (!hDown) { hDown = true; hp = 206; Thumb(Bridge.Ev.Down, hp, y); return true; }
            var (look, noise, dare) = who switch { "daring" => (.18, .15, .8), "learned" => (.2, .2, .45), "human" => (.45, .5, .3), _ => (.8, .9, 0.0) }; if (t >= hAt) { hAt = t + look * (1 + .3 * G()); hWant = (who == "hasty" ? TrafficRules.LANES[hLane = hand.Next(4)] : Wish(ref hLane, dare)) + noise * G(); }
            float dx = Mathf.Clamp((float)(System.Math.Clamp(hWant, -TrafficRules.EDGE, TrafficRules.EDGE) - R.tx) / M, -22, 22); if (Mathf.Abs(dx) < .5f) return true; if (hp + dx < 12 || hp + dx > 400) { Thumb(Bridge.Ev.Up, hp, y); hDown = false; return true; } hp += dx; Thumb(Bridge.Ev.Move, hp, y); return true;
        }
        public void Touches(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } float y = Hud.H * .8f; Restart(false); Ok("a car is near from the start", R.cars.Exists(c => c.s - R.s < 32)); Go(30); double x = R.x; Ok("it drives by itself", R.s > 3); Thumb(Bridge.Ev.Down, 300, y); Go(20); Ok("a touch alone steers nothing", System.Math.Abs(R.x - x) < .3); Thumb(Bridge.Ev.Move, 200, y); Go(30); Ok("left goes left", R.x < x - 2.5); Thumb(Bridge.Ev.Move, 288, y); Go(30); Ok("and back", System.Math.Abs(R.x - x) < 1);
            Thumb(Bridge.Ev.Down2, 100, y); Thumb(Bridge.Ev.Up, 288, y); Go(2); double t0 = R.tx; Thumb(Bridge.Ev.Move2, 140, y); Go(20); Ok("the other thumb steers on", R.tx > t0 + 1); Thumb(Bridge.Ev.Up2, 140, y); Go(5); Thumb(Bridge.Ev.Down, 200, y); Thumb(Bridge.Ev.Move, 900, y); Go(40); Ok("the edge holds", R.over || System.Math.Abs(R.x - TrafficRules.EDGE) < .2); Restart(false); Tap(new Vector2(200, y)); Go(30); double t = R.t; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", R.t - t < .05); x = R.tx; Thumb(Bridge.Ev.Down, 200, y); Go(4); Thumb(Bridge.Ev.Move, 150, y); Go(4); Ok("the touch that goes on steers too", R.tx < x - 1); Go(60 * 60); Ok("whoever only watches crashes", R.over); knows = true; Restart(false); Ok("the hand does not come back", taught); knows = false; log($"TOUCHES {Hud.H:0} high:{s}");
        }
    }
}
#endif
